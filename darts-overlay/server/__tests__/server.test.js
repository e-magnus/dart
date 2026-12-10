/**
 * Prófar raunverulegan server.js yfir WebSocket (ekki bara hjálparföll).
 */
const WebSocket = require('ws');
const { start, rooms, heartbeat } = require('../server');

let srv;
let roomCounter = 0;

beforeAll(async () => {
  srv = await start(0);
});

afterAll(async () => {
  await srv.close();
});

function newRoom() {
  roomCounter += 1;
  return `TEST${roomCounter}`;
}

function connectClient(roomId) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}`);
    const messages = [];
    const waiters = [];
    ws.on('message', raw => {
      const msg = JSON.parse(raw);
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].match(msg)) {
          waiters[i].resolve(msg);
          waiters.splice(i, 1);
        }
      }
    });
    ws.on('error', reject);
    ws.on('open', () => {
      const client = {
        ws,
        messages,
        send(msg) {
          ws.send(JSON.stringify({ roomId, ...msg }));
        },
        waitFor(match, timeout = 2000) {
          const found = messages.find(match);
          if (found) {
            messages.splice(messages.indexOf(found), 1);
            return Promise.resolve(found);
          }
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('timeout')), timeout);
            waiters.push({
              match,
              resolve: m => {
                clearTimeout(t);
                messages.splice(messages.indexOf(m), 1);
                res(m);
              },
            });
          });
        },
        async action(msg) {
          const msgId = `m-${Math.random().toString(36).slice(2)}`;
          client.send({ ...msg, msgId });
          return client.waitFor(m => m.type === 'ack' && m.msgId === msgId);
        },
        lastState() {
          const states = messages.filter(m => m.type === 'stateUpdate');
          return states.length ? states[states.length - 1].data : null;
        },
        close() {
          ws.terminate();
        },
      };
      client.send({ type: 'join' });
      client.waitFor(m => m.type === 'stateUpdate').then(() => resolve(client), reject);
    });
  });
}

describe('server.js yfir WebSocket', () => {
  test('join skilar upphafsstöðu', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    expect(rooms.get(roomId).players).toHaveLength(2);
    c.close();
  });

  test('skor er staðfest með ack og stöðu', async () => {
    const c = await connectClient(newRoom());
    const ack = await c.action({ type: 'score', playerIndex: 0, value: 60, darts: 3 });
    expect(ack.success).toBe(true);
    const state = c.lastState();
    expect(state.players[0].score).toBe(441);
    expect(state.players[1].isActive).toBe(true);
    c.close();
  });

  test('sama msgId tvisvar er bara talið einu sinni', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    const msg = { type: 'score', playerIndex: 0, value: 100, darts: 3, msgId: 'same-id' };
    c.send(msg);
    await c.waitFor(m => m.type === 'ack' && m.msgId === 'same-id');
    c.send(msg);
    const second = await c.waitFor(m => m.type === 'ack' && m.msgId === 'same-id');
    expect(second.duplicate).toBe(true);
    expect(rooms.get(roomId).players[0].score).toBe(401);
    expect(rooms.get(roomId).history).toHaveLength(1);
    c.close();
  });

  test('einn leikmaður: helst virkur og getur kastað aftur', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'resetGame', playerCount: 1 });
    await c.action({ type: 'score', playerIndex: 0, value: 60, darts: 3 });
    const ack = await c.action({ type: 'score', playerIndex: 0, value: 60, darts: 3 });
    expect(ack.success).toBe(true);
    expect(rooms.get(roomId).players[0].score).toBe(381);
    c.close();
  });

  test('ógilt inntak er hafnað en herbergið lifir', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    for (const bad of [
      { type: 'score', playerIndex: 7, value: 20 },
      { type: 'score', playerIndex: 0, value: 999 },
      { type: 'score', playerIndex: 0, value: 'abc' },
      { type: 'score', playerIndex: -1, value: 20 },
      { type: 'bust', playerIndex: 5 },
      { type: 'nonsense' },
    ]) {
      const ack = await c.action(bad);
      expect(ack.success).toBe(false);
    }
    c.ws.send('ekki json');
    const ok = await c.action({ type: 'score', playerIndex: 0, value: 26, darts: 3 });
    expect(ok.success).toBe(true);
    expect(rooms.get(roomId).players[0].score).toBe(475);
    c.close();
  });

  test('skor sent sem strengur er talið sem tala', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'score', playerIndex: '0', value: '45', darts: '3' });
    const p = rooms.get(roomId).players[0];
    expect(p.score).toBe(456);
    expect(p.totalScored).toBe(45);
    c.close();
  });

  test('bull-up eyðileggur ekki herbergið', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    const ack = await c.action({ type: 'startBullUp' });
    expect(ack.success).toBe(true);
    expect(rooms.get(roomId).bullUpPhase).toBe(true);

    await c.action({ type: 'bullUpThrow', playerIndex: 0, score: 25 });
    await c.action({ type: 'bullUpThrow', playerIndex: 1, score: 50 });
    const state = rooms.get(roomId);
    expect(state.bullUpPhase).toBe(false);
    expect(state.players.filter(p => p.isActive)).toHaveLength(1);

    c.send({ type: 'getState' });
    await c.waitFor(m => m.type === 'stateUpdate');
    c.close();
  });

  test('ónýtt herbergi er endurbyggt í stað þess að hrynja', async () => {
    const roomId = newRoom();
    rooms.set(roomId, undefined);
    const c = await connectClient(roomId);
    const ack = await c.action({ type: 'score', playerIndex: 0, value: 20, darts: 3 });
    expect(ack.success).toBe(true);
    c.close();
  });

  test('afturkall án sögu er hafnað án villu', async () => {
    const c = await connectClient(newRoom());
    const ack = await c.action({ type: 'undo' });
    expect(ack.success).toBe(false);
    expect(ack.reason).toBe('no history');
    c.close();
  });

  test('afturkall á leggjasigri endurheimtir stöðu andstæðings', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'updateGameType', gameType: 301 });
    await c.action({ type: 'score', playerIndex: 0, value: 100, darts: 3 }); // P0: 201
    await c.action({ type: 'score', playerIndex: 1, value: 180, darts: 3 }); // P1: 121
    await c.action({ type: 'score', playerIndex: 0, value: 60, darts: 3 }); // P0: 141
    await c.action({ type: 'score', playerIndex: 1, value: 121, darts: 3 }); // P1 vinnur legg
    expect(rooms.get(roomId).players[1].legs).toBe(1);
    expect(rooms.get(roomId).players[0].score).toBe(301);

    await c.action({ type: 'undo' });
    const state = rooms.get(roomId);
    expect(state.players[1].legs).toBe(0);
    expect(state.players[1].score).toBe(121);
    expect(state.players[0].score).toBe(141);
    expect(state.players[1].isActive).toBe(true);
    c.close();
  });

  test('ping fær pong', async () => {
    const c = await connectClient(newRoom());
    c.ws.send(JSON.stringify({ type: 'ping', t: 123 }));
    const pong = await c.waitFor(m => m.type === 'pong');
    expect(pong.t).toBe(123);
    c.close();
  });

  test('heartbeat heldur lifandi tengingu opinni', async () => {
    const c = await connectClient(newRoom());
    // Hver umferð sendir ping; ws-biðlarinn svarar sjálfkrafa með pong
    heartbeat();
    await new Promise(r => setTimeout(r, 100));
    heartbeat();
    await new Promise(r => setTimeout(r, 100));
    expect(c.ws.readyState).toBe(WebSocket.OPEN);
    c.close();
  });

  test('healthz svarar ok', async () => {
    const res = await fetch(`http://127.0.0.1:${srv.port}/healthz`);
    expect(res.status).toBe(200);
  });

  test('slóð út fyrir rótina er bönnuð', async () => {
    // fetch hreinsar ../ úr slóðum, svo nota hráa http-beiðni
    const status = await new Promise((resolve, reject) => {
      require('http')
        .get({ host: '127.0.0.1', port: srv.port, path: '/..%2f..%2fpackage.json' }, res =>
          resolve(res.statusCode)
        )
        .on('error', reject);
    });
    expect(status).toBe(403);
  });
});
