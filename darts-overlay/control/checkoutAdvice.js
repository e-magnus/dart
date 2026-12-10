/**
 * Gummi Lilla – ráðgjafi fyrir óreynda pílukastara
 *
 * Byggir á útgangsvélinni (shared/checkout.js) og segir:
 * - hvert á að kasta NÆSTU pílu, miðað við hve margar pílur eru eftir í umferðinni,
 * - af hverju (hvaða tvöfaldur og hvers vegna, einfaldur vs. þrefaldur),
 * - hvað gerist ef pílan lendir í einföldum í stað þrefalds/tvöfalds.
 */

const PilaCheckoutEngine =
  typeof PilaCheckout !== 'undefined'
    ? PilaCheckout // eslint-disable-line no-undef
    : typeof require === 'function'
      ? require('../shared/checkout.js')
      : null;

// "159, 162 og 163"
function listText(numbers) {
  if (numbers.length <= 1) {
    return numbers.join('');
  }
  return `${numbers.slice(0, -1).join(', ')} og ${numbers[numbers.length - 1]}`;
}

// "með einni pílu" (þágufall)
function dartsWord(k) {
  return ['', 'einni pílu', 'tveimur pílum', 'þremur pílum'][k] || `${k} pílum`;
}

// "þarf tvær pílur" (þolfall)
function dartsAccusative(k) {
  return ['', 'eina pílu', 'tvær pílur', 'þrjár pílur'][k] || `${k} pílur`;
}

// "af þremur" (þágufall)
function countDative(k) {
  return ['', 'einni', 'tveimur', 'þremur'][k] || String(k);
}

// Þolfall: "Miðaðu á þrefaldan 20 (T20)"
function describeTarget(d) {
  if (d.n === 25) {
    return d.m === 2 ? 'Bull (miðjuna, 50)' : 'ytri miðjuna (25)';
  }
  if (d.m === 3) {
    return `þrefaldan ${d.n} (T${d.n})`;
  }
  if (d.m === 2) {
    return `tvöfaldan ${d.n} (D${d.n})`;
  }
  return `einfaldan ${d.n}`;
}

// Nefnifall: "þrefaldur 20 (T20)"
function describeDart(d) {
  if (d.n === 25) {
    return d.m === 2 ? 'Bull (miðjan, 50)' : 'ytri miðjan (25)';
  }
  if (d.m === 3) {
    return `þrefaldur ${d.n} (T${d.n})`;
  }
  if (d.m === 2) {
    return `tvöfaldur ${d.n} (D${d.n})`;
  }
  return `einfaldur ${d.n}`;
}

function routeText(checkout) {
  return checkout ? checkout.labels.join(' ') : '';
}

// Af hverju er gott að enda á þessum tvöfalda?
function doubleTip(d) {
  if (d.n === 25) {
    return 'Bull (miðjan, 50) telst tvöfaldur og má enda á henni. Ytri miðjan (25) dugar ekki.';
  }
  const n = d.n;
  if (n === 16) {
    return 'D16 er uppáhald margra: hittirðu einfaldan 16 áttu 16 eftir (D8), svo 8 (D4). Hægt að helminga sig niður.';
  }
  if (n === 20) {
    return 'D20 er efst á borðinu, þar sem T20-pílurnar lenda hvort sem er. Einfaldur 20 skilur eftir 20 (D10).';
  }
  if (n === 1) {
    return 'D1 er síðasta úrræðið: hittirðu einfaldan 1 er staðan 1, og það er sprenging (bust).';
  }
  if (n % 2 === 0) {
    return `Jöfn tala er góð: hittirðu einfaldan ${n} áttu ${n} eftir, sem er D${n / 2}.`;
  }
  return `D${n} er oddatala: hittirðu einfaldan ${n} áttu oddatölu eftir og þarft eina pílu til að jafna.`;
}

