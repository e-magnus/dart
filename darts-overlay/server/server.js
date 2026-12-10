const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');
const messageHandlers = require('./messageHandlers');

const DEFAULT_PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_INTERVAL_MS = 25000; // Cloudflare lokar hljóðum WebSocket eftir ~100 s
const MAX_PROCESSED_IDS = 500; // Hve mörg msgId hvert herbergi man (til að hunsa tvítekningar)
const MAX_ROOM_ID_LENGTH = 32;
const MAX_NAME_LENGTH = 40;
const MAX_ROUND_SCORE = 180;
const ROOM_TTL_MS = 14 * 24 * 60 * 60 * 1000; // Herbergi sem hafa ekki breyst í 14 daga eru felld niður
const SAVE_DEBOUNCE_MS = 500;
const PERSISTED_IDS_PER_ROOM = 100;
const DEFAULT_DATA_FILE =
  process.env.PILA_DATA_FILE ||
  path.join(process.env.PILA_DATA_DIR || path.join(__dirname, '..', '..', 'data'), 'rooms.json');

// Sama útgangsvél og stjórnborð og yfirlag nota
const PilaCheckout = require('../shared/checkout');
// Aðrir leikir (High Score, Around the Clock ...)
const PilaGames = require('../shared/games');
const GAME_MODES = ['x01', ...Object.keys(PilaGames.GAMES)];
const MAX_MODE_UNDO = 200;

// Game state - organized by room
const rooms = new Map();
// Processed client message ids per room: roomId -> { set: Set, order: [] }
const processedIds = new Map();
// Last change per room (ms), used to expire old rooms
const roomUpdatedAt = new Map();

// ===== PERSISTENCE =====
// Staðan er vistuð á disk svo leikir lifi endurræsingu þjóns.

let dataFile = null; // null = vistun óvirk
let saveTimer = null;

function touchRoom(roomId) {
  roomUpdatedAt.set(normalizeRoomId(roomId), Date.now());
  scheduleSave();
}

function scheduleSave() {
  if (!dataFile || saveTimer) {
    return;
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveRooms();
  }, SAVE_DEBOUNCE_MS);
}

function pruneExpiredRooms(now = Date.now()) {
  for (const roomId of [...rooms.keys()]) {
    const updatedAt = roomUpdatedAt.get(roomId) || now;
    if (now - updatedAt > ROOM_TTL_MS) {
      rooms.delete(roomId);
      roomUpdatedAt.delete(roomId);
      processedIds.delete(roomId);
    }
  }
}

