const { handleNumberInput, submitRound } = require('../handlers.js');

describe('Game rules - invalid double finish bust', () => {
  beforeEach(() => {
    global.currentDarts = [];
    global.gameState = { players: [], bullUpPhase: false };
    global.addScoreToHistory = jest.fn();

    global.getCurrentDartCount = jest.fn(() => 1);
    global.getCurrentMultiplier = jest.fn(() => 1);
    global.addDartToRound = jest.fn();
    global.getCurrentRoundScore = jest.fn(() => 40);
    global.getActivePlayer = jest.fn(() => ({ score: 40 }));
    global.getActivePlayerIndex = jest.fn(() => 0);
    global.getWebSocket = jest.fn(() => null);

    global.sendBustToServer = jest.fn();
    global.resetCurrentRound = jest.fn();
    global.showBustModal = jest.fn();
    global.showToast = jest.fn();
  });

  test('shows bust modal with double/bull reason and no toast', () => {
    const result = handleNumberInput(20);

    expect(result).toBe(false);
    expect(global.showBustModal).toHaveBeenCalledWith(
      40,
      40,
      'Þú verður að enda á tvöföldum eða Bull (50)!'
    );
    expect(global.showToast).not.toHaveBeenCalled();
  });
});

describe('Game rules - bust on score 1', () => {
  beforeEach(() => {
    global.currentDarts = [{ value: 20, multiplier: 1 }];
    global.gameState = { players: [], bullUpPhase: false };
    global.addScoreToHistory = jest.fn();

    global.getCurrentDartCount = jest.fn(() => 3);
    global.getCurrentRoundScore = jest.fn(() => 31);
    global.getActivePlayerIndex = jest.fn(() => 0);
    global.getActivePlayer = jest.fn(() => ({ score: 32 }));
    global.getWebSocket = jest.fn(() => null);

    global.sendBustToServer = jest.fn();
    global.resetCurrentRound = jest.fn();
    global.showBustModal = jest.fn();
  });

  test('shows bust modal with remaining score', () => {
    const result = submitRound();

    expect(result).toBe(false);
    expect(global.showBustModal).toHaveBeenCalledWith(32, 31);
  });
});

describe('Útgangsreglur', () => {
  const { isValidFinishDart, isBustScore } = require('../handlers.js');

  afterEach(() => {
    global.gameState = { players: [], bullUpPhase: false };
  });

  test('tvöfaldur útgangur: tvöfaldur og Bull klára, ekki 25 né einfaldur', () => {
    global.gameState = { outMode: 'double' };
    expect(isValidFinishDart(16, 2)).toBe(true);
    expect(isValidFinishDart(50, 1)).toBe(true);
    expect(isValidFinishDart(25, 1)).toBe(false);
    expect(isValidFinishDart(20, 1)).toBe(false);
    expect(isValidFinishDart(20, 3)).toBe(false);
    expect(isBustScore(1)).toBe(true);
  });

  test('einfaldur útgangur: allt klárar og 1 er ekki sprenging', () => {
    global.gameState = { outMode: 'single' };
    expect(isValidFinishDart(20, 1)).toBe(true);
    expect(isValidFinishDart(25, 1)).toBe(true);
    expect(isBustScore(1)).toBe(false);
    expect(isBustScore(-1)).toBe(true);
  });

  test('master útgangur: tvöfaldur og þrefaldur klára, einfaldur ekki', () => {
    global.gameState = { outMode: 'master' };
    expect(isValidFinishDart(20, 3)).toBe(true);
    expect(isValidFinishDart(20, 2)).toBe(true);
    expect(isValidFinishDart(20, 1)).toBe(false);
    expect(isBustScore(1)).toBe(true);
  });

  test('gamall leikur án outMode telst tvöfaldur útgangur', () => {
    global.gameState = {};
    expect(isValidFinishDart(20, 1)).toBe(false);
  });
});
