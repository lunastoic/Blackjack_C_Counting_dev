import { CARDS_PER_DECK } from '../../engine/cards/deck';
import { trueCount } from '../../engine/counting/trueCount';
import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  boxesAreEqual,
  canDealRound,
  DEAL_REMAINDER_SHARE,
  dealCountLabel,
  dealHeaderLine,
  dealHintLine,
  dealMissLine,
  dealPuzzlePool,
  dealPuzzleStage,
  dealStageDoneLine,
  dealSumLine,
  judgeDeal,
  makeDealPuzzle,
} from '../../engine/dojo/dealItOut';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import {
  __setDealItOutRngForTests,
  DEAL_NEXT_STAGE_MS,
  DEAL_RIGHT_BEAT_MS,
  useDealItOutStore,
} from '../../stores/dealItOutStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useDealItOutStore.getState();

/** Deals full rounds until the pile cannot go round again. */
function dealItOut(): void {
  let guard = 0;
  while (store().dealRound() && guard++ < 100) {
    // One chip in every box each time.
  }
}

/** Solves every puzzle right until the stage ends (status leaves 'playing'). */
function playStageRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 2000) {
    if (store().judging) {
      jest.advanceTimersByTime(100);
      continue;
    }
    dealItOut();
    expect(store().lockIn()).toBe(true);
  }
}

describe('deal it out — the puzzles', () => {
  it('the answer is the engine true count: the running count over the decks left, rounded down', () => {
    for (const decks of [1, 2, 3, 4, 6]) {
      for (const puzzle of dealPuzzlePool(decks, 20)) {
        expect(puzzle.answer).toBe(trueCount(puzzle.count, decks * CARDS_PER_DECK));
        expect(puzzle.answer).toBe(Math.floor(puzzle.count / decks));
        expect(puzzle.answer).toBeGreaterThanOrEqual(1);
        expect(puzzle.answer * decks + puzzle.remainder).toBe(puzzle.count);
        expect(puzzle.remainder).toBeGreaterThanOrEqual(0);
        expect(puzzle.remainder).toBeLessThan(decks);
      }
    }
    expect(makeDealPuzzle(11, 3)).toEqual({ key: '11/3', count: 11, decks: 3, answer: 3, remainder: 2 });
  });

  it('the pool runs from one full round up to the largest count', () => {
    expect(dealPuzzlePool(3, 14).map((puzzle) => puzzle.count)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    // A cap below one full round still leaves a puzzle.
    expect(dealPuzzlePool(4, 2).map((puzzle) => puzzle.count)).toEqual([4]);
  });

  it('a stage has plenty of left-over chips, no puzzle twice, and stays inside the level', () => {
    for (const decks of [2, 3, 4]) {
      for (let seed = 1; seed <= 60; seed++) {
        const stage = dealPuzzleStage(decks, 14, 8, seededRng(seed));
        expect(stage).toHaveLength(8);
        expect(new Set(stage.map((puzzle) => puzzle.key)).size).toBe(8);
        expect(stage.filter((puzzle) => puzzle.remainder > 0).length).toBeGreaterThanOrEqual(
          Math.ceil(8 * DEAL_REMAINDER_SHARE),
        );
        for (const puzzle of stage) {
          expect(puzzle.decks).toBe(decks);
          expect(puzzle.count).toBeGreaterThanOrEqual(decks);
          expect(puzzle.count).toBeLessThanOrEqual(14);
          expect(puzzle.answer).toBe(trueCount(puzzle.count, decks * CARDS_PER_DECK));
        }
      }
    }
  });

  it('never repeats the puzzle before, even when the pool is tiny', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const stage = dealPuzzleStage(4, 6, 12, seededRng(seed));
      expect(stage).toHaveLength(12);
      for (let n = 1; n < stage.length; n++) {
        expect(stage[n].key).not.toBe(stage[n - 1].key);
      }
      const first = dealPuzzleStage(3, 14, 8, seededRng(seed))[0].key;
      expect(dealPuzzleStage(3, 14, 8, seededRng(seed), first)[0].key).not.toBe(first);
    }
  });

  it('judges a lock-in: equal boxes with no full round left is the only right one', () => {
    const puzzle = makeDealPuzzle(11, 3);
    expect(judgeDeal(puzzle, [3, 3, 3])).toBe('right');
    expect(judgeDeal(puzzle, [3, 3, 2])).toBe('unequal');
    expect(judgeDeal(puzzle, [4, 4, 3])).toBe('unequal');
    expect(judgeDeal(puzzle, [2, 2, 2])).toBe('fullRound');
    expect(judgeDeal(puzzle, [0, 0, 0])).toBe('fullRound');
    expect(judgeDeal(puzzle, [3, 3])).toBe('unequal');
    expect(boxesAreEqual([2, 2, 2])).toBe(true);
    expect(boxesAreEqual([2, 1, 2])).toBe(false);
    expect(canDealRound(3, [0, 0, 0])).toBe(true);
    expect(canDealRound(2, [3, 3, 3])).toBe(false);
  });

  it('says it in plain words', () => {
    const puzzle = makeDealPuzzle(11, 3);
    expect(dealCountLabel(3)).toBe('+3');
    expect(dealCountLabel(0)).toBe('0');
    expect(dealHeaderLine(puzzle)).toBe('RUNNING COUNT +11 · 3 DECKS LEFT');
    expect(dealSumLine(puzzle)).toBe('+11 ÷ 3 = +3, 2 LEFT OVER');
    expect(dealSumLine(makeDealPuzzle(12, 3))).toBe('+12 ÷ 3 = +4, NONE LEFT OVER');
    expect(dealMissLine('unequal')).toBe('BOXES ARE NOT EQUAL');
    expect(dealMissLine('fullRound')).toBe('THE PILE STILL HAS A FULL ROUND');
    expect(dealHintLine(puzzle, 11, [0, 0, 0])).toBe('DRAG A CHIP, OR TAP A BOX');
    expect(dealHintLine(puzzle, 5, [2, 2, 2])).toBe('DRAG A CHIP, OR TAP A BOX');
    expect(dealHintLine(puzzle, 2, [3, 3, 3])).toBe("2 CHIPS CAN'T GO ROUND 3 DECKS. LEAVE THEM.");
    expect(dealHintLine(makeDealPuzzle(7, 2), 1, [3, 3])).toBe("1 CHIP CAN'T GO ROUND 2 DECKS. LEAVE IT.");
    expect(dealHintLine(makeDealPuzzle(12, 3), 0, [4, 4, 4])).toBe('EVERY BOX IS EQUAL. LOCK IT IN.');
    expect(dealStageDoneLine([2, 3, 4], 0)).toBe('2 DECKS DONE. 3 DECKS NEXT.');
    expect(dealStageDoneLine([2, 3, 4], 2)).toBe('4 DECKS DONE.');
  });
});

