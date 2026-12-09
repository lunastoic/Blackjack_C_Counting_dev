import type { PlayerAction } from '../../engine/blackjack/rules';
import { blackjackValue } from '../../engine/cards/card';
import { chartPlay, flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  dealSortHand,
  dealSortWave,
  SORT_BINS,
  SORT_MIN_PER_BIN,
  sortBinCounts,
  sortFeedbackLine,
  SortHand,
  sortHandsAnswerMs,
} from '../../engine/dojo/sortHands';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  __setSortHandsRngForTests,
  SORT_MISS_BEAT_MS,
  SORT_RIGHT_BEAT_MS,
  SORT_SLIDE_MS,
  useSortHandsStore,
} from '../../stores/sortHandsStore';

const store = () => useSortHandsStore.getState();

function wrongBin(answer: PlayerAction): PlayerAction {
  return SORT_BINS.find((bin) => bin !== answer)!;
}

/** The hand's two cards really are the hand the chart was asked about. */
function expectCardsMatch(hand: SortHand): void {
  const [first, second] = hand.cards;
  const total = blackjackValue(first.rank) + blackjackValue(second.rank);
  if (hand.hand.kind === 'pair') {
    expect(first.rank).toBe(second.rank);
    expect(blackjackValue(first.rank)).toBe(hand.hand.value);
    expect(first.suit).not.toBe(second.suit);
  } else if (hand.hand.kind === 'soft') {
    expect(first.rank).toBe('A');
    expect(blackjackValue(second.rank)).toBe(hand.hand.value);
  } else {
    expect(total).toBe(hand.hand.value);
    expect(first.rank).not.toBe('A');
    expect(second.rank).not.toBe('A');
    expect(blackjackValue(first.rank)).not.toBe(blackjackValue(second.rank));
  }
  expect(blackjackValue(hand.upCard.rank)).toBe(blackjackValue(hand.up));
}

/** Sorts every hand right until the wave ends (status leaves 'playing'). */
function playWaveRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 2000) {
    if (store().judging) {
      jest.advanceTimersByTime(100);
      continue;
    }
    expect(store().sort(store().queue[0].answer)).toBe(true);
  }
}

describe('sort the hands — the deal', () => {
  it('every hand belongs in the bin the chart says, for each deck count', () => {
    for (const decks of [1, 2, 6]) {
      const random = seededRng(decks);
      for (let n = 0; n < 30; n++) {
        for (const hand of dealSortWave(decks, 10, random)) {
          expect(hand.answer).toBe(chartPlay(hand.hand, hand.up, { decks }));
          expectCardsMatch(hand);
        }
      }
    }
  });

  it('a wave has every bin at least twice, all three kinds of hand, and no hand twice', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const wave = dealSortWave(2, 10, seededRng(seed));
      expect(wave).toHaveLength(10);
      const counts = sortBinCounts(wave);
      for (const bin of SORT_BINS) {
        expect(counts[bin]).toBeGreaterThanOrEqual(SORT_MIN_PER_BIN);
      }
      expect(new Set(wave.map((hand) => hand.hand.kind))).toEqual(new Set(['hard', 'soft', 'pair']));
      expect(new Set(wave.map((hand) => hand.key)).size).toBe(wave.length);
    }
  });

  it('a wave never opens with the hand it is told to avoid', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const first = dealSortWave(2, 10, seededRng(seed))[0].key;
      expect(dealSortWave(2, 10, seededRng(seed), first)[0].key).not.toBe(first);
    }
  });

  it('a single hand can be asked for by bin, avoiding hands already out', () => {
    const random = seededRng(5);
    for (const bin of SORT_BINS) {
      const avoid = new Set<string>();
      for (let n = 0; n < 12; n++) {
        const hand = dealSortHand(2, random, { answer: bin, avoid });
        expect(hand.answer).toBe(bin);
        expect(hand.answer).toBe(chartPlay(hand.hand, hand.up, { decks: 2 }));
        expect(avoid.has(hand.key)).toBe(false);
        avoid.add(hand.key);
      }
    }
  });

  it('eases each wave faster, from the first answer time to the last', () => {
    const spec = { waves: 3, answerMsStart: 9000, answerMsEnd: 6000 };
    expect(sortHandsAnswerMs(spec, 0)).toBe(9000);
    expect(sortHandsAnswerMs(spec, 1)).toBe(7500);
    expect(sortHandsAnswerMs(spec, 2)).toBe(6000);
    expect(sortHandsAnswerMs({ ...spec, waves: 1 }, 0)).toBe(9000);
  });

  it('says what the hand was after an answer', () => {
    const hand = { hand: { kind: 'hard' as const, value: 12 }, up: '3' as const, answer: 'hit' as const };
    expect(sortFeedbackLine(hand, 'hit')).toBe('YES: HIT.');
    expect(sortFeedbackLine(hand, 'stand')).toBe('NO: 12 AGAINST 3 IS A HIT.');
    expect(sortFeedbackLine(hand, null)).toBe('TOO SLOW: 12 AGAINST 3 IS A HIT.');
    const eights = { hand: { kind: 'pair' as const, value: 8 }, up: 'A' as const, answer: 'split' as const };
    expect(sortFeedbackLine(eights, 'hit')).toBe('NO: 8-8 AGAINST ACE IS A SPLIT.');
  });
});

