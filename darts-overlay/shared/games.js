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
 * - cricket: 15-20 og Bull, merki og stig (sjá hér að neðan).
 * - killer: tala á mann, líf, killer með eigin tvöföldum (sjá hér að neðan).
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

  // ===== CRICKET =====
  // Tölur 15-20 og Bull. Einfaldur = 1 merki, tvöfaldur = 2, þrefaldur = 3;
  // 25 = 1 merki á Bull, 50 = 2. Þrjú merki loka tölu. Merki umfram það gefa stig
  // (tala x merki, Bull 25) á meðan einhver andstæðingur hefur ekki lokað henni.
  // Sá vinnur sem lokar öllu og er með jafn mörg eða fleiri stig en allir hinir.

  const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25];
  const MARK_SYMBOLS = ['·', '/', 'X', 'Ⓧ'];

  function cricketHit(d) {
    if (!d || !d.value) {
      return null;
    }
    if (d.value === 25) {
      return { index: 6, marks: 1 };
    }
    if (d.value === 50) {
      return { index: 6, marks: 2 };
    }
    const index = CRICKET_TARGETS.indexOf(d.value);
    return index === -1 ? null : { index, marks: d.multiplier || 1 };
  }

  function cricketAllClosed(ms, p) {
    return ms.marks[p].every(m => m >= 3);
  }

  function cricketHasWon(ms, p) {
    if (!cricketAllClosed(ms, p)) {
      return false;
    }
    return ms.points.every((pts, i) => i === p || ms.points[p] >= pts);
  }

  // Er talan opin fyrir einhvern andstæðing (þ.e. gefur stig)?
  function cricketOpenForOpponent(ms, p, index) {
    return ms.marks.some((m, i) => i !== p && m[index] < 3);
  }

  const cricket = {
    id: 'cricket',
    name: 'Cricket',
    previewPending: true, // Pílur í umferð geta breytt stöðu annarra (dauðar tölur)
    init(playerCount) {
      return {
        marks: Array.from({ length: playerCount }, () => new Array(7).fill(0)),
        points: new Array(playerCount).fill(0),
        dartsThrown: new Array(playerCount).fill(0),
        totalMarks: new Array(playerCount).fill(0),
      };
    },
    canThrow() {
      return true;
    },
    applyRound(ms, playerIndex, darts) {
      const next = JSON.parse(JSON.stringify(ms));
      for (const d of darts) {
        next.dartsThrown[playerIndex] += 1;
        const hit = cricketHit(d);
        if (hit) {
          const current = next.marks[playerIndex][hit.index];
          const toClose = Math.max(0, 3 - current);
          const closing = Math.min(toClose, hit.marks);
          const extra = hit.marks - closing;
          next.marks[playerIndex][hit.index] = Math.min(3, current + hit.marks);
          let counted = closing;
          if (extra > 0 && cricketOpenForOpponent(next, playerIndex, hit.index)) {
            next.points[playerIndex] += extra * CRICKET_TARGETS[hit.index];
            counted += extra;
          }
          next.totalMarks[playerIndex] += counted;
        }
        if (cricketHasWon(next, playerIndex)) {
          return { modeState: next, gameOver: true, winners: [playerIndex] };
        }
      }
      return { modeState: next, gameOver: false, winners: [] };
    },
    finishesEarly(ms, playerIndex, darts) {
      return this.applyRound(ms, playerIndex, darts).gameOver;
    },
    cells(ms, playerIndex) {
      return CRICKET_TARGETS.map((t, i) => {
        const m = ms.marks[playerIndex][i];
        return {
          label: t === 25 ? 'B' : String(t),
          text: MARK_SYMBOLS[Math.min(3, m)],
          closed: m >= 3,
          dead: ms.marks.every(row => row[i] >= 3),
        };
      });
    },
    display(ms, playerIndex) {
      const cells = this.cells(ms, playerIndex);
      const rounds = ms.dartsThrown[playerIndex] / 3;
      const mpr = rounds ? ms.totalMarks[playerIndex] / rounds : 0;
      return {
        main: String(ms.points[playerIndex]),
        sub: cells.map(c => `${c.label}${c.text}`).join(' '),
        avg: mpr,
        progress: `${cells.filter(c => c.closed).length}/7`,
        cells,
      };
    },
    heading() {
      return 'Cricket';
    },
    columns: { avg: 'MPR', progress: 'LOKAÐ', main: 'STIG' },
    cellLabels: CRICKET_TARGETS.map(t => (t === 25 ? 'B' : String(t))),
    TARGETS: CRICKET_TARGETS,
  };

  // ===== KILLER =====
  // Hver leikmaður fær sína tölu (1-20) og 3 líf (eða 5). Hittu tvöfaldan á eigin tölu til
  // að verða "killer". Killer tekur líf af andstæðingi með því að hitta tvöfaldan á tölu hans,
  // en missir sjálfur líf ef hann hittir eigin tvöfaldan. Sá sem stendur einn eftir vinnur.

  function randomNumbers(count) {
    const pool = Array.from({ length: 20 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, count);
  }

  function validNumbers(numbers, count) {
    return (
      Array.isArray(numbers) &&
      numbers.length === count &&
      numbers.every(n => Number.isInteger(n) && n >= 1 && n <= 20) &&
      new Set(numbers).size === count
    );
  }

  const killer = {
    id: 'killer',
    name: 'Killer',
    minPlayers: 2,
    previewPending: true, // Pílur virka á líf annarra
    init(playerCount, options = {}) {
      const lives = [3, 5].includes(Number(options.lives)) ? Number(options.lives) : 3;
      return {
        startLives: lives,
        numbers: validNumbers(options.numbers, playerCount)
          ? [...options.numbers]
          : randomNumbers(playerCount),
        lives: new Array(playerCount).fill(lives),
        killer: new Array(playerCount).fill(false),
        dartsThrown: new Array(playerCount).fill(0),
      };
    },
    canThrow(ms, playerIndex) {
      return ms.lives[playerIndex] > 0;
    },
    applyRound(ms, playerIndex, darts) {
      const next = JSON.parse(JSON.stringify(ms));
      const alive = () => next.lives.map((l, i) => (l > 0 ? i : -1)).filter(i => i >= 0);
      for (const d of darts) {
        if (next.lives[playerIndex] <= 0) {
          break;
        }
        next.dartsThrown[playerIndex] += 1;
        if (d.multiplier !== 2 || !(d.value >= 1 && d.value <= 20)) {
          continue; // Aðeins tvöfaldir telja
        }
        const own = next.numbers[playerIndex];
        if (d.value === own) {
          if (!next.killer[playerIndex]) {
            next.killer[playerIndex] = true;
          } else {
            next.lives[playerIndex] -= 1; // Killer sem hittir eigin tvöfaldan missir líf
          }
        } else if (next.killer[playerIndex]) {
          const victim = next.numbers.indexOf(d.value);
          if (victim !== -1 && next.lives[victim] > 0) {
            next.lives[victim] -= 1;
          }
        }
        const left = alive();
        if (left.length <= 1) {
          return { modeState: next, gameOver: true, winners: left };
        }
      }
      return { modeState: next, gameOver: false, winners: [] };
    },
    finishesEarly(ms, playerIndex, darts) {
      const r = this.applyRound(ms, playerIndex, darts);
      return r.gameOver || r.modeState.lives[playerIndex] <= 0;
    },
    display(ms, playerIndex) {
      const lives = ms.lives[playerIndex];
      const n = ms.numbers[playerIndex];
      return {
        main: lives > 0 ? '♥'.repeat(lives) : 'ÚT',
        sub:
          lives <= 0
            ? `Talan: ${n} · úr leik`
            : ms.killer[playerIndex]
              ? `Talan: ${n} · KILLER`
              : `Talan: ${n} · hittu D${n} til að verða killer`,
        avg: String(n),
        progress: lives <= 0 ? 'ÚT' : ms.killer[playerIndex] ? 'KILLER' : '–',
      };
    },
    heading(ms) {
      return `Killer · ${ms.startLives} líf`;
    },
    columns: { avg: 'TALA', progress: 'STAÐA', main: 'LÍF' },
  };

  const GAMES = { highscore, atc, shanghai, cricket, killer };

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
