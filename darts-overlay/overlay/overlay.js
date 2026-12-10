// Detect WebSocket URL based on environment
function getWebSocketURL() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host || 'localhost:8080';
  // If loaded from file://, use localhost
  if (window.location.protocol === 'file:') {
    return 'ws://localhost:8080';
  }
  return `${protocol}//${host}`;
}

// Get room ID from URL parameter
function getRoomIdFromURL() {
  const params = new URLSearchParams(window.location.search);
  return params.get('room') || params.get('roomId') || 'default';
}

const WS_URL = getWebSocketURL();
const currentRoomId = getRoomIdFromURL();

let gameState = {
  players: [
    { name: 'Player 1', score: 501, legs: 0, isActive: true, dartsThrown: 0, average: 0 },
    { name: 'Player 2', score: 501, legs: 0, isActive: false, dartsThrown: 0, average: 0 },
  ],
  firstTo: 5,
  gameOver: false,
  winner: null,
};

let ws;
let lastScores = [];
let lastDartsThrown = [];
let lastRenderedPlayerCount = 0;
let legWinTimer = null;
let pendingLegUpdate = null; // { index, prevLegs, newLegs }
let bustTimer = null;
let pendingState = null;
let updateTimer = null;
let reconnectDelay = 1000;
let reconnectTimer = null;
const MAX_RECONNECT_DELAY = 10000;
const HEARTBEAT_MS = 20000;
const PONG_TIMEOUT_MS = 8000;
let heartbeatTimer = null;
let pongTimer = null;
const elementCache = {};

function getEl(id) {
  if (elementCache[id]) return elementCache[id];
  const el = document.getElementById(id);
  if (el) elementCache[id] = el;
  return el;
}

function setTextIfChanged(el, value) {
  if (!el) return;
  const next = String(value);
  if (el.textContent !== next) {
    el.textContent = next;
  }
}

// Reglur annarra leikja en X01 (shared/games.js), eða null í X01
function getModeGame() {
  const mode = (gameState && gameState.gameMode) || 'x01';
  if (mode === 'x01' || typeof PilaGames === 'undefined' || !gameState.modeState) {
    return null;
  }
  return PilaGames.getGame(mode);
}

function formatModeAvg(mode, value) {
  if (typeof value === 'string') {
    return value; // t.d. skotmark í Shanghai
  }
  return mode === 'atc' ? `${value}%` : Number(value || 0).toFixed(1);
}

function clearPlayerElementCache(playerCount) {
  for (let i = 1; i <= playerCount; i++) {
    delete elementCache[`player${i}-section`];
    delete elementCache[`p${i}-active`];
    delete elementCache[`p${i}-name`];
    delete elementCache[`p${i}-avg`];
    delete elementCache[`p${i}-legs`];
    delete elementCache[`p${i}-score`];
    delete elementCache[`p${i}-darts`];
  }
}

function renderPlayerRows() {
  const container = document.getElementById('player-rows');
  if (!container || !gameState || !gameState.players) return;

  const playerCount = gameState.players.length;
  if (container.children.length === playerCount && lastRenderedPlayerCount === playerCount) {
    return;
  }

  clearPlayerElementCache(Math.max(playerCount, lastRenderedPlayerCount));
  container.innerHTML = '';

  gameState.players.forEach((player, index) => {
    const row = document.createElement('div');
    row.className = `player-row player-${index + 1}`;
    row.id = `player${index + 1}-section`;
    row.innerHTML = `
            <div class="col col-name"><span class="active-indicator" id="p${index + 1}-active">🎯</span><span class="player-name" id="p${index + 1}-name"></span></div>
            <div class="col col-avg"><span id="p${index + 1}-avg">0.0</span></div>
            <div class="col col-legs"><span id="p${index + 1}-legs">0</span></div>
            <div class="col col-score"><span id="p${index + 1}-score">${player.score}</span> <span class="darts-count" id="p${index + 1}-darts">(0)</span></div>
        `;
    // Nafn sett sem texti: nöfn koma frá notendum og mega ekki vera HTML
    row.querySelector('.player-name').textContent = player.name;
    container.appendChild(row);
  });

  lastRenderedPlayerCount = playerCount;
  lastScores = new Array(playerCount).fill(undefined);
  lastDartsThrown = new Array(playerCount).fill(0);
}