// Af hverju er gott að enda á þessari pílu, miðað við útgangsreglu?
function finishTip(d, mode) {
  if (mode === 'double') {
    return doubleTip(d);
  }
  const modeName = mode === 'single' ? 'einföldum útgangi' : 'master útgangi';
  if (d.m === 1 && d.n !== 25) {
    return `Í ${modeName} má enda á einföldum reit, og stóri einfaldi reiturinn er öruggasta skotmarkið.`;
  }
  if (d.m === 3) {
    return `Í ${modeName} má enda á þreföldum, svo T${d.n} klárar beint.`;
  }
  if (d.n === 25) {
    return d.m === 2
      ? 'Bull (miðjan, 50) klárar beint.'
      : `Í ${modeName} má enda á ytri miðjunni (25).`;
  }
  return `Í ${modeName} má líka enda á tvöföldum.`;
}

// Hvað gerist ef pílan lendir í einföldum reit í stað þess sem miðað var á?
function missText(score, d, dartsAfter, mode) {
  if (d.m === 1 || d.n === 25) {
    return null;
  }
  const leave = score - d.n;
  if (leave < PilaCheckoutEngine.minLeave(mode)) {
    return null;
  }
  const word = d.m === 3 ? 'þrefalds' : 'tvöfalds';
  const start = `Ef þú hittir einfaldan ${d.n} í stað ${word} áttu ${leave} eftir`;
  if (dartsAfter === 0) {
    return `${start}.`;
  }
  const c = PilaCheckoutEngine.findCheckout(leave, dartsAfter, mode);
  if (c) {
    return `${start}, sem er enn útgangur: ${routeText(c)}.`;
  }
  return `${start}; þá er ekki hægt að klára í þessari umferð og þú setur upp fyrir þá næstu.`;
}

/**
 * Ráð fyrir næstu pílu.
 * @param {number} score - Staða eftir pílurnar sem þegar er búið að kasta í umferðinni
 * @param {number} dartsLeft - Pílur eftir í umferðinni (1-3)
 * @returns {{ kind: string, route: string[], why: string[] } | null}
 *   kind: 'finish' (næsta píla getur klárað), 'checkout' (leið út í umferðinni),
 *         'setup' (ekki hægt að klára, setja upp), 'score' (langt í útgang)
 */
