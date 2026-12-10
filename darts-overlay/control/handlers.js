/**
 * Event Handlers
 * Handles user input (buttons, keyboard) and WebSocket messages
 * Connects state changes to UI updates
 * Pure functions where possible - return what needs to change
 */

// ===== VALIDATION HELPERS =====

/**
 * Check if a dart combination is valid in darts
 * @param {number} value - The number (1-20, 25, 50, or 0 for miss)
 * @param {number} multiplier - 1 (single), 2 (double), or 3 (triple)
 * @returns {boolean} - True if valid, false if invalid
 */
function isValidDartCombination(value, multiplier) {
  // 0 (miss) is always valid with any multiplier
  if (value === 0) {
    return true;
  }

  // Singles (1-20, 25) are always valid
  if (multiplier === 1) {
    return (value >= 1 && value <= 20) || value === 25 || value === 50;
  }

  // Doubles: only D1-D20 are valid (values 1-20 with multiplier 2)
  // Bull's eye (50) is technically a double of 25, but it's entered as 50 with multiplier 1
  if (multiplier === 2) {
    return value >= 1 && value <= 20;
  }

  // Triples: only T1-T20 are valid (values 1-20 with multiplier 3)
  if (multiplier === 3) {
    return value >= 1 && value <= 20;
  }

  return false;
}

/**
 * Get error message for invalid dart combination
 * @param {number} value - The number
 * @param {number} multiplier - The multiplier
 * @returns {string} - Error message in Icelandic
 */
function getInvalidCombinationMessage(value, multiplier) {
  if (multiplier === 2) {
    if (value === 25) {
      return "Það er ekki til tvöfaldur 25! Notaðu 50 fyrir bull's eye.";
    }
    if (value === 50) {
      return "Það er ekki til tvöfaldur 50! 50 er bull's eye.";
    }
    if (value === 0) {
      return 'Það er ekki til tvöfaldur 0!';
    }
    return `Það er ekki til tvöfaldur ${value}! Aðeins 1-20 eru í boði.`;
  }

  if (multiplier === 3) {
    if (value === 25) {
      return 'Það er ekki til þrefaldur 25!';
    }
    if (value === 50) {
      return 'Það er ekki til þrefaldur 50!';
    }
    if (value === 0) {
      return 'Það er ekki til þrefaldur 0!';
    }
    return `Það er ekki til þrefaldur ${value}! Aðeins 1-20 eru í boði.`;
  }

  return 'Ólögleg samsetning!';
}

// ===== LEIKIR =====

function getGameMode() {
  return (gameState && gameState.gameMode) || 'x01';
}

function isX01Mode() {
  return getGameMode() === 'x01';
}

// Reglur annarra leikja (shared/games.js), eða null í X01
function getModeGame() {
  if (isX01Mode() || typeof PilaGames === 'undefined' || !gameState.modeState) {
    return null;
  }
  return PilaGames.getGame(getGameMode());
}

// ===== ÚTGANGSREGLUR =====

function getOutMode() {
  return (gameState && gameState.outMode) || 'double';
}

/**
 * Má enda legg á þessari pílu miðað við útgangsreglu leiksins?
 * Á talnaborðinu er Bull slegið inn sem 50 (einfalt), ytri miðja sem 25.
 */
function isValidFinishDart(value, multiplier) {
  const mode = getOutMode();
  if (mode === 'single') {
    return true;
  }
  if (value === 50 || multiplier === 2) {
    return true; // Bull eða tvöfaldur
  }
  return mode === 'master' && multiplier === 3;
}

function invalidFinishMessage() {
  return getOutMode() === 'master'
    ? 'Þú verður að enda á tvöföldum, þreföldum eða Bull (50)!'
    : 'Þú verður að enda á tvöföldum eða Bull (50)!';
}

// Sprenging (bust): undir 0, eða staða sem ekki er hægt að klára (1 nema í einföldum útgangi)
function isBustScore(newScore) {
  if (newScore < 0) {
    return true;
  }
  return newScore === 1 && getOutMode() !== 'single';
}

