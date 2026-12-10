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

