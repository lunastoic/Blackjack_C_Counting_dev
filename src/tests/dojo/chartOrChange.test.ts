import { blackjackValue } from '../../engine/cards/card';
import { trueCount } from '../../engine/counting/trueCount';
import { chartPlay, flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  CHANGE_ABOVE_MAX,
  CHANGE_BELOW_MAX,
  CHANGE_BINS,
  changeBinCounts,
  changeBinFor,
  ChangeBin,
  changeFeedbackLine,
  ChangeHand,
  changeKindCounts,
  changePlays,
  changeRuleLine,
  changeShoeFor,
  dealChangeHands,
  plainChangeSpots,
} from '../../engine/dojo/chartOrChange';
import { seededRng } from '../../engine/shoe/rng';
import { COUNT_PLAYS, INDEX_PLAYS, indexAction } from '../../engine/strategy/indexPlays';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import {
  __setChartOrChangeRngForTests,
  CHANGE_MISS_BEAT_MS,
  CHANGE_RIGHT_BEAT_MS,
  CHANGE_SLIDE_MS,
  useChartOrChangeStore,
} from '../../stores/chartOrChangeStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useChartOrChangeStore.getState();
const SPEC = { deckCount: 6 as const, changeShare: 1 / 3 };
const ALL = { canDouble: true, canSplit: true };

function wrongBin(answer: ChangeBin): ChangeBin {
  return CHANGE_BINS.find((bin) => bin !== answer)!;
}

/** The tile's cards really are the hand, and its shoe really reads its true count. */
function expectHandSound(hand: ChangeHand): void {
  const [first, second] = hand.cards;
  expect(blackjackValue(first.rank) + blackjackValue(second.rank)).toBe(hand.total);
  expect(first.rank).not.toBe('A');
  expect(second.rank).not.toBe('A');
  expect(blackjackValue(first.rank)).not.toBe(blackjackValue(second.rank));
  expect(first.suit).not.toBe(second.suit);
  expect(blackjackValue(hand.upCard.rank)).toBe(blackjackValue(hand.up));
  const { shoe } = hand;
  expect(trueCount(shoe.runningCount, shoe.cardsRemaining)).toBe(hand.trueCount);
  expect(Number.isInteger(shoe.runningCount)).toBe(true);
  expect(Number.isInteger(shoe.decksLeft * 2)).toBe(true);
  expect(shoe.decksLeft).toBeGreaterThanOrEqual(1);
  expect(shoe.decksLeft).toBeLessThan(shoe.deckCount);
  expect(shoe.cardsDealt + shoe.cardsRemaining).toBe(shoe.deckCount * 52);
}

/** Sorts every hand right until the stage ends (status leaves 'playing'). */
function playStageRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 2000) {
    if (store().judging) {
      jest.advanceTimersByTime(100);
      continue;
    }
    expect(store().sort(store().queue[0].answer)).toBe(true);
  }
}

