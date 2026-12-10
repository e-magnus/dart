/**
 * Control Panel Initialization
 * Sets up WebSocket connection and binds all event listeners
 * Brings together gameState, handlers, and ui modules
 */
function initWebSocket() {
  // Tenging, biðröð, staðfestingar og heartbeat eru í connection.js
  initConnection();
}

// ===== EVENT LISTENERS =====

/**
 * Attach all event listeners to DOM elements
 */
function attachEventListeners() {
  // Number pad buttons
  document.querySelectorAll('.num-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      const value = parseInt(e.target.dataset.value);
      handleNumberInput(value);
      updateUI();
    });
  });

  // Modifier buttons
  const doubleBtn = document.getElementById('double-btn');
  const tripleBtn = document.getElementById('triple-btn');

  if (doubleBtn) {
    doubleBtn.addEventListener('click', () => {
      handleSetMultiplier(2);
      updateUI();
    });
  }

  if (tripleBtn) {
    tripleBtn.addEventListener('click', () => {
      handleSetMultiplier(3);
      updateUI();
    });
  }

  // Pad undo button
  const undoPadBtn = document.getElementById('undo-pad-btn');
  if (undoPadBtn) {
    undoPadBtn.addEventListener('click', () => {
      handleUndoDart();
      updateUI();
    });
  }

  // Live overlay button
  const liveBtn = document.getElementById('live-indicator');
  if (liveBtn) {
    liveBtn.addEventListener('click', openOverlay);
  }

  // Control buttons
  const undoBtn = document.getElementById('undo-dart-btn');
  if (undoBtn) {
    undoBtn.addEventListener('click', () => {
      handleUndoDart();
      updateUI();
    });
  }

  const submitBtn = document.getElementById('submit-round-btn');
  if (submitBtn) {
    submitBtn.addEventListener('click', () => {
      // Disable buttons while submitting
      undoBtn.disabled = true;
      undoBtn.classList.remove('btn-undo-active');
      undoBtn.classList.add('btn-undo-inactive');

      submitBtn.disabled = true;
      submitBtn.classList.remove('btn-submit-active');
      submitBtn.classList.add('btn-submit-inactive');

      submitRound();
      updateUI();
    });
  }

  // Bust modal button
  const retryBtn = document.getElementById('retryBtn');
  if (retryBtn) {
    retryBtn.addEventListener('click', hideBustModal);
  }

  // Undo round modal buttons
  const confirmUndoBtn = document.getElementById('confirmUndoRoundBtn');
  const cancelUndoBtn = document.getElementById('cancelUndoRoundBtn');

  if (confirmUndoBtn) {
    confirmUndoBtn.addEventListener('click', () => {
      if (getPendingUndoRound()) {
        hideUndoRoundModal();
        handleUndoRound();
      }
    });
  }

  if (cancelUndoBtn) {
    cancelUndoBtn.addEventListener('click', hideUndoRoundModal);
  }

  // New Game button
  const newGameBtn = document.getElementById('new-game-btn');
  if (newGameBtn) {
    newGameBtn.addEventListener('click', openNewGameModalWithCurrentSettings);
  }

  // Game win options modal buttons
  const rematchBtn = document.getElementById('win-rematch-btn');
  const newGameFromWinBtn = document.getElementById('win-newgame-btn');

  if (rematchBtn) {
    rematchBtn.addEventListener('click', () => {
      hideGameWinOptions();
      // Reset game but keep names
      sendResetGameToServer(gameState.players.length);
      resetCurrentRound();
      resetRoundHistory();
      updateUI();
    });
  }

  if (newGameFromWinBtn) {
    newGameFromWinBtn.addEventListener('click', () => {
      hideGameWinOptions();
      openNewGameModalWithCurrentSettings();
    });
  }

  // Cancel new game button
  const cancelNewGameBtn = document.getElementById('cancel-new-game-btn');
  if (cancelNewGameBtn) {
    cancelNewGameBtn.addEventListener('click', () => {
      // Reset form to current game state before closing
      syncInputsWithGameState();
      closeSettings();
    });
  }

  // Start new game button
  const startNewGameBtn = document.getElementById('start-new-game-btn');
  if (startNewGameBtn) {
    startNewGameBtn.addEventListener('click', () => {
      const playerCount = getSelectedPlayerCount();
      const playerNames = getPlayerNamesInOrder(playerCount);
      const gameType = document.querySelector('input[name="game-type"]:checked').value;
      // Valkostir leiksins (umferðir í High Score/Shanghai, líf í Killer)
      const optionValue = (name, fallback) =>
        parseInt(document.querySelector(`input[name="${name}"]:checked`)?.value || fallback, 10);
      const gameOptions = {};
      if (gameType === 'highscore') {
        gameOptions.rounds = optionValue('highscore-rounds', '7');
      } else if (gameType === 'shanghai') {
        gameOptions.rounds = optionValue('shanghai-rounds', '7');
      } else if (gameType === 'killer') {
        gameOptions.lives = optionValue('killer-lives', '3');
      }
      const firstTo = parseInt(document.getElementById('first-to-input').value);
      const gummiLilliEnabled = document.getElementById('gummi-lilli-checkbox')?.checked || false;
      const outMode = document.querySelector('input[name="out-mode"]:checked')?.value || 'double';

      if (
        handleStartNewGame(playerNames, gameType, firstTo, gummiLilliEnabled, outMode, gameOptions)
      ) {
        closeSettings();
        updateUI();
        updateGummiLilliAdvice(); // Update advice display
      }
    });
  }

  // Leikjaval: sýna bara stillingar sem eiga við leikinn
  document.querySelectorAll('input[name="game-type"]').forEach(radio => {
    radio.addEventListener('change', updateGameTypeSettings);
  });

  // Útgangsregla: uppfæra skýringu þegar valið breytist
  document.querySelectorAll('input[name="out-mode"]').forEach(radio => {
    radio.addEventListener('change', updateOutModeHint);
  });

  // Player count radios
  const playerCountRadios = document.querySelectorAll('input[name="player-count"]');
  if (playerCountRadios.length > 0) {
    playerCountRadios.forEach(radio => {
      radio.addEventListener('change', () => {
        updatePlayerNameInputs();
      });
    });
    // Initialize on first load
    updatePlayerNameInputs();
  }

  function getSelectedPlayerCount() {
    const selected = document.querySelector('input[name="player-count"]:checked');
    const value = selected ? parseInt(selected.value, 10) : 2;
    return Number.isNaN(value) ? 2 : value;
  }
  // Note: Player name, first-to, and game-type inputs in the New Game modal
  // are only saved when "Byrja nýjan leik" button is clicked.
  // This allows users to cancel without saving changes.
}

