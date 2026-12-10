/** @jest-environment jsdom */

const { getGummiAdvice } = require('../checkoutAdvice.js');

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