function setConnectionStatus(status) {
  const statusEl = getEl('overlay-status');
  if (!statusEl) return;

  statusEl.className = `overlay-status ${status}`;
  if (status === 'connected') {
    statusEl.textContent = ''; // Hide status when connected
  } else if (status === 'reconnecting') {
    statusEl.textContent = 'Endurtengir...';
  } else if (status === 'error') {
    statusEl.textContent = 'Villa í tengingu';
  } else {
    statusEl.textContent = 'Tengist...';
  }
}

function scheduleStateUpdate(newState) {
  pendingState = newState;
  if (updateTimer) return;
  updateTimer = setTimeout(() => {
    const state = pendingState;
    pendingState = null;
    updateTimer = null;
    if (state) {
      updateGameState(state);
    }
  }, 50);
}

/**
 * Initialize WebSocket connection and set up event listeners
 */
function stopHeartbeat() {
  clearInterval(heartbeatTimer);
  clearTimeout(pongTimer);
  heartbeatTimer = null;
  pongTimer = null;
}

// Senda ping reglulega: heldur tengingunni lifandi gegnum Cloudflare og greinir dauða tengingu
function startHeartbeat(socket) {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (socket !== ws || socket.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      socket.send(JSON.stringify({ type: 'ping', t: Date.now() }));
    } catch (e) {
      reconnectNow();
      return;
    }
    if (!pongTimer) {
      pongTimer = setTimeout(() => {
        pongTimer = null;
        console.warn('No pong from server, reconnecting');
        reconnectNow();
      }, PONG_TIMEOUT_MS);
    }
  }, HEARTBEAT_MS);
}

function scheduleReconnect() {
  if (reconnectTimer) {
    return;
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    initWebSocket();
  }, reconnectDelay);
  reconnectDelay = Math.min(reconnectDelay * 1.5, MAX_RECONNECT_DELAY);
}

