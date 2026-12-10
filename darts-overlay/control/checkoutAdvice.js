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

const BOGEY_NUMBERS_TEXT = '159, 162, 163, 165, 166, 168 og 169';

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

// Hvað gerist ef pílan lendir í einföldum reit í stað þess sem miðað var á?
function missText(score, d, dartsAfter) {
  if (d.m === 1 || d.n === 25) {
    return null;
  }
  const leave = score - d.n;
  if (leave < 2) {
    return null;
  }
  const word = d.m === 3 ? 'þrefalds' : 'tvöfalds';
  const start = `Ef þú hittir einfaldan ${d.n} í stað ${word} áttu ${leave} eftir`;
  if (dartsAfter === 0) {
    return `${start}.`;
  }
  const c = PilaCheckoutEngine.findCheckout(leave, dartsAfter);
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
function getGummiAdvice(score, dartsLeft = 3) {
  if (!PilaCheckoutEngine || !Number.isInteger(score) || score < 2) {
    return null;
  }
  const k = Math.max(1, Math.min(3, Number(dartsLeft) || 3));
  const checkout = PilaCheckoutEngine.findCheckout(score, k);

  // 1) Hægt að klára í þessari umferð
  if (checkout) {
    const [first, ...rest] = checkout.darts;
    const finalDart = checkout.darts[checkout.darts.length - 1];
    const why = [];

    if (rest.length === 0) {
      why.push(`Þú átt ${score} eftir: það er nákvæmlega ${describeDart(first)}.`);
      // Með aukapílur er gagnlegast að vita hvað gerist ef pílan lendir í einföldum;
      // með síðustu pílunni: af hverju þessi tvöfaldur er góður
      const miss = k > 1 ? missText(score, first, k - 1) : null;
      why.push(miss || doubleTip(first));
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
      const miss = missText(score, first, k - 1);
      if (miss) {
        why.push(miss);
      }
    }
    if (checkout.darts.length < k) {
      why.push(
        `Leiðin þarf bara ${dartsAccusative(checkout.darts.length)} af ${countDative(k)}, svo þú átt aukatilraun á ${PilaCheckoutEngine.label(finalDart)} ef fyrsta tilraunin klikkar.`
      );
    } else {
      why.push(doubleTip(finalDart));
    }
    return { kind: 'checkout', route: checkout.labels, why };
  }

  // 2) Ekki hægt að klára: setja upp fyrir næstu umferð eða skora
  const plan = PilaCheckoutEngine.planSetup(score, k);
  if (!plan) {
    return null;
  }
  const why = [];

  if (plan.leave > 170) {
    why.push('Of langt í útgang: nú snýst þetta um að skora sem mest. T20 gefur 60 stig.');
    if (score <= 350) {
      why.push(
        `Markmiðið er að komast niður fyrir 170, en helst ekki á tölu sem ekki er hægt að klára (${BOGEY_NUMBERS_TEXT}).`
      );
    } else {
      why.push('Ef aðrar pílur skyggja á T20 er T19 góður varakostur.');
    }
    return { kind: 'score', route: [plan.labels[0]], why };
  }

  if (score <= 170 && k === 3 && PilaCheckoutEngine.isBogey(score)) {
    why.push(`${score} er „bogey“-tala: hana er ekki hægt að klára í einni umferð.`);
  } else if (score <= 170) {
    why.push(`Ekki hægt að klára ${score} með ${dartsWord(k)}. Settu upp fyrir næstu umferð.`);
  } else {
    why.push(`${score} er of hátt til að klára núna (útgangur er mögulegur frá 170).`);
  }

  const leaveRoute = routeText(plan.leaveCheckout);
  const oneDartLeave = plan.leaveCheckout && plan.leaveCheckout.darts.length === 1;
  why.push(
    `${plan.labels.join(' ')} skilur eftir ${plan.leave}${
      leaveRoute ? `, sem er ${leaveRoute}${oneDartLeave ? ' (beint á tvöfaldan)' : ''}` : ''
    }.`
  );
  if (score <= 60) {
    why.push('Passaðu að fara ekki niður í 1 eða lægra: þá er það sprenging (bust) og umferðin telst ekki.');
  }
  return { kind: 'setup', route: plan.labels, why };
}

// Export for testing (Node.js environment)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getGummiAdvice, describeDart, describeTarget, doubleTip };
}