// Event handler functions

/**
 * Handle number input (1-20, 25, 50)
 */
function handleNumberInput(value) {
  if (blockIfAwaitingServer()) {
    return false;
  }

  // Get current multiplier to validate the combination
  const multiplier = getCurrentMultiplier();

  // Validate legal dart combinations
  if (!isValidDartCombination(value, multiplier)) {
    const msg = getInvalidCombinationMessage(value, multiplier);
    showToast(msg);
    setCurrentMultiplier(1); // Reset multiplier
    return false;
  }

  if (gameState && gameState.bullUpPhase) {
    if (getCurrentDartCount() >= 1) {
      return false;
    }

    addDartToRound(value, multiplier);
    submitRound();
    setCurrentMultiplier(1);
    return true;
  }

  // Can't throw if 3 darts already thrown
  if (getCurrentDartCount() >= 3) {
    console.log('Umferð búin, bíddu eftir næstu umferð...');
    return false;
  }

  // Add dart to state
  addDartToRound(value, multiplier);

  // Aðrir leikir en X01: engin sprenging eða útgangur, en umferð getur klárast snemma
  // (t.d. Bull hitt í Around the Clock)
  const modeGame = getModeGame();
  if (modeGame || !isX01Mode()) {
    if (
      modeGame &&
      modeGame.finishesEarly(gameState.modeState, getActivePlayerIndex(), currentDarts)
    ) {
      submitRound();
    }
    setCurrentMultiplier(1);
    return true;
  }

  // Update Gummi Lilli advice after each dart
  if (typeof updateGummiLilliAdvice === 'function') {
    updateGummiLilliAdvice();
  }

  // Check if we won the leg (exactly 0 with valid finish)
  const activePlayer = getActivePlayer();
  const totalScore = getCurrentRoundScore();
  const newScore = activePlayer.score - totalScore;

  // Auto-submit if leg won
  if (newScore === 0) {
    if (!isValidFinishDart(value, multiplier)) {
      // Ógildur útgangur = sprenging
      const reasonMessage = invalidFinishMessage();
      addScoreToHistory(getActivePlayerIndex(), 0);
      sendBustToServer(getActivePlayerIndex(), getCurrentDartCount());
      showBustModal(activePlayer.score, totalScore, reasonMessage);
      resetCurrentRound();
      return false;
    }

    // Valid checkout - submit
    submitRound();
    return true;
  }

  // Reset multiplier for next dart
  setCurrentMultiplier(1);

  return true;
}

/**
 * Handle miss (0 points)
 */
function handleMiss() {
  if (blockIfAwaitingServer()) {
    return false;
  }

  if (gameState && gameState.bullUpPhase) {
    if (getCurrentDartCount() >= 1) {
      return false;
    }

    addDartToRound(0, 1);
    submitRound();
    setCurrentMultiplier(1);
    return true;
  }

  if (getCurrentDartCount() >= 3) {
    console.log('Umferð búin, bíddu á nýrri umferð...');
    return false;
  }

  addDartToRound(0, 1);

  // Auto-submit after 3 darts
  if (getCurrentDartCount() === 3) {
    submitRound();
  }

  setCurrentMultiplier(1);
  return true;
}

/**
 * Set dart multiplier (toggle if same)
 */
function handleSetMultiplier(mult) {
  const newMult = toggleMultiplier(mult);
  return newMult;
}

/**
 * Undo last dart
 */
function handleUndoDart() {
  // If no darts, show modal to undo full round
  if (getCurrentDartCount() === 0) {
    showUndoRoundModal();
    return false;
  }

  removeLastDart();
  setCurrentMultiplier(1);
  return true;
}

/**
 * Undo entire round
 */
