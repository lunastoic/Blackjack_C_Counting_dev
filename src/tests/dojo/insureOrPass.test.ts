import { CARDS_PER_DECK } from '../../engine/cards/deck';
import { trueCount } from '../../engine/counting/trueCount';
import { trainingLevelSpec } from '../../engine/dojo';
import { betterShoeDeckChoices } from '../../engine/dojo/betterShoe';
import {
  dealInsureCall,
  INSURE_MAX_TRUE,
  INSURE_MIN_TRUE,
  insureAnswer,
  InsureCall,
  insureCountLine,
  insureReason,
  insureRunningRange,
  insureTrueCount,
  sameInsureCall,
} from '../../engine/dojo/insureOrPass';
import { seededRng } from '../../engine/shoe/rng';
import { shouldTakeInsurance } from '../../engine/strategy/indexPlays';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  __setInsureOrPassRngForTests,
  INSURE_RIGHT_MS,
  INSURE_WRONG_MS,
  useInsureOrPassStore,
} from '../../stores/insureOrPassStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useInsureOrPassStore.getState();

function callOf(showTrue: boolean, runningCount: number, decksLeft: number): InsureCall {
  const count = insureTrueCount(runningCount, decksLeft);
  return {
    showTrue,
    runningCount,
    decksLeft,
    trueCount: count,
    dealer: dealInsureCall(true, 6, () => 0).dealer,
    answer: insureAnswer(count),
  };
}

describe('insure or pass — the calls', () => {
  it('answers with the index play: insure at +3 or higher, pass below', () => {
    for (let count = -6; count <= 10; count++) {
      expect(insureAnswer(count)).toBe(shouldTakeInsurance(count) ? 'insure' : 'pass');
    }
    expect(insureAnswer(2)).toBe('pass');
    expect(insureAnswer(3)).toBe('insure');
  });

  it('takes the true count from the repo helper, rounding down', () => {
    expect(insureTrueCount(8, 3)).toBe(2);
    expect(insureTrueCount(9, 3)).toBe(3);
    expect(insureTrueCount(9, 2.5)).toBe(3);
    expect(insureTrueCount(-1, 2)).toBe(-1);
    for (const decks of betterShoeDeckChoices(6)) {
      for (let running = -8; running <= 40; running++) {
        expect(insureTrueCount(running, decks)).toBe(trueCount(running, decks * CARDS_PER_DECK));
      }
      for (let target = INSURE_MIN_TRUE; target <= INSURE_MAX_TRUE; target++) {
        const { low, high } = insureRunningRange(target, decks);
        expect(insureTrueCount(low, decks)).toBe(target);
        expect(insureTrueCount(high, decks)).toBe(target);
        expect(insureTrueCount(low - 1, decks)).toBe(target - 1);
        expect(insureTrueCount(high + 1, decks)).toBe(target + 1);
      }
    }
  });

  for (const showTrue of [true, false]) {
    it(`deals calls from −1 to +6, half of them insure, many at the edge (${showTrue ? 'true count' : 'running count'})`, () => {
      const random = seededRng(showTrue ? 5 : 6);
      let previous: InsureCall | null = null;
      const seen = new Set<number>();
      let insures = 0;
      let edge = 0;
      let nearMiss = 0;
      const deals = 2000;
      for (let i = 0; i < deals; i++) {
        const call = dealInsureCall(showTrue, 6, random, previous);
        expect(call.showTrue).toBe(showTrue);
        expect(call.dealer.rank).toBe('A');
        expect(call.trueCount).toBeGreaterThanOrEqual(INSURE_MIN_TRUE);
        expect(call.trueCount).toBeLessThanOrEqual(INSURE_MAX_TRUE);
        expect(betterShoeDeckChoices(6)).toContain(call.decksLeft);
        expect(Number.isInteger(call.runningCount)).toBe(true);
        expect(call.trueCount).toBe(trueCount(call.runningCount, call.decksLeft * CARDS_PER_DECK));
        expect(call.answer).toBe(shouldTakeInsurance(call.trueCount) ? 'insure' : 'pass');
        if (previous) {
          expect(sameInsureCall(call, previous)).toBe(false);
        }
        seen.add(call.trueCount);
        insures += call.answer === 'insure' ? 1 : 0;
        edge += call.trueCount === 2 || call.trueCount === 3 ? 1 : 0;
        // The division rounds down across the edge: one more and it would be +3.
        nearMiss += call.trueCount === 2 && insureTrueCount(call.runningCount + 1, call.decksLeft) === 3 ? 1 : 0;
        previous = call;
      }
      expect(seen.size).toBe(INSURE_MAX_TRUE - INSURE_MIN_TRUE + 1);
      expect(insures / deals).toBeGreaterThan(0.42);
      expect(insures / deals).toBeLessThan(0.58);
      expect(edge / deals).toBeGreaterThan(0.4);
      if (!showTrue) {
        expect(nearMiss).toBeGreaterThan(deals * 0.05);
      }
    });
  }

  it('never repeats a call even on a stuck rng', () => {
    for (const showTrue of [true, false]) {
      for (const stuck of [0, 0.5, 0.999999]) {
        const first = dealInsureCall(showTrue, 6, () => stuck);
        const second = dealInsureCall(showTrue, 6, () => stuck, first);
        expect(sameInsureCall(first, second)).toBe(false);
        expect(second.trueCount).toBeGreaterThanOrEqual(INSURE_MIN_TRUE);
        expect(second.trueCount).toBeLessThanOrEqual(INSURE_MAX_TRUE);
        expect(second.answer).toBe(insureAnswer(second.trueCount));
      }
    }
  });

  it('writes the count line and the reason', () => {
    expect(insureCountLine(callOf(true, 9, 3))).toBe('TRUE COUNT +3');
    expect(insureCountLine(callOf(true, -2, 2))).toBe('TRUE COUNT −1');
    expect(insureCountLine(callOf(false, 9, 2.5))).toBe('RUNNING COUNT +9 · 2½ DECKS LEFT');
    expect(insureCountLine(callOf(false, 3, 1))).toBe('RUNNING COUNT +3 · 1 DECK LEFT');
    expect(insureReason(callOf(true, 4, 2))).toBe('+2 IS UNDER +3: PASS');
    expect(insureReason(callOf(true, 8, 2))).toBe('+4 IS +3 OR HIGHER: INSURE');
    expect(insureReason(callOf(true, 0, 2))).toBe('0 IS UNDER +3: PASS');
    expect(insureReason(callOf(false, 8, 3))).toBe('+8 ÷ 3 = +2: PASS');
    expect(insureReason(callOf(false, 9, 2.5))).toBe('+9 ÷ 2½ = +3: INSURE');
  });
});

