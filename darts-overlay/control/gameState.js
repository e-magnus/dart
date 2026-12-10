/**
 * Game State Management
 * Manages local client-side game state, room IDs, WebSocket connection
 * Pure data management - no DOM manipulation here
 */

// Room and connection state
let currentRoomId = null;
let ws = null;

// Local game state
let gameState = {
  players: [
    { name: 'Leikmaður 1', score: 501, legs: 0, sets: 0, isActive: true },
    { name: 'Leikmaður 2', score: 501, legs: 0, sets: 0, isActive: false },
  ],
  firstTo: 3,
  startScore: 501,
  gameOver: false,
  winner: null,
  gummiLilliEnabled: false, // Gummi Lilli advice feature
};

// Current round state
let currentDarts = []; // Array of { value, multiplier }
let currentMultiplier = 1; // 1 (single), 2 (double), 3 (triple)
let roundHistory = {
  0: [], // Player 1 scores
  1: [], // Player 2 scores
};
let pendingUndoRound = false;

// ===== INITIALIZATION =====

/**
 * Generate random 6-character room ID
 */
function generateRoomId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Get WebSocket URL based on current browser location
 */
function getWebSocketURL() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host || 'localhost:8080';
  if (window.location.protocol === 'file:') {
    return 'ws://localhost:8080';
  }
  return `${protocol}//${host}`;
}

/**
 * Initialize room ID (called once on page load)
 */
function initRoomId() {
  if (!currentRoomId) {
    // Try to load from localStorage
    currentRoomId = localStorage.getItem('darts_roomId');
    if (!currentRoomId) {
      // Generate new if not in localStorage
      currentRoomId = generateRoomId();
    }
    // Save to localStorage
    localStorage.setItem('darts_roomId', currentRoomId);
  }
  return currentRoomId;
}

/**
 * Save room ID to localStorage
 */
function saveRoomIdToStorage(roomId) {
  localStorage.setItem('darts_roomId', roomId);
  currentRoomId = roomId;
}

/**
 * Clear room ID from localStorage (for new game)
 */
function clearRoomIdFromStorage() {
  localStorage.removeItem('darts_roomId');
}

/**
 * Save Gummi Lilli setting to localStorage
 */
function saveGummiLilliSetting(enabled) {
  localStorage.setItem('darts_gummiLilli', enabled ? 'true' : 'false');
  if (gameState) {
    gameState.gummiLilliEnabled = enabled;
  }
}

/**
 * Load Gummi Lilli setting from localStorage
 */
function loadGummiLilliSetting() {
  const saved = localStorage.getItem('darts_gummiLilli');
  return saved === 'true';
}

// ===== CURRENT ROUND STATE MANAGEMENT =====

/**
 * Add dart to current round
 */
function addDartToRound(value, multiplier = currentMultiplier) {
  if (currentDarts.length >= 3) {
    return false;
  }

  currentDarts.push({ value, multiplier });
  return true;
}

/**
 * Remove last dart from current round
 */
function removeLastDart() {
  if (currentDarts.length > 0) {
    currentDarts.pop();
    return true;
  }
  return false;
}

/**
 * Get current round dart count
 */
function getCurrentDartCount() {
  return currentDarts.length;
}

/**
 * Get current round total score
 */
function getCurrentRoundScore() {
  let total = 0;
  currentDarts.forEach(dart => {
    total += dart.value * dart.multiplier;
  });
  return total;
}

/**
 * Reset current round UI state
 */
function resetCurrentRound() {
  currentDarts = [];
  currentMultiplier = 1;
}

/**
 * Set current multiplier
 */
function setCurrentMultiplier(mult) {
  currentMultiplier = mult;
}

/**
 * Get current multiplier
 */
function getCurrentMultiplier() {
  return currentMultiplier;
}

/**
 * Toggle multiplier (if same, return to 1)
 */
function toggleMultiplier(mult) {
  if (currentMultiplier === mult) {
    currentMultiplier = 1;
  } else {
    currentMultiplier = mult;
  }
  return currentMultiplier;
}

// ===== GAME STATE MANAGEMENT =====

/**
 * Get active player index
 */