function handleUndoRound() {
  if (blockIfAwaitingServer()) {
    return false;
  }

  const activePlayer = getActivePlayerIndex();
  const playerCount = gameState && gameState.players ? gameState.players.length : 2;
  const lastPlayer = playerCount > 0 ? (activePlayer - 1 + playerCount) % playerCount : 0;

  // Remove from history
  removeLastScoreFromHistory(lastPlayer);

  // Send to server
  sendUndoToServer();

  return true;
}

/**
 * Submit current round
 */
function submitRound() {
  if (blockIfAwaitingServer()) {
    return false;
  }

  const activePlayerIndex = getActivePlayerIndex();
  const activePlayer = getActivePlayer();
  const totalScore = getCurrentRoundScore();

  // Must have at least 1 dart
  if (getCurrentDartCount() === 0) {
    return false;
  }

  if (gameState && gameState.bullUpPhase) {
    const bullUpPlayerIndex = getNextBullUpPlayerIndex();
    sendBullUpThrowToServer(bullUpPlayerIndex, totalScore);
    resetCurrentRound();
    return true;
  }

  // Aðrir leikir: senda pílurnar sjálfar, þjónninn beitir reglum leiksins
  if (!isX01Mode()) {
    addScoreToHistory(activePlayerIndex, totalScore);
    sendRoundToServer(
      activePlayerIndex,
      currentDarts.map(d => ({ value: d.value, multiplier: d.multiplier }))
    );
    resetCurrentRound();
    return true;
  }

  // Check for bust
  const newScore = activePlayer.score - totalScore;
  if (isBustScore(newScore)) {
    addScoreToHistory(activePlayerIndex, 0);
    sendBustToServer(activePlayerIndex, getCurrentDartCount());
    showBustModal(activePlayer.score, totalScore);
    resetCurrentRound();
    return false;
  }

  // Check for valid checkout (if score = 0)
  if (newScore === 0) {
    const lastDart = currentDarts[currentDarts.length - 1];

    if (!isValidFinishDart(lastDart.value, lastDart.multiplier)) {
      addScoreToHistory(activePlayerIndex, 0);
      sendBustToServer(activePlayerIndex, getCurrentDartCount());
      showBustModal(activePlayer.score, totalScore, invalidFinishMessage());
      resetCurrentRound();
      return false;
    }
  }

  // Add to history
  addScoreToHistory(activePlayerIndex, totalScore);

  // Send to server
  sendScoreToServer(activePlayerIndex, totalScore, getCurrentDartCount());

  // Hreinsa umferðina strax. Áður var beðið eftir að virkur leikmaður breyttist,
  // sem gerðist aldrei með einum leikmanni (eða ef svar týndist) og stjórnborðið fraus.
  resetCurrentRound();

  return true;
}

/**
 * Handle reset game
 */
function handleResetGame() {
  if (confirm('Endurstilla allan leik?')) {
    resetCurrentRound();
    resetRoundHistory();
    sendResetGameToServer(gameState.players.length);
    return true;
  }
  return false;
}

/**
 * Handle new game
 */
