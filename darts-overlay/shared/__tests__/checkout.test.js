const P = require('../checkout.js');

// Reiknar gildi leiðar og hvort hún endar á tvöföldum
function evaluate(darts) {
  const total = darts.reduce((sum, d) => sum + d.n * d.m, 0);
  const last = darts[darts.length - 1];
  return { total, endsOnDouble: last.m === 2 };
}

describe('Útgangsvél: allar leiðir eru löglegar', () => {
  test.each([1, 2, 3])('með %i pílu(m): rétt summa, endar á tvöföldum, ekki of margar pílur', k => {
    for (let score = 2; score <= 170; score++) {
      const c = P.findCheckout(score, k);
      if (!c) {
        continue;
      }
      const { total, endsOnDouble } = evaluate(c.darts);
      expect({ score, total }).toEqual({ score, total: score });
      expect(endsOnDouble).toBe(true);
      expect(c.darts.length).toBeLessThanOrEqual(k);
    }
  });

  test('bogey-tölurnar eru nákvæmlega þær sjö þekktu', () => {
    const bogeys = [];
    for (let s = 2; s <= 170; s++) {
      if (P.isBogey(s)) {
        bogeys.push(s);
      }
    }
    expect(bogeys).toEqual([159, 162, 163, 165, 166, 168, 169]);
  });

  test('hæstu útgangar eftir fjölda pílna', () => {
    expect(P.findCheckout(170, 3)).not.toBeNull();
    expect(P.findCheckout(171, 3)).toBeNull();
    expect(P.findCheckout(110, 2)).not.toBeNull();
    expect(P.findCheckout(111, 2)).toBeNull();
    expect(P.findCheckout(50, 1)).not.toBeNull();
    expect(P.findCheckout(41, 1)).toBeNull();
    expect(P.findCheckout(39, 1)).toBeNull();
  });

  test('ólöglegar stöður', () => {
    expect(P.findCheckout(1, 3)).toBeNull();
    expect(P.findCheckout(0, 3)).toBeNull();
    expect(P.findCheckout(-5, 3)).toBeNull();
    expect(P.formatCheckout(171, 3)).toBe('');
  });
});

describe('Útgangsvél: staðlaðar leiðir', () => {
  test.each([
    [170, 3, 'T20 T20 Bull'],
    [167, 3, 'T20 T19 Bull'],
    [164, 3, 'T20 T18 Bull'],
    [161, 3, 'T20 T17 Bull'],
    [160, 3, 'T20 T20 D20'],
    [150, 3, 'T20 T18 D18'],
    [141, 3, 'T20 T19 D12'],
    [131, 3, 'T20 T13 D16'],
    [110, 2, 'T20 Bull'],
    [100, 3, 'T20 D20'],
    [60, 3, '20 D20'],
    [50, 3, '18 D16'],
    [50, 1, 'Bull'],
    [40, 3, 'D20'],
    [32, 3, 'D16'],
    [17, 3, '1 D8'],
    [3, 3, '1 D1'],
  ])('%i með %i pílum = %s', (score, k, route) => {
    expect(P.formatCheckout(score, k)).toBe(route);
  });

  test('stakir reitir frekar en þrefaldir þegar það dugar', () => {
    // 52: 20 D16 (stór einfaldur) frekar en t.d. T4 D20
    expect(P.findCheckout(52, 3).darts[0].m).toBe(1);
  });

  test('færri pílur frekar en fleiri (aukatilraun á tvöfaldan)', () => {
    expect(P.findCheckout(61, 3).darts).toHaveLength(2);
  });
});

describe('Uppsetning þegar ekki er hægt að klára', () => {
  test('169 (bogey) setur upp á góðan útgang', () => {
    const plan = P.planSetup(169, 3);
    expect(plan.leave).toBe(32);
    expect(plan.leaveCheckout.labels).toEqual(['D16']);
  });

  test('aldrei sprengt (bust) í uppsetningu', () => {
    for (let s = 2; s <= 200; s++) {
      for (let k = 1; k <= 3; k++) {
        const plan = P.planSetup(s, k);
        if (plan) {
          expect(plan.leave).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  test('langt frá útgangi: T20', () => {
    expect(P.planSetup(501, 3).labels[0]).toBe('T20');
  });
});

test('nágrannar á borðinu', () => {
  expect(P.neighbours(20)).toEqual([5, 1]);
  expect(P.neighbours(16)).toEqual([7, 8]);
});

describe('Útgangsreglur í vélinni', () => {
  test.each(['single', 'master'])('%s: allar leiðir löglegar', mode => {
    for (let k = 1; k <= 3; k++) {
      for (let score = 1; score <= 180; score++) {
        const c = P.findCheckout(score, k, mode);
        if (!c) {
          continue;
        }
        const total = c.darts.reduce((sum, d) => sum + d.n * d.m, 0);
        expect(total).toBe(score);
        expect(c.darts.length).toBeLessThanOrEqual(k);
        expect(P.isFinishingDart(c.darts[c.darts.length - 1], mode)).toBe(true);
      }
    }
  });

  test('einfaldur útgangur: 1 og 20 klárast með einni pílu, 180 með þremur', () => {
    expect(P.formatCheckout(1, 1, 'single')).toBe('1');
    expect(P.formatCheckout(20, 1, 'single')).toBe('20');
    expect(P.formatCheckout(180, 3, 'single')).toBe('T20 T20 T20');
    expect(P.findCheckout(1, 3, 'double')).toBeNull();
  });

  test('master: þrefaldur klárar', () => {
    expect(P.formatCheckout(60, 1, 'master')).toBe('T20');
    expect(P.formatCheckout(60, 1, 'double')).toBe('');
  });

  test('bogey-tölur ráðast af reglu', () => {
    expect(P.bogeyNumbers('double')).toEqual([159, 162, 163, 165, 166, 168, 169]);
    expect(P.bogeyNumbers('single')).toContain(179);
    expect(P.bogeyNumbers('single')).not.toContain(170);
  });

  test('óþekkt regla telst tvöföld', () => {
    expect(P.normalizeMode('vitleysa')).toBe('double');
    expect(P.formatCheckout(40, 3, undefined)).toBe('D20');
  });
});

