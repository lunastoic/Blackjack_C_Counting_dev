import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import type { BetterShoeLevel } from '../../engine/dojo';
import {
  BETTER_SHOE_MAX_COUNT,
  betterShoeDeckChoices,
  betterShoeSum,
  betterShoeTrueCount,
  dealBetterShoeRound,
  formatShoeCount,
  formatShoeDecks,
  makeBetterShoe,
  sameBetterShoeRound,
  shoeDecksLeftLabel,
} from '../../engine/dojo/betterShoe';
import { floorTrueCount, trueCount } from '../../engine/counting/trueCount';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import {
  __setBetterShoeRngForTests,
  BETTER_SHOE_RIGHT_MS,
  BETTER_SHOE_WRONG_MS,
  useBetterShoeStore,
} from '../../stores/betterShoeStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useBetterShoeStore.getState();
const spec = () => trainingLevelSpec(3, 1) as BetterShoeLevel;

/** Taps the better shoe until the stage ends (status leaves 'playing'). */
function playStageRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 500) {
    if (store().result) {
      jest.advanceTimersByTime(100);
      continue;
    }
    expect(store().pick(store().round!.best)).toBe(true);
  }
}

function wrongIndex(): number {
  const round = store().round!;
  return round.best === 0 ? 1 : 0;
}

describe('better shoe — the rounds', () => {
  it('the true count is the running count over decks left, rounded down by the shared helper', () => {
    expect(betterShoeTrueCount(6, 3)).toBe(2);
    expect(betterShoeTrueCount(6, 4)).toBe(1);
    expect(betterShoeTrueCount(5, 1.5)).toBe(3);
    expect(betterShoeTrueCount(-3, 2)).toBe(-2);
    expect(betterShoeTrueCount(0, 2.5)).toBe(0);
    for (let count = -6; count <= 12; count++) {
      for (const decks of betterShoeDeckChoices(6)) {
        expect(betterShoeTrueCount(count, decks)).toBe(trueCount(count, decks * 52));
        expect(betterShoeTrueCount(count, decks)).toBe(floorTrueCount(count / decks));
      }
    }
  });

  it('decks left run in half-deck steps from 1 to half a deck short of the shoe', () => {
    expect(betterShoeDeckChoices(6)).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5]);
    expect(betterShoeDeckChoices(2)).toEqual([1, 1.5]);
  });

  it.each([2, 3])('deals %i shoes with one best answer, no ties, and never the same round twice', (count) => {
    const random = seededRng(count * 7);
    const choices = betterShoeDeckChoices(6);
    let previous = null;
    let traps = 0;
    let positive = 0;
    let notPositive = 0;
    const rounds = 600;
    for (let i = 0; i < rounds; i++) {
      const round = dealBetterShoeRound(count, 6, random, previous);
      expect(round.shoes).toHaveLength(count);
      expect(sameBetterShoeRound(round, previous)).toBe(false);
      const counts = round.shoes.map((shoe) => shoe.trueCount);
      expect(new Set(counts).size).toBe(count);
      expect(counts[round.best]).toBe(Math.max(...counts));
      for (const [index, shoe] of round.shoes.entries()) {
        expect(choices).toContain(shoe.decksLeft);
        expect(shoe.decksDealt).toBe(6 - shoe.decksLeft);
        expect(shoe.trueCount).toBe(trueCount(shoe.runningCount, shoe.decksLeft * 52));
        expect(Math.abs(shoe.runningCount)).toBeLessThanOrEqual(BETTER_SHOE_MAX_COUNT);
        if (index !== round.best) {
          expect(counts[round.best] - shoe.trueCount).toBeGreaterThanOrEqual(1);
        }
        if (shoe.runningCount > 0) {
          positive += 1;
        } else {
          notPositive += 1;
        }
      }
      const biggest = Math.max(...round.shoes.map((shoe) => shoe.runningCount));
      expect(round.trap).toBe(biggest > round.shoes[round.best].runningCount);
      traps += round.trap ? 1 : 0;
      previous = round;
    }
    // A good share are traps, but not all; counts are mostly positive, sometimes not.
    expect(traps / rounds).toBeGreaterThan(0.35);
    expect(traps / rounds).toBeLessThan(0.75);
    expect(positive).toBeGreaterThan(notPositive * 2);
    expect(notPositive).toBeGreaterThan(0);
  });

  it('writes the sum and the labels', () => {
    expect(betterShoeSum(makeBetterShoe(6, 3, 6))).toBe('+6 ÷ 3 = +2');
    expect(betterShoeSum(makeBetterShoe(-3, 1.5, 6))).toBe('−3 ÷ 1½ = −2');
    expect(betterShoeSum(makeBetterShoe(0, 2, 6))).toBe('0 ÷ 2 = 0');
    expect(formatShoeCount(4)).toBe('+4');
    expect(formatShoeDecks(0.5)).toBe('½');
    expect(shoeDecksLeftLabel(1)).toBe('1 DECK LEFT');
    expect(shoeDecksLeftLabel(4)).toBe('4 DECKS LEFT');
    expect(shoeDecksLeftLabel(2.5)).toBe('2½ DECKS LEFT');
  });
});

