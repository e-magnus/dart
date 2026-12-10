const G = require('../games.js');

const S = (value, multiplier = 1) => ({ value, multiplier });

describe('Pílur', () => {
  test('stig', () => {
    expect(G.dartPoints(S(20, 3))).toBe(60);
    expect(G.dartPoints(S(50))).toBe(50);
    expect(G.dartPoints(S(25))).toBe(25);
    expect(G.dartPoints(S(0))).toBe(0);
  });

  test('ógildar pílur hafnaðar', () => {
    expect(G.normalizeDarts([])).toBeNull();
    expect(G.normalizeDarts([S(1), S(1), S(1), S(1)])).toBeNull();
    expect(G.normalizeDarts([S(21)])).toBeNull();
    expect(G.normalizeDarts([S(25, 2)])).toBeNull();
    expect(G.normalizeDarts([S(20, 4)])).toBeNull();
    expect(G.normalizeDarts('vitleysa')).toBeNull();
    expect(G.normalizeDarts([{ value: '20', multiplier: '3' }])).toEqual([S(20, 3)]);
  });
});

describe('High Score', () => {
  const hs = G.getGame('highscore');

  test('sjálfgefið 7 umferðir, 10 leyfðar, annað verður 7', () => {
    expect(hs.init(2).rounds).toBe(7);
    expect(hs.init(2, { rounds: 10 }).rounds).toBe(10);
    expect(hs.init(2, { rounds: 99 }).rounds).toBe(7);
  });

  test('flest stig vinna eftir allar umferðir', () => {
    let ms = hs.init(2);
    let r;
    for (let round = 0; round < 7; round++) {
      r = hs.applyRound(ms, 0, [S(20, 3), S(20, 3), S(20, 3)]);
      ms = r.modeState;
      if (round < 6) {
        expect(r.gameOver).toBe(false);
      }
      r = hs.applyRound(ms, 1, [S(20), S(1), S(5)]);
      ms = r.modeState;
    }
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([0]);
    expect(ms.totals).toEqual([1260, 182]);
  });

  test('jafntefli skilar öllum jöfnum', () => {
    let ms = hs.init(2);
    let r;
    for (let round = 0; round < 7; round++) {
      ms = hs.applyRound(ms, 0, [S(20)]).modeState;
      r = hs.applyRound(ms, 1, [S(20)]);
      ms = r.modeState;
    }
    expect(r.winners).toEqual([0, 1]);
  });

  test('applyRound breytir ekki upphaflegri stöðu', () => {
    const ms = hs.init(1);
    hs.applyRound(ms, 0, [S(20)]);
    expect(ms.totals[0]).toBe(0);
  });

  test('birting með pílum sem bíða', () => {
    const ms = hs.init(1);
    expect(hs.display(ms, 0, [S(20, 3)]).main).toBe('60');
    expect(hs.display(ms, 0).sub).toBe('Umferð 1 af 7');
  });
});

describe('Around the Clock', () => {
  const atc = G.getGame('atc');

  test('1, 2, 3 í röð; rangur reitur telst ekki', () => {
    let ms = atc.init(1);
    ms = atc.applyRound(ms, 0, [S(1), S(5), S(2, 3)]).modeState;
    expect(ms.progress[0]).toBe(2);
    expect(atc.display(ms, 0).main).toBe('3');
  });

  test('tvöfaldur og þrefaldur hoppa ekki yfir tölur', () => {
    let ms = atc.init(1);
    ms = atc.applyRound(ms, 0, [S(1, 3), S(1, 2), S(2, 2)]).modeState;
    expect(ms.progress[0]).toBe(2);
  });

  test('eftir 20 kemur Bull; 25 og 50 teljast bæði og vinna', () => {
    const ms = { progress: [20, 0], dartsThrown: [57, 0], hits: [20, 0] };
    expect(atc.display(ms, 0).main).toBe('Bull');
    expect(atc.finishesEarly(ms, 0, [S(25)])).toBe(true);
    const r = atc.applyRound(ms, 0, [S(25)]);
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([0]);
    expect(atc.applyRound(ms, 0, [S(50)]).gameOver).toBe(true);
  });

  test('hlutfall hitta', () => {
    let ms = atc.init(1);
    ms = atc.applyRound(ms, 0, [S(1), S(0), S(0)]).modeState;
    expect(atc.display(ms, 0).avg).toBe(33);
  });
});

describe('Shanghai', () => {
  const sh = G.getGame('shanghai');

  test('bara skotmark umferðarinnar gildir', () => {
    let ms = sh.init(1);
    ms = sh.applyRound(ms, 0, [S(1, 3), S(20, 3), S(1)]).modeState; // umferð 1: 3 + 1
    expect(ms.totals[0]).toBe(4);
    ms = sh.applyRound(ms, 0, [S(2, 2), S(1), S(3)]).modeState; // umferð 2: 4
    expect(ms.totals[0]).toBe(8);
    expect(sh.display(ms, 0).avg).toBe('3');
  });

  test('Shanghai (einfaldur, tvöfaldur og þrefaldur) vinnur strax', () => {
    let ms = sh.init(2);
    ms = sh.applyRound(ms, 0, [S(1), S(1), S(1)]).modeState;
    const r = sh.applyRound(ms, 1, [S(1, 2), S(1, 3), S(1)]);
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([1]);
    expect(r.modeState.shanghaiBy).toBe(1);
  });

  test('tvöfaldur og þrefaldur án einfalds er ekki Shanghai', () => {
    expect(G.isShanghai(5, [S(5, 2), S(5, 3), S(5, 3)])).toBe(false);
  });

  test('flest stig eftir 7 umferðir; 20 umferðir leyfðar', () => {
    let ms = sh.init(2);
    let r;
    for (let round = 1; round <= 7; round++) {
      ms = sh.applyRound(ms, 0, [S(round, 3)]).modeState;
      r = sh.applyRound(ms, 1, [S(round)]);
      ms = r.modeState;
    }
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([0]);
    expect(ms.totals).toEqual([84, 28]);
    expect(sh.init(1, { rounds: 20 }).rounds).toBe(20);
    expect(sh.init(1, { rounds: 3 }).rounds).toBe(7);
  });
});