function getGummiAdvice(score, dartsLeft = 3, outMode = 'double') {
  if (!PilaCheckoutEngine || !Number.isInteger(score)) {
    return null;
  }
  const mode = PilaCheckoutEngine.normalizeMode(outMode);
  if (score < PilaCheckoutEngine.minLeave(mode)) {
    return null;
  }
  const k = Math.max(1, Math.min(3, Number(dartsLeft) || 3));
  const maxOut = PilaCheckoutEngine.maxCheckout(mode);
  const checkout = PilaCheckoutEngine.findCheckout(score, k, mode);

  // 1) Hægt að klára í þessari umferð
  if (checkout) {
    const [first, ...rest] = checkout.darts;
    const finalDart = checkout.darts[checkout.darts.length - 1];
    const why = [];

    if (rest.length === 0) {
      why.push(`Þú átt ${score} eftir: það er nákvæmlega ${describeDart(first)}.`);
      // Með aukapílur er gagnlegast að vita hvað gerist ef pílan lendir í einföldum;
      // með síðustu pílunni: af hverju þessi tvöfaldur er góður
      const miss = k > 1 ? missText(score, first, k - 1, mode) : null;
      why.push(miss || finishTip(first, mode));
      return { kind: 'finish', route: checkout.labels, why };
    }

    const afterFirst = score - PilaCheckoutEngine.value(first);
    const restRoute = rest.map(PilaCheckoutEngine.label).join(' ');
    why.push(
      `Miðaðu á ${describeTarget(first)}: þá áttu ${afterFirst} eftir, sem er ${restRoute}.`
    );
    if (first.m === 1 && first.n !== 25) {
      why.push('Einfaldi reiturinn er stór og auðvelt að hitta; óþarfi að taka áhættu á þreföldum.');
    } else {
      const miss = missText(score, first, k - 1, mode);
      if (miss) {
        why.push(miss);
      }
    }
    if (checkout.darts.length < k) {
      why.push(
        `Leiðin þarf bara ${dartsAccusative(checkout.darts.length)} af ${countDative(k)}, svo þú átt aukatilraun á ${PilaCheckoutEngine.label(finalDart)} ef fyrsta tilraunin klikkar.`
      );
    } else {
      why.push(finishTip(finalDart, mode));
    }
    return { kind: 'checkout', route: checkout.labels, why };
  }

  // 2) Ekki hægt að klára: setja upp fyrir næstu umferð eða skora
  const plan = PilaCheckoutEngine.planSetup(score, k, mode);
  if (!plan) {
    return null;
  }
  const why = [];

  if (plan.leave > maxOut) {
    why.push('Of langt í útgang: nú snýst þetta um að skora sem mest. T20 gefur 60 stig.');
    if (score <= maxOut + 180) {
      why.push(
        `Markmiðið er að komast niður fyrir ${maxOut}, en helst ekki á tölu sem ekki er hægt að klára (${listText(
          PilaCheckoutEngine.bogeyNumbers(mode)
        )}).`
      );
    } else {
      why.push('Ef aðrar pílur skyggja á T20 er T19 góður varakostur.');
    }
    return { kind: 'score', route: [plan.labels[0]], why };
  }

  if (score <= maxOut && k === 3 && PilaCheckoutEngine.isBogey(score, mode)) {
    why.push(`${score} er „bogey“-tala: hana er ekki hægt að klára í einni umferð.`);
  } else if (score <= maxOut) {
    why.push(`Ekki hægt að klára ${score} með ${dartsWord(k)}. Settu upp fyrir næstu umferð.`);
  } else {
    why.push(`${score} er of hátt til að klára núna (útgangur er mögulegur frá ${maxOut}).`);
  }

  let leaveRoute = routeText(plan.leaveCheckout);
  if (leaveRoute === String(plan.leave)) {
    leaveRoute = `einfaldur ${plan.leave}`; // "sem er 2" -> "sem er einfaldur 2"
  }
  const oneDartLeave = plan.leaveCheckout && plan.leaveCheckout.darts.length === 1;
  why.push(
    `${plan.labels.join(' ')} skilur eftir ${plan.leave}${
      leaveRoute
        ? `, sem er ${leaveRoute}${oneDartLeave && mode === 'double' ? ' (beint á tvöfaldan)' : ''}`
        : ''
    }.`
  );
  if (score <= 60) {
    why.push(
      mode === 'single'
        ? 'Passaðu að fara ekki undir 0: þá er það sprenging (bust) og umferðin telst ekki.'
        : 'Passaðu að fara ekki niður í 1 eða lægra: þá er það sprenging (bust) og umferðin telst ekki.'
    );
  }
  return { kind: 'setup', route: plan.labels, why };
}

// ===== RÁÐ Í ÖÐRUM LEIKJUM (High Score, Around the Clock, Shanghai) =====

const PilaGamesEngine =
  typeof PilaGames !== 'undefined'
    ? PilaGames // eslint-disable-line no-undef
    : typeof require === 'function'
      ? require('../shared/games.js')
      : null;

const BOARD_DIRECTIONS = [
  'efst',
  'efst til hægri',
  'hægra megin',
  'neðst til hægri',
  'neðst',
  'neðst til vinstri',
  'vinstra megin',
  'efst til vinstri',
];

// "neðst til vinstri á borðinu, milli 16 og 11"
function boardPosition(n) {
  if (n === 25 || n === 50) {
    return 'í miðju borðsins';
  }
  const order = PilaCheckoutEngine.BOARD_ORDER;
  const i = order.indexOf(n);
  if (i === -1) {
    return '';
  }
  const dir = BOARD_DIRECTIONS[Math.round((i * 18) / 45) % 8];
  const [left, right] = PilaCheckoutEngine.neighbours(n);
  return `${dir} á borðinu, milli ${left} og ${right}`;
}

function sum(darts) {
  return darts.reduce((total, d) => total + PilaGamesEngine.dartPoints(d), 0);
}

