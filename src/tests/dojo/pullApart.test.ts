import { CHART_UP_RANKS, chartPlay, chartRow, trainingLevelSpec } from '../../engine/dojo';
import {
  dealPullPair,
  PULL_PAIR_VALUES,
  pullApartAnswer,
  pullApartReason,
  pullPairKind,
  pullSplitRange,
  pullStageValues,
} from '../../engine/dojo/pullApart';
import { blackjackValue } from '../../engine/cards/card';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { __setPullApartRngForTests, PULL_APART_FEEDBACK_MS, usePullApartStore } from '../../stores/pullApartStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => usePullApartStore.getState();

describe('pull apart — the pairs', () => {
  it('answers with the chart: split where the chart splits, keep everywhere else', () => {
    for (const decks of [1, 2, 6] as const) {
      for (const value of PULL_PAIR_VALUES) {
        for (const up of CHART_UP_RANKS) {
          const book = chartPlay({ kind: 'pair', value }, up, { decks }) === 'split' ? 'split' : 'keep';
          expect(pullApartAnswer(value, up, decks)).toBe(book);
        }
      }
    }
  });

  it('sorts the pairs into the ones that never depend on the dealer and the ones that do', () => {
    expect(pullStageValues(0, 2)).toEqual([5, 8, 10, 11]);
    expect(pullStageValues(1, 2)).toEqual([2, 3, 4, 6, 7, 9]);
    expect(pullStageValues(2, 2)).toEqual(PULL_PAIR_VALUES);
    expect(pullPairKind(8, 2)).toBe('always');
    expect(pullPairKind(11, 2)).toBe('always');
    expect(pullPairKind(10, 2)).toBe('never');
    expect(pullPairKind(5, 2)).toBe('never');
  });

  it('deals real pairs for each stage, with the book answer, never the same spot twice running', () => {
    const random = seededRng(11);
    for (const stage of [0, 1, 2]) {
      let previous: ReturnType<typeof dealPullPair> | null = null;
      const seen = new Set<number>();
      let splits = 0;
      const deals = 600;
      for (let i = 0; i < deals; i++) {
        const pair = dealPullPair(stage, 2, random, previous);
        expect(pullStageValues(stage, 2)).toContain(pair.value);
        expect(pair.cards[0].rank).toBe(pair.cards[1].rank);
        expect(pair.cards[0].suit).not.toBe(pair.cards[1].suit);
        expect(blackjackValue(pair.cards[0].rank)).toBe(pair.value);
        expect(blackjackValue(pair.dealer.rank)).toBe(blackjackValue(pair.up));
        expect(pair.answer).toBe(pullApartAnswer(pair.value, pair.up, 2));
        if (previous) {
          expect(pair.value === previous.value && pair.up === previous.up).toBe(false);
        }
        seen.add(pair.value);
        splits += pair.answer === 'split' ? 1 : 0;
        previous = pair;
      }
      expect(seen.size).toBe(pullStageValues(stage, 2).length);
      // Split and keep each come up about half the time.
      expect(splits / deals).toBeGreaterThan(0.4);
      expect(splits / deals).toBeLessThan(0.6);
    }
  });

  it('never repeats a spot even on a stuck rng', () => {
    for (const stage of [0, 1, 2]) {
      const first = dealPullPair(stage, 2, () => 0);
      const second = dealPullPair(stage, 2, () => 0, first);
      expect(second.value === first.value && second.up === first.up).toBe(false);
      expect(pullStageValues(stage, 2)).toContain(second.value);
    }
  });

  it('gives the reason off the chart', () => {
    expect(pullApartReason(8, 2)).toBe('TWO 8s: ALWAYS SPLIT.');
    expect(pullApartReason(11, 2)).toBe('TWO ACES: ALWAYS SPLIT.');
    expect(pullApartReason(10, 2)).toBe('TWO 10s: NEVER SPLIT. 20 IS A WINNER.');
    expect(pullApartReason(5, 2)).toBe('TWO 5s: PLAY IT AS 10.');
    expect(pullApartReason(6, 2)).toBe('6s SPLIT AGAINST 2 TO 7.');
    expect(pullApartReason(6, 6)).toBe('6s SPLIT AGAINST 2 TO 6.');
    expect(pullApartReason(4, 2)).toBe('4s SPLIT AGAINST 5 AND 6.');
    expect(pullApartReason(9, 2)).toBe('9s SPLIT AGAINST 2 TO 6, 8 AND 9.');
    // The ranges are the chart's own split columns.
    for (const value of pullStageValues(1, 2)) {
      const row = chartRow({ kind: 'pair', value }, { decks: 2 });
      const firstSplit = CHART_UP_RANKS[row.indexOf('split')];
      expect(pullSplitRange(value, 2).startsWith(firstSplit)).toBe(true);
    }
  });
});

