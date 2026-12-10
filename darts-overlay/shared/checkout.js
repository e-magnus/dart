/**
 * Útgangsvél fyrir pílu (501/301)
 *
 * Reiknar bestu leiðina út miðað við hve margar pílur eru eftir í umferðinni,
 * í stað þess að fletta upp í fastri töflu. Notuð af stjórnborði (Gummi Lilla),
 * OBS-yfirlagi og þjóni, svo allir sýna sömu leið.
 *
 * Útgangsreglur (outMode):
 * - 'double' (sjálfgefið): enda á tvöföldum eða Bull
 * - 'single': enda á hvaða reit sem er (straight out)
 * - 'master': enda á tvöföldum, þreföldum eða Bull
 *
 * Pílur eru { n, m }: n = reitur (1-20, 25 = miðja), m = margföldun (1, 2, 3).
 * 25 x 2 = Bull (50), sem telst tvöfaldur.
 *
 * Hvernig "besta" leið er valin (lægri kostnaður er betri):
 * - Hver aukapíla kostar: færri pílur skilja eftir aukatilraun á útganginn.
 * - Einfaldur reitur er stór og ókeypis; þrefaldur kostar (lítill hringur),
 *   T20 aðeins minna því þangað er hvort sem er miðað.
 * - Tvöfaldir hafa mismunandi kostnað: D16/D20/D8 bestir (sjá DOUBLE_COST).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.PilaCheckout = api;
  }
})(typeof self !== 'undefined' ? self : this, () => {
  const OUT_MODES = ['double', 'single', 'master'];

  // Röð reita á borðinu réttsælis, frá 20 efst
  const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  // Kostnaður við að enda á hverjum tvöföldum (í tvöföldum útgangi). Jafnar tölur sem
  // helmingast vel eru bestar (D16 -> 16 -> D8 -> 8 -> D4 ...), D20 er efst.
  const DOUBLE_COST = {
    16: 0,
    20: 0.05,
    8: 0.15,
    18: 0.2,
    12: 0.2,
    10: 0.25,
    4: 0.3,
    14: 0.35,
    6: 0.4,
    2: 0.45,
    19: 0.5,
    17: 0.5,
    15: 0.55,
    13: 0.6,
    11: 0.6,
    9: 0.6,
    7: 0.65,
    5: 0.7,
    3: 0.75,
    1: 1.0,
  };
  const BULL_FINISH_COST = 1.3;
  const EXTRA_DART_COST = 1.2;
  const BOGEY_LEAVE_COST = 6;

  const DARTS = [];
  for (let n = 1; n <= 20; n++) {
    DARTS.push({ n, m: 1 }, { n, m: 2 }, { n, m: 3 });
  }
  DARTS.push({ n: 25, m: 1 }, { n: 25, m: 2 });

  // Í uppsetningu er ekki miðað á tvöfalda (nema Bull/25)
  const SETUP_TARGETS = DARTS.filter(d => d.m !== 2 || d.n === 25);

  function normalizeMode(mode) {
    return OUT_MODES.includes(mode) ? mode : 'double';
  }

  function value(d) {
    return d.n * d.m;
  }

  function label(d) {
    if (d.n === 25) {
      return d.m === 2 ? 'Bull' : '25';
    }
    if (d.m === 1) {
      return String(d.n);
    }
    return `${d.m === 2 ? 'D' : 'T'}${d.n}`;
  }

  // Má enda legg á þessari pílu?
  function isFinishingDart(d, mode = 'double') {
    mode = normalizeMode(mode);
    if (mode === 'single') {
      return true;
    }
    if (d.m === 2) {
      return true; // tvöfaldur eða Bull
    }
    return mode === 'master' && d.m === 3;
  }

  // Lægsta staða sem ekki er sprenging (bust) eftir pílu sem klárar ekki
  function minLeave(mode = 'double') {
    return normalizeMode(mode) === 'single' ? 1 : 2;
  }

  // Hve erfitt er að hitta pílu (uppsetning)
  function setupCost(d) {
    if (d.n === 25) {
      return d.m === 2 ? 1.8 : 1.2;
    }
    if (d.m === 1) {
      return 0;
    }
    if (d.m === 3) {
      return d.n === 20 ? 0.9 : 1.0; // T20 er aðalskotmarkið
    }
    return 2.0;
  }

  function finishCost(d, mode) {
    if (mode === 'double' || d.m === 2) {
      if (d.n === 25) {
        return d.m === 2 ? BULL_FINISH_COST : 1.2;
      }
      if (d.m === 2) {
        // Tvöfaldur hringur er jafn lítill og sá þrefaldi; í tvöföldum útgangi skiptir máli hver
        return mode === 'double' ? DOUBLE_COST[d.n] : 1.0;
      }
    }
    return setupCost(d); // Einfaldur/þrefaldur útgangur: bara hve erfitt er að hitta
  }

  const finishersByMode = {};
  for (const mode of OUT_MODES) {
    // Fyrir hverja tölu: auðveldasta pílan sem klárar hana
    const map = new Map();
    for (const d of DARTS) {
      if (!isFinishingDart(d, mode)) {
        continue;
      }
      const v = value(d);
      const existing = map.get(v);
      if (!existing || finishCost(d, mode) < finishCost(existing, mode)) {
        map.set(v, d);
      }
    }
    finishersByMode[mode] = map;
  }

  function maxCheckout(mode = 'double') {
    return normalizeMode(mode) === 'double' ? 170 : 180;
  }

  function clampDarts(dartsLeft) {
    const k = Number(dartsLeft);
    if (!Number.isFinite(k)) {
      return 3;
    }
    return Math.max(1, Math.min(3, Math.floor(k)));
  }

  // Jafntefli: stærri pílur fyrst (T20 á undan T18), svo stöðluð röð
  function isBetter(candidate, cost, best) {
    if (!best) {
      return true;
    }
    if (cost < best.cost - 1e-9) {
      return true;
    }
    if (cost > best.cost + 1e-9) {
      return false;
    }
    for (let i = 0; i < Math.min(candidate.length, best.darts.length); i++) {
      const a = value(candidate[i]);
      const b = value(best.darts[i]);
      if (a !== b) {
        return a > b;
      }
    }
    return false;
  }

  const checkoutMemo = new Map();

  /**
   * Besta leið út úr `score` með `dartsLeft` pílum, eða null ef ekki hægt.
   * @returns {{ darts: Array<{n,m}>, labels: string[], cost: number } | null}
   */
  function findCheckout(score, dartsLeft = 3, outMode = 'double') {
    score = Number(score);
    const mode = normalizeMode(outMode);
    const k = clampDarts(dartsLeft);
    if (!Number.isInteger(score) || score < 1 || score > maxCheckout(mode)) {
      return null;
    }
    const key = `${score}:${k}:${mode}`;
    if (checkoutMemo.has(key)) {
      return checkoutMemo.get(key);
    }

    const finishers = finishersByMode[mode];
    let best = null;
    const consider = (darts, cost) => {
      if (isBetter(darts, cost, best)) {
        best = { darts, cost };
      }
    };

    const one = finishers.get(score);
    if (one) {
      consider([one], finishCost(one, mode));
    }

    if (k >= 2) {
      for (const d1 of DARTS) {
        const after1 = score - value(d1);
        if (after1 < 1) {
          continue;
        }
        const f = finishers.get(after1);
        if (f) {
          consider([d1, f], setupCost(d1) + finishCost(f, mode) + EXTRA_DART_COST);
        }
      }
    }

    if (k >= 3) {
      for (const d1 of DARTS) {
        const after1 = score - value(d1);
        if (after1 < 1) {
          continue;
        }
        for (const d2 of DARTS) {
          const after2 = after1 - value(d2);
          if (after2 < 1) {
            continue;
          }
          const f = finishers.get(after2);
          if (f) {
            consider(
              [d1, d2, f],
              setupCost(d1) + setupCost(d2) + finishCost(f, mode) + 2 * EXTRA_DART_COST
            );
          }
        }
      }
    }

    const result = best
      ? { darts: best.darts, labels: best.darts.map(label), cost: best.cost }
      : null;
    checkoutMemo.set(key, result);
    return result;
  }

  /**
   * Bogey-tala: undir hámarksútgangi en ekki hægt að klára í einni umferð.
   * Tvöfaldur útgangur: 159, 162, 163, 165, 166, 168, 169.
   */
  function isBogey(score, outMode = 'double') {
    const mode = normalizeMode(outMode);
    return (
      Number.isInteger(score) &&
      score >= minLeave(mode) &&
      score <= maxCheckout(mode) &&
      !findCheckout(score, 3, mode)
    );
  }

  function bogeyNumbers(outMode = 'double') {
    const mode = normalizeMode(outMode);
    const list = [];
    for (let s = 1; s <= maxCheckout(mode); s++) {
      if (isBogey(s, mode)) {
        list.push(s);
      }
    }
    return list;
  }

  // Hversu góð er staðan `leave` til að byrja næstu umferð (3 pílur)?
  function leaveCost(leave, mode) {
    if (leave < minLeave(mode)) {
      return Infinity;
    }
    const c = findCheckout(leave, 3, mode);
    if (c) {
      return c.cost;
    }
    if (leave <= maxCheckout(mode)) {
      return BOGEY_LEAVE_COST;
    }
    return BOGEY_LEAVE_COST + (leave - maxCheckout(mode)) / 20;
  }

  const setupMemo = new Map();

  function planSetupInner(score, k, mode) {
    const key = `${score}:${k}:${mode}`;
    if (setupMemo.has(key)) {
      return setupMemo.get(key);
    }
    let best = null;
    for (const d of SETUP_TARGETS) {
      const rest = score - value(d);
      if (rest < minLeave(mode)) {
        continue; // Sprenging (bust), eða útgangur sem findCheckout sér um
      }
      const sub =
        k > 1
          ? planSetupInner(rest, k - 1, mode)
          : { darts: [], cost: leaveCost(rest, mode), leave: rest };
      if (!sub) {
        continue;
      }
      const cost = sub.cost + setupCost(d) * 0.3;
      const darts = [d, ...sub.darts];
      if (isBetter(darts, cost, best)) {
        best = { darts, cost, leave: sub.leave };
      }
    }
    setupMemo.set(key, best);
    return best;
  }

  /**
   * Þegar ekki er hægt að klára í þessari umferð: hvert á að kasta til að skilja eftir
   * sem besta stöðu fyrir næstu umferð?
   * @returns {{ darts, labels, leave, leaveCheckout } | null}
   */
  function planSetup(score, dartsLeft = 3, outMode = 'double') {
    score = Number(score);
    const mode = normalizeMode(outMode);
    if (!Number.isInteger(score) || score < 2) {
      return null;
    }
    const plan = planSetupInner(score, clampDarts(dartsLeft), mode);
    if (!plan) {
      return null;
    }
    return {
      darts: plan.darts,
      labels: plan.darts.map(label),
      leave: plan.leave,
      leaveCheckout: findCheckout(plan.leave, 3, mode),
    };
  }

  function neighbours(n) {
    const i = BOARD_ORDER.indexOf(n);
    if (i === -1) {
      return [];
    }
    return [BOARD_ORDER[(i + 19) % 20], BOARD_ORDER[(i + 1) % 20]];
  }

  /**
   * Stutt leið til birtingar, t.d. "T20 T18 D18", eða '' ef enginn útgangur
   */
  function formatCheckout(score, dartsLeft = 3, outMode = 'double') {
    const c = findCheckout(score, dartsLeft, outMode);
    return c ? c.labels.join(' ') : '';
  }

  // Íslensk heiti reglnanna
  const OUT_MODE_NAMES = {
    double: 'tvöfaldur útgangur',
    single: 'einfaldur útgangur',
    master: 'master útgangur',
  };

  return {
    OUT_MODES,
    OUT_MODE_NAMES,
    BOARD_ORDER,
    normalizeMode,
    value,
    label,
    isFinishingDart,
    minLeave,
    maxCheckout,
    findCheckout,
    formatCheckout,
    isBogey,
    bogeyNumbers,
    planSetup,
    neighbours,
  };
});