// Henda dauðri tengingu og tengjast strax aftur
function reconnectNow() {
  const old = ws;
  ws = null;
  stopHeartbeat();
  if (old) {
    old.onopen = old.onmessage = old.onerror = old.onclose = null;
    try {
      old.close();
    } catch (e) {
      // ignore
    }
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  setConnectionStatus('reconnecting');
  initWebSocket();
}

/**
 * Initialize WebSocket connection and set up event listeners
 */
function initWebSocket() {
  setConnectionStatus('connecting');
  let socket;
  try {
    socket = new WebSocket(WS_URL);
  } catch (e) {
    console.error('Failed to create WebSocket:', e);
    setConnectionStatus('reconnecting');
    scheduleReconnect();
    return;
  }
  ws = socket;

  socket.onopen = () => {
    if (socket !== ws) return;
    console.log('Connected to game server, joining room:', currentRoomId);
    setConnectionStatus('connected');
    reconnectDelay = 1000;
    socket.send(
      JSON.stringify({
        type: 'join',
        roomId: currentRoomId,
      })
    );
    startHeartbeat(socket);
  };

  socket.onmessage = event => {
    if (socket !== ws) return;
    clearTimeout(pongTimer);
    pongTimer = null;
    try {
      const message = JSON.parse(event.data);
      if (message.type === 'stateUpdate' && message.data) {
        scheduleStateUpdate(message.data);
      }
    } catch (err) {
      console.warn('Invalid message from server:', err);
    }
  };

  socket.onerror = error => {
    console.error('WebSocket error:', error);
    setConnectionStatus('error');
  };

  socket.onclose = () => {
    if (socket !== ws) return;
    console.log('Disconnected from server, retrying...');
    stopHeartbeat();
    setConnectionStatus('reconnecting');
    scheduleReconnect();
  };
}

/**
 * Update game state and UI
 */
function updateGameState(newState) {
  const prevState = gameState;
  gameState = newState;

  // Handle leg-win animation before updating legs text
  const isLegWin = !!newState.legWin && typeof newState.legWinner === 'number';
  if (isLegWin) {
    const winnerIndex = newState.legWinner;
    const prevLegs =
      prevState && prevState.players && prevState.players[winnerIndex]
        ? prevState.players[winnerIndex].legs
        : 0;
    const newLegs = newState.players[winnerIndex].legs;
    pendingLegUpdate = { index: winnerIndex, prevLegs, newLegs };
    triggerLegTrophyAnimation(winnerIndex, prevLegs, newLegs);
  } else {
    pendingLegUpdate = null;
  }

  renderPlayerRows();

  // Update player names, scores, averages, and legs
  const modeGame = getModeGame();
  updateColumnLabels(modeGame);

  gameState.players.forEach((player, index) => {
    setTextIfChanged(getEl(`p${index + 1}-name`), player.name);
    updateScoreDisplay(index);

    const avgEl = getEl(`p${index + 1}-avg`);
    if (avgEl && avgEl.dataset.key && !(modeGame && modeGame.cellLabels)) {
      // Úr Cricket í annan leik: hreinsa merkjareitina
      delete avgEl.dataset.key;
      avgEl.classList.remove('mark-row');
      avgEl.textContent = '';
    }

    if (modeGame) {
      const view = modeGame.display(gameState.modeState, index);
      if (view.cells) {
        renderMarkCells(getEl(`p${index + 1}-avg`), view.cells);
        setTextIfChanged(getEl(`p${index + 1}-legs`), view.progress);
        return;
      }
      setTextIfChanged(getEl(`p${index + 1}-avg`), formatModeAvg(modeGame.id, view.avg));
      setTextIfChanged(getEl(`p${index + 1}-legs`), view.progress);
      return;
    }
    setTextIfChanged(getEl(`p${index + 1}-avg`), (player.average || 0).toFixed(1));

    const legsEl = getEl(`p${index + 1}-legs`);
    if (pendingLegUpdate && pendingLegUpdate.index === index) {
      setTextIfChanged(legsEl, pendingLegUpdate.prevLegs);
    } else {
      setTextIfChanged(legsEl, player.legs);
    }
  });

  // Update active/trophy indicator
  updateActiveOrWinnerIndicator(newState);

  // Útgangsleið leikmannsins sem á að kasta
  updateCheckoutDisplay();

  // Update heading to show game mode
  updateGameHeading();
}

/**
 * Update score display with flash animation if score changed
 */
// Cricket: ein reitur á hverja tölu (15-20, Bull) með merkjum
function renderMarkCells(el, cells) {
  if (!el) return;
  const key = cells.map(c => `${c.text}${c.closed ? 1 : 0}${c.dead ? 1 : 0}`).join('');
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.textContent = '';
  el.classList.add('mark-row');
  cells.forEach(c => {
    const span = document.createElement('span');
    span.className = `mark-cell${c.closed ? ' closed' : ''}${c.dead ? ' dead' : ''}`;
    span.textContent = c.text;
    el.appendChild(span);
  });
}

// Dálkaheiti eftir leik (X01: AVG / LEGGIR / SKOR)
function updateColumnLabels(modeGame) {
  const labels = modeGame ? modeGame.columns : { avg: 'AVG', progress: 'LEGGIR', main: 'SKOR (P)' };
  const scoreboard = document.querySelector('.scoreboard');
  const isMarkGame = !!(modeGame && modeGame.cellLabels);
  if (scoreboard) {
    scoreboard.classList.toggle('mode-marks', isMarkGame);
  }
  const avgLabel = getEl('col-avg-label');
  if (isMarkGame) {
    // Haus: ein reitur á hverja tölu
    renderMarkCells(
      avgLabel,
      modeGame.cellLabels.map(text => ({ text, closed: false, dead: false }))
    );
  } else if (avgLabel && avgLabel.dataset.key) {
    delete avgLabel.dataset.key;
    avgLabel.classList.remove('mark-row');
    avgLabel.textContent = labels.avg;
  } else {
    setTextIfChanged(avgLabel, labels.avg);
  }
  setTextIfChanged(getEl('col-legs-label'), labels.progress);
  setTextIfChanged(getEl('col-score-label'), labels.main);
}

function updateScoreDisplay(playerIndex) {
  const scoreElement = getEl(`p${playerIndex + 1}-score`);
  const dartsElement = getEl(`p${playerIndex + 1}-darts`);
  const modeGame = getModeGame();
  const newScore = modeGame
    ? modeGame.display(gameState.modeState, playerIndex).main
    : gameState.players[playerIndex].score;
  const oldScore = lastScores[playerIndex];
  const newDarts = gameState.players[playerIndex].dartsThrown || 0;
  const oldDarts = lastDartsThrown[playerIndex];

  if (scoreElement) setTextIfChanged(scoreElement, newScore);
  if (dartsElement) setTextIfChanged(dartsElement, `(${newDarts})`);

  // Detect bust: score didn't change but darts were thrown (darts increased)
  // (aðeins í X01: í öðrum leikjum er óbreytt staða ekki sprenging)
  const isBust =
    !modeGame && oldScore === newScore && oldScore !== 501 && newDarts > oldDarts && newDarts > 0;
  if (isBust) {
    console.log(
      `Bust detected for player ${playerIndex + 1}: score=${newScore}, darts ${oldDarts}->${newDarts}`
    );
    triggerBustAnimation(playerIndex);
  }

  if (oldScore !== newScore && oldScore !== 501 && oldScore !== undefined) {
    scoreElement.classList.remove('update-flash');
    void scoreElement.offsetWidth;
    scoreElement.classList.add('update-flash');
  }

  lastScores[playerIndex] = newScore;
  lastDartsThrown[playerIndex] = newDarts;
}

/**
 * Update active player indicator
 */
function updateActiveOrWinnerIndicator(state) {
  if (!state || !state.players) return;

  const rows = state.players.map((_, index) =>
    document.getElementById(`player${index + 1}-section`)
  );
  const icons = state.players.map((_, index) => document.getElementById(`p${index + 1}-active`));

  if (state.gameOver && typeof state.winner === 'number') {
    const winnerIndex = state.winner;
    rows.forEach((row, index) => {
      if (!row) return;
      if (index === winnerIndex) {
        row.classList.add('winner');
        row.classList.remove('active');
      } else {
        row.classList.remove('winner');
        row.classList.remove('active');
      }
    });
    icons.forEach((icon, index) => {
      if (!icon) return;
      icon.textContent = index === winnerIndex ? '🏆' : '';
    });
  } else {
    rows.forEach((row, index) => {
      if (!row) return;
      if (state.players[index].isActive) {
        row.classList.add('active');
      } else {
        row.classList.remove('active');
      }
      row.classList.remove('winner');
    });
    icons.forEach((icon, index) => {
      if (!icon) return;
      icon.textContent = state.players[index].isActive ? '🎯' : '';
    });
  }
}

/**
 * Trophy animation at the legs column for leg wins
 */
function triggerLegTrophyAnimation(winnerIndex, prevLegs, newLegs) {
  try {
    const legsEl = document.getElementById(`p${winnerIndex + 1}-legs`);
    const container = document.querySelector('.overlay-container');
    if (!legsEl || !container) return;

    // Position overlay relative to legs element
    const rect = legsEl.getBoundingClientRect();
    const crect = container.getBoundingClientRect();
    const x = rect.left - crect.left + rect.width / 2;
    const y = rect.top - crect.top + rect.height / 2;

    // Create trophy pop element
    const pop = document.createElement('div');
    pop.className = 'trophy-pop';
    pop.innerHTML = `<span class="trophy">🏆</span><span class="trophy-count">${newLegs}</span>`;
    pop.style.left = `${x}px`;
    pop.style.top = `${y}px`;

    container.appendChild(pop);

    // Ensure starting transform
    void pop.offsetWidth;
    pop.classList.add('show');

    // Keep legs text at previous value until animation completes
    legsEl.textContent = prevLegs;

    // Clear any previous timer
    if (legWinTimer) {
      clearTimeout(legWinTimer);
      legWinTimer = null;
    }

    legWinTimer = setTimeout(() => {
      // Update legs to new value and remove pop
      legsEl.textContent = newLegs;
      pop.classList.remove('show');
      pop.classList.add('hide');
      setTimeout(() => {
        pop.remove();
      }, 250);
      pendingLegUpdate = null;
      legWinTimer = null;
    }, 900);
  } catch (err) {
    console.warn('Leg trophy animation failed:', err);
  }
}

/**
 * Trigger bust explosion animation
 */
function triggerBustAnimation(playerIndex) {
  try {
    const scoreElement = document.getElementById(`p${playerIndex + 1}-score`);
    if (!scoreElement) return;

    const rect = scoreElement.getBoundingClientRect();
    const containerRect = scoreElement.parentElement.getBoundingClientRect();

    const pop = document.createElement('div');
    pop.className = 'bust-pop';
    pop.textContent = '💥';

    // Position absolutely relative to viewport, then convert to parent-relative
    const relativeLeft = rect.left - containerRect.left + rect.width / 2;
    const relativeTop = rect.top - containerRect.top + rect.height / 2;

    pop.style.left = `${relativeLeft}px`;
    pop.style.top = `${relativeTop}px`;

    const container = scoreElement.parentElement;
    container.style.position = 'relative';
    container.appendChild(pop);

    // Hide score while burst is showing
    scoreElement.style.visibility = 'hidden';

    console.log(
      `Bust animation triggered for player ${playerIndex + 1} at (${relativeLeft}, ${relativeTop})`
    );

    // Ensure starting transform
    void pop.offsetWidth;
    pop.classList.add('show');

    // Clear any previous timer
    if (bustTimer) {
      clearTimeout(bustTimer);
      bustTimer = null;
    }

    // Keep burst visible for 2500ms (same as toast), then fade for 200ms
    bustTimer = setTimeout(() => {
      // Remove burst pop and show score again
      pop.classList.remove('show');
      pop.classList.add('hide');
      setTimeout(() => {
        pop.remove();
        scoreElement.style.visibility = 'visible';
      }, 200);
      bustTimer = null;
    }, 2500);
  } catch (err) {
    console.warn('Bust animation failed:', err);
  }
}

/**
 * Sýna útgangsleið leikmannsins sem á að kasta, þegar hægt er að klára í umferðinni.
 * Sama útgangsvél og Gummi Lilla og þjónninn nota (shared/checkout.js).
 */
function updateCheckoutDisplay() {
  const box = getEl('checkout');
  if (!box) return;

  const active = gameState.players.find(p => p.isActive);
  const route =
    active &&
    !gameState.gameOver &&
    !gameState.bullUpPhase &&
    !getModeGame() &&
    typeof PilaCheckout !== 'undefined'
      ? PilaCheckout.formatCheckout(active.score, 3, gameState.outMode)
      : '';

  if (!route) {
    box.classList.remove('visible');
    return;
  }

  const key = `${active.name}|${route}`;
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.textContent = '';
    const label = document.createElement('div');
    label.className = 'checkout-label';
    label.textContent = `${active.name} · útgangur`;
    const darts = document.createElement('div');
    darts.className = 'checkout-route';
    route.split(' ').forEach(dart => {
      const chip = document.createElement('span');
      chip.className = 'checkout-dart';
      chip.textContent = dart;
      darts.appendChild(chip);
    });
    box.append(label, darts);
  }
  box.classList.add('visible');
}