describe('insure or pass — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setInsureOrPassRngForTests(seededRng(9));
    store().load(5, 1);
  });

  afterEach(() => {
    store().reset();
    __setInsureOrPassRngForTests();
    jest.useRealTimers();
  });

  /** A stage's first clock starts a tick after the stage goes live. */
  const tick = () => jest.advanceTimersByTime(1);

  const wrongMove = () => (store().call!.answer === 'insure' ? 'pass' : 'insure');

  /** Answers right until the stage is over (status leaves 'playing'). */
  function playStageRight(): void {
    let guard = 0;
    while (store().status === 'playing' && guard++ < 500) {
      if (store().result) {
        jest.advanceTimersByTime(INSURE_RIGHT_MS);
        continue;
      }
      expect(store().answer(store().call!.answer)).toBe(true);
    }
  }

  it('is Titan Mirage level 1: three stages of fifteen calls, two strikes', () => {
    expect(trainingLevelSpec(5, 1)).toMatchObject({
      mode: 'game',
      game: 'insureOrPass',
      perStage: 15,
      strikes: 2,
      unit: 'CALLS',
    });
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(15);
    expect(store().call).toBeNull();
  });

  it('begins with the true count on the felt and no clock', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().call!.showTrue).toBe(true);
    tick();
    expect(store().clock).toBeNull();
    jest.advanceTimersByTime(60000);
    expect(store().misses).toBe(0);
  });

  it('a right call counts, shows the reason, then deals a new call', () => {
    store().begin();
    const first = store().call!;
    expect(store().answer(first.answer)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
    expect(store().result).toEqual({ move: first.answer, right: true, reason: insureReason(first) });
    // A second answer while the reason shows does nothing.
    expect(store().answer(first.answer)).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(INSURE_RIGHT_MS - 1);
    expect(store().result).not.toBeNull();
    jest.advanceTimersByTime(1);
    expect(store().result).toBeNull();
    expect(sameInsureCall(store().call!, first)).toBe(false);
  });

  it('a wrong call is a strike, does not count, and holds the reason longer', () => {
    store().begin();
    const serial = store().dealSerial;
    const first = store().call!;
    expect(store().answer(wrongMove())).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result).toMatchObject({ right: false, reason: insureReason(first) });
    jest.advanceTimersByTime(INSURE_RIGHT_MS);
    expect(store().result).not.toBeNull();
    jest.advanceTimersByTime(INSURE_WRONG_MS - INSURE_RIGHT_MS);
    expect(store().status).toBe('playing');
    expect(store().result).toBeNull();
    expect(store().dealSerial).toBe(serial + 1);
  });

  it('strikes past the limit end the run as failed', () => {
    store().begin();
    for (let i = 0; i < 2; i++) {
      store().answer(wrongMove());
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(INSURE_WRONG_MS);
    }
    store().answer(wrongMove());
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(3);
    expect(store().stars).toBe(0);
    // Nothing more is dealt.
    const serial = store().dealSerial;
    jest.advanceTimersByTime(10000);
    expect(store().dealSerial).toBe(serial);
    expect(store().status).toBe('failed');
  });

  it('a perfect run goes through the three stages to 3 stars and level complete', () => {
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().stars).toBe(1);

    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().call!.showTrue).toBe(false);
    tick();
    expect(store().clock).toBeNull();
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);

    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().call!.showTrue).toBe(true);
    tick();
    expect(store().clock?.durationMs).toBe(2000);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    // The level has no count check, so the core goes straight to level complete.
    expect(store().spec!.countCheck).toBeFalsy();
    expect(store().status).toBe('levelComplete');
    expect(store().clock).toBeNull();
  });

  it('stopping after the second star ends the run with 2 stars', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1400);
    playStageRight();
    expect(store().status).toBe('cleared');
    store().stopRun();
    expect(store().status).toBe('levelComplete');
    expect(store().stars).toBe(2);
  });

  describe('the third stage, on the clock', () => {
    beforeEach(() => {
      store().begin();
      playStageRight();
      jest.advanceTimersByTime(1400);
      playStageRight();
      store().keepGoing();
      tick();
    });

    it('stops the clock while the reason shows and restarts it with the next call', () => {
      expect(store().clock?.durationMs).toBe(2000);
      store().answer(store().call!.answer);
      expect(store().clock).toBeNull();
      jest.advanceTimersByTime(INSURE_RIGHT_MS);
      expect(store().result).toBeNull();
      expect(store().clock?.durationMs).toBe(2000);
    });

    it('running out of time is a strike and moves to the next call', () => {
      const serial = store().dealSerial;
      const call = store().call!;
      jest.advanceTimersByTime(1998);
      expect(store().misses).toBe(0);
      jest.advanceTimersByTime(2);
      expect(store().misses).toBe(1);
      expect(store().progress).toBe(0);
      expect(store().result).toEqual({ move: null, right: false, reason: `TOO SLOW. ${insureReason(call)}` });
      expect(store().clock).toBeNull();
      jest.advanceTimersByTime(INSURE_WRONG_MS);
      expect(store().dealSerial).toBe(serial + 1);
      expect(store().clock?.durationMs).toBe(2000);
    });

    it('three timeouts end the run, with the two stars kept', () => {
      for (let i = 0; i < 3; i++) {
        jest.advanceTimersByTime(2000 + INSURE_WRONG_MS);
      }
      // A run that already cleared the level ends as complete, not failed.
      expect(store().status).toBe('levelComplete');
      expect(store().misses).toBe(3);
      expect(store().stars).toBe(2);
    });
  });
});
