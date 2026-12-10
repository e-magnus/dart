/**
 * Áreiðanleg tenging stjórnborðs við þjóninn
 *
 * - Allar aðgerðir (köst, afturkall, nöfn o.s.frv.) fara í biðröð með einkvæmu msgId.
 * - Þjónninn staðfestir hverja aðgerð (ack). Óstaðfestar aðgerðir eru sendar aftur eftir
 *   endurtengingu; þjónninn hunsar tvítekningar svo ekkert er talið tvisvar.
 * - Heartbeat (ping/pong) greinir dauða tengingu og tengist strax aftur.
 * - Borði sýnir þegar tengingin er niðri eða beðið er eftir svari.
 */

const CONNECTION_CONFIG = {
  HEARTBEAT_MS: 20000,
  PONG_TIMEOUT_MS: 8000,
  ACK_TIMEOUT_MS: 8000,
  RECONNECT_MIN_MS: 1000,
  RECONNECT_MAX_MS: 10000,
  BANNER_DELAY_MS: 1200,
};

let outbox = []; // [{ msgId, payload, sentAt }]
let reconnectDelay = CONNECTION_CONFIG.RECONNECT_MIN_MS;
let reconnectTimer = null;
let heartbeatTimer = null;
let pongTimer = null;
let msgCounter = 0;
let disconnectedSince = null;

const ACK_REASON_MESSAGES = {
  'no history': 'Ekkert til að afturkalla',
  'game over': 'Leiknum er lokið',
  'Game in progress': 'Ekki er hægt að breyta þessu á meðan leikur er í gangi!',
  'invalid score': 'Þjónninn hafnaði skorinu',
  'invalid player': 'Óþekktur leikmaður',
  'server error': 'Villa á þjóni, reyndu aftur',
};

