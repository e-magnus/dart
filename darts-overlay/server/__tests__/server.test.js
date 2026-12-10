/**
 * Prófar raunverulegan server.js yfir WebSocket (ekki bara hjálparföll).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { start, rooms, heartbeat, saveRooms, loadRooms } = require('../server');

let srv;
let roomCounter = 0;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pila-test-'));
const dataFile = path.join(tmpDir, 'rooms.json');

beforeAll(async () => {
  srv = await start(0, { dataFile });
});

afterAll(async () => {
  await srv.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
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

  test('einfaldur útgangur: staðan 1 er ekki sprenging og 1 klárar', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    expect((await c.action({ type: 'updateOutMode', outMode: 'single' })).success).toBe(true);
    await c.action({ type: 'updateGameType', gameType: 301 });
    await c.action({ type: 'score', playerIndex: 0, value: 180, darts: 3 }); // 121
    await c.action({ type: 'score', playerIndex: 1, value: 0, darts: 3 });
    await c.action({ type: 'score', playerIndex: 0, value: 120, darts: 3 }); // 1
    expect(rooms.get(roomId).players[0].score).toBe(1);
    await c.action({ type: 'score', playerIndex: 1, value: 0, darts: 3 });
    await c.action({ type: 'score', playerIndex: 0, value: 1, darts: 1 });
    expect(rooms.get(roomId).players[0].legs).toBe(1);
    c.close();
  });

  test('tvöfaldur útgangur: staðan 1 er sprenging', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'updateGameType', gameType: 301 });
    await c.action({ type: 'score', playerIndex: 0, value: 180, darts: 3 });
    await c.action({ type: 'score', playerIndex: 1, value: 0, darts: 3 });
    await c.action({ type: 'score', playerIndex: 0, value: 120, darts: 3 });
    expect(rooms.get(roomId).players[0].score).toBe(121);
    c.close();
  });

  test('útgangsregla: ógild hafnað, lifir nýjum leik, læst eftir unninn legg', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'updateOutMode', outMode: 'master' });
    expect((await c.action({ type: 'updateOutMode', outMode: 'bull' })).success).toBe(false);
    await c.action({ type: 'resetGame', playerCount: 3 });
    expect(rooms.get(roomId).outMode).toBe('master');
    rooms.get(roomId).players[0].legs = 1;
    const ack = await c.action({ type: 'updateOutMode', outMode: 'single' });
    expect(ack.success).toBe(false);
    expect(rooms.get(roomId).outMode).toBe('master');
    c.close();
  });

  test('High Score: heill leikur, afturkall og nýr leikur', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    expect(
      (await c.action({ type: 'updateGameMode', gameMode: 'highscore', gameOptions: { rounds: 7 } }))
        .success
    ).toBe(true);
    const T20 = { value: 20, multiplier: 3 };
    const one = { value: 1, multiplier: 1 };
    // X01-skilaboð eru ekki tekin gild í öðrum leikjum
    expect((await c.action({ type: 'score', playerIndex: 0, value: 60 })).success).toBe(false);
    for (let r = 0; r < 7; r++) {
      await c.action({ type: 'round', playerIndex: 0, darts: [T20, T20, T20] });
      if (r === 6) {
        break;
      }
      await c.action({ type: 'round', playerIndex: 1, darts: [one, one, one] });
    }
    expect(rooms.get(roomId).gameOver).toBe(false);
    // Afturkall síðustu umferðar
    await c.action({ type: 'undo' });
    expect(rooms.get(roomId).modeState.totals[0]).toBe(1080);
    expect(rooms.get(roomId).players[0].isActive).toBe(true);
    await c.action({ type: 'round', playerIndex: 0, darts: [T20, T20, T20] });
    await c.action({ type: 'round', playerIndex: 1, darts: [one, one, one] });
    const st = rooms.get(roomId);
    expect(st.gameOver).toBe(true);
    expect(st.winner).toBe(0);
    expect(st.modeState.totals).toEqual([1260, 21]);
    // Leik lokið: fleiri umferðir hafnaðar
    expect((await c.action({ type: 'round', playerIndex: 0, darts: [one] })).success).toBe(false);
    // Spila aftur: sami leikur, ný staða
    await c.action({ type: 'resetGame', playerCount: 2 });
    expect(rooms.get(roomId).gameMode).toBe('highscore');
    expect(rooms.get(roomId).modeState.totals).toEqual([0, 0]);
    expect(rooms.get(roomId).gameOver).toBe(false);
    c.close();
  });

  test('High Score: jafntefli', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'updateGameMode', gameMode: 'highscore', gameOptions: { rounds: 7 } });
    for (let r = 0; r < 7; r++) {
      await c.action({ type: 'round', playerIndex: 0, darts: [{ value: 5, multiplier: 1 }] });
      await c.action({ type: 'round', playerIndex: 1, darts: [{ value: 5, multiplier: 1 }] });
    }
    const st = rooms.get(roomId);
    expect(st.gameOver).toBe(true);
    expect(st.isDraw).toBe(true);
    expect(st.winners).toEqual([0, 1]);
    c.close();
  });

  test('Around the Clock: Bull vinnur, ógildar pílur hafnaðar', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'resetGame', playerCount: 1 });
    await c.action({ type: 'updateGameMode', gameMode: 'atc' });
    expect(
      (await c.action({ type: 'round', playerIndex: 0, darts: [{ value: 21, multiplier: 1 }] }))
        .success
    ).toBe(false);
    // Hoppa beint í 20 til að prófa endann
    rooms.get(roomId).modeState.progress[0] = 19;
    await c.action({
      type: 'round',
      playerIndex: 0,
      darts: [{ value: 20, multiplier: 2 }, { value: 25, multiplier: 1 }],
    });
    const st = rooms.get(roomId);
    expect(st.gameOver).toBe(true);
    expect(st.winner).toBe(0);
    expect(st.players[0].legs).toBe(1);
    c.close();
  });

  test('Shanghai: vinningur með Shanghai í umferð 2', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'updateGameMode', gameMode: 'shanghai', gameOptions: { rounds: 7 } });
    const d = (value, multiplier = 1) => ({ value, multiplier });
    await c.action({ type: 'round', playerIndex: 0, darts: [d(1), d(1), d(1)] });
    await c.action({ type: 'round', playerIndex: 1, darts: [d(1, 3), d(7), d(1)] });
    await c.action({ type: 'round', playerIndex: 0, darts: [d(2), d(2, 2), d(2, 3)] });
    const st = rooms.get(roomId);
    expect(st.gameOver).toBe(true);
    expect(st.winner).toBe(0);
    expect(st.modeState.shanghaiBy).toBe(0);
    expect(st.modeState.totals).toEqual([15, 4]);
    // Afturkall tekur Shanghai til baka
    await c.action({ type: 'undo' });
    expect(rooms.get(roomId).gameOver).toBe(false);
    expect(rooms.get(roomId).modeState.shanghaiBy).toBe(null);
    c.close();
  });

  test('Killer: heill leikur yfir þjón, úr leik er sleppt í röðinni', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'resetGame', playerCount: 3 });
    await c.action({ type: 'updateGameMode', gameMode: 'killer', gameOptions: { lives: 3 } });
    const ms = rooms.get(roomId).modeState;
    expect(new Set(ms.numbers).size).toBe(3);
    // Stilla tölur til að geta prófað
    ms.numbers = [7, 12, 3];
    const d = (value, multiplier = 1) => ({ value, multiplier });
    await c.action({ type: 'round', playerIndex: 0, darts: [d(7, 2), d(12, 2), d(12, 2)] });
    await c.action({ type: 'round', playerIndex: 1, darts: [d(1), d(1), d(1)] });
    await c.action({ type: 'round', playerIndex: 2, darts: [d(1), d(1), d(1)] });
    await c.action({ type: 'round', playerIndex: 0, darts: [d(12, 2)] }); // Sigga úr leik
    let st = rooms.get(roomId);
    expect(st.modeState.lives[1]).toBe(0);
    expect(st.players[2].isActive).toBe(true); // Sigga sleppt
    await c.action({ type: 'round', playerIndex: 2, darts: [d(1)] });
    expect(rooms.get(roomId).players[0].isActive).toBe(true);
    await c.action({ type: 'round', playerIndex: 0, darts: [d(3, 2), d(3, 2), d(3, 2)] });
    st = rooms.get(roomId);
    expect(st.gameOver).toBe(true);
    expect(st.winner).toBe(0);
    c.close();
  });

  test('Cricket: stig og sigur yfir þjón', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'resetGame', playerCount: 1 });
    await c.action({ type: 'updateGameMode', gameMode: 'cricket' });
    const d = (value, multiplier = 1) => ({ value, multiplier });
    await c.action({ type: 'round', playerIndex: 0, darts: [d(20, 3), d(19, 3), d(18, 3)] });
    await c.action({ type: 'round', playerIndex: 0, darts: [d(17, 3), d(16, 3), d(15, 3)] });
    expect(rooms.get(roomId).gameOver).toBe(false);
    await c.action({ type: 'round', playerIndex: 0, darts: [d(50), d(25)] });
    expect(rooms.get(roomId).gameOver).toBe(true);
    c.close();
  });

  test('ekki hægt að skipta um leik í miðjum leik', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'score', playerIndex: 0, value: 60, darts: 3 });
    expect((await c.action({ type: 'updateGameMode', gameMode: 'atc' })).success).toBe(false);
    expect((await c.action({ type: 'updateGameMode', gameMode: 'pool' })).success).toBe(false);
    expect(rooms.get(roomId).gameMode).toBe('x01');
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

  test('kóði er sendur með no-cache (svo Cloudflare geymi ekki gamla JS)', async () => {
    const js = await fetch(`http://127.0.0.1:${srv.port}/shared/checkout.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('cache-control')).toBe('no-cache');
    const png = await fetch(`http://127.0.0.1:${srv.port}/control/icons/icon-192.png`);
    expect(png.headers.get('cache-control')).toContain('max-age');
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

  test('staða lifir endurræsingu (vistuð á disk og lesin aftur)', async () => {
    const roomId = newRoom();
    const c = await connectClient(roomId);
    await c.action({ type: 'updateName', playerIndex: 0, name: 'Gummi' });
    await c.action({ type: 'score', playerIndex: 0, value: 85, darts: 3, msgId: undefined });
    const msgId = 'persist-1';
    c.send({ type: 'score', playerIndex: 1, value: 41, darts: 3, msgId });
    await c.waitFor(m => m.type === 'ack' && m.msgId === msgId);
    c.close();

    expect(saveRooms()).toBe(true);
    const saved = rooms.get(roomId);
    rooms.delete(roomId);
    expect(loadRooms(dataFile)).toBeGreaterThan(0);

    const restored = rooms.get(roomId);
    expect(restored.players[0].name).toBe('Gummi');
    expect(restored.players[0].score).toBe(416);
    expect(restored.players[1].score).toBe(460);
    expect(restored).toEqual(saved);

    // Sama aðgerð send aftur eftir endurræsingu er ekki talin tvisvar
    const c2 = await connectClient(roomId);
    c2.send({ type: 'score', playerIndex: 1, value: 41, darts: 3, msgId });
    const ack = await c2.waitFor(m => m.type === 'ack' && m.msgId === msgId);
    expect(ack.duplicate).toBe(true);
    expect(rooms.get(roomId).players[1].score).toBe(460);
    c2.close();
  });

  test('skemmd gagnaskrá er færð til hliðar og þjónninn byrjar tómur', () => {
    const broken = path.join(tmpDir, 'broken.json');
    fs.writeFileSync(broken, '{ ekki json');
    expect(loadRooms(broken)).toBe(0);
    expect(fs.existsSync(broken)).toBe(false);
    expect(fs.readdirSync(tmpDir).some(f => f.startsWith('broken.json.corrupt-'))).toBe(true);
  });

  test('gömul herbergi eru ekki lesin inn', () => {
    const old = path.join(tmpDir, 'old.json');
    const state = { players: [{ name: 'X', score: 501, isActive: true }] };
    fs.writeFileSync(
      old,
      JSON.stringify({
        version: 1,
        rooms: {
          GAMALT: { updatedAt: Date.now() - 30 * 24 * 3600 * 1000, state },
          NYTT: { updatedAt: Date.now(), state },
        },
      })
    );
    expect(loadRooms(old)).toBe(1);
    expect(rooms.has('GAMALT')).toBe(false);
    expect(rooms.has('NYTT')).toBe(true);
  });
});