/**
 * Update player name input fields based on selected player count
 */
function updatePlayerNameInputs() {
  const playerCount = getSelectedPlayerCount();
  const container = document.getElementById('player-names-container');

  if (!container) {
    return;
  }

  // Halda nöfnum sem búið er að slá inn þegar fjölda leikmanna er breytt
  const previousNames = Array.from(container.querySelectorAll('input[type="text"]')).map(
    input => input.value
  );

  // Clear existing inputs
  container.innerHTML = '';

  const list = document.createElement('div');
  list.className = 'player-order-list';
  container.appendChild(list);

  // Create inputs for each player
  for (let i = 1; i <= playerCount; i++) {
    const item = document.createElement('div');
    item.className = 'player-order-item';
    item.draggable = false;
    item.dataset.playerIndex = String(i - 1);
    item.innerHTML = `
            <input type="text" class="player-name-input-field" id="p${i}-name-input" placeholder="Leikmaður ${i}">
            <div class="order-buttons" aria-label="Röðun">
                <button type="button" class="order-btn order-up" aria-label="Færa upp">▲</button>
                <button type="button" class="order-btn order-down" aria-label="Færa niður">▼</button>
            </div>
        `;
    item.querySelector('input').value = previousNames[i - 1] || '';
    list.appendChild(item);
  }

  enablePlayerOrderButtons(list);
}

function getPlayerNamesInOrder(playerCount) {
  const container = document.getElementById('player-names-container');
  if (!container) {
    return [];
  }

  const inputs = container.querySelectorAll('.player-name-input-field');
  // Tómur reitur fær sjálfgefið nafn (eins og sýnt er í reitnum)
  const names = Array.from(inputs)
    .slice(0, playerCount)
    .map((input, i) => input.value.trim() || `Leikmaður ${i + 1}`);

  return names;
}

function enablePlayerOrderDragAndDrop(list) {
  let draggedItem = null;

  list.querySelectorAll('.player-order-item').forEach(item => {
    item.addEventListener('dragstart', event => {
      draggedItem = item;
      item.classList.add('dragging');
      event.dataTransfer.effectAllowed = 'move';
    });

    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      draggedItem = null;
    });
  });

  list.addEventListener('dragover', event => {
    event.preventDefault();
    const afterElement = getDragAfterElement(list, event.clientY);
    if (!draggedItem) {
      return;
    }
    if (afterElement === null) {
      list.appendChild(draggedItem);
    } else {
      list.insertBefore(draggedItem, afterElement);
    }
  });
}