describe('better shoe — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setBetterShoeRngForTests(seededRng(12));
    store().load(3, 1);
  });

  afterEach(() => {
    store().reset();
    __setBetterShoeRngForTests();
    jest.useRealTimers();
  });

  it('is Europa Ice level 1: three stages of twelve, three strikes', () => {
    expect(spec()).toMatchObject({
      mode: 'game',
      game: 'betterShoe',
      perStage: 12,
      shoeDecks: 6,
      strikes: 3,
      unit: 'RIGHT',
    });
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(12);
    expect(store().round).toBeNull();
  });

  it('a right tap counts one, locks the felt while the sums show, then deals a new round', () => {
    store().begin();
    expect(store().status).toBe('playing');
    const first = store().round!;
    expect(first.shoes).toHaveLength(2);
    expect(store().pick(first.best)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().result).toEqual({ picked: first.best, right: true });
    // Locked during the feedback.
    expect(store().pick(first.best)).toBe(false);
    expect(store().pick(wrongIndex())).toBe(false);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(BETTER_SHOE_RIGHT_MS - 1);
    expect(store().round).toBe(first);
    jest.advanceTimersByTime(1);
    expect(store().result).toBeNull();
    expect(sameBetterShoeRound(store().round, first)).toBe(false);
  });

  it('a wrong tap is a strike and shows the sums for longer; the fourth ends the run', () => {
    store().begin();
    for (let miss = 1; miss <= 3; miss++) {
      const round = store().round!;
      const wrong = wrongIndex();
      expect(store().pick(wrong)).toBe(false);
      expect(store().misses).toBe(miss);
      expect(store().result).toEqual({ picked: wrong, right: false });
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(BETTER_SHOE_WRONG_MS - 1);
      expect(store().round).toBe(round);
      jest.advanceTimersByTime(1);
      expect(store().result).toBeNull();
    }
    expect(store().progress).toBe(0);
    store().pick(wrongIndex());
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a perfect run: a star per stage, the pause at the clear, three shoes last, then the level is complete', () => {
    store().begin();
    playStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(1500);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().round!.shoes).toHaveLength(2);
    playStageRight();
    expect(store().stars).toBe(2);
    expect(store().status).toBe('cleared');
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(3, 1)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().round!.shoes).toHaveLength(3);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    // The core ends a clearing run on the count check when the level has one.
    const ended = spec().countCheck ? 'countCheck' : 'levelComplete';
    expect(store().status).toBe(ended);
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(3, 1)]).toBe(3);
    expect(useDojoStore.getState().isFlashLevelUnlocked(3, 2)).toBe(true);
  });

  it('Stop at the clear keeps two stars and ends the run', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1500);
    playStageRight();
    store().stopRun();
    expect(store().status).toBe(spec().countCheck ? 'countCheck' : 'levelComplete');
    expect(store().stars).toBe(2);
  });

  it('taps outside play, or on a shoe that is not there, are ignored', () => {
    expect(store().pick(0)).toBe(false);
    store().begin();
    expect(store().pick(5)).toBe(false);
    expect(store().misses).toBe(0);
    expect(store().result).toBeNull();
  });
});
