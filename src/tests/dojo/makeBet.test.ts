import { betUnitsForTrueCount } from '../../engine/betting/betRamp';
import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  betBankrollLine,
  betCountLabel,
  betStageDoneLine,
  betSumLine,
  betTrueCountLine,
  betUnitDollars,
  chipCounts,
  chipsForAmount,
  chipsTotal,
  dollarsLabel,
  judgeBet,
  MAKE_BET_MAX_CHIPS,
  MAKE_BET_TRUE_COUNT_MAX,
  MAKE_BET_TRUE_COUNT_MIN,
  makeBetAsk,
  makeBetPool,
  makeBetTrueCounts,
  nextBetAsk,
} from '../../engine/dojo/makeBet';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  __setMakeBetRngForTests,
  MAKE_BET_NEXT_STAGE_MS,
  MAKE_BET_RIGHT_BEAT_MS,
  MAKE_BET_WRONG_BEAT_MS,
  useMakeBetStore,
} from '../../stores/makeBetStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useMakeBetStore.getState();
const CHIPS = [5, 25, 100];

/** Pushes the right money into the circle. */
function pushRight(): void {
  const { ask, spec } = store();
  for (const chip of chipsForAmount(ask!.amount, spec!.chips)) {
    expect(store().addChip(chip)).toBe(true);
  }
}

/** Pushes money that is one small chip over. */
function pushWrong(): void {
  pushRight();
  expect(store().addChip(store().spec!.chips[0])).toBe(true);
}

/** Bets every bet right until the stage ends (status leaves 'playing'). */
function playStageRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 2000) {
    if (store().judging) {
      jest.advanceTimersByTime(100);
      continue;
    }
    pushRight();
    expect(store().betIt()).toBe(true);
  }
}