describe('chart or change — the deal', () => {
  it('deals the six count plays from the engine, and their chart play is the chart’s', () => {
    expect(changePlays().map((play) => play.id)).toEqual(COUNT_PLAYS.map((play) => play.id));
    expect(changePlays()).toHaveLength(6);
    for (const play of changePlays()) {
      const up = play.up === 11 ? 'A' : (String(play.up) as '2');
      expect(chartPlay({ kind: 'hard', value: play.hand }, up, { decks: 6 })).toBe(play.below);
    }
  });

  it('every hand’s bin agrees with the chart and the index play at its count', () => {
    const random = seededRng(3);
    for (let n = 0; n < 80; n++) {
      for (const plainHands of [false, true]) {
        for (const hand of dealChangeHands(SPEC, { plainHands }, 12, random)) {
          expectHandSound(hand);
          const chart = chartPlay({ kind: 'hard', value: hand.total }, hand.up, { decks: 6 });
          expect(hand.chartAction).toBe(chart);
          expect(hand.answer).toBe(changeBinFor(hand.play, hand.trueCount));
          if (hand.play) {
            const played = indexAction(hand.play, hand.trueCount, ALL);
            expect(hand.answer).toBe(played === chart ? 'chart' : 'change');
            expect(hand.play.below).toBe(chart);
            if (hand.answer === 'change') {
              expect(hand.kind).toBe('change');
              expect(hand.trueCount).toBeGreaterThanOrEqual(hand.play.index);
              expect(hand.trueCount).toBeLessThanOrEqual(hand.play.index + CHANGE_ABOVE_MAX);
            } else {
              // A real decision: just under the hand's number.
              expect(hand.kind).toBe('near');
              expect(hand.trueCount).toBeLessThan(hand.play.index);
              expect(hand.trueCount).toBeGreaterThanOrEqual(hand.play.index - CHANGE_BELOW_MAX);
            }
          } else {
            expect(hand.kind).toBe('plain');
            expect(hand.answer).toBe('chart');
            expect(INDEX_PLAYS.some((play) => play.hand === hand.total && play.up === blackjackValue(hand.up))).toBe(
              false,
            );
          }
        }
      }
    }
  });

  it('16 v 10 changes at zero and is chart play only at a minus count', () => {
    const sixteen = COUNT_PLAYS.find((play) => play.id === '16v10')!;
    expect(changeBinFor(sixteen, 0)).toBe('change');
    expect(changeBinFor(sixteen, -1)).toBe('chart');
    expect(changeBinFor(null, 9)).toBe('chart');
  });

  it('about a third of a block changes; plain hands are a quarter when mixed in', () => {
    expect(changeKindCounts(12, 1 / 3, false)).toEqual({ change: 4, near: 8, plain: 0 });
    expect(changeKindCounts(12, 1 / 3, true)).toEqual({ change: 4, near: 5, plain: 3 });
    for (let seed = 1; seed <= 40; seed++) {
      const plain = dealChangeHands(SPEC, { plainHands: true }, 12, seededRng(seed));
      expect(plain).toHaveLength(12);
      expect(changeBinCounts(plain)).toEqual({ chart: 8, change: 4 });
      expect(plain.filter((hand) => hand.kind === 'plain')).toHaveLength(3);
      const only = dealChangeHands(SPEC, { plainHands: false }, 12, seededRng(seed));
      expect(changeBinCounts(only)).toEqual({ chart: 8, change: 4 });
      expect(only.every((hand) => hand.play !== null)).toBe(true);
    }
  });

  it('never deals the same hand twice running, nor opens with the hand to avoid', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const hands = dealChangeHands(SPEC, { plainHands: seed % 2 === 0 }, 12, seededRng(seed));
      for (let n = 1; n < hands.length; n++) {
        expect(hands[n].handKey).not.toBe(hands[n - 1].handKey);
        expect(hands[n].key).not.toBe(hands[n - 1].key);
      }
      const first = hands[0].handKey;
      expect(dealChangeHands(SPEC, { plainHands: seed % 2 === 0 }, 12, seededRng(seed), first)[0].handKey).not.toBe(
        first,
      );
    }
  });

  it('plain hands are hands no index play covers', () => {
    const spots = plainChangeSpots().map((spot) => `${spot.total}v${spot.up}`);
    expect(spots).toEqual(expect.arrayContaining(['13v6', '11v5', '17v9']));
    for (const id of ['16v10', '15v10', '12v3', '12v2', '10v10', '10vA', '13v2', '9v2']) {
      expect(spots).not.toContain(id);
    }
  });

  it('a shoe reads its true count with the repo’s rounding, minus counts too', () => {
    const random = seededRng(8);
    for (let count = -5; count <= 8; count++) {
      for (let n = 0; n < 40; n++) {
        const shoe = changeShoeFor(count, 6, random);
        expect(trueCount(shoe.runningCount, shoe.cardsRemaining)).toBe(count);
      }
    }
  });

  it('says why after a wrong bin', () => {
    const play = (id: string) => COUNT_PLAYS.find((item) => item.id === id)!;
    const fifteen = { total: 15, up: '10' as const, play: play('15v10'), trueCount: 3, answer: 'chart' as const };
    expect(changeFeedbackLine(fifteen, 'change')).toBe('15 V 10 STANDS AT +4. +3 IS CHART PLAY.');
    expect(changeFeedbackLine(fifteen, 'chart')).toBe('YES: CHART PLAY.');
    expect(changeFeedbackLine(fifteen, null)).toBe('TOO SLOW. 15 V 10 STANDS AT +4. +3 IS CHART PLAY.');
    const twelve = { total: 12, up: '3' as const, play: play('12v3'), trueCount: 2, answer: 'change' as const };
    expect(changeFeedbackLine(twelve, 'chart')).toBe('12 V 3 STANDS AT +2: CHANGE IT.');
    expect(changeFeedbackLine(twelve, 'change')).toBe('YES: CHANGE IT.');
    const plain = { total: 13, up: '6' as const, play: null, trueCount: 5, answer: 'chart' as const };
    expect(changeFeedbackLine(plain, 'change')).toBe('13 V 6 NEVER CHANGES.');
    expect(changeRuleLine({ total: 10, up: 'A', play: play('10vA'), trueCount: 4 })).toBe(
      '10 V ACE DOUBLES AT +4: CHANGE IT.',
    );
    expect(changeRuleLine({ total: 16, up: '10', play: play('16v10'), trueCount: -1 })).toBe(
      '16 V 10 STANDS AT 0. -1 IS CHART PLAY.',
    );
  });
});