describe('Cricket', () => {
  const c = G.getGame('cricket');

  test('merki: þrefaldur lokar, 25 = 1 merki, 50 = 2, aðrar tölur ekkert', () => {
    let ms = c.init(2);
    ms = c.applyRound(ms, 0, [S(20, 3), S(25), S(50)]).modeState;
    expect(ms.marks[0]).toEqual([3, 0, 0, 0, 0, 0, 3]);
    ms = c.applyRound(ms, 1, [S(14, 3), S(1), S(10, 2)]).modeState;
    expect(ms.marks[1]).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  test('stig bara á meðan andstæðingur hefur ekki lokað', () => {
    let ms = c.init(2);
    ms = c.applyRound(ms, 0, [S(20, 3), S(20, 3)]).modeState;
    expect(ms.points[0]).toBe(60);
    ms = c.applyRound(ms, 1, [S(20, 3)]).modeState; // Sigga lokar 20
    ms = c.applyRound(ms, 0, [S(20, 3)]).modeState; // dauð tala: engin stig
    expect(ms.points[0]).toBe(60);
    expect(c.cells(ms, 0)[0].dead).toBe(true);
  });

  test('sigur: allt lokað og jafn mörg stig eða fleiri', () => {
    let ms = c.init(2);
    for (const t of [20, 19, 18, 17, 16, 15]) {
      ms.marks[0][[20, 19, 18, 17, 16, 15].indexOf(t)] = 3;
    }
    ms.points = [0, 40];
    // Lokar Bull en er á eftir í stigum: enginn sigur
    let r = c.applyRound(ms, 0, [S(50), S(25)]);
    expect(r.gameOver).toBe(false);
    // Skorar á 20 (Sigga hefur ekki lokað) og nær 40: vinnur
    r = c.applyRound(r.modeState, 0, [S(20, 2)]);
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([0]);
  });

  test('einn leikmaður vinnur með því að loka öllu', () => {
    let ms = c.init(1);
    const r = c.applyRound(ms, 0, [S(20, 3)]);
    expect(r.gameOver).toBe(false);
    ms.marks[0] = [3, 3, 3, 3, 3, 3, 1];
    expect(c.applyRound(ms, 0, [S(50)]).gameOver).toBe(true);
  });
});

describe('Killer', () => {
  const k = G.getGame('killer');

  test('ólíkar tölur af handahófi og líf', () => {
    for (let i = 0; i < 50; i++) {
      const ms = k.init(4);
      expect(new Set(ms.numbers).size).toBe(4);
      expect(ms.numbers.every(n => n >= 1 && n <= 20)).toBe(true);
    }
    expect(k.init(2).lives).toEqual([3, 3]);
    expect(k.init(2, { lives: 5 }).lives).toEqual([5, 5]);
  });

  test('verða killer með eigin tvöföldum; aðeins tvöfaldir telja', () => {
    let ms = k.init(2, { numbers: [7, 12] });
    ms = k.applyRound(ms, 0, [S(12, 2), S(7, 3), S(7)]).modeState;
    expect(ms.killer[0]).toBe(false);
    expect(ms.lives[1]).toBe(3); // Ekki killer: D12 gerir ekkert
    ms = k.applyRound(ms, 0, [S(7, 2), S(12, 2)]).modeState;
    expect(ms.killer[0]).toBe(true);
    expect(ms.lives[1]).toBe(2);
  });

  test('killer sem hittir eigin tvöfaldan missir líf', () => {
    let ms = k.init(2, { numbers: [7, 12] });
    ms.killer[0] = true;
    ms = k.applyRound(ms, 0, [S(7, 2)]).modeState;
    expect(ms.lives[0]).toBe(2);
  });

  test('sá sem stendur einn eftir vinnur; umferð klárast snemma', () => {
    const ms = k.init(3, { numbers: [7, 12, 3] });
    ms.killer[0] = true;
    ms.lives = [3, 1, 1];
    expect(k.finishesEarly(ms, 0, [S(12, 2)])).toBe(false);
    const r = k.applyRound(ms, 0, [S(12, 2), S(3, 2)]);
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([0]);
    expect(k.canThrow(r.modeState, 1)).toBe(false);
  });

  test('sjálfsmorð: annar vinnur ef þú ferð úr leik', () => {
    const ms = k.init(2, { numbers: [7, 12] });
    ms.killer[0] = true;
    ms.lives = [1, 3];
    const r = k.applyRound(ms, 0, [S(7, 2), S(12, 2)]);
    expect(r.gameOver).toBe(true);
    expect(r.winners).toEqual([1]);
  });
});