function enablePlayerOrderButtons(list) {
  const moveItem = (item, direction) => {
    if (!item) {
      return;
    }
    if (direction === 'up') {
      const prev = item.previousElementSibling;
      if (prev) {
        list.insertBefore(item, prev);
      }
      return;
    }

    const next = item.nextElementSibling;
    if (next) {
      list.insertBefore(next, item);
    }
  };

  const bindButton = (button, direction) => {
    const handler = event => {
      event.preventDefault();
      event.stopPropagation();
      const item = button.closest('.player-order-item');
      moveItem(item, direction);
    };

    button.addEventListener('click', handler);
    button.addEventListener('touchstart', handler, { passive: false });
  };

  list.querySelectorAll('.order-up').forEach(button => {
    bindButton(button, 'up');
  });

  list.querySelectorAll('.order-down').forEach(button => {
    bindButton(button, 'down');
  });
}

function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('.player-order-item:not(.dragging)')];

  return draggableElements.reduce(
    (closest, child) => {
      const box = child.getBoundingClientRect();
      const offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        return { offset, element: child };
      }
      return closest;
    },
    { offset: Number.NEGATIVE_INFINITY, element: null }
  ).element;
}

// ===== KEYBOARD SUPPORT =====

/**
 * Attach keyboard event listeners
 */
function attachKeyboardListeners() {
  document.addEventListener('keydown', e => {
    // Ignore hotkeys while typing in inputs
    const target = e.target;
    const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
    const isEditable =
      target &&
      (target.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select');
    if (isEditable) {
      return;
    }

    // Ignore hotkeys when settings modal is open
    const newGameModal = document.getElementById('new-game-modal');
    const isNewGameOpen = newGameModal && newGameModal.classList.contains('active');
    if (isNewGameOpen) {
      return;
    }

    // Number keys
    if (e.key >= '1' && e.key <= '9') {
      handleNumberInput(parseInt(e.key));
      updateUI();
    }
    // 0 = miss
    else if (e.key === '0') {
      handleMiss();
      updateUI();
    }
    // D = double
    else if (e.key.toLowerCase() === 'd') {
      handleSetMultiplier(2);
      updateUI();
    }
    // T = triple
    else if (e.key.toLowerCase() === 't') {
      handleSetMultiplier(3);
      updateUI();
    }
    // S = single
    else if (e.key.toLowerCase() === 's') {
      handleSetMultiplier(1);
      updateUI();
    }
    // U = undo dart
    else if (e.key.toLowerCase() === 'u') {
      handleUndoDart();
      updateUI();
    }
    // Enter = submit round if 3 darts
    else if (e.key === 'Enter') {
      if (getCurrentDartCount() === 3) {
        submitRound();
      }
    }
  });
}

// ===== PAGE INITIALIZATION =====

/**
 * Initialize everything when DOM is ready
 */
document.addEventListener('DOMContentLoaded', () => {
  // Initialize room ID
  initRoomId();
  updateRoomIdDisplay();
  displayRoomId();

  // Initialize connection status
  updateConnectionStatus(false);

  // Initialize WebSocket
  initWebSocket();

  // Sync form inputs with initial state
  syncInputsWithGameState();

  // Attach all event listeners
  attachEventListeners();
  attachKeyboardListeners();

  // Initialize player name click-to-edit functionality
  initPlayerNameEditing(gameState);

  // Gummi Lilli is OFF by default (do not auto-enable from localStorage)
  gameState.gummiLilliEnabled = false;
  saveGummiLilliSetting(false);
  // If you want to respect previous user choice, comment out the above two lines and uncomment below:
  // const gummiLilliSaved = loadGummiLilliSetting();
  // if (gummiLilliSaved) {
  //   gameState.gummiLilliEnabled = true;
  // }
  console.log('Gummi Lilli enabled:', gameState.gummiLilliEnabled);

  // Initial UI update
  updateUI();
  updatePlayerStatusDisplay();

  console.log('Control panel initialized');

  // Register service worker for PWA installability
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/control/sw.js', { scope: '/control/' })
      .then(() => console.log('Service worker registered'))
      .catch(err => console.warn('Service worker registration failed', err));
  }
});

// ===== EXPORTS (for testing) =====
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    initWebSocket,
    attachEventListeners,
    attachKeyboardListeners,
  };
}