describe('chart or change — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setChartOrChangeRngForTests(seededRng(11));
    store().load(5, 4);
  });

  afterEach(() => {
    store().reset();
    __setChartOrChangeRngForTests();
    jest.useRealTimers();
  });

  it('is Titan level 4: three stages of twelve, two strikes', () => {
    expect(trainingLevelSpec(5, 4)).toMatchObject({
      mode: 'game',
      game: 'chartOrChange',
      perStage: 12,
      strikes: 2,
      unit: 'SORTED',
    });
    expect(store().spec?.game).toBe('chartOrChange');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().queue).toHaveLength(0);
  });

  it('begin deals the stage; the front hand goes on the clock once it has slid in', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().queue).toHaveLength(12);
    expect(store().target).toBe(12);
    expect(store().answerMs).toBe(9000);
    expect(store().showTrue).toBe(true);
    expect(store().clock).toBeNull();
    jest.advanceTimersByTime(CHANGE_SLIDE_MS);
    expect(store().clock?.durationMs).toBe(9000);
    expect(changeBinCounts(store().queue)).toEqual({ chart: 8, change: 4 });
  });

  it('a right bin counts, fills the bin, lights it for a beat, then the next hand is live', () => {
    store().begin();
    jest.advanceTimersByTime(CHANGE_SLIDE_MS);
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
    jest.advanceTimersByTime(CHANGE_RIGHT_BEAT_MS);
    expect(store().judging).toBe(false);
    expect(store().queue[0].id).toBe(next.id);
    jest.advanceTimersByTime(CHANGE_SLIDE_MS);
    expect(store().clock?.durationMs).toBe(9000);
  });

  it('a wrong bin is a strike with a correction; the hand is not replaced', () => {
    store().begin();
    const [front, next] = store().queue;
    expect(store().sort(wrongBin(front.answer))).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().tally).toEqual({ chart: 0, change: 0 });
    expect(store().result).toMatchObject({ right: false, correct: front.answer });
    expect(store().result?.line).toBe(changeRuleLine(front));
    jest.advanceTimersByTime(CHANGE_MISS_BEAT_MS);
    expect(store().queue).toHaveLength(11);
    expect(store().queue[0].id).toBe(next.id);
    expect(store().judging).toBe(false);
  });

  it('the stage still needs twelve right after a miss: the lane tops itself up', () => {
    store().begin();
    store().sort(wrongBin(store().queue[0].answer));
    jest.advanceTimersByTime(CHANGE_MISS_BEAT_MS);
    playStageRight();
    expect(store().progress).toBe(12);
    expect(store().stars).toBe(1);
    expect(store().misses).toBe(1);
    expect(store().tally.chart + store().tally.change).toBe(12);
  });

  it('running out of time is a strike and the hand moves on', () => {
    store().begin();
    const [front, next] = store().queue;
    jest.advanceTimersByTime(CHANGE_SLIDE_MS + 9000);
    expect(store().misses).toBe(1);
    expect(store().status).toBe('playing');
    expect(store().result).toMatchObject({ handId: front.id, picked: null, right: false });
    expect(store().result?.line).toMatch(/^TOO SLOW\. /);
    jest.advanceTimersByTime(CHANGE_MISS_BEAT_MS);
    expect(store().queue[0].id).toBe(next.id);
  });

  it('an answer in time stops the clock: no strike later', () => {
    store().begin();
    jest.advanceTimersByTime(CHANGE_SLIDE_MS + 8000);
    expect(store().sort(store().queue[0].answer)).toBe(true);
    jest.advanceTimersByTime(CHANGE_RIGHT_BEAT_MS + CHANGE_SLIDE_MS + 5000);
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
    expect(store().misses).toBe(3);
    expect(store().stars).toBe(0);
    expect(store().clock).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
    expect(store().sort('chart')).toBe(false);
  });

  it('letting the clock run out three times fails the run', () => {
    store().begin();
    jest.advanceTimersByTime(3 * (CHANGE_SLIDE_MS + 9000 + CHANGE_MISS_BEAT_MS));
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(3);
  });

  it('a perfect run: a star a stage, a pause at the clear, then the level is complete', () => {
    const spec = trainingLevelSpec(5, 4);
    store().begin();
    playStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    expect(store().tally).toEqual({ chart: 8, change: 4 });
    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    // Star 2: no true count on the hand, and longer to work it out.
    expect(store().showTrue).toBe(false);
    expect(store().answerMs).toBe(12000);
    expect(store().tally).toEqual({ chart: 0, change: 0 });
    for (const hand of store().queue) {
      expect(trueCount(hand.shoe.runningCount, hand.shoe.cardsRemaining)).toBe(hand.trueCount);
      expect(hand.shoe.deckCount).toBe(6);
    }
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(5, 4)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().showTrue).toBe(true);
    expect(store().answerMs).toBe(6000);
    // Star 3: hands that never change are mixed in.
    expect(store().queue.some((hand) => hand.kind === 'plain')).toBe(true);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe(spec.mode === 'game' && spec.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(5, 4)]).toBe(3);
  });

  it('Stop at the clear banks two stars and ends the run', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1400);
    playStageRight();
    store().stopRun();
    expect(['countCheck', 'levelComplete']).toContain(store().status);
    expect(store().stars).toBe(2);
  });

  it('sorting outside play is ignored', () => {
    expect(store().sort('chart')).toBe(false);
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().sort('chart')).toBe(false);
    expect(store().misses).toBe(0);
  });
});