describe('deal it out — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setDealItOutRngForTests(seededRng(7));
    store().load(3, 2);
  });

  afterEach(() => {
    store().reset();
    __setDealItOutRngForTests();
    jest.useRealTimers();
  });

  it('is Europa level 2: eight puzzles a star, 2 then 3 then 4 decks, three strikes, no clock', () => {
    expect(trainingLevelSpec(3, 2)).toMatchObject({
      mode: 'game',
      game: 'dealItOut',
      puzzlesPerStage: 8,
      decksByStage: [2, 3, 4],
      strikes: 3,
      unit: 'PUZZLES',
    });
    expect(store().spec?.game).toBe('dealItOut');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().puzzle).toBeNull();
    expect(store().boxes).toHaveLength(0);
  });

  it('begin lays out the first puzzle: the whole count in the pile, one empty box a deck', () => {
    store().begin();
    const { puzzle, pile, boxes, queue, target, clock } = store();
    expect(store().status).toBe('playing');
    expect(puzzle!.decks).toBe(2);
    expect(pile).toBe(puzzle!.count);
    expect(boxes).toEqual([0, 0]);
    expect(queue).toHaveLength(7);
    expect(target).toBe(8);
    expect(clock).toBeNull();
    expect(puzzle!.answer).toBe(trueCount(puzzle!.count, puzzle!.decks * CARDS_PER_DECK));
    expect(jest.getTimerCount()).toBe(0);
  });

  it('chips move one at a time between the pile and the boxes, and never go missing', () => {
    store().begin();
    const count = store().puzzle!.count;
    expect(store().deal(0)).toBe(true);
    expect(store().deal(1)).toBe(true);
    expect(store().deal(1)).toBe(true);
    expect(store().boxes).toEqual([1, 2]);
    expect(store().pile).toBe(count - 3);
    expect(store().takeBack(1)).toBe(true);
    expect(store().boxes).toEqual([1, 1]);
    expect(store().pile).toBe(count - 2);
    // Nothing to take from an empty box, and no box 5.
    expect(store().takeBack(0)).toBe(true);
    expect(store().takeBack(0)).toBe(false);
    expect(store().deal(5)).toBe(false);
    expect(store().deal(-1)).toBe(false);
    expect(store().pile + store().boxes.reduce((sum, held) => sum + held, 0)).toBe(count);
    expect(store().misses).toBe(0);
  });

  it('deal a round puts one chip in every box until the pile cannot go round', () => {
    store().begin();
    const { count, decks, answer, remainder } = store().puzzle!;
    dealItOut();
    expect(store().boxes).toEqual(Array.from({ length: decks }, () => answer));
    expect(store().pile).toBe(remainder);
    expect(store().dealRound()).toBe(false);
    expect(store().pile + answer * decks).toBe(count);
    // An empty pile deals nothing.
    while (store().pile > 0) {
      store().deal(0);
    }
    expect(store().deal(0)).toBe(false);
  });

  it('a right lock-in counts, shows the sum for a beat, then the next puzzle is laid out', () => {
    store().begin();
    const first = store().puzzle!;
    const next = store().queue[0];
    dealItOut();
    expect(store().lockIn()).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().judging).toBe(true);
    expect(store().result).toMatchObject({ right: true, verdict: 'right', line: dealSumLine(first) });
    // No move is taken during the beat.
    expect(store().deal(0)).toBe(false);
    expect(store().takeBack(0)).toBe(false);
    expect(store().lockIn()).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(DEAL_RIGHT_BEAT_MS);
    expect(store().judging).toBe(false);
    expect(store().result).toBeNull();
    expect(store().puzzle).toEqual(next);
    expect(store().puzzle!.key).not.toBe(first.key);
    expect(store().pile).toBe(next.count);
    expect(store().boxes).toEqual([0, 0]);
    expect(store().queue).toHaveLength(6);
  });

  it('unequal boxes are a strike; the chips stay so it can be fixed', () => {
    store().begin();
    const puzzle = store().puzzle!;
    store().deal(0);
    expect(store().lockIn()).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result).toMatchObject({ right: false, verdict: 'unequal', line: 'BOXES ARE NOT EQUAL' });
    expect(store().boxes).toEqual([1, 0]);
    expect(store().pile).toBe(puzzle.count - 1);
    expect(store().puzzle).toEqual(puzzle);
    // The reason clears with the next chip moved, and the puzzle can still be solved.
    store().takeBack(0);
    expect(store().result).toBeNull();
    dealItOut();
    expect(store().lockIn()).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(1);
  });

  it('equal boxes with a full round still in the pile are a strike too', () => {
    store().begin();
    expect(store().lockIn()).toBe(false);
    expect(store().result).toMatchObject({ verdict: 'fullRound', line: 'THE PILE STILL HAS A FULL ROUND' });
    expect(store().misses).toBe(1);
    // One round short of the answer, where the count allows it.
    let guard = 0;
    while (store().puzzle!.answer < 2 && guard++ < 20) {
      dealItOut();
      store().lockIn();
      jest.advanceTimersByTime(DEAL_RIGHT_BEAT_MS);
    }
    store().dealRound();
    expect(store().lockIn()).toBe(false);
    expect(store().result?.verdict).toBe('fullRound');
    expect(store().misses).toBe(2);
  });

  it('a strike past the limit ends the run as failed, with no timers left', () => {
    store().begin();
    for (let n = 0; n < 3; n++) {
      expect(store().lockIn()).toBe(false);
      expect(store().status).toBe('playing');
    }
    expect(store().lockIn()).toBe(false);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().deal(0)).toBe(false);
    expect(store().dealRound()).toBe(false);
    expect(store().lockIn()).toBe(false);
    expect(store().misses).toBe(4);
  });

  it('there is no clock: waiting costs nothing', () => {
    store().begin();
    jest.advanceTimersByTime(10 * 60 * 1000);
    expect(store().status).toBe('playing');
    expect(store().misses).toBe(0);
    expect(store().clock).toBeNull();
  });

  it('a perfect run: a star a stage on 2, 3 then 4 decks, a pause at the clear, then level complete', () => {
    const spec = store().spec!;
    store().begin();
    playStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    expect(store().result?.right).toBe(true);
    jest.advanceTimersByTime(DEAL_NEXT_STAGE_MS);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().puzzle!.decks).toBe(3);
    expect(store().boxes).toEqual([0, 0, 0]);
    expect(store().judging).toBe(false);
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(3, 2)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().puzzle!.decks).toBe(4);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    // The core sends a clearing run to the count check when the level has one.
    expect(store().status).toBe(spec.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(3, 2)]).toBe(3);
  });

  it('Stop at the clear banks two stars', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(DEAL_NEXT_STAGE_MS);
    playStageRight();
    store().stopRun();
    expect(store().stars).toBe(2);
    expect(['countCheck', 'levelComplete']).toContain(store().status);
  });

  it('moves outside play are ignored', () => {
    expect(store().deal(0)).toBe(false);
    expect(store().dealRound()).toBe(false);
    expect(store().lockIn()).toBe(false);
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().lockIn()).toBe(false);
    expect(store().misses).toBe(0);
  });
});