describe('pull apart — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setPullApartRngForTests(seededRng(9));
    store().load(2, 3);
  });

  afterEach(() => {
    store().reset();
    __setPullApartRngForTests();
    jest.useRealTimers();
  });

  /** The first pair's clock starts a tick after the stage goes live. */
  const startClock = () => jest.advanceTimersByTime(1);

  const wrongMove = () => (store().pair!.answer === 'split' ? 'keep' : 'split');

  /** Answers right until the stage is over (status leaves 'playing'). */
  function playStageRight(): void {
    let guard = 0;
    while (store().status === 'playing' && guard++ < 500) {
      if (store().result) {
        jest.advanceTimersByTime(PULL_APART_FEEDBACK_MS);
        continue;
      }
      expect(store().answer(store().pair!.answer)).toBe(true);
    }
  }

  it('is Io Inferno level 3: three stages of twelve pairs, three strikes, on a clock', () => {
    expect(trainingLevelSpec(2, 3)).toMatchObject({ mode: 'game', game: 'pullApart', pairsPerStage: 12, strikes: 3 });
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(12);
    expect(store().pair).toBeNull();
  });

  it('begins with a pair that never depends on the dealer, and starts its clock', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(pullStageValues(0, 2)).toContain(store().pair!.value);
    startClock();
    expect(store().clock?.durationMs).toBe(9000);
  });

  it('a right answer counts, shows the reason with the clock stopped, then deals a new pair', () => {
    store().begin();
    startClock();
    const first = store().pair!;
    expect(store().answer(first.answer)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
    expect(store().result).toEqual({ move: first.answer, right: true, reason: pullApartReason(first.value, 2) });
    expect(store().clock).toBeNull();
    // A second answer while the reason shows does nothing.
    expect(store().answer(first.answer)).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(PULL_APART_FEEDBACK_MS);
    expect(store().result).toBeNull();
    expect(store().pair!.value === first.value && store().pair!.up === first.up).toBe(false);
    expect(store().clock?.durationMs).toBe(9000);
  });

  it('a wrong answer is a strike, does not count, and deals a new pair', () => {
    store().begin();
    const serial = store().dealSerial;
    expect(store().answer(wrongMove())).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result?.right).toBe(false);
    jest.advanceTimersByTime(PULL_APART_FEEDBACK_MS);
    expect(store().status).toBe('playing');
    expect(store().result).toBeNull();
    expect(store().dealSerial).toBe(serial + 1);
  });

  it('running out of time is a strike and moves to the next pair', () => {
    store().begin();
    startClock();
    const serial = store().dealSerial;
    jest.advanceTimersByTime(8998);
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(2);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result).toMatchObject({ move: null, right: false });
    expect(store().clock).toBeNull();
    jest.advanceTimersByTime(PULL_APART_FEEDBACK_MS);
    expect(store().dealSerial).toBe(serial + 1);
    expect(store().clock?.durationMs).toBe(9000);
  });

  it('strikes past the limit end the run as failed', () => {
    store().begin();
    for (let i = 0; i < 3; i++) {
      store().answer(wrongMove());
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(PULL_APART_FEEDBACK_MS);
    }
    store().answer(wrongMove());
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(store().clock).toBeNull();
    // Nothing more is dealt.
    const serial = store().dealSerial;
    jest.advanceTimersByTime(10000);
    expect(store().dealSerial).toBe(serial);
    expect(store().status).toBe('failed');
  });

  it('a perfect run goes through the three stages to 3 stars, the count check, then level complete', () => {
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().stars).toBe(1);

    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(pullStageValues(1, 2)).toContain(store().pair!.value);
    startClock();
    expect(store().clock?.durationMs).toBe(8000);
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);

    store().keepGoing();
    expect(store().stage).toBe(2);
    startClock();
    expect(store().clock?.durationMs).toBe(7000);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe('countCheck');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
  });

  it('stopping after the second star goes to the count check with 2 stars', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1400);
    playStageRight();
    expect(store().status).toBe('cleared');
    store().stopRun();
    expect(store().status).toBe('countCheck');
    expect(store().stars).toBe(2);
  });
});