function highscoreAdvice(gameState, me, pending) {
  const ms = gameState.modeState;
  const why = ['T20 gefur 60 stig, mest sem ein píla getur gefið (Bull gefur bara 50).'];
  let route = ['T20'];

  const spilled = pending.some(d => d.value === 1 || d.value === 5);
  const onTwenty = pending.filter(d => d.value === 20).length;
  if (spilled) {
    route = ['T19'];
    why[0] =
      'Pílurnar lenda til hliðar við 20 (í 1 eða 5). Prófaðu T19: nágrannar hans, 7 og 3, gefa meira ef þú missir.';
  } else if (onTwenty >= 2) {
    why.push('Ef pílurnar þínar skyggja á T20, færðu þig á T19 frekar en að kasta í þær.');
  } else {
    why.push('Ef pílurnar lenda oft í 1 eða 5 við hliðina á 20 er T19 öruggari kostur.');
  }

  // Staðan: hvað þarf til að ná forystunni?
  const mine = ms.totals[me] + sum(pending);
  let leader = -1;
  ms.totals.forEach((t, i) => {
    if (i !== me && (leader === -1 || t > ms.totals[leader])) {
      leader = i;
    }
  });
  if (leader !== -1) {
    const diff = ms.totals[leader] - mine;
    const roundsLeft = ms.rounds - ms.roundsPlayed[me];
    const name = gameState.players[leader].name;
    if (diff > 0 && roundsLeft > 0) {
      // Nafnið í nefnifalli (nöfn beygjast og það er ekki hægt að gera rétt fyrir öll nöfn)
      why.push(
        `${name} er ${diff} stigum á undan þér: um ${Math.ceil(diff / roundsLeft)} stig í viðbót á umferð (${roundsLeft} eftir) jafna það.`
      );
    } else if (diff < 0) {
      why.push(`Þú leiðir með ${-diff} stigum.`);
    }
  }
  return { kind: 'mode', route, why };
}

function atcAdvice(gameState, me, pending) {
  const ms = gameState.modeState;
  const game = PilaGamesEngine.getGame('atc');
  const label = game.target(ms, me, pending);
  if (label === '✓') {
    return null;
  }
  const why = [];
  if (label === 'Bull') {
    why.push('Síðasta skotmarkið: Bull. Bæði ytri miðjan (25) og innri (50) teljast, svo miðaðu beint á miðjuna.');
  } else {
    const n = Number(label);
    why.push(`Næst er ${n}, ${boardPosition(n)}.`);
    why.push(
      'Allur reiturinn telst, líka mjóu hringirnir. Miðaðu á stóra einfalda hlutann milli miðju og þrefalda hringsins.'
    );
  }

  const progress = PilaGamesEngine.getGame('atc').display(ms, me, pending).progress;
  const others = gameState.players
    .map((p, i) => ({ name: p.name, p: ms.progress[i], i }))
    .filter(o => o.i !== me)
    .sort((a, b) => b.p - a.p);
  if (others.length > 0) {
    why.push(`Þú ert á ${progress}, ${others[0].name} á ${others[0].p}/21.`);
  }
  return { kind: 'mode', route: [label], why };
}

function shanghaiAdvice(gameState, me, pending) {
  const ms = gameState.modeState;
  if (ms.roundsPlayed[me] >= ms.rounds) {
    return null;
  }
  const n = ms.roundsPlayed[me] + 1;
  const dartsLeft = 3 - pending.length;
  const hit = new Set(pending.filter(d => d.value === n).map(d => d.multiplier));
  const missing = [1, 2, 3].filter(m => !hit.has(m));
  const why = [];
  let route;

  const names = { 1: `einfaldan ${n}`, 2: `tvöfaldan ${n} (D${n})`, 3: `þrefaldan ${n} (T${n})` };
  const labels = { 1: String(n), 2: `D${n}`, 3: `T${n}` };

  if (missing.length <= dartsLeft && missing.length < 3) {
    // Shanghai enn mögulegt og hafið: segja hvað vantar
    route = missing.map(m => labels[m]);
    const have = [...hit].sort().map(m => names[m].split(' (')[0]);
    why.push(
      `Þú ert með ${have.join(' og ')}. Hittu ${missing
        .map(m => names[m])
        .join(' og ')} og þú vinnur strax með Shanghai!`
    );
  } else {
    route = [`T${n}`];
    why.push(
      `Í umferð ${n} gildir bara ${n}, ${boardPosition(n)}. Pílur annars staðar gefa ekkert.`
    );
    why.push(
      `Miðaðu á T${n}: ef þú missir þrefalda hringinn lendirðu oftast í einföldum ${n}, sem telur líka.`
    );
    if (dartsLeft === 3) {
      why.push('Einfaldur, tvöfaldur og þrefaldur í sömu umferð („Shanghai“) vinnur leikinn strax.');
    }
  }

  const mine = ms.totals[me] + pending.reduce((t, d) => t + (d.value === n ? n * d.multiplier : 0), 0);
  let leader = -1;
  ms.totals.forEach((t, i) => {
    if (i !== me && (leader === -1 || t > ms.totals[leader])) {
      leader = i;
    }
  });
  if (leader !== -1 && ms.totals[leader] > mine) {
    why.push(`${gameState.players[leader].name} er ${ms.totals[leader] - mine} stigum á undan þér.`);
  }
  return { kind: 'mode', route, why };
}