function getActivePlayerIndex() {
  const idx = gameState.players.findIndex(player => player.isActive);
  return idx >= 0 ? idx : 0;
}

/**
 * Get active player
 */
function getActivePlayer() {
  const idx = getActivePlayerIndex();
  return gameState.players[idx];
}

/**
 * Get next player index for bull-up (first player who hasn't thrown yet)
 */
function getNextBullUpPlayerIndex() {
  const playerCount = gameState && gameState.players ? gameState.players.length : 0;
  if (playerCount === 0) {
    return 0;
  }

  const taken = new Set((gameState.bullUpScores || []).map(entry => entry.playerIndex));
  for (let i = 0; i < playerCount; i++) {
    if (!taken.has(i)) {
      return i;
    }
  }
  return 0;
}

/**
 * Update game state from server
 */
function updateGameState(newState) {
  // Preserve client-side only settings
  const gummiLilliEnabled = gameState.gummiLilliEnabled;

  gameState = newState;

  // Restore client-side settings
  gameState.gummiLilliEnabled = gummiLilliEnabled;

  ensureRoundHistorySize();
}

/**
 * Add score to round history
 */
function addScoreToHistory(playerIndex, score) {
  if (roundHistory[playerIndex]) {
    roundHistory[playerIndex].push(score);
  }
}

/**
 * Remove last score from round history
 */
function removeLastScoreFromHistory(playerIndex) {
  if (roundHistory[playerIndex] && roundHistory[playerIndex].length > 0) {
    roundHistory[playerIndex].pop();
    return true;
  }
  return false;
}

/**
 * Get round history for player
 */
function getRoundHistory(playerIndex) {
  return roundHistory[playerIndex] || [];
}

/**
 * Reset round history
 */
function resetRoundHistory() {
  roundHistory = {};
  const playerCount = gameState && gameState.players ? gameState.players.length : 2;
  for (let i = 0; i < playerCount; i++) {
    roundHistory[i] = [];
  }
}

function ensureRoundHistorySize() {
  const playerCount = gameState && gameState.players ? gameState.players.length : 2;
  for (let i = 0; i < playerCount; i++) {
    if (!roundHistory[i]) {
      roundHistory[i] = [];
    }
  }
}

// ===== WEBSOCKET STATE =====

/**
 * Set WebSocket connection
 */
function setWebSocket(wsConnection) {
  ws = wsConnection;
}

/**
 * Get WebSocket connection
 */
function getWebSocket() {
  return ws;
}

/**
 * Check if connected
 */
function isConnected() {
  return ws && ws.readyState === WebSocket.OPEN;
}

// ===== UNDO STATE =====

/**
 * Set pending undo round flag
 */
function setPendingUndoRound(value) {
  pendingUndoRound = value;
}

/**
 * Get pending undo round flag
 */
function getPendingUndoRound() {
  return pendingUndoRound;
}

// ===== EXPORTS (for testing and modular use) =====
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // Initialization
    initRoomId,
    getWebSocketURL,
    generateRoomId,
    saveRoomIdToStorage,
    clearRoomIdFromStorage,
    saveGummiLilliSetting,
    loadGummiLilliSetting,

    // Current round
    addDartToRound,
    removeLastDart,
    getCurrentDartCount,
    getCurrentRoundScore,
    resetCurrentRound,
    setCurrentMultiplier,
    getCurrentMultiplier,
    toggleMultiplier,

    // Game state
    getActivePlayerIndex,
    getActivePlayer,
    getNextBullUpPlayerIndex,
    updateGameState,

    // History
    addScoreToHistory,
    removeLastScoreFromHistory,
    getRoundHistory,
    resetRoundHistory,

    // WebSocket
    setWebSocket,
    getWebSocket,
    isConnected,

    // Undo state
    setPendingUndoRound,
    getPendingUndoRound,

    // State objects (for access where needed)
    get currentRoomId() {
      return currentRoomId;
    },
    set currentRoomId(val) {
      currentRoomId = val;
    },
    get gameState() {
      return gameState;
    },
    get currentDarts() {
      return currentDarts;
    },
    get roundHistory() {
      return roundHistory;
    },
  };
}