function handleStartNewGame(
  playerNames,
  gameType,
  firstTo,
  gummiLilliEnabled = false,
  outMode = 'double',
  gameOptions = {}
) {
  // Handle both old (p1Name, p2Name) and new (array) calling conventions
  let namesArray;
  if (Array.isArray(playerNames)) {
    namesArray = playerNames;
  } else {
    // Legacy: two string arguments
    namesArray = [playerNames, gameType];
    gameType = firstTo;
    firstTo = arguments[3];
    gummiLilliEnabled = arguments[4] || false;
  }

  // Validation
  if (!namesArray || namesArray.length === 0) {
    showToast('Þú verður að slá inn nöfn leikmanna!');
    return false;
  }

  if (namesArray.some(name => !name || !name.trim())) {
    showToast('Þú verður að slá inn nöfn allra leikmanna!');
    return false;
  }

  const gameMode =
    typeof PilaGames !== 'undefined' && PilaGames.getGame(gameType) ? gameType : 'x01';

  const modeRules = gameMode === 'x01' ? null : PilaGames.getGame(gameMode);
  if (modeRules && modeRules.minPlayers && namesArray.length < modeRules.minPlayers) {
    showToast(`${modeRules.name} þarf að minnsta kosti ${modeRules.minPlayers} leikmenn!`);
    return false;
  }

  if (gameMode === 'x01' && (firstTo < 1 || firstTo > 20)) {
    showToast('Leggir til að vinna verða að vera á milli 1 og 20!');
    return false;
  }

  // Sama herbergi áfram: OBS-yfirlagið og önnur tæki fylgja nýja leiknum án nýrrar slóðar.
  // Þjónninn núllstillir stöðuna í herberginu (resetGame hér að neðan).

  // Set Gummi Lilli enabled state
  saveGummiLilliSetting(gummiLilliEnabled);

  // Send updates to server
  sendResetGameToServer(namesArray.length);
  sendGameModeToServer(gameMode, gameMode === 'x01' ? {} : gameOptions);
  namesArray.forEach((name, index) => {
    sendPlayerNameToServer(index, name);
  });
  if (gameMode === 'x01') {
    sendGameTypeToServer(parseInt(gameType));
    sendFirstToToServer(firstTo);
    sendOutModeToServer(outMode);
  }
  // Player order is handled in the UI list

  // Reset local state
  resetCurrentRound();
  resetRoundHistory();

  return true;
}

/**
 * Handle player name change
 */
function handleUpdatePlayerName(playerIndex, newName) {
  sendPlayerNameToServer(playerIndex, newName);
  return true;
}

/**
 * Handle first-to change
 */
function handleUpdateFirstTo(newValue) {
  // Can't change during game
  if (gameState.players && gameState.players.some(player => player.legs > 0)) {
    showToast('Ekki er hægt að breyta þessu á meðan leikur er í gangi!');
    return false;
  }

  sendFirstToToServer(newValue);
  return true;
}

// ===== SERVER COMMUNICATION =====
// Allt fer í gegnum sendToServer (connection.js): biðröð, staðfesting og endursending.

function queueForServer(payload) {
  if (typeof sendToServer === 'function') {
    sendToServer(payload);
    return true;
  }
  // Fallback (t.d. í prófum): senda beint ef tenging er opin
  const ws = getWebSocket();
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    return false;
  }
  ws.send(JSON.stringify({ ...payload, roomId: currentRoomId }));
  return true;
}

/**
 * Er beðið eftir að þjónninn staðfesti fyrri aðgerð? Þá er nýr innsláttur læstur
 * svo hann byggi ekki á úreltri stöðu.
 */
function isAwaitingServer() {
  return typeof hasPendingMessages === 'function' && hasPendingMessages();
}

function blockIfAwaitingServer() {
  if (isAwaitingServer()) {
    showToast('Bíð eftir þjóni… kastið birtist um leið og það er staðfest');
    return true;
  }
  return false;
}

function sendScoreToServer(playerIndex, value, darts) {
  return queueForServer({ type: 'score', playerIndex, value, darts });
}

function sendBustToServer(playerIndex, darts) {
  return queueForServer({ type: 'bust', playerIndex, darts });
}

function sendUndoToServer() {
  return queueForServer({ type: 'undo' });
}

function sendPlayerNameToServer(playerIndex, name) {
  return queueForServer({ type: 'updateName', playerIndex, name });
}

function sendFirstToToServer(value) {
  return queueForServer({ type: 'updateFirstTo', value });
}

function sendGameTypeToServer(gameType) {
  return queueForServer({ type: 'updateGameType', gameType });
}

function sendResetGameToServer(playerCount = 2) {
  return queueForServer({ type: 'resetGame', playerCount: Number(playerCount) });
}

function sendGameModeToServer(gameMode, gameOptions = {}) {
  return queueForServer({ type: 'updateGameMode', gameMode, gameOptions });
}

function sendRoundToServer(playerIndex, darts) {
  return queueForServer({ type: 'round', playerIndex, darts });
}

