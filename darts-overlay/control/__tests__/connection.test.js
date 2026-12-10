/**
 * @jest-environment jsdom
 *
 * Prófar biðröð, staðfestingar og endursendingu í connection.js,
 * og að submitRound hreinsi umferðina strax (einn leikmaður fraus áður).
 */

class FakeWebSocket {
  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }
  send(data) {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error('not open');
    }
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
  // test helpers
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen && this.onopen();
  }
  receive(msg) {
    this.onmessage && this.onmessage({ data: JSON.stringify(msg) });
  }
  drop() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose && this.onclose();
  }
}
FakeWebSocket.CONNECTING = 0;
FakeWebSocket.OPEN = 1;
FakeWebSocket.CLOSED = 3;
FakeWebSocket.instances = [];

let socket = null;

function setupGlobals() {
  global.WebSocket = FakeWebSocket;
  global.currentRoomId = 'ROOM1';
  global.getWebSocketURL = () => 'ws://test';
  global.setWebSocket = s => {
    socket = s;
  };
  global.getWebSocket = () => socket;
  global.updateConnectionStatus = jest.fn();
  global.handleStateUpdate = jest.fn();
  global.showToast = jest.fn();
  global.updateUI = jest.fn();
}

describe('connection.js', () => {
  let conn;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetModules();
    FakeWebSocket.instances = [];
    socket = null;
    document.body.innerHTML = '<div id="sync-banner" hidden></div>';
    setupGlobals();
    conn = require('../connection.js');
    conn._resetForTests();
  });

  afterEach(() => {
    conn._resetForTests();
    jest.useRealTimers();
  });

  function actions(ws) {
    return ws.sent.filter(m => m.type !== 'join' && m.type !== 'ping');
  }

  test('aðgerð er send með msgId og fjarlægð við ack', () => {
    conn.connect();
    const ws = FakeWebSocket.instances[0];
    ws.open();

    conn.sendToServer({ type: 'score', playerIndex: 0, value: 60, darts: 3 });
    const [sent] = actions(ws);
    expect(sent.msgId).toBeTruthy();
    expect(sent.roomId).toBe('ROOM1');
    expect(conn.hasPendingMessages()).toBe(true);

    ws.receive({ type: 'ack', msgId: sent.msgId, success: true });
    expect(conn.hasPendingMessages()).toBe(false);
  });

  test('aðgerð á meðan ótengt bíður og er send eftir tengingu', () => {
    conn.connect();
    const ws = FakeWebSocket.instances[0];
    conn.sendToServer({ type: 'score', playerIndex: 0, value: 45, darts: 3 });
    expect(ws.sent).toHaveLength(0);

    ws.open();
    expect(ws.sent[0].type).toBe('join');
    expect(actions(ws)).toHaveLength(1);
  });

  test('óstaðfest aðgerð er send aftur með sama msgId eftir rof', () => {
    conn.connect();
    const ws1 = FakeWebSocket.instances[0];
    ws1.open();
    conn.sendToServer({ type: 'score', playerIndex: 0, value: 100, darts: 3 });
    const firstId = actions(ws1)[0].msgId;

    ws1.drop();
    expect(document.getElementById('sync-banner').hidden).toBe(false);
    jest.advanceTimersByTime(1000);
    const ws2 = FakeWebSocket.instances[1];
    ws2.open();

    expect(actions(ws2)).toHaveLength(1);
    expect(actions(ws2)[0].msgId).toBe(firstId);
    ws2.receive({ type: 'ack', msgId: firstId, success: true, duplicate: true });
    expect(conn.hasPendingMessages()).toBe(false);
    expect(document.getElementById('sync-banner').hidden).toBe(true);
  });

  test('ekkert ack: tengist aftur sjálfkrafa og sendir aftur', () => {
    conn.initConnection();
    const ws1 = FakeWebSocket.instances[0];
    ws1.open();
    conn.sendToServer({ type: 'undo' });

    jest.advanceTimersByTime(conn.CONNECTION_CONFIG.ACK_TIMEOUT_MS + 1500);
    expect(FakeWebSocket.instances.length).toBeGreaterThan(1);
    const ws2 = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    ws2.open();
    expect(actions(ws2).map(m => m.type)).toEqual(['undo']);
  });

  test('ekkert pong: tengist aftur', () => {
    conn.connect();
    FakeWebSocket.instances[0].open();
    jest.advanceTimersByTime(
      conn.CONNECTION_CONFIG.HEARTBEAT_MS + conn.CONNECTION_CONFIG.PONG_TIMEOUT_MS + 10
    );
    expect(FakeWebSocket.instances.length).toBe(2);
  });

  test('pong heldur tengingunni', () => {
    conn.connect();
    const ws = FakeWebSocket.instances[0];
    ws.open();
    jest.advanceTimersByTime(conn.CONNECTION_CONFIG.HEARTBEAT_MS);
    ws.receive({ type: 'pong' });
    jest.advanceTimersByTime(conn.CONNECTION_CONFIG.PONG_TIMEOUT_MS + 10);
    expect(FakeWebSocket.instances.length).toBe(1);
  });

  test('höfnun frá þjóni birtir skilaboð og opnar fyrir innslátt', () => {
    conn.connect();
    const ws = FakeWebSocket.instances[0];
    ws.open();
    conn.sendToServer({ type: 'undo' });
    ws.receive({ type: 'ack', msgId: actions(ws)[0].msgId, success: false, reason: 'no history' });
    expect(global.showToast).toHaveBeenCalledWith('Ekkert til að afturkalla');
    expect(conn.hasPendingMessages()).toBe(false);
  });
});

describe('submitRound hreinsar umferð strax', () => {
  beforeEach(() => {
    jest.resetModules();
    global.gameState = { players: [{ score: 501, isActive: true }], bullUpPhase: false };
    global.currentDarts = [
      { value: 20, multiplier: 3 },
      { value: 20, multiplier: 3 },
      { value: 20, multiplier: 1 },
    ];
    global.getCurrentDartCount = jest.fn(() => 3);
    global.getCurrentRoundScore = jest.fn(() => 140);
    global.getActivePlayerIndex = jest.fn(() => 0);
    global.getActivePlayer = jest.fn(() => ({ score: 501 }));
    global.addScoreToHistory = jest.fn();
    global.resetCurrentRound = jest.fn();
    global.showToast = jest.fn();
    global.sendToServer = jest.fn();
    global.hasPendingMessages = jest.fn(() => false);
  });

  afterEach(() => {
    delete global.sendToServer;
    delete global.hasPendingMessages;
  });

  test('einn leikmaður: umferð hreinsuð eftir sendingu', () => {
    const { submitRound } = require('../handlers.js');
    expect(submitRound()).toBe(true);
    expect(global.sendToServer).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'score', value: 140, darts: 3 })
    );
    expect(global.resetCurrentRound).toHaveBeenCalled();
  });

  test('innsláttur læstur á meðan beðið er eftir þjóni', () => {
    global.hasPendingMessages = jest.fn(() => true);
    const { submitRound, handleNumberInput, handleMiss } = require('../handlers.js');
    expect(submitRound()).toBe(false);
    expect(handleNumberInput(20)).toBe(false);
    expect(handleMiss()).toBe(false);
    expect(global.sendToServer).not.toHaveBeenCalled();
    expect(global.showToast).toHaveBeenCalled();
  });
});
