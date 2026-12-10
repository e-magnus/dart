/** @jest-environment jsdom */

const { getGummiAdvice, getModeAdvice, boardPosition } = require('../checkoutAdvice.js');
const G = require('../../shared/games.js');

describe('Gummi Lilla – ráð miðað við pílur eftir', () => {
  test('100 með þremur pílum: T20 og D20, með aukatilraun', () => {
    const a = getGummiAdvice(100, 3);
    expect(a.kind).toBe('checkout');
    expect(a.route).toEqual(['T20', 'D20']);
    expect(a.why.join(' ')).toContain('aukatilraun');
  });

  test('100 með einni pílu: ekki hægt að klára, setja upp á 40', () => {
    const a = getGummiAdvice(100, 1);
    expect(a.kind).toBe('setup');
    expect(a.route).toEqual(['T20']);
    expect(a.why.join(' ')).toContain('skilur eftir 40');
  });

  test('beint á tvöfaldan með aukapílum: útskýrir hvað gerist ef einfaldur hittist', () => {
    const a = getGummiAdvice(40, 3);
    expect(a.kind).toBe('finish');
    expect(a.route).toEqual(['D20']);
    expect(a.why.join(' ')).toContain('Ef þú hittir einfaldan 20');
    expect(a.why.join(' ')).toContain('D10');
  });

  test('síðasta pílan á tvöfaldan: útskýrir af hverju sá tvöfaldi', () => {
    const a = getGummiAdvice(32, 1);
    expect(a.route).toEqual(['D16']);
    expect(a.why.join(' ')).toContain('helminga');
  });

  test('þrefaldur í uppsetningu: segir hvað gerist ef bara einfaldur hittist', () => {
    const a = getGummiAdvice(100, 3);
    expect(a.why.join(' ')).toContain('einfaldan 20 í stað þrefalds áttu 80 eftir');
  });

  test('einfaldur reitur: útskýrir að hann sé öruggari', () => {
    const a = getGummiAdvice(50, 3);
    expect(a.route).toEqual(['18', 'D16']);
    expect(a.why.join(' ')).toContain('Einfaldi reiturinn er stór');
  });

  test('bogey-tala er útskýrð', () => {
    const a = getGummiAdvice(169, 3);
    expect(a.kind).toBe('setup');
    expect(a.why[0]).toContain('bogey');
  });

  test('langt frá útgangi: skora sem mest á T20', () => {
    const a = getGummiAdvice(501, 3);
    expect(a.kind).toBe('score');
    expect(a.route).toEqual(['T20']);
  });

  test('lágar tölur: varar við sprengingu (bust)', () => {
    const a = getGummiAdvice(45, 1);
    expect(a.why.join(' ')).toContain('bust');
  });

  test('ógild staða skilar null', () => {
    expect(getGummiAdvice(1, 3)).toBeNull();
    expect(getGummiAdvice(0, 3)).toBeNull();
  });

  test('ráð eru til fyrir allar stöður 2–501 og allan fjölda pílna', () => {
    for (let s = 2; s <= 501; s++) {
      for (let k = 1; k <= 3; k++) {
        const a = getGummiAdvice(s, k);
        expect(a).not.toBeNull();
        expect(a.route.length).toBeGreaterThan(0);
        expect(a.why.length).toBeGreaterThan(0);
      }
    }
  });

  test('einfaldur útgangur: 20 með síðustu pílu er einfaldur 20', () => {
    const a = getGummiAdvice(20, 1, 'single');
    expect(a.kind).toBe('finish');
    expect(a.route).toEqual(['20']);
    expect(a.why.join(' ')).toContain('einföldum útgangi');
  });

  test('einfaldur útgangur: 1 er útgangur, ekki sprenging', () => {
    expect(getGummiAdvice(1, 1, 'single').route).toEqual(['1']);
    expect(getGummiAdvice(1, 1, 'double')).toBeNull();
  });

  test('master útgangur: 60 er T20', () => {
    const a = getGummiAdvice(60, 1, 'master');
    expect(a.route).toEqual(['T20']);
    expect(a.why.join(' ')).toContain('master útgangi');
  });

  test('ráð fyrir allar stöður í öllum reglum', () => {
    for (const mode of ['double', 'single', 'master']) {
      const min = mode === 'single' ? 1 : 2;
      for (let s = min; s <= 501; s++) {
        for (let k = 1; k <= 3; k++) {
          const a = getGummiAdvice(s, k, mode);
          expect(a).not.toBeNull();
          expect(a.route.length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('Gummi Lilla – aðrir leikir', () => {
  const players = [{ name: 'Gummi' }, { name: 'Sigga' }];
  const d = (value, multiplier = 1) => ({ value, multiplier });

  test('High Score: T20, en T19 ef pílurnar lenda í 1 eða 5', () => {
    const ms = G.getGame('highscore').init(2);
    const state = { gameMode: 'highscore', modeState: ms, players };
    expect(getModeAdvice(state, 0, []).route).toEqual(['T20']);
    expect(getModeAdvice(state, 0, [d(1), d(5)]).route).toEqual(['T19']);
  });

  test('High Score: segir hvað þarf til að ná forystunni', () => {
    const ms = G.getGame('highscore').init(2);
    ms.totals = [100, 200];
    const a = getModeAdvice({ gameMode: 'highscore', modeState: ms, players }, 0, []);
    expect(a.why.join(' ')).toContain('Sigga er 100 stigum á undan þér');
  });

  test('Around the Clock: næsta tala og hvar hún er', () => {
    const ms = G.getGame('atc').init(2);
    ms.progress[0] = 13;
    const a = getModeAdvice({ gameMode: 'atc', modeState: ms, players }, 0, []);
    expect(a.route).toEqual(['14']);
    expect(a.why[0]).toContain('vinstra megin');
    // Pílur í umferðinni færa skotmarkið
    expect(getModeAdvice({ gameMode: 'atc', modeState: ms, players }, 0, [d(14)]).route).toEqual(['15']);
  });

  test('Shanghai: þrefaldur, og það sem vantar þegar Shanghai er mögulegt', () => {
    const ms = G.getGame('shanghai').init(2);
    ms.roundsPlayed = [2, 2];
    const state = { gameMode: 'shanghai', modeState: ms, players };
    expect(getModeAdvice(state, 0, []).route).toEqual(['T3']);
    const a = getModeAdvice(state, 0, [d(3), d(3, 2)]);
    expect(a.route).toEqual(['T3']);
    expect(a.why[0]).toContain('Shanghai');
    // Ekki lengur mögulegt eftir missi
    expect(getModeAdvice(state, 0, [d(7), d(3)]).why[0]).toContain('gildir bara 3');
  });

  test('engin ráð eftir leikslok eða í X01', () => {
    const ms = G.getGame('highscore').init(1);
    expect(getModeAdvice({ gameMode: 'highscore', modeState: ms, players, gameOver: true }, 0, [])).toBeNull();
    expect(getModeAdvice({ gameMode: 'x01', modeState: null, players }, 0, [])).toBeNull();
  });

  test('staðsetning á borði', () => {
    expect(boardPosition(20)).toBe('efst á borðinu, milli 5 og 1');
    expect(boardPosition(3)).toBe('neðst á borðinu, milli 17 og 19');
    expect(boardPosition(6)).toBe('hægra megin á borðinu, milli 13 og 10');
  });
});

describe('Gummi Lilla – Cricket og Killer', () => {
  const players = [{ name: 'Gummi' }, { name: 'Sigga' }, { name: 'Jón' }];
  const d = (value, multiplier = 1) => ({ value, multiplier });

  test('Cricket: byrja á T20', () => {
    const ms = G.getGame('cricket').init(2);
    expect(getModeAdvice({ gameMode: 'cricket', modeState: ms, players }, 0, []).route).toEqual(['T20']);
  });

  test('Cricket: vörn þegar andstæðingur skorar á opna tölu', () => {
    const c = G.getGame('cricket');
    let ms = c.init(2);
    ms = c.applyRound(ms, 0, [d(20, 3)]).modeState;
    ms = c.applyRound(ms, 1, [d(19, 3), d(19, 3)]).modeState;
    const a = getModeAdvice({ gameMode: 'cricket', modeState: ms, players }, 0, []);
    expect(a.route).toEqual(['T19']);
    expect(a.why[0]).toContain('Sigga hefur lokað 19');
  });

  test('Cricket: á eftir í stigum með stigatölu -> skora', () => {
    const c = G.getGame('cricket');
    const ms = c.init(2);
    ms.marks[0] = [3, 0, 0, 0, 0, 0, 0];
    ms.marks[1] = [0, 3, 3, 3, 3, 3, 3];
    ms.points = [0, 0];
    // Sigga hefur lokað 19-B en á engin stig; Gummi er ekki á eftir -> vörn á 19 (ekki ógn: stig jöfn -> ógn)
    let a = getModeAdvice({ gameMode: 'cricket', modeState: ms, players }, 0, []);
    expect(a.route).toEqual(['T19']);
    ms.points = [0, 10];
    ms.marks[1] = [0, 0, 0, 0, 0, 0, 0];
    a = getModeAdvice({ gameMode: 'cricket', modeState: ms, players }, 0, []);
    expect(a.route).toEqual(['T20']);
    expect(a.why[0]).toContain('stigum á eftir');
  });

  test('Killer: fyrst eigin tvöfaldur, svo hættulegasti andstæðingur', () => {
    const k = G.getGame('killer');
    const ms = k.init(3, { numbers: [7, 12, 3] });
    let a = getModeAdvice({ gameMode: 'killer', modeState: ms, players }, 0, []);
    expect(a.route).toEqual(['D7']);
    ms.killer = [true, true, false];
    ms.lives = [3, 3, 1];
    a = getModeAdvice({ gameMode: 'killer', modeState: ms, players }, 0, []);
    expect(a.route).toEqual(['D12']); // Sigga er killer: hættulegri en Jón með 1 líf
    expect(a.why.join(' ')).toContain('Varastu D7');
  });

  test('Killer: pílur í umferð teknar með (orðinn killer eftir D7)', () => {
    const ms = G.getGame('killer').init(2, { numbers: [7, 12] });
    const a = getModeAdvice({ gameMode: 'killer', modeState: ms, players }, 0, [d(7, 2)]);
    expect(a.route).toEqual(['D12']);
  });
});