function sendOutModeToServer(outMode) {
  return queueForServer({ type: 'updateOutMode', outMode });
}

function sendStartBullUpToServer() {
  return queueForServer({ type: 'startBullUp' });
}

function sendBullUpThrowToServer(playerIndex, score) {
  return queueForServer({ type: 'bullUpThrow', playerIndex, score });
}

// ===== WEBSOCKET MESSAGE HANDLER =====

/**
 * Handle state update from server
 * Called when server broadcasts game state changes
 */
function handleStateUpdate(message) {
  if (!message || !message.data) {
    return;
  }

  const previousActivePlayer = gameState.players
    ? gameState.players.findIndex(player => player.isActive)
    : null;
  const previousBullUpPhase = gameState.bullUpPhase;
  const previousGameOver = !!gameState.gameOver;

  // Update local game state from server payload
  updateGameState(message.data);

  const currentActivePlayer = gameState.players.findIndex(player => player.isActive);

  // If player changed, clear local darts
  if (previousActivePlayer !== null && previousActivePlayer !== currentActivePlayer) {
    if (currentDarts.length > 0) {
      resetCurrentRound();
    }
  }

  // Refresh UI
  updateUI();
  updatePlayerStatusDisplay();

  if (gameState.bullUpPhase && !previousBullUpPhase) {
    showToast('Bull-up: hver leikmaður kastar einni pílu');
    resetCurrentRound();
  }

  // Aðrir leikir: sigur eða jafntefli (engir leggir)
  if (!isX01Mode() && message.data.gameOver && !previousGameOver) {
    if (message.data.gameWin && typeof message.data.gameWinner === 'number') {
      const winnerName = gameState.players[message.data.gameWinner].name;
      const ms = message.data.modeState || {};
      const winText =
        ms.shanghaiBy === message.data.gameWinner
          ? `${winnerName} vann með Shanghai! (einfaldur, tvöfaldur og þrefaldur í sömu umferð)`
          : null;
      setTimeout(() => {
        triggerWinAnimation();
        setTimeout(() => showGameWinOptions(winnerName, winText), 3000);
      }, 100);
    } else if (message.data.isDraw) {
      const names = (message.data.winners || []).map(i => gameState.players[i].name);
      showGameWinOptions(null, `Jafntefli: ${names.join(' og ')}!`);
    }
    return;
  }

  // Handle leg/game win flags from server state
  if (message.data.legWin && message.data.legWinner !== undefined) {
    const legWinnerIndex = message.data.legWinner;
    const isGameWin = message.data.gameWin || false;

    setTimeout(() => {
      if (isGameWin) {
        triggerWinAnimation();
        // Delay modal until animation finishes
        setTimeout(() => {
          showGameWinOptions(gameState.players[legWinnerIndex].name);
        }, 3000);
      } else {
        triggerLegWinAnimation(legWinnerIndex, true);
      }
    }, 100);
  }
}

// ===== EXPORTS (for testing and modular use) =====
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // Input handlers
    handleNumberInput,
    handleMiss,
    handleSetMultiplier,
    handleUndoDart,
    handleUndoRound,

    // Game logic handlers
    submitRound,
    handleResetGame,
    handleStartNewGame,
    handleUpdatePlayerName,
    handleUpdateFirstTo,

    // Server communication
    isAwaitingServer,
    sendScoreToServer,
    sendBustToServer,
    sendUndoToServer,
    sendPlayerNameToServer,
    sendFirstToToServer,
    sendGameTypeToServer,
    sendOutModeToServer,
    sendGameModeToServer,
    sendRoundToServer,
    getGameMode,
    isValidFinishDart,
    isBustScore,
    sendResetGameToServer,
    sendStartBullUpToServer,
    sendBullUpThrowToServer,

    // Message handling
    handleStateUpdate,

    // Validation
    isValidDartCombination,
    getInvalidCombinationMessage,
  };
}