/**
 * Update game heading to show game type and first-to
 */
function updateGameHeading() {
  const headingEl = getEl('game-heading');
  if (!headingEl) return;

  const modeGame = getModeGame();
  if (modeGame) {
    setTextIfChanged(headingEl, modeGame.heading(gameState.modeState));
    return;
  }

  const startScore = gameState.startScore || 501;
  const firstTo = gameState.firstTo || 1;
  let headingText =
    firstTo === 1
      ? `${startScore} - 1 leggur til sigurs`
      : `${startScore} - ${firstTo} leggir til sigurs`;
  // Sýna útgangsreglu aðeins ef hún er ekki sú hefðbundna (tvöfaldur)
  const outMode = gameState.outMode || 'double';
  if (outMode === 'single') {
    headingText += ' · einfaldur út';
  } else if (outMode === 'master') {
    headingText += ' · master út';
  }
  setTextIfChanged(headingEl, headingText);
}

function applyObsMode() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('obs')) {
    document.body.classList.add('obs-mode');
  }
}

function setInitialWindowSize() {
  try {
    if (typeof window.resizeTo === 'function') {
      window.resizeTo(700, 500);
    }
  } catch (err) {
    console.warn('Could not resize window:', err);
  }
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
  // Display room ID
  const roomIdElement = getEl('overlay-room-id');
  if (roomIdElement) {
    setTextIfChanged(roomIdElement, currentRoomId);
  }

  applyObsMode();
  setInitialWindowSize();
  initWebSocket();
});