describe('make the bet — the bets', () => {
  it('the units are the bet ramp’s own, and the bet is units × bankroll ÷ 1,000', () => {
    for (const bankroll of [5000, 10000, 25000]) {
      for (const ask of makeBetPool([bankroll])) {
        expect(ask.units).toBe(betUnitsForTrueCount(ask.trueCount));
        expect(ask.unit).toBe(bankroll / 1000);
        expect(ask.amount).toBe(betUnitsForTrueCount(ask.trueCount) * (bankroll / 1000));
        expect(ask.key).toBe(`${bankroll}/${ask.amount}`);
      }
    }
    expect(betUnitDollars(10000)).toBe(10);
    expect(makeBetAsk(10000, 4)).toEqual({
      key: '10000/30',
      bankroll: 10000,
      trueCount: 4,
      units: 3,
      unit: 10,
      amount: 30,
    });
  });

  it('true counts run from −1 to +10, so the 1-unit floor and the 8-unit cap both come up', () => {
    expect(MAKE_BET_TRUE_COUNT_MIN).toBe(-1);
    expect(MAKE_BET_TRUE_COUNT_MAX).toBe(10);
    expect(makeBetTrueCounts()).toEqual([-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(makeBetAsk(5000, -1).amount).toBe(5);
    expect(makeBetAsk(5000, 2).amount).toBe(5);
    expect(makeBetAsk(5000, 3).amount).toBe(10);
    expect(makeBetAsk(5000, 9).amount).toBe(40);
    expect(makeBetAsk(5000, 10).amount).toBe(40);
    expect(makeBetAsk(25000, 10).amount).toBe(200);
    expect(makeBetPool([5000, 10000])).toHaveLength(24);
  });

  it('every bet of the level can be made from its chips', () => {
    const spec = trainingLevelSpec(4, 3);
    if (spec.mode !== 'game' || spec.game !== 'makeBet') {
      throw new Error('Map 4 level 3 is not Make the Bet');
    }
    for (const { bankrolls } of spec.stages) {
      for (const ask of makeBetPool(bankrolls)) {
        const chips = chipsForAmount(ask.amount, spec.chips);
        expect(chipsTotal(chips)).toBe(ask.amount);
        expect(chips.length).toBeLessThanOrEqual(MAKE_BET_MAX_CHIPS);
        expect(judgeBet(ask, chips)).toBe(true);
      }
    }
  });

  it('never asks the bet before, and a stage of twelve reaches the floor and the cap', () => {
    for (const bankrolls of [[5000], [5000, 10000], [5000, 10000, 25000]]) {
      for (let seed = 1; seed <= 60; seed++) {
        const rng = seededRng(seed);
        const used = new Set<number>();
        const asks = [];
        let last: string | undefined;
        for (let n = 0; n < 12; n++) {
          const ask = nextBetAsk(bankrolls, rng, last, used);
          expect(ask.key).not.toBe(last);
          expect(bankrolls).toContain(ask.bankroll);
          expect(ask.trueCount).toBeGreaterThanOrEqual(-1);
          expect(ask.trueCount).toBeLessThanOrEqual(10);
          used.add(ask.trueCount);
          last = ask.key;
          asks.push(ask);
        }
        expect(asks.some((ask) => ask.units === 1)).toBe(true);
        expect(asks.some((ask) => ask.units === 8)).toBe(true);
      }
    }
    // Even with every true count used, the bet before is not asked again.
    const all = new Set(makeBetTrueCounts());
    for (let seed = 1; seed <= 40; seed++) {
      expect(nextBetAsk([5000], seededRng(seed), '5000/5', all).key).not.toBe('5000/5');
    }
  });

  it('only the total matters, not which chips make it', () => {
    const ask = makeBetAsk(10000, 4);
    expect(judgeBet(ask, [25, 5])).toBe(true);
    expect(judgeBet(ask, [5, 5, 5, 5, 5, 5])).toBe(true);
    expect(judgeBet(ask, [5, 25])).toBe(true);
    expect(judgeBet(ask, [25])).toBe(false);
    expect(judgeBet(ask, [25, 5, 5])).toBe(false);
    expect(judgeBet(ask, [])).toBe(false);
    expect(chipsForAmount(30, CHIPS)).toEqual([25, 5]);
    expect(chipsForAmount(200, CHIPS)).toEqual([100, 100]);
    expect(chipsForAmount(175, CHIPS)).toEqual([100, 25, 25, 25]);
    expect(chipCounts([5, 25, 5], CHIPS)).toEqual([
      { value: 5, count: 2 },
      { value: 25, count: 1 },
      { value: 100, count: 0 },
    ]);
  });

  it('says it in plain words', () => {
    const ask = makeBetAsk(10000, 4);
    expect(dollarsLabel(10000)).toBe('$10,000');
    expect(dollarsLabel(5)).toBe('$5');
    expect(dollarsLabel(0)).toBe('$0');
    expect(betCountLabel(4)).toBe('+4');
    expect(betCountLabel(0)).toBe('0');
    expect(betCountLabel(-1)).toBe('−1');
    expect(betBankrollLine(ask)).toBe('BANKROLL $10,000');
    expect(betTrueCountLine(ask)).toBe('TRUE COUNT +4');
    expect(betSumLine(ask)).toBe('+4 → 3 UNITS × $10 = $30');
    expect(betSumLine(makeBetAsk(5000, -1))).toBe('−1 → 1 UNIT × $5 = $5');
    const stages = [{ bankrolls: [5000] }, { bankrolls: [5000, 10000] }];
    expect(betStageDoneLine(stages, 0, 12)).toBe('12 BETS MADE. BANKROLLS UP TO $10,000 NEXT.');
    expect(betStageDoneLine(stages, 1, 12)).toBe('12 BETS MADE.');
  });
});

describe('make the bet — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setMakeBetRngForTests(seededRng(7));
    store().load(4, 3);
  });

  afterEach(() => {
    store().reset();
    __setMakeBetRngForTests();
    jest.useRealTimers();
  });

  it('is Ganymede level 3: twelve bets a star, bigger bankrolls each star, three strikes, no clock', () => {
    expect(trainingLevelSpec(4, 3)).toMatchObject({
      mode: 'game',
      game: 'makeBet',
      perStage: 12,
      stages: [{ bankrolls: [5000] }, { bankrolls: [5000, 10000] }, { bankrolls: [5000, 10000, 25000] }],
      chips: [5, 25, 100],
      strikes: 3,
      unit: 'BETS',
    });
    expect(store().spec?.game).toBe('makeBet');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().ask).toBeNull();
    expect(store().chips).toHaveLength(0);
  });

  it('begin asks the first bet on an empty circle', () => {
    store().begin();
    const { ask, chips, target, clock } = store();
    expect(store().status).toBe('playing');
    expect(ask!.bankroll).toBe(5000);
    expect(ask!.amount).toBe(betUnitsForTrueCount(ask!.trueCount) * 5);
    expect(chips).toEqual([]);
    expect(target).toBe(12);
    expect(clock).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('chips go into the circle and come back out', () => {
    store().begin();
    expect(store().addChip(5)).toBe(true);
    expect(store().addChip(25)).toBe(true);
    expect(store().addChip(5)).toBe(true);
    expect(store().chips).toEqual([5, 25, 5]);
    // Not a chip of this level.
    expect(store().addChip(50)).toBe(false);
    expect(store().removeChip(5)).toBe(true);
    expect(store().chips).toEqual([5, 25]);
    expect(store().removeChip(100)).toBe(false);
    expect(store().clearChips()).toBe(true);
    expect(store().chips).toEqual([]);
    expect(store().clearChips()).toBe(false);
    for (let n = 0; n < MAKE_BET_MAX_CHIPS; n++) {
      expect(store().addChip(5)).toBe(true);
    }
    expect(store().addChip(5)).toBe(false);
    expect(store().misses).toBe(0);
  });

  it('an empty circle is not a bet: no strike', () => {
    store().begin();
    expect(store().betIt()).toBe(false);
    expect(store().misses).toBe(0);
    expect(store().result).toBeNull();
    expect(store().judging).toBe(false);
  });

  it('the right money counts, shows the sum for a beat, then a new bet comes up', () => {
    store().begin();
    const first = store().ask!;
    pushRight();
    expect(store().betIt()).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().judging).toBe(true);
    expect(store().result).toMatchObject({ right: true, line: betSumLine(first), total: first.amount });
    // No move is taken during the beat.
    expect(store().addChip(5)).toBe(false);
    expect(store().removeChip(5)).toBe(false);
    expect(store().clearChips()).toBe(false);
    expect(store().betIt()).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(MAKE_BET_RIGHT_BEAT_MS - 1);
    expect(store().judging).toBe(true);
    jest.advanceTimersByTime(1);
    expect(store().judging).toBe(false);
    expect(store().result).toBeNull();
    expect(store().chips).toEqual([]);
    expect(store().ask!.key).not.toBe(first.key);
  });

  it('any chips that make the money are right', () => {
    store().begin();
    const { amount } = store().ask!;
    for (let n = 0; n < amount / 5; n++) {
      store().addChip(5);
    }
    expect(store().betIt()).toBe(true);
  });

  it('the wrong money is a strike: the sum shows, then a new bet on a clear circle', () => {
    store().begin();
    const first = store().ask!;
    pushWrong();
    expect(store().betIt()).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().judging).toBe(true);
    expect(store().result).toMatchObject({ right: false, line: betSumLine(first), total: first.amount + 5 });
    expect(store().betIt()).toBe(false);
    expect(store().misses).toBe(1);
    jest.advanceTimersByTime(MAKE_BET_WRONG_BEAT_MS - 1);
    expect(store().ask).toEqual(first);
    jest.advanceTimersByTime(1);
    expect(store().status).toBe('playing');
    expect(store().judging).toBe(false);
    expect(store().result).toBeNull();
    expect(store().chips).toEqual([]);
    expect(store().ask!.key).not.toBe(first.key);
    expect(store().progress).toBe(0);
  });

  it('a strike past the limit ends the run as failed, with no timers left', () => {
    store().begin();
    for (let n = 0; n < 3; n++) {
      pushWrong();
      expect(store().betIt()).toBe(false);
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(MAKE_BET_WRONG_BEAT_MS);
    }
    pushWrong();
    expect(store().betIt()).toBe(false);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(store().result?.right).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().addChip(5)).toBe(false);
    expect(store().betIt()).toBe(false);
    expect(store().misses).toBe(4);
  });

  it('there is no clock: waiting costs nothing', () => {
    store().begin();
    jest.advanceTimersByTime(10 * 60 * 1000);
    expect(store().status).toBe('playing');
    expect(store().misses).toBe(0);
    expect(store().clock).toBeNull();
  });

  it('a perfect run: a star a stage, a pause at the clear, then level complete', () => {
    const spec = store().spec!;
    store().begin();
    playStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    expect(store().result?.right).toBe(true);
    jest.advanceTimersByTime(MAKE_BET_NEXT_STAGE_MS);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect([5000, 10000]).toContain(store().ask!.bankroll);
    expect(store().chips).toEqual([]);
    expect(store().judging).toBe(false);
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(4, 3)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().status).toBe('playing');
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    // The core sends a clearing run to the count check when the level has one.
    expect(store().status).toBe(spec.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(4, 3)]).toBe(3);
  });

  it('a whole run never asks the same bet twice running, and stays on the stage’s bankrolls', () => {
    const spec = store().spec!;
    store().begin();
    let last: string | undefined;
    let guard = 0;
    while (store().status !== 'levelComplete' && store().status !== 'countCheck' && guard++ < 5000) {
      const state = store();
      if (state.status === 'cleared') {
        state.keepGoing();
      } else if (state.status === 'playing' && !state.judging) {
        expect(state.ask!.key).not.toBe(last);
        expect(spec.stages[state.stage].bankrolls).toContain(state.ask!.bankroll);
        last = state.ask!.key;
        pushRight();
        expect(store().betIt()).toBe(true);
      } else {
        jest.advanceTimersByTime(100);
      }
    }
    expect(store().stars).toBe(3);
  });

  it('Stop at the clear banks two stars', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(MAKE_BET_NEXT_STAGE_MS);
    playStageRight();
    store().stopRun();
    expect(store().stars).toBe(2);
    expect(['countCheck', 'levelComplete']).toContain(store().status);
  });

  it('moves outside play are ignored', () => {
    expect(store().addChip(5)).toBe(false);
    expect(store().clearChips()).toBe(false);
    expect(store().betIt()).toBe(false);
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().addChip(5)).toBe(false);
    expect(store().betIt()).toBe(false);
    expect(store().misses).toBe(0);
  });
});