function cricketLabel(t) {
  return t === 25 ? 'Bull' : `T${t}`;
}

function cricketName(t) {
  return t === 25 ? 'Bull' : String(t);
}

function cricketAdvice(gameState, me, pending) {
  const game = PilaGamesEngine.getGame('cricket');
  const ms = pending.length
    ? game.applyRound(gameState.modeState, me, pending).modeState
    : gameState.modeState;
  const T = game.TARGETS;
  const myMarks = ms.marks[me];
  const myPoints = ms.points[me];
  // Andstæðingar út frá stöðu leiksins (ekki leikmannalista, ef þetta fer úr takti)
  const opponents = ms.marks.map((m, i) => i).filter(i => i !== me);
  const bestOpp = opponents.reduce((best, i) => (best === -1 || ms.points[i] > ms.points[best] ? i : best), -1);
  const oppPoints = bestOpp === -1 ? 0 : ms.points[bestOpp];
  const why = [];
  let target = null;

  // 1) Vörn: andstæðingur hefur lokað tölu sem þú hefur ekki lokað og er ekki á eftir þér
  const threats = T.map((t, i) => i).filter(
    i => myMarks[i] < 3 && opponents.some(o => ms.marks[o][i] >= 3 && ms.points[o] >= myPoints)
  );
  // 2) Sókn: tölur sem þú hefur lokað en einhver andstæðingur ekki (gefa stig)
  const scoring = T.map((t, i) => i).filter(
    i => myMarks[i] >= 3 && opponents.some(o => ms.marks[o][i] < 3)
  );
  const open = T.map((t, i) => i).filter(i => myMarks[i] < 3);

  if (opponents.length > 0 && threats.length > 0) {
    target = threats[0];
    const o = opponents.find(x => ms.marks[x][target] >= 3);
    const oName = (gameState.players[o] && gameState.players[o].name) || `Leikmaður ${o + 1}`;
    why.push(
      `${oName} hefur lokað ${cricketName(T[target])} og getur skorað á hana. Lokaðu henni til að stöðva stigin.`
    );
  } else if (opponents.length > 0 && myPoints < oppPoints && scoring.length > 0) {
    target = scoring[0];
    why.push(
      `Þú ert ${oppPoints - myPoints} stigum á eftir. Þú hefur lokað ${cricketName(T[target])} en ekki allir hinir, svo hver píla þar gefur stig.`
    );
  } else if (open.length > 0) {
    target = open[0];
    why.push(
      `Lokaðu hæstu tölunum fyrst: ${cricketName(T[target])} er hæsta talan sem þú átt eftir og gefur flest stig seinna.`
    );
  } else if (scoring.length > 0) {
    target = scoring[0];
    why.push(
      `Þú hefur lokað öllu en þarft jafn mörg stig eða fleiri en allir hinir til að vinna. Skoraðu á ${cricketName(T[target])}.`
    );
  } else {
    return null;
  }

  const t = T[target];
  const need = Math.max(0, 3 - myMarks[target]);
  if (t === 25) {
    why.push('Miðaðu á miðjuna: ytri miðjan (25) gefur 1 merki, innri (50) gefur 2.');
  } else if (need > 0) {
    why.push(
      `Þú þarft ${need} merki á ${t}. T${t} gefur 3 merki í einu, og ef þú missir þrefalda hringinn lendirðu oftast í einföldum ${t} sem gefur 1.`
    );
  } else {
    why.push(`T${t} gefur ${3 * t} stig, einfaldur ${t} gefur ${t}.`);
  }
  return { kind: 'mode', route: [cricketLabel(t)], why };
}