describe('sort the hands — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setSortHandsRngForTests(seededRng(11));
    store().load(2, 4);
  });

  afterEach(() => {
    store().reset();
    __setSortHandsRngForTests();
    jest.useRealTimers();
  });

  it('is Io level 4: three waves of ten, three strikes, a count check after', () => {
    expect(trainingLevelSpec(2, 4)).toMatchObject({
      mode: 'game',
      game: 'sortHands',
      waves: 3,
      handsPerWave: 10,
      strikes: 3,
      countCheck: true,
    });
    expect(store().spec?.game).toBe('sortHands');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().queue).toHaveLength(0);
  });

  it('begin deals the wave; the front hand goes on the clock once it has slid in', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().queue).toHaveLength(10);
    expect(store().target).toBe(10);
    expect(store().answerMs).toBe(9000);
    expect(store().clock).toBeNull();
    jest.advanceTimersByTime(SORT_SLIDE_MS);
    expect(store().clock?.durationMs).toBe(9000);
    for (const hand of store().queue) {
      expect(hand.answer).toBe(chartPlay(hand.hand, hand.up, { decks: 2 }));
    }
  });

  it('a right bin counts, fills the bin, lights it for a beat, then the next hand is live', () => {
    store().begin();
    jest.advanceTimersByTime(SORT_SLIDE_MS);
    const [front, next] = store().queue;
    expect(store().sort(front.answer)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().tally[front.answer]).toBe(1);
    expect(store().judging).toBe(true);
    expect(store().clock).toBeNull();
    expect(store().result).toMatchObject({ handId: front.id, right: true, correct: front.answer });
    expect(store().result?.line).toMatch(/^YES: /);
    // No answer is taken during the beat.
    expect(store().sort(next.answer)).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(SORT_RIGHT_BEAT_MS);
    expect(store().judging).toBe(false);
    expect(store().queue).toHaveLength(9);
    expect(store().queue[0].id).toBe(next.id);
    jest.advanceTimersByTime(SORT_SLIDE_MS);
    expect(store().clock?.durationMs).toBe(9000);
  });

  it('a wrong bin is a strike; the hand is swapped for a fresh one for the same bin at the back', () => {
    store().begin();
    const [front, next] = store().queue;
    expect(store().sort(wrongBin(front.answer))).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().tally).toEqual({ hit: 0, stand: 0, double: 0, split: 0 });
    expect(store().result).toMatchObject({ right: false, correct: front.answer });
    expect(store().result?.line).toMatch(/^NO: .+ AGAINST .+ IS A /);
    jest.advanceTimersByTime(SORT_MISS_BEAT_MS);
    const queue = store().queue;
    expect(queue).toHaveLength(10);
    expect(queue[0].id).toBe(next.id);
    const fresh = queue[queue.length - 1];
    expect(fresh.answer).toBe(front.answer);
    expect(fresh.key).not.toBe(front.key);
    expect(new Set(queue.map((hand) => hand.key)).size).toBe(queue.length);
    expect(store().judging).toBe(false);
  });

  it('running out of time is a strike and the hand moves on', () => {
    store().begin();
    const [front, next] = store().queue;
    jest.advanceTimersByTime(SORT_SLIDE_MS + 9000);
    expect(store().misses).toBe(1);
    expect(store().status).toBe('playing');
    expect(store().result).toMatchObject({ handId: front.id, picked: null, right: false });
    expect(store().result?.line).toMatch(/^TOO SLOW: /);
    jest.advanceTimersByTime(SORT_MISS_BEAT_MS);
    expect(store().queue[0].id).toBe(next.id);
    expect(store().queue).toHaveLength(10);
  });

  it('an answer in time stops the clock: no strike later', () => {
    store().begin();
    jest.advanceTimersByTime(SORT_SLIDE_MS + 8000);
    expect(store().sort(store().queue[0].answer)).toBe(true);
    jest.advanceTimersByTime(SORT_RIGHT_BEAT_MS + SORT_SLIDE_MS + 5000);
    expect(store().misses).toBe(0);
  });

  it('a strike past the limit ends the run as failed, with no timers left', () => {
    store().begin();
    let guard = 0;
    while (store().status === 'playing' && guard++ < 200) {
      if (store().judging) {
        jest.advanceTimersByTime(100);
        continue;
      }
      store().sort(wrongBin(store().queue[0].answer));
    }
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(store().clock).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
    expect(store().sort('hit')).toBe(false);
  });

  it('letting the clock run out four times fails the run', () => {
    store().begin();
    jest.advanceTimersByTime(4 * (SORT_SLIDE_MS + 9000 + SORT_MISS_BEAT_MS));
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
  });

  it('a perfect run: a star a wave, a pause at the clear, then the count check and level complete', () => {
    store().begin();
    playWaveRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    for (const bin of SORT_BINS) {
      expect(store().tally[bin]).toBeGreaterThanOrEqual(SORT_MIN_PER_BIN);
    }
    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().answerMs).toBe(7500);
    expect(store().tally).toEqual({ hit: 0, stand: 0, double: 0, split: 0 });
    expect(store().queue).toHaveLength(10);
    playWaveRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 4)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().answerMs).toBe(6000);
    playWaveRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe('countCheck');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 4)]).toBe(3);
  });

  it('Stop at the clear banks two stars and goes to the count check', () => {
    store().begin();
    playWaveRight();
    jest.advanceTimersByTime(1400);
    playWaveRight();
    store().stopRun();
    expect(store().status).toBe('countCheck');
    expect(store().stars).toBe(2);
  });

  it('sorting outside play is ignored', () => {
    expect(store().sort('hit')).toBe(false);
    store().begin();
    playWaveRight();
    expect(store().status).toBe('feedback');
    expect(store().sort('hit')).toBe(false);
    expect(store().misses).toBe(0);
  });
});
