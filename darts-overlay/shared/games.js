/**
 * Aðrir leikir en X01 (501/301)
 *
 * Hver leikur er hrein föll yfir `modeState` (engin hliðaráhrif), svo þjónninn
 * getur ákveðið stöðuna og stjórnborð og yfirlag birt hana með sömu reglum.
 *
 * Pílur eru á sama sniði og talnaborðið: { value, multiplier }
 *   value 1-20, 25 (ytri miðja), 50 (Bull) eða 0 (missir); multiplier 1, 2 eða 3.
 *
 * Leikir:
 * - highscore: flest stig eftir N umferðir (sjálfgefið 7). Jafntefli mögulegt.
 * - atc (Around the Clock): hitta 1, 2, ... 20 og svo Bull, í röð. Hvaða hluti reitsins
 *   sem er telst (einfaldur, tvöfaldur, þrefaldur); 25 og 50 teljast báðar Bull.
 *   Sá sem klárar fyrstur vinnur.
 * - shanghai: 7 umferðir (eða 20); í umferð N gildir bara reitur N (einfaldur = N,
 *   tvöfaldur = 2N, þrefaldur = 3N). Einfaldur, tvöfaldur og þrefaldur á skotmarkið í
 *   sömu umferð ("Shanghai") vinnur strax. Annars flest stig; jafntefli mögulegt.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.PilaGames = api;
  }
})(typeof self !== 'undefined' ? self : this, () => {
  const MAX_DARTS_PER_ROUND = 3;

  function dartPoints(d) {
    if (!d || !d.value) {
      return 0;
    }
    if (d.value === 25 || d.value === 50) {
      return d.value;
    }
    return d.value * (d.multiplier || 1);
  }

  function dartLabel(d) {
    if (!d || !d.value) {
      return '0';
    }
    if (d.value === 50) {
      return 'Bull';
    }
    if (d.value === 25) {
      return '25';
    }
    if (d.multiplier === 3) {
      return `T${d.value}`;
    }
    if (d.multiplier === 2) {
      return `D${d.value}`;
    }
    return String(d.value);
  }

  // Sannreyna og staðla pílur úr skilaboðum (ógildar pílur -> null)
  function normalizeDarts(darts) {
    if (!Array.isArray(darts) || darts.length === 0 || darts.length > MAX_DARTS_PER_ROUND) {
      return null;
    }
    const result = [];
    for (const raw of darts) {
      const value = Number(raw && raw.value);
      const multiplier = Number((raw && raw.multiplier) || 1);
      if (!Number.isInteger(value) || ![1, 2, 3].includes(multiplier)) {
        return null;
      }
      const isNumber = value >= 1 && value <= 20;
      const isBull = value === 25 || value === 50;
      if (!(value === 0 || isNumber || isBull)) {
        return null;
      }
      if (!isNumber && multiplier !== 1) {
        return null; // Ekki til tvöfaldur/þrefaldur 25, 50 eða 0
      }
      result.push({ value, multiplier });
    }
    return result;
  }

  // ===== HIGH SCORE =====

  const highscore = {
    id: 'highscore',
    name: 'High Score',
    init(playerCount, options = {}) {
      const rounds = [7, 10].includes(Number(options.rounds)) ? Number(options.rounds) : 7;
      return {
        rounds,
        totals: new Array(playerCount).fill(0),
        roundsPlayed: new Array(playerCount).fill(0),
        dartsThrown: new Array(playerCount).fill(0),
      };
    },
    canThrow(ms, playerIndex) {
      return ms.roundsPlayed[playerIndex] < ms.rounds;
    },
    applyRound(ms, playerIndex, darts) {
      const next = JSON.parse(JSON.stringify(ms));
      next.totals[playerIndex] += darts.reduce((sum, d) => sum + dartPoints(d), 0);
      next.roundsPlayed[playerIndex] += 1;
      next.dartsThrown[playerIndex] += darts.length;

      const done = next.roundsPlayed.every(r => r >= next.rounds);
      if (!done) {
        return { modeState: next, gameOver: false, winners: [] };
      }
      const best = Math.max(...next.totals);
      const winners = next.totals.map((t, i) => (t === best ? i : -1)).filter(i => i >= 0);
      return { modeState: next, gameOver: true, winners };
    },
    // Er umferðinni sjálfkrafa lokið áður en þrjár pílur eru komnar? (aldrei í High Score)
    finishesEarly() {
      return false;
    },
    display(ms, playerIndex, pendingDarts = []) {
      const pending = pendingDarts.reduce((sum, d) => sum + dartPoints(d), 0);
      const round = Math.min(ms.roundsPlayed[playerIndex] + 1, ms.rounds);
      const darts = ms.dartsThrown[playerIndex];
      const avg = darts ? (ms.totals[playerIndex] / darts) * 3 : 0;
      return {
        main: String(ms.totals[playerIndex] + pending),
        sub:
          ms.roundsPlayed[playerIndex] >= ms.rounds
            ? `Búinn · ${ms.rounds} umferðir`
            : `Umferð ${round} af ${ms.rounds}`,
        avg,
        progress: `${ms.roundsPlayed[playerIndex]}/${ms.rounds}`,
      };
    },
    heading(ms) {
      return `High Score · ${ms.rounds} umferðir`;
    },
    columns: { avg: 'AVG', progress: 'UMFERÐ', main: 'STIG' },
  };

  // ===== AROUND THE CLOCK =====

  const ATC_TARGETS = 21; // 1..20 og Bull

  function atcTargetLabel(progress) {
    if (progress >= ATC_TARGETS) {
      return '✓';
    }
    return progress === 20 ? 'Bull' : String(progress + 1);
  }

  function atcHits(progress, d) {
    if (progress >= ATC_TARGETS || !d || !d.value) {
      return false;
    }
    if (progress === 20) {
      return d.value === 25 || d.value === 50;
    }
    return d.value === progress + 1;
  }

  // Framvinda eftir pílur (stoppar þegar Bull er hitt)
  function atcAdvance(progress, darts) {
    let p = progress;
    for (const d of darts) {
      if (atcHits(p, d)) {
        p += 1;
      }
      if (p >= ATC_TARGETS) {
        break;
      }
    }
    return p;
  }

  const atc = {
    id: 'atc',
    name: 'Around the Clock',
    init(playerCount) {
      return {
        progress: new Array(playerCount).fill(0),
        dartsThrown: new Array(playerCount).fill(0),
        hits: new Array(playerCount).fill(0),
      };
    },
    canThrow(ms, playerIndex) {
      return ms.progress[playerIndex] < ATC_TARGETS;
    },
    applyRound(ms, playerIndex, darts) {
      const next = JSON.parse(JSON.stringify(ms));
      const before = next.progress[playerIndex];
      const after = atcAdvance(before, darts);
      next.progress[playerIndex] = after;
      next.hits[playerIndex] += after - before;
      next.dartsThrown[playerIndex] += darts.length;
      if (after >= ATC_TARGETS) {
        return { modeState: next, gameOver: true, winners: [playerIndex] };
      }
      return { modeState: next, gameOver: false, winners: [] };
    },
    finishesEarly(ms, playerIndex, darts) {
      return atcAdvance(ms.progress[playerIndex], darts) >= ATC_TARGETS;
    },
    display(ms, playerIndex, pendingDarts = []) {
      const p = atcAdvance(ms.progress[playerIndex], pendingDarts);
      const darts = ms.dartsThrown[playerIndex] + pendingDarts.length;
      const hits = ms.hits[playerIndex] + (p - ms.progress[playerIndex]);
      const rate = darts ? Math.round((hits / darts) * 100) : 0;
      return {
        main: atcTargetLabel(p),
        sub: p >= ATC_TARGETS ? 'Búinn!' : `Næst: ${atcTargetLabel(p)} · ${p}/21 · ${rate}% hitt`,
        avg: rate,
        progress: `${p}/21`,
      };
    },
    heading() {
      return 'Around the Clock · 1–20 og Bull';
    },
    columns: { avg: 'HITT %', progress: 'NÁÐ', main: 'NÆST' },
    target(ms, playerIndex, pendingDarts = []) {
      return atcTargetLabel(atcAdvance(ms.progress[playerIndex], pendingDarts));
    },
  };

  // ===== SHANGHAI =====

  function isShanghai(target, darts) {
    const hits = new Set(darts.filter(d => d.value === target).map(d => d.multiplier));
    return hits.has(1) && hits.has(2) && hits.has(3);
  }

  function shanghaiPoints(target, darts) {
    return darts.reduce((sum, d) => sum + (d.value === target ? target * d.multiplier : 0), 0);
  }

  const shanghai = {
    id: 'shanghai',
    name: 'Shanghai',
    init(playerCount, options = {}) {
      const rounds = [7, 20].includes(Number(options.rounds)) ? Number(options.rounds) : 7;
      return {
        rounds,
        totals: new Array(playerCount).fill(0),
        roundsPlayed: new Array(playerCount).fill(0),
        dartsThrown: new Array(playerCount).fill(0),
        shanghaiBy: null, // Leikmaður sem vann með Shanghai
      };
    },
    target(ms, playerIndex) {
      return Math.min(ms.roundsPlayed[playerIndex] + 1, ms.rounds);
    },
    canThrow(ms, playerIndex) {
      return ms.roundsPlayed[playerIndex] < ms.rounds;
    },
    applyRound(ms, playerIndex, darts) {
      const next = JSON.parse(JSON.stringify(ms));
      const target = next.roundsPlayed[playerIndex] + 1;
      next.totals[playerIndex] += shanghaiPoints(target, darts);
      next.roundsPlayed[playerIndex] += 1;
      next.dartsThrown[playerIndex] += darts.length;

      if (isShanghai(target, darts)) {
        next.shanghaiBy = playerIndex;
        return { modeState: next, gameOver: true, winners: [playerIndex] };
      }
      const done = next.roundsPlayed.every(r => r >= next.rounds);
      if (!done) {
        return { modeState: next, gameOver: false, winners: [] };
      }
      const best = Math.max(...next.totals);
      const winners = next.totals.map((t, i) => (t === best ? i : -1)).filter(i => i >= 0);
      return { modeState: next, gameOver: true, winners };
    },
    finishesEarly() {
      return false; // Shanghai þarf þrjár pílur hvort sem er
    },
    display(ms, playerIndex, pendingDarts = []) {
      const target = Math.min(ms.roundsPlayed[playerIndex] + 1, ms.rounds);
      const finished = ms.roundsPlayed[playerIndex] >= ms.rounds;
      const pending = finished ? 0 : shanghaiPoints(target, pendingDarts);
      return {
        main: String(ms.totals[playerIndex] + pending),
        sub:
          ms.shanghaiBy === playerIndex
            ? 'SHANGHAI!'
            : finished
              ? `Búinn · ${ms.rounds} umferðir`
              : `Skotmark: ${target} · umferð ${target} af ${ms.rounds}`,
        avg: finished ? '–' : String(target),
        progress: `${ms.roundsPlayed[playerIndex]}/${ms.rounds}`,
      };
    },
    heading(ms) {
      return `Shanghai · ${ms.rounds} umferðir`;
    },
    columns: { avg: 'SKOTMARK', progress: 'UMFERÐ', main: 'STIG' },
  };

  const GAMES = { highscore, atc, shanghai };

  function getGame(mode) {
    return GAMES[mode] || null;
  }

  return {
    GAMES,
    getGame,
    dartPoints,
    dartLabel,
    normalizeDarts,
    isShanghai,
    ATC_TARGETS,
  };
});