function saveRooms() {
  if (!dataFile) {
    return false;
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    pruneExpiredRooms();
    const data = { version: 1, savedAt: Date.now(), rooms: {} };
    for (const [roomId, state] of rooms) {
      if (!isValidState(state)) {
        continue;
      }
      const ids = processedIds.get(roomId);
      data.rooms[roomId] = {
        updatedAt: roomUpdatedAt.get(roomId) || Date.now(),
        state,
        processedIds: ids ? ids.order.slice(-PERSISTED_IDS_PER_ROOM) : [],
      };
    }
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const tmp = `${dataFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, dataFile); // atómískt: aldrei hálfskrifuð skrá
    return true;
  } catch (e) {
    console.error('Failed to save rooms:', e.message);
    return false;
  }
}

function loadRooms(file) {
  if (!file || !fs.existsSync(file)) {
    return 0;
  }
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    const broken = `${file}.corrupt-${Date.now()}`;
    console.error(`Could not read ${file} (${e.message}); moved to ${broken}`);
    try {
      fs.renameSync(file, broken);
    } catch (err) {
      // ignore
    }
    return 0;
  }

  const now = Date.now();
  let loaded = 0;
  for (const [roomId, entry] of Object.entries((data && data.rooms) || {})) {
    if (!entry || !isValidState(entry.state)) {
      continue;
    }
    const updatedAt = Number(entry.updatedAt) || now;
    if (now - updatedAt > ROOM_TTL_MS) {
      continue;
    }
    rooms.set(roomId, entry.state);
    roomUpdatedAt.set(roomId, updatedAt);
    const ids = Array.isArray(entry.processedIds) ? entry.processedIds : [];
    processedIds.set(roomId, { set: new Set(ids), order: [...ids] });
    loaded += 1;
  }
  return loaded;
}

// Create default initial game state
function createInitialGameState(playerCount = 2) {
  const players = [];
  for (let i = 0; i < playerCount; i++) {
    players.push({
      name: `Leikmaður ${i + 1}`,
      score: 501,
      legs: 0,
      sets: 0,
      isActive: i === 0, // First player is active
      dartsThrown: 0,
      totalScored: 0,
      average: 0,
    });
  }

  return {
    players,
    playerCount,
    firstTo: 3,
    startScore: 501,
    outMode: 'double', // 'double' | 'single' | 'master' (sjá shared/checkout.js)
    gameMode: 'x01', // 'x01' | 'highscore' | 'atc' (sjá shared/games.js)
    gameOptions: {},
    modeState: null, // Staða annarra leikja en X01
    modeUndo: [], // Vistaðar stöður til að afturkalla umferðir í öðrum leikjum
    isDraw: false,
    winners: [],
    history: [],
    gameOver: false,
    winner: null,
    lastLegWinner: null,
    lastSetWinner: null,
    lastGameWinner: null,
    nextLegStartPlayer: playerCount > 1 ? 1 : 0, // Track who goes first in next leg, rotates each leg
    bullUpPhase: false, // Are we in bull-up phase to determine order?
    bullUpScores: [], // Bull-up throws: [{playerIndex, score}]
  };
}

function isValidState(state) {
  return !!state && Array.isArray(state.players) && state.players.length > 0;
}

function normalizeRoomId(roomId) {
  if (typeof roomId !== 'string' || !roomId || roomId === 'undefined') {
    return 'default';
  }
  return roomId.slice(0, MAX_ROOM_ID_LENGTH);
}

// Get or create room. A broken room (e.g. undefined state) is rebuilt instead of crashing forever.
function getOrCreateRoom(roomId) {
  roomId = normalizeRoomId(roomId);

  if (!isValidState(rooms.get(roomId))) {
    if (rooms.has(roomId)) {
      console.error(`Room ${roomId} had invalid state, rebuilding`);
    }
    rooms.set(roomId, createInitialGameState());
    console.log(`Created new room: ${roomId}`);
  }

  return rooms.get(roomId);
}

// Replace a room's state, but never with something invalid
function setRoomState(roomId, newState) {
  if (!isValidState(newState)) {
    throw new Error('Refusing to store invalid room state');
  }
  rooms.set(normalizeRoomId(roomId), newState);
}

function computeAverage(player) {
  if (!player || !player.dartsThrown) {
    return 0;
  }
  return (player.totalScored / player.dartsThrown) * 3;
}

function updatePlayerAverages(gameState) {
  gameState.players.forEach(p => {
    p.average = computeAverage(p);
  });
}

function getActiveIndex(gameState) {
  return gameState.players.findIndex(p => p.isActive);
}

// Make sure exactly one player is active (unless in bull-up, where none is)
function ensureActivePlayer(gameState) {
  if (gameState.bullUpPhase) {
    return;
  }
  if (getActiveIndex(gameState) === -1) {
    gameState.players[0].isActive = true;
  }
}

// ===== INPUT VALIDATION =====

function toInt(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isInteger(n) ? n : null;
}

function resolvePlayerIndex(gameState, value) {
  if (value === undefined || value === null) {
    const active = getActiveIndex(gameState);
    return active >= 0 ? active : null;
  }
  const idx = toInt(value);
  if (idx === null || idx < 0 || idx >= gameState.players.length) {
    return null;
  }
  return idx;
}

function resolveDartCount(value) {
  const darts = toInt(value);
  if (darts === null) {
    return 3;
  }
  return Math.min(3, Math.max(1, darts));
}

// ===== STATIC FILES =====

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const staticRoot = path.join(__dirname, '..');

function handleHttpRequest(req, res) {
  let filePath = req.url.split('?')[0];

  if (filePath === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok\n');
    return;
  }

  filePath = filePath === '/' ? '/control/control.html' : filePath;

  let decoded;
  try {
    decoded = decodeURIComponent(filePath);
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad Request\n');
    return;
  }

  // Security: prevent directory traversal
  const resolved = path.join(staticRoot, decoded);
  if (decoded.includes('..') || !resolved.startsWith(staticRoot)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden\n');
    return;
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found\n');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    // Kóði og síður: alltaf sannreyna (annars geymir Cloudflare gamla JS í 4 klst.
    // og vafrar fá blöndu af nýjum og gömlum skrám). Myndir mega geymast.
    const isCode = ['.html', '.js', '.css', '.json', '.webmanifest'].includes(ext);
    res.writeHead(200, {
      'Content-Type': contentTypes[ext] || 'text/plain',
      'Cache-Control': isCode ? 'no-cache' : 'public, max-age=86400',
    });
    res.end(data);
  });
}

// ===== WEBSOCKET =====

const wss = new WebSocket.Server({ noServer: true });

function safeSend(client, payload) {
  if (client.readyState !== WebSocket.OPEN) {
    return;
  }
  try {
    client.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
  } catch (e) {
    console.error('Send failed:', e.message);
  }
}

function buildStatePayload(gameState) {
  updatePlayerAverages(gameState);
  const activeIndex = getActiveIndex(gameState);
  const activePlayer = activeIndex >= 0 ? gameState.players[activeIndex] : null;

  return {
    ...gameState,
    checkoutSuggestion:
      activePlayer && (gameState.gameMode || 'x01') === 'x01'
        ? getCheckoutSuggestion(activePlayer.score, gameState.outMode)
        : null,
    legWin: gameState.lastLegWinner !== null,
    setWin: gameState.lastSetWinner !== null,
    gameWin: gameState.lastGameWinner !== null,
    legWinner: gameState.lastLegWinner,
    setWinner: gameState.lastSetWinner,
    gameWinner: gameState.lastGameWinner,
  };
}

// Broadcast state to all connected clients in the same room
function broadcast(roomId) {
  roomId = normalizeRoomId(roomId);
  const gameState = getOrCreateRoom(roomId);
  const message = JSON.stringify({ type: 'stateUpdate', data: buildStatePayload(gameState) });

  wss.clients.forEach(client => {
    if (client.roomId === roomId) {
      safeSend(client, message);
    }
  });

  // Reset win flags after broadcasting
  gameState.lastLegWinner = null;
  gameState.lastSetWinner = null;
  gameState.lastGameWinner = null;
}

function sendStateTo(ws, roomId) {
  const gameState = getOrCreateRoom(roomId);
  const payload = buildStatePayload(gameState);
  // A single client catching up should not replay win animations
  payload.legWin = false;
  payload.setWin = false;
  payload.gameWin = false;
  safeSend(ws, { type: 'stateUpdate', data: payload });
}

function broadcastEvents(roomId, events) {
  if (!events || events.length === 0) {
    return;
  }
  roomId = normalizeRoomId(roomId);

  wss.clients.forEach(client => {
    if (client.roomId === roomId) {
      events.forEach(event => safeSend(client, { type: 'event', data: event }));
    }
  });
}

// Get checkout suggestion for current score
function getCheckoutSuggestion(score, outMode) {
  return PilaCheckout.formatCheckout(score, 3, outMode) || null;
}

// ===== GAME ACTIONS =====

// Handle player input
function addScore(roomId, playerIndex, scoreValue, dartCount = 3) {
  const gameState = getOrCreateRoom(roomId);
  const player = gameState.players[playerIndex];
  if (!player) {
    return { success: false, reason: 'invalid player' };
  }
  if (gameState.gameOver) {
    return { success: false, reason: 'game over' };
  }
  const newScore = player.score - scoreValue;

  // Bust detection: undir 0, eða 1 þegar ekki má enda á einföldum
  const isBust =
    newScore < 0 || (newScore > 0 && newScore < PilaCheckout.minLeave(gameState.outMode));
  if (isBust) {
    player.dartsThrown += dartCount;
    gameState.history.push({
      timestamp: Date.now(),
      player: playerIndex,
      score: scoreValue,
      darts: dartCount,
      action: 'bust',
      beforeScore: player.score,
      afterScore: player.score,
    });
    switchPlayer(gameState);
    broadcast(roomId);
    return { success: false, reason: 'bust' };
  }

  // Leg win (exact checkout). Double-out is validated client-side.
  if (newScore === 0) {
    player.score = newScore;
    player.legs++;
    player.totalScored += scoreValue;
    player.dartsThrown += dartCount;
    gameState.lastLegWinner = playerIndex;
    gameState.history.push({
      timestamp: Date.now(),
      player: playerIndex,
      score: scoreValue,
      darts: dartCount,
      action: 'legWin',
      beforeScore: player.score + scoreValue,
      afterScore: 0,
    });

    if (player.legs >= gameState.firstTo) {
      gameState.gameOver = true;
      gameState.winner = playerIndex;
      gameState.lastGameWinner = playerIndex;
      broadcast(roomId);
      return { success: true, legWin: true, gameWin: true };
    }

    switchPlayerAfterLegWin(gameState, playerIndex);
    gameState.players.forEach(p => (p.score = gameState.startScore || 501));

    broadcast(roomId);
    return { success: true, legWin: true, gameWin: false };
  }

  // Regular score
  player.score = newScore;
  player.totalScored += scoreValue;
  player.dartsThrown += dartCount;
  gameState.history.push({
    timestamp: Date.now(),
    player: playerIndex,
    score: scoreValue,
    darts: dartCount,
    action: 'score',
    beforeScore: player.score + scoreValue,
    afterScore: player.score,
  });

  switchPlayer(gameState);
  broadcast(roomId);
  return { success: true, legWin: false };
}

function addBust(roomId, playerIndex, dartCount = 3) {
  const gameState = getOrCreateRoom(roomId);
  const player = gameState.players[playerIndex];
  if (!player) {
    return { success: false, reason: 'invalid player' };
  }
  player.dartsThrown += dartCount;

  gameState.history.push({
    timestamp: Date.now(),
    player: playerIndex,
    score: 0,
    darts: dartCount,
    action: 'bust',
    beforeScore: player.score,
    afterScore: player.score,
  });

  switchPlayer(gameState);
  broadcast(roomId);
  return { success: true, bust: true };
}

// Switch active player
function switchPlayer(gameState) {
  const playerCount = gameState.players.length;
  if (playerCount === 0) {
    return;
  }

  const activeIndex = getActiveIndex(gameState);
  if (activeIndex !== -1) {
    gameState.players[activeIndex].isActive = false;
  }

  const nextIndex = activeIndex === -1 ? 0 : (activeIndex + 1) % playerCount;
  gameState.players[nextIndex].isActive = true;
}

// Determine who goes first in next leg (alternates between players)
function switchPlayerAfterLegWin(gameState) {
  const playerCount = gameState.players.length;
  if (playerCount === 0) {
    return;
  }

  const currentStart = Number.isInteger(gameState.nextLegStartPlayer)
    ? gameState.nextLegStartPlayer
    : 0;
  const startIndex = ((currentStart % playerCount) + playerCount) % playerCount;

  gameState.players.forEach((player, index) => {
    player.isActive = index === startIndex;
  });

  gameState.nextLegStartPlayer = (startIndex + 1) % playerCount;
}

// Undo last action
function undo(roomId) {
  const gameState = getOrCreateRoom(roomId);

  if (gameState.history.length === 0) {
    return { success: false, reason: 'no history' };
  }

  const lastAction = gameState.history.pop();
  const player = gameState.players[lastAction.player];
  if (!player) {
    broadcast(roomId);
    return { success: false, reason: 'invalid history entry' };
  }

  player.score = lastAction.beforeScore;

  if (lastAction.darts) {
    player.dartsThrown = Math.max(0, player.dartsThrown - lastAction.darts);
  }

  // Revert total scored (but not for bust since no score was added)
  if (lastAction.action !== 'bust' && lastAction.score) {
    player.totalScored = Math.max(0, player.totalScored - lastAction.score);
  }

  if (lastAction.action === 'legWin') {
    player.legs = Math.max(0, player.legs - 1);
    gameState.gameOver = false;
    gameState.winner = null;
    // A leg win reset everyone else's score; restore it from the history of the undone leg
    gameState.players.forEach((p, index) => {
      if (index === lastAction.player) {
        return;
      }
      for (let i = gameState.history.length - 1; i >= 0; i--) {
        const entry = gameState.history[i];
        if (entry.action === 'legWin') {
          break;
        }
        if (entry.player === index) {
          p.score = entry.afterScore;
          return;
        }
      }
      p.score = gameState.startScore || 501;
    });
  }

  gameState.players.forEach((p, index) => {
    p.isActive = index === lastAction.player;
  });

  broadcast(roomId);
  return { success: true };
}

// Reset game
function resetGame(roomId, playerCount = null) {
  const gameState = getOrCreateRoom(roomId);
  const desiredPlayerCount = Math.max(
    1,
    Math.min(4, toInt(playerCount) || gameState.players.length)
  );

  if (desiredPlayerCount !== gameState.players.length) {
    const newState = createInitialGameState(desiredPlayerCount);
    newState.firstTo = gameState.firstTo || 3;
    newState.startScore = gameState.startScore || 501;
    newState.outMode = PilaCheckout.normalizeMode(gameState.outMode);
    newState.players.forEach(p => (p.score = newState.startScore));
    applyModeSettings(newState, gameState.gameMode, gameState.gameOptions);
    setRoomState(roomId, newState);
    broadcast(roomId);
    return { success: true };
  }

  const startScore = gameState.startScore || 501;
  const newState = createInitialGameState(gameState.players.length);
  newState.firstTo = gameState.firstTo;
  newState.startScore = startScore;
  newState.outMode = PilaCheckout.normalizeMode(gameState.outMode);
  applyModeSettings(newState, gameState.gameMode, gameState.gameOptions);
  newState.players.forEach((p, i) => {
    p.name = gameState.players[i].name;
    p.score = startScore;
  });

  setRoomState(roomId, newState);
  broadcast(roomId);
  return { success: true };
}

// Update player name
function updatePlayerName(roomId, playerIndex, newName) {
  const gameState = getOrCreateRoom(roomId);
  const idx = toInt(playerIndex);

  if (idx !== null && idx >= 0 && idx < gameState.players.length) {
    const name = String(newName == null ? '' : newName)
      .trim()
      .slice(0, MAX_NAME_LENGTH);
    gameState.players[idx].name = name || `Leikmaður ${idx + 1}`;
    broadcast(roomId);
    return { success: true };
  }
  return { success: false, reason: 'invalid player' };
}

// Update first-to value (only if game is not in progress)
function updateFirstTo(roomId, value) {
  const gameState = getOrCreateRoom(roomId);
  const val = toInt(value);

  if (gameState.players.some(player => player.legs > 0)) {
    return { success: false, reason: 'Game in progress' };
  }

  if (val !== null && val > 0 && val <= 20) {
    gameState.firstTo = val;
    broadcast(roomId);
    return { success: true };
  }
  return { success: false, reason: 'invalid value' };
}

// ===== AÐRIR LEIKIR (High Score, Around the Clock ...) =====

function isX01(gameState) {
  return (gameState.gameMode || 'x01') === 'x01';
}

// Setja leik og byrjunarstöðu hans á (nýtt) state
function applyModeSettings(state, gameMode, gameOptions) {
  const mode = GAME_MODES.includes(gameMode) ? gameMode : 'x01';
  state.gameMode = mode;
  state.gameOptions = gameOptions && typeof gameOptions === 'object' ? { ...gameOptions } : {};
  const game = PilaGames.getGame(mode);
  state.modeState = game ? game.init(state.players.length, state.gameOptions) : null;
  state.modeUndo = [];
  state.isDraw = false;
  state.winners = [];
}

function hasProgress(gameState) {
  return (
    gameState.players.some(p => p.legs > 0) ||
    (gameState.history && gameState.history.length > 0) ||
    (gameState.modeUndo && gameState.modeUndo.length > 0)
  );
}

function updateGameMode(roomId, gameMode, gameOptions) {
  const gameState = getOrCreateRoom(roomId);
  if (!GAME_MODES.includes(gameMode)) {
    return { success: false, reason: 'invalid game mode' };
  }
  if (hasProgress(gameState)) {
    return { success: false, reason: 'Game in progress' };
  }
  applyModeSettings(gameState, gameMode, gameOptions);
  gameState.gameOver = false;
  gameState.winner = null;
  gameState.players.forEach((p, i) => {
    p.isActive = i === 0;
    p.score = gameState.startScore || 501;
    p.dartsThrown = 0;
    p.totalScored = 0;
  });
  broadcast(roomId);
  return { success: true };
}

function snapshotForUndo(gameState) {
  return JSON.parse(
    JSON.stringify({
      modeState: gameState.modeState,
      players: gameState.players,
      gameOver: gameState.gameOver,
      winner: gameState.winner,
      isDraw: gameState.isDraw,
      winners: gameState.winners,
    })
  );
}

function applyModeRound(roomId, playerIndexRaw, rawDarts) {
  const gameState = getOrCreateRoom(roomId);
  const game = PilaGames.getGame(gameState.gameMode);
  if (!game || !gameState.modeState) {
    return { success: false, reason: 'wrong game mode' };
  }
  if (gameState.gameOver) {
    return { success: false, reason: 'game over' };
  }
  const playerIndex = resolvePlayerIndex(gameState, playerIndexRaw);
  const darts = PilaGames.normalizeDarts(rawDarts);
  if (playerIndex === null || !darts) {
    return { success: false, reason: 'invalid darts' };
  }
  if (!game.canThrow(gameState.modeState, playerIndex)) {
    return { success: false, reason: 'player finished' };
  }

  gameState.modeUndo.push(snapshotForUndo(gameState));
  if (gameState.modeUndo.length > MAX_MODE_UNDO) {
    gameState.modeUndo.shift();
  }

  const result = game.applyRound(gameState.modeState, playerIndex, darts);
  gameState.modeState = result.modeState;
  gameState.players[playerIndex].dartsThrown += darts.length;
  gameState.players[playerIndex].totalScored += darts.reduce(
    (sum, d) => sum + PilaGames.dartPoints(d),
    0
  );

  if (result.gameOver) {
    gameState.gameOver = true;
    gameState.winners = result.winners;
    if (result.winners.length === 1) {
      gameState.winner = result.winners[0];
      gameState.lastGameWinner = result.winners[0];
      gameState.players[result.winners[0]].legs += 1;
    } else {
      gameState.isDraw = true;
      gameState.winner = null;
    }
  } else {
    switchPlayer(gameState);
    // Hoppa yfir leikmenn sem eru búnir (öryggisnet; á ekki að gerast í núverandi leikjum)
    for (let i = 0; i < gameState.players.length; i++) {
      const active = getActiveIndex(gameState);
      if (game.canThrow(gameState.modeState, active)) {
        break;
      }
      switchPlayer(gameState);
    }
  }

  broadcast(roomId);
  return { success: true, gameOver: !!result.gameOver };
}

function undoModeRound(roomId) {
  const gameState = getOrCreateRoom(roomId);
  const snapshot = gameState.modeUndo.pop();
  if (!snapshot) {
    return { success: false, reason: 'no history' };
  }
  Object.assign(gameState, snapshot);
  gameState.lastGameWinner = null;
  broadcast(roomId);
  return { success: true };
}

// Útgangsregla (aðeins áður en leggur hefur unnist, eins og "leggir til sigurs")
function updateOutMode(roomId, outMode) {
  const gameState = getOrCreateRoom(roomId);
  if (!PilaCheckout.OUT_MODES.includes(outMode)) {
    return { success: false, reason: 'invalid out mode' };
  }
  if (gameState.players.some(player => player.legs > 0)) {
    return { success: false, reason: 'Game in progress' };
  }
  gameState.outMode = outMode;
  broadcast(roomId);
  return { success: true };
}

// Update game type (501 vs 301)
function updateGameType(roomId, gameType) {
  const gameState = getOrCreateRoom(roomId);
  const type = toInt(gameType);

  if (type === 301 || type === 501) {
    gameState.startScore = type;
    gameState.players.forEach(p => {
      p.score = type;
      p.dartsThrown = 0;
      p.totalScored = 0;
      p.average = 0;
      p.legs = 0;
    });
    gameState.history = [];
    broadcast(roomId);
    return { success: true };
  }
  return { success: false, reason: 'invalid game type' };
}

function startBullUp(roomId) {
  const currentState = getOrCreateRoom(roomId);
  const { gameState: newState, events } = messageHandlers.handleStartBullUp(currentState);
  setRoomState(roomId, newState);
  broadcastEvents(roomId, events);
  broadcast(roomId);
  return { success: true };
}

function bullUpThrow(roomId, playerIndex, score) {
  const currentState = getOrCreateRoom(roomId);
  const idx = resolvePlayerIndex(currentState, playerIndex);
  if (idx === null || toInt(score) === null) {
    return { success: false, reason: 'invalid input' };
  }
  const { gameState: newState, events } = messageHandlers.handleBullUpThrow(
    currentState,
    idx,
    toInt(score)
  );
  setRoomState(roomId, newState);
  ensureActivePlayer(newState);
  broadcastEvents(roomId, events);
  broadcast(roomId);
  return { success: true };
}

// ===== MESSAGE DISPATCH =====

// Remember processed msgIds so a re-sent message (after reconnect) is not applied twice
function wasProcessed(roomId, msgId) {
  const entry = processedIds.get(roomId);
  return !!entry && entry.set.has(msgId);
}

function markProcessed(roomId, msgId) {
  let entry = processedIds.get(roomId);
  if (!entry) {
    entry = { set: new Set(), order: [] };
    processedIds.set(roomId, entry);
  }
  entry.set.add(msgId);
  entry.order.push(msgId);
  if (entry.order.length > MAX_PROCESSED_IDS) {
    entry.set.delete(entry.order.shift());
  }
}

// Apply one game-changing message. Returns { success, reason? }.
function applyAction(roomId, message) {
  switch (message.type) {
    case 'round':
      return applyModeRound(roomId, message.playerIndex, message.darts);

    case 'updateGameMode':
      return updateGameMode(roomId, message.gameMode, message.gameOptions);

    case 'score': {
      const gameState = getOrCreateRoom(roomId);
      if (!isX01(gameState)) {
        return { success: false, reason: 'wrong game mode' };
      }
      const playerIndex = resolvePlayerIndex(gameState, message.playerIndex);
      const value = toInt(message.value);
      if (playerIndex === null || value === null || value < 0 || value > MAX_ROUND_SCORE) {
        return { success: false, reason: 'invalid score' };
      }
      const result = addScore(roomId, playerIndex, value, resolveDartCount(message.darts));
      // A bust is still a successfully applied action
      return result.reason === 'bust' ? { success: true, bust: true } : result;
    }

    case 'bust': {
      const gameState = getOrCreateRoom(roomId);
      if (!isX01(gameState)) {
        return { success: false, reason: 'wrong game mode' };
      }
      const playerIndex = resolvePlayerIndex(gameState, message.playerIndex);
      if (playerIndex === null) {
        return { success: false, reason: 'invalid player' };
      }
      return addBust(roomId, playerIndex, resolveDartCount(message.darts));
    }

    case 'switchPlayer':
      switchPlayer(getOrCreateRoom(roomId));
      broadcast(roomId);
      return { success: true };

    case 'undo':
      return isX01(getOrCreateRoom(roomId)) ? undo(roomId) : undoModeRound(roomId);

    case 'resetGame':
      return resetGame(roomId, message.playerCount);

    case 'updateName':
      return updatePlayerName(roomId, message.playerIndex, message.name);

    case 'updateFirstTo':
      return updateFirstTo(roomId, message.value);

    case 'updateGameType':
      return updateGameType(roomId, message.gameType);

    case 'updateOutMode':
      return updateOutMode(roomId, message.outMode);

    case 'startBullUp':
      return startBullUp(roomId);

    case 'bullUpThrow':
      return bullUpThrow(roomId, message.playerIndex, message.score);

    default:
      return { success: false, reason: `unknown message type: ${message.type}` };
  }
}

function handleMessage(ws, data) {
  let message;
  try {
    message = JSON.parse(data);
  } catch (e) {
    return;
  }
  if (!message || typeof message !== 'object') {
    return;
  }

  // Application-level heartbeat (lets the browser detect a dead connection)
  if (message.type === 'ping') {
    safeSend(ws, { type: 'pong', t: message.t });
    return;
  }

  const roomId = normalizeRoomId(message.roomId);
  ws.roomId = roomId;

  if (message.type === 'join' || message.type === 'getState') {
    try {
      sendStateTo(ws, roomId);
    } catch (e) {
      console.error('Failed to send state:', e);
    }
    return;
  }

  const msgId = typeof message.msgId === 'string' ? message.msgId.slice(0, 64) : null;

  // Already applied (client re-sent after a reconnect): just acknowledge again
  if (msgId && wasProcessed(roomId, msgId)) {
    sendStateTo(ws, roomId);
    safeSend(ws, { type: 'ack', msgId, success: true, duplicate: true });
    return;
  }

  let result;
  try {
    result = applyAction(roomId, message);
  } catch (e) {
    console.error('Message handling error:', e);
    result = { success: false, reason: 'server error' };
  }

  touchRoom(roomId);

  if (msgId) {
    markProcessed(roomId, msgId);
    safeSend(ws, {
      type: 'ack',
      msgId,
      success: !!(result && result.success),
      reason: result && result.reason,
    });
  }
}

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', data => {
    ws.isAlive = true;
    try {
      handleMessage(ws, data);
    } catch (e) {
      console.error('Unexpected message error:', e);
    }
  });

  ws.on('error', error => {
    console.error('WebSocket error:', error.message);
  });
});

// Protocol-level heartbeat: drop connections that stopped answering, and keep proxies from idling out
function heartbeat() {
  wss.clients.forEach(ws => {
    if (ws.isAlive === false) {
      ws.terminate();
      return;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (e) {
      ws.terminate();
    }
  });
}

// ===== START =====

function start(port = DEFAULT_PORT, options = {}) {
  dataFile = options.dataFile === undefined ? DEFAULT_DATA_FILE : options.dataFile;
  if (dataFile) {
    const loaded = loadRooms(dataFile);
    console.log(`State file: ${dataFile} (${loaded} rooms loaded)`);
  }

  const server = http.createServer(handleHttpRequest);

  server.on('upgrade', (request, socket, head) => {
    wss.handleUpgrade(request, socket, head, ws => {
      wss.emit('connection', ws, request);
    });
  });

  const heartbeatTimer = setInterval(heartbeat, HEARTBEAT_INTERVAL_MS);
  server.on('close', () => clearInterval(heartbeatTimer));

  return new Promise(resolve => {
    server.listen(port, '0.0.0.0', () => {
      const actualPort = server.address().port;
      console.log(`Darts Overlay Server running on port ${actualPort}`);
      resolve({
        server,
        port: actualPort,
        close: () =>
          new Promise(done => {
            saveRooms();
            wss.clients.forEach(ws => ws.terminate());
            server.close(() => done());
          }),
      });
    });
  });
}

process.on('uncaughtException', err => {
  console.error('Uncaught exception (server keeps running):', err);
});
process.on('unhandledRejection', err => {
  console.error('Unhandled rejection (server keeps running):', err);
});

// ===== SJÁLFVIRK ENDURRÆSING =====
// Á kubbi keyrir þjónninn undir verkáætlun sem venjulegur notandi má ekki stöðva.
// Í staðinn hættir þjónninn sjálfur (og umsjónarlykkjan ræsir hann aftur) þegar:
// - skráin restart.flag birtist í gagnamöppunni, eða
// - kóði þjónsins breytist (server/*.js, shared/*.js), í production.

const CODE_DIRS = [__dirname, path.join(__dirname, '..', 'shared')];

function codeStamp() {
  let stamp = 0;
  for (const dir of CODE_DIRS) {
    let files = [];
    try {
      files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
    } catch (e) {
      continue;
    }
    for (const f of files) {
      try {
        stamp = Math.max(stamp, fs.statSync(path.join(dir, f)).mtimeMs);
      } catch (e) {
        // ignore
      }
    }
  }
  return stamp;
}

function startRestartWatch({ flagFile, watchCode, intervalMs = 3000 }) {
  const initialStamp = watchCode ? codeStamp() : 0;
  const timer = setInterval(() => {
    let reason = null;
    if (flagFile && fs.existsSync(flagFile)) {
      try {
        fs.unlinkSync(flagFile);
      } catch (e) {
        // ignore
      }
      reason = `restart flag ${flagFile}`;
    } else if (watchCode && codeStamp() !== initialStamp) {
      reason = 'server code changed';
    }
    if (reason) {
      console.log(`Restarting (${reason}); state saved`);
      saveRooms();
      process.exit(0);
    }
  }, intervalMs);
  timer.unref();
  return timer;
}

function shutdown(signal) {
  console.log(`${signal} received, saving state and exiting`);
  saveRooms();
  process.exit(0);
}

if (require.main === module) {
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  start().then(() => {
    startRestartWatch({
      flagFile: dataFile ? path.join(path.dirname(dataFile), 'restart.flag') : null,
      watchCode: process.env.NODE_ENV === 'production',
    });
  });
}

module.exports = { start, rooms, heartbeat, getOrCreateRoom, saveRooms, loadRooms };