function killerAdvice(gameState, me, pending) {
  const game = PilaGamesEngine.getGame('killer');
  const ms = pending.length
    ? game.applyRound(gameState.modeState, me, pending).modeState
    : gameState.modeState;
  if (ms.lives[me] <= 0) {
    return null;
  }
  const own = ms.numbers[me];
  const opponents = ms.numbers
    .map((n, i) => ({
      i,
      name: (gameState.players[i] && gameState.players[i].name) || `Leikmaður ${i + 1}`,
      n,
      lives: ms.lives[i],
      killer: ms.killer[i],
    }))
    .filter(o => o.i !== me && o.lives > 0);
  const why = [];

  if (!ms.killer[me]) {
    why.push(
      `Hittu D${own}, tvöfaldan á þinni tölu, til að verða killer. Tvöfaldi hringurinn er ysti mjói hringurinn, ${boardPosition(own)}.`
    );
    const threats = opponents.filter(o => o.killer);
    if (threats.length > 0) {
      why.push(
        `${threats.map(o => o.name).join(' og ')} ${threats.length === 1 ? 'er' : 'eru'} þegar killer og ${
          threats.length === 1 ? 'getur' : 'geta'
        } tekið líf af þér.`
      );
    } else {
      why.push('Enginn andstæðinga þinna er orðinn killer ennþá, svo enginn getur tekið líf af þér strax.');
    }
    return { kind: 'mode', route: [`D${own}`], why };
  }

  if (opponents.length === 0) {
    return null;
  }
  // Hættulegast fyrst: aðrir killerar, svo fæst líf
  const victim = [...opponents].sort(
    (a, b) => Number(b.killer) - Number(a.killer) || a.lives - b.lives
  )[0];
  why.push(
    `Skotmark: ${victim.name} (D${victim.n}, ${boardPosition(victim.n)}), sem á ${victim.lives} líf eftir.`
  );
  if (victim.killer) {
    why.push(`${victim.name} er líka killer og getur tekið líf af þér. Aðrir killerar eru hættulegastir, svo byrjaðu á þeim.`);
  } else if (victim.lives === 1) {
    why.push('Eitt líf eftir: ein píla í viðbót og sá leikmaður er úr leik.');
  }
  why.push(`Varastu D${own}: killer sem hittir eigin tvöfaldan missir sjálfur líf.`);
  return { kind: 'mode', route: [`D${victim.n}`], why };
}

/**
 * Ráð í öðrum leikjum en X01.
 * @param {object} gameState - staða frá þjóni (gameMode, modeState, players)
 * @param {number} playerIndex - leikmaðurinn sem kastar
 * @param {Array} pendingDarts - pílur sem búið er að kasta í umferðinni ({ value, multiplier })
 */
function getModeAdvice(gameState, playerIndex, pendingDarts = []) {
  if (!PilaGamesEngine || !gameState || !gameState.modeState || gameState.gameOver) {
    return null;
  }
  if (pendingDarts.length >= 3) {
    return null;
  }
  switch (gameState.gameMode) {
    case 'highscore':
      return highscoreAdvice(gameState, playerIndex, pendingDarts);
    case 'atc':
      return atcAdvice(gameState, playerIndex, pendingDarts);
    case 'shanghai':
      return shanghaiAdvice(gameState, playerIndex, pendingDarts);
    case 'cricket':
      return cricketAdvice(gameState, playerIndex, pendingDarts);
    case 'killer':
      return killerAdvice(gameState, playerIndex, pendingDarts);
    default:
      return null;
  }
}

// Export for testing (Node.js environment)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getGummiAdvice,
    getModeAdvice,
    boardPosition,
    describeDart,
    describeTarget,
    doubleTip,
    finishTip,
  };
}
