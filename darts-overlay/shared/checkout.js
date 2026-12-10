/**
 * Útgangsvél fyrir pílu (501/301, double-out)
 *
 * Reiknar bestu leiðina út miðað við hve margar pílur eru eftir í umferðinni,
 * í stað þess að fletta upp í fastri töflu. Notuð af stjórnborði (Gummi Lilla),
 * OBS-yfirlagi og þjóni, svo allir sýna sömu leið.
 *
 * Pílur eru { n, m }: n = reitur (1-20, 25 = miðja), m = margföldun (1, 2, 3).
 * 25 x 2 = Bull (50), sem telst tvöfaldur og má enda á.
 *
 * Hvernig "besta" leið er valin (lægri kostnaður er betri):
 * - Hver aukapíla kostar: færri pílur skilja eftir aukatilraun á tvöfaldinn.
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
  // Röð reita á borðinu réttsælis, frá 20 efst
  const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  // Kostnaður við að enda á hverjum tvöföldum. Jafnar tölur sem helmingast vel eru bestar
  // (D16 -> 16 -> D8 -> 8 -> D4 ...), D20 er efst og þangað fara pílurnar hvort sem er.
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

  function value(d) {
    return d.n * d.m;
  }

  function isFinishingDart(d) {
    return d.m === 2;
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

  function finishCost(d) {
    return d.n === 25 ? BULL_FINISH_COST : DOUBLE_COST[d.n];
  }

  const finishByValue = new Map(DARTS.filter(isFinishingDart).map(d => [value(d), d]));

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
  function findCheckout(score, dartsLeft = 3) {
    score = Number(score);
    const k = clampDarts(dartsLeft);
    if (!Number.isInteger(score) || score < 2 || score > 170) {
      return null;
    }
    const key = `${score}:${k}`;
    if (checkoutMemo.has(key)) {
      return checkoutMemo.get(key);
    }

    let best = null;
    const consider = (darts, cost) => {
      if (isBetter(darts, cost, best)) {
        best = { darts, cost };
      }
    };

    const one = finishByValue.get(score);
    if (one) {
      consider([one], finishCost(one));
    }

    if (k >= 2) {
      for (const d1 of DARTS) {
        const f = finishByValue.get(score - value(d1));
        if (f) {
          consider([d1, f], setupCost(d1) + finishCost(f) + EXTRA_DART_COST);
        }
      }
    }

    if (k >= 3) {
      for (const d1 of DARTS) {
        const after1 = score - value(d1);
        if (after1 < 2) {
          continue;
        }
        for (const d2 of DARTS) {
          const f = finishByValue.get(after1 - value(d2));
          if (f) {
            consider(
              [d1, d2, f],
              setupCost(d1) + setupCost(d2) + finishCost(f) + 2 * EXTRA_DART_COST
            );
          }
        }
      }
    }

    const result = best ? { darts: best.darts, labels: best.darts.map(label), cost: best.cost } : null;
    checkoutMemo.set(key, result);
    return result;
  }

  /**
   * Bogey-tala: undir 170 en ekki hægt að klára í einni umferð (159, 162, 163, 165, 166, 168, 169)
   */
  function isBogey(score) {
    return Number.isInteger(score) && score >= 2 && score <= 170 && !findCheckout(score, 3);
  }

  // Hversu góð er staðan `leave` til að byrja næstu umferð (3 pílur)?
  function leaveCost(leave) {
    if (leave < 2) {
      return Infinity;
    }
    const c = findCheckout(leave, 3);
    if (c) {
      return c.cost;
    }
    if (leave <= 170) {
      return BOGEY_LEAVE_COST;
    }
    return BOGEY_LEAVE_COST + (leave - 170) / 20;
  }

  const setupMemo = new Map();

  function planSetupInner(score, k) {
    const key = `${score}:${k}`;
    if (setupMemo.has(key)) {
      return setupMemo.get(key);
    }
    let best = null;
    for (const d of SETUP_TARGETS) {
      const rest = score - value(d);
      if (rest < 2) {
        continue; // Bust (eða 0 án tvöfalds)
      }
      const sub = k > 1 ? planSetupInner(rest, k - 1) : { darts: [], cost: leaveCost(rest), leave: rest };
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
  function planSetup(score, dartsLeft = 3) {
    score = Number(score);
    if (!Number.isInteger(score) || score < 2) {
      return null;
    }
    const plan = planSetupInner(score, clampDarts(dartsLeft));
    if (!plan) {
      return null;
    }
    return {
      darts: plan.darts,
      labels: plan.darts.map(label),
      leave: plan.leave,
      leaveCheckout: findCheckout(plan.leave, 3),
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
  function formatCheckout(score, dartsLeft = 3) {
    const c = findCheckout(score, dartsLeft);
    return c ? c.labels.join(' ') : '';
  }

  return {
    BOARD_ORDER,
    value,
    label,
    findCheckout,
    formatCheckout,
    isBogey,
    planSetup,
    neighbours,
  };
});