function createMsgId() {
  msgCounter += 1;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${msgCounter}`;
}

function isSocketOpen(socket) {
  return !!socket && socket.readyState === WebSocket.OPEN;
}

/**
 * Eru aðgerðir sem þjónninn hefur ekki staðfest?
 */
function hasPendingMessages() {
  return outbox.length > 0;
}

function getPendingMessageCount() {
  return outbox.length;
}

/**
 * Senda aðgerð til þjóns. Fer alltaf í biðröð og er send um leið og tenging leyfir.
 */
function sendToServer(payload) {
  const msgId = createMsgId();
  const roomId = payload.roomId !== undefined ? payload.roomId : currentRoomId;
  outbox.push({ msgId, payload: { ...payload, roomId, msgId }, sentAt: null });
  flushOutbox();
  updateSyncStatus();
  return msgId;
}

function flushOutbox() {
  const socket = getWebSocket();
  if (!isSocketOpen(socket)) {
    return;
  }

  for (const entry of outbox) {
    if (entry.sentAt) {
      continue;
    }
    try {
      socket.send(JSON.stringify(entry.payload));
      entry.sentAt = Date.now();
    } catch (e) {
      console.error('Send failed, will retry after reconnect:', e);
      forceReconnect();
      return;
    }
  }
}

function handleAck(message) {
  const index = outbox.findIndex(entry => entry.msgId === message.msgId);
  if (index === -1) {
    return;
  }
  outbox.splice(index, 1);

  if (!message.success && !message.duplicate && message.reason) {
    console.warn('Server rejected action:', message.reason);
    const text = ACK_REASON_MESSAGES[message.reason];
    if (text && typeof showToast === 'function') {
      showToast(text);
    }
  }

  updateSyncStatus();
  if (typeof updateUI === 'function') {
    updateUI();
  }
}

// ===== HEARTBEAT =====

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(sendPing, CONNECTION_CONFIG.HEARTBEAT_MS);
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (pongTimer) {
    clearTimeout(pongTimer);
    pongTimer = null;
  }
}

function sendPing() {
  const socket = getWebSocket();
  if (!isSocketOpen(socket)) {
    return;
  }
  try {
    socket.send(JSON.stringify({ type: 'ping', t: Date.now() }));
  } catch (e) {
    forceReconnect();
    return;
  }
  if (!pongTimer) {
    pongTimer = setTimeout(() => {
      pongTimer = null;
      console.warn('No pong from server, reconnecting');
      forceReconnect();
    }, CONNECTION_CONFIG.PONG_TIMEOUT_MS);
  }
}

function handlePong() {
  if (pongTimer) {
    clearTimeout(pongTimer);
    pongTimer = null;
  }
}

// Aðgerð send en ekkert svar: tengingin er líklega dauð þótt vafrinn telji hana opna
function checkAckTimeouts() {
  const oldest = outbox.find(entry => entry.sentAt);
  if (oldest && Date.now() - oldest.sentAt > CONNECTION_CONFIG.ACK_TIMEOUT_MS) {
    console.warn('Action not acknowledged in time, reconnecting');
    forceReconnect();
  }
}

// ===== CONNECTION LIFECYCLE =====

function scheduleReconnect() {
  if (reconnectTimer) {
    return;
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, reconnectDelay);
  reconnectDelay = Math.min(reconnectDelay * 1.5, CONNECTION_CONFIG.RECONNECT_MAX_MS);
}

/**
 * Henda núverandi tengingu og tengjast strax aftur
 */
function forceReconnect() {
  const old = getWebSocket();
  setWebSocket(null);
  stopHeartbeat();
  if (old) {
    old.onopen = old.onmessage = old.onerror = old.onclose = null;
    try {
      old.close();
    } catch (e) {
      // ignore
    }
  }
  markDisconnected();
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectDelay = CONNECTION_CONFIG.RECONNECT_MIN_MS;
  connect();
}

function markDisconnected() {
  if (disconnectedSince === null) {
    disconnectedSince = Date.now();
  }
  // Allt sem var sent en ekki staðfest verður sent aftur á nýrri tengingu
  outbox.forEach(entry => {
    entry.sentAt = null;
  });
  if (typeof updateConnectionStatus === 'function') {
    updateConnectionStatus(false);
  }
  updateSyncStatus();
}

function connect() {
  const existing = getWebSocket();
  if (existing && existing.readyState === WebSocket.CONNECTING) {
    return;
  }

  let socket;
  try {
    socket = new WebSocket(getWebSocketURL());
  } catch (e) {
    console.error('Failed to create WebSocket:', e);
    markDisconnected();
    scheduleReconnect();
    return;
  }
  setWebSocket(socket);

  socket.onopen = () => {
    if (getWebSocket() !== socket) {
      return;
    }
    reconnectDelay = CONNECTION_CONFIG.RECONNECT_MIN_MS;
    const wasDisconnected = disconnectedSince !== null;
    disconnectedSince = null;

    if (typeof updateConnectionStatus === 'function') {
      updateConnectionStatus(true);
    }

    socket.send(JSON.stringify({ type: 'join', roomId: currentRoomId }));
    outbox.forEach(entry => {
      entry.sentAt = null;
    });
    flushOutbox();
    startHeartbeat();
    updateSyncStatus();

    if (wasDisconnected && typeof showToast === 'function') {
      showToast('Tenging komin á aftur');
    }
  };

  socket.onmessage = event => {
    if (getWebSocket() !== socket) {
      return;
    }
    // Hvaða skilaboð sem er sýna að tengingin lifir
    handlePong();

    let message;
    try {
      message = JSON.parse(event.data);
    } catch (e) {
      console.error('Error parsing message:', e);
      return;
    }

    try {
      switch (message.type) {
        case 'stateUpdate':
          handleStateUpdate(message);
          break;
        case 'ack':
          handleAck(message);
          break;
        case 'pong':
        case 'event':
          break;
        default:
          console.log('Unknown message type:', message.type);
      }
    } catch (e) {
      console.error('Error handling message:', e);
    }
  };

  socket.onerror = error => {
    console.error('WebSocket error:', error);
  };

  socket.onclose = () => {
    if (getWebSocket() !== socket) {
      return;
    }
    stopHeartbeat();
    markDisconnected();
    scheduleReconnect();
  };
}

// Sími/spjaldtölva vaknar eða netið kemur aftur: athuga tenginguna strax
function handleWake() {
  const socket = getWebSocket();
  if (isSocketOpen(socket)) {
    sendPing();
  } else if (!socket || socket.readyState !== WebSocket.CONNECTING) {
    forceReconnect();
  }
}

// ===== SYNC BANNER =====

function updateSyncStatus() {
  if (typeof document === 'undefined') {
    return;
  }
  const banner = document.getElementById('sync-banner');
  if (!banner) {
    return;
  }

  const connected = isSocketOpen(getWebSocket()) && disconnectedSince === null;
  const pending = outbox.length;
  const oldestPending = outbox.length > 0 ? outbox[0] : null;
  let text = '';
  let level = '';

  if (!connected) {
    const downFor = disconnectedSince ? Date.now() - disconnectedSince : 0;
    if (downFor >= CONNECTION_CONFIG.BANNER_DELAY_MS || pending > 0) {
      text = 'Ótengt – reyni að tengjast aftur…';
      if (pending > 0) {
        text += ` ${pending === 1 ? '1 aðgerð bíður' : `${pending} aðgerðir bíða`} og verður send sjálfkrafa.`;
      }
      level = 'offline';
    }
  } else if (
    oldestPending &&
    oldestPending.sentAt &&
    Date.now() - oldestPending.sentAt >= CONNECTION_CONFIG.BANNER_DELAY_MS
  ) {
    text = 'Bíð eftir svari frá þjóni…';
    level = 'waiting';
  }

  if (text) {
    banner.textContent = text;
    banner.dataset.level = level;
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
}

function initConnection() {
  connect();

  setInterval(() => {
    checkAckTimeouts();
    updateSyncStatus();
  }, 1000);

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        handleWake();
      }
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleWake);
    window.addEventListener('pageshow', handleWake);
  }
}

// ===== EXPORTS (for testing) =====
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONNECTION_CONFIG,
    sendToServer,
    hasPendingMessages,
    getPendingMessageCount,
    handleAck,
    flushOutbox,
    connect,
    forceReconnect,
    initConnection,
    updateSyncStatus,
    _resetForTests() {
      outbox = [];
      disconnectedSince = null;
      stopHeartbeat();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    },
  };
}
