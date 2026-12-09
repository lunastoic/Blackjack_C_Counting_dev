import { hiLoValue } from '../../engine/cards/card';
import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import type { AddOnLevel } from '../../engine/dojo';
import {
  ADD_ON_MAX_COUNT,
  ADD_ON_MIN_COUNT,
  ADD_ON_REEL_MAX,
  ADD_ON_REEL_MIN,
  ADD_ON_START_MAX,
  ADD_ON_START_MIN,
  addOnStage,
  addOnSum,
  dealAddOnRound,
  dealAddOnStageRound,
  formatAddOnCount,
  startAddOnCount,
} from '../../engine/dojo/addOn';
import { seededRng } from '../../engine/shoe/rng';
import type { Shoe } from '../../engine/shoe/shoe';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import {
  __setAddOnRngForTests,
  ADD_ON_RIGHT_MS,
  ADD_ON_START_PILE,
  ADD_ON_WRONG_MS,
  useAddOnStore,
} from '../../stores/addOnStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useAddOnStore.getState();
const spec = () => trainingLevelSpec(6, 3) as AddOnLevel;

/** Locks in the right count until the stage ends (status leaves 'playing'). */
function playStageRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 500) {
    if (store().result || store().peeking) {
      jest.advanceTimersByTime(100);
      continue;
    }
    expect(store().answer(store().round!.answer)).toBe(true);
  }
}

/** Lets a peek stage's opening count hide, so answers are taken. */
function passPeek(): void {
  if (store().peeking) {
    jest.advanceTimersByTime(addOnStage(spec(), store().stage).peekMs!);
  }
}

describe('add on — the rounds', () => {
  it('the answer is always the count so far plus the Hi-Lo sum of the new cards', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seededRng(seed);
      let supply: Shoe | null = null;
      let count = startAddOnCount(rng);
      for (let i = 0; i < 30; i++) {
        const dealt = dealAddOnRound({ minCards: 2, maxCards: 5 }, count, supply, rng);
        const { round } = dealt;
        const sum = round.cards.reduce((total, card) => total + hiLoValue(card.rank), 0);
        expect(round.countSoFar).toBe(count);
        expect(round.sum).toBe(sum);
        expect(addOnSum(round.cards)).toBe(sum);
        expect(round.answer).toBe(count + sum);
        expect(round.cards.every((card) => card.visibility === 'faceUp')).toBe(true);
        supply = dealt.supply;
        count = round.answer;
      }
    }
  });

  it('a stage opens between −4 and +6, and every value comes up', () => {
    const rng = seededRng(3);
    const seen = new Set<number>();
    for (let i = 0; i < 600; i++) {
      const count = startAddOnCount(rng);
      expect(count).toBeGreaterThanOrEqual(ADD_ON_START_MIN);
      expect(count).toBeLessThanOrEqual(ADD_ON_START_MAX);
      seen.add(count);
    }
    expect(seen.size).toBe(ADD_ON_START_MAX - ADD_ON_START_MIN + 1);
  });

  it.each([0, 1, 2])('stage %i deals between its min and max cards, and uses the whole range', (stage) => {
    const { minCards, maxCards } = addOnStage(spec(), stage);
    const rng = seededRng(20 + stage);
    const sizes = new Set<number>();
    let supply: Shoe | null = null;
    let count = 0;
    for (let i = 0; i < 300; i++) {
      const dealt = dealAddOnStageRound(spec(), stage, count, supply, rng);
      expect(dealt.round.cards.length).toBeGreaterThanOrEqual(minCards);
      expect(dealt.round.cards.length).toBeLessThanOrEqual(maxCards);
      sizes.add(dealt.round.cards.length);
      supply = dealt.supply;
      count = dealt.round.answer;
    }
    expect(sizes.size).toBe(maxCards - minCards + 1);
  });

  it('the carried count stays within bounds over many seeds, even from the edges', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const rng = seededRng(seed);
      let supply: Shoe | null = null;
      let count = seed % 3 === 0 ? ADD_ON_MAX_COUNT : seed % 3 === 1 ? ADD_ON_MIN_COUNT : startAddOnCount(rng);
      for (let i = 0; i < 60; i++) {
        const dealt = dealAddOnRound({ minCards: 3, maxCards: 5 }, count, supply, rng);
        expect(dealt.round.answer).toBeGreaterThanOrEqual(ADD_ON_MIN_COUNT);
        expect(dealt.round.answer).toBeLessThanOrEqual(ADD_ON_MAX_COUNT);
        supply = dealt.supply;
        count = dealt.round.answer;
      }
    }
    expect(ADD_ON_REEL_MIN).toBeLessThanOrEqual(ADD_ON_MIN_COUNT);
    expect(ADD_ON_REEL_MAX).toBeGreaterThanOrEqual(ADD_ON_MAX_COUNT);
  });

  it('deals real, varied cards and reshuffles the supply when it runs low', () => {
    const rng = seededRng(9);
    const ranks = new Set<string>();
    let supply: Shoe | null = null;
    let count = 0;
    let reshuffles = 0;
    for (let i = 0; i < 400; i++) {
      const dealt = dealAddOnRound({ minCards: 3, maxCards: 5 }, count, supply, rng);
      if (supply && dealt.supply.drawnCount < supply.drawnCount) {
        reshuffles += 1;
      }
      dealt.round.cards.forEach((card) => ranks.add(card.rank));
      supply = dealt.supply;
      count = dealt.round.answer;
    }
    expect(ranks.size).toBe(13);
    expect(reshuffles).toBeGreaterThan(0);
  });

  it('writes counts with a sign', () => {
    expect(formatAddOnCount(5)).toBe('+5');
    expect(formatAddOnCount(0)).toBe('0');
    expect(formatAddOnCount(-3)).toBe('−3');
  });
});

describe('add on — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setAddOnRngForTests(seededRng(12));
    store().load(6, 3);
  });

  afterEach(() => {
    store().reset();
    __setAddOnRngForTests();
    jest.useRealTimers();
  });

  /** Plays stage 0 through and lets stage 1 (a peek stage) start. */
  function reachPeekStage(): void {
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(900);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
  }

  it('is Kepler level 3: three stages of eight rounds, two strikes', () => {
    expect(spec()).toMatchObject({ mode: 'game', game: 'addOn', perStage: 8, strikes: 2, unit: 'ROUNDS' });
    expect(spec().stages).toHaveLength(3);
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(8);
    expect(store().round).toBeNull();
  });

  it('opens with a count so far in range, printed, and a round on top of it', () => {
    store().begin();
    const { round, countSoFar, countShown, peeking, pileCount } = store();
    expect(countSoFar).toBeGreaterThanOrEqual(ADD_ON_START_MIN);
    expect(countSoFar).toBeLessThanOrEqual(ADD_ON_START_MAX);
    expect(round!.countSoFar).toBe(countSoFar);
    expect(round!.answer).toBe(countSoFar + addOnSum(round!.cards));
    expect(countShown).toBe(true);
    expect(peeking).toBe(false);
    expect(pileCount).toBe(ADD_ON_START_PILE);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a right answer counts one and the count carries on into the next round', () => {
    store().begin();
    const first = store().round!;
    const serial = store().dealSerial;
    expect(store().answer(first.answer)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
    expect(store().result).toEqual({ given: first.answer, correct: first.answer, right: true });
    // Locked while the beat shows.
    expect(store().answer(first.answer)).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(ADD_ON_RIGHT_MS - 1);
    expect(store().round).toBe(first);
    jest.advanceTimersByTime(1);
    const second = store().round!;
    expect(second).not.toBe(first);
    expect(store().dealSerial).toBe(serial + 1);
    expect(store().result).toBeNull();
    expect(second.countSoFar).toBe(first.answer);
    expect(store().countSoFar).toBe(first.answer);
    // The first round's cards went face down onto the pile.
    expect(store().pileCount).toBe(ADD_ON_START_PILE + first.cards.length);
  });

  it('the count carries through a whole stage and stays in bounds', () => {
    store().begin();
    let expected = store().countSoFar;
    for (let i = 0; i < spec().perStage - 1; i++) {
      const round = store().round!;
      expect(round.countSoFar).toBe(expected);
      expected = round.answer;
      expect(expected).toBeGreaterThanOrEqual(ADD_ON_MIN_COUNT);
      expect(expected).toBeLessThanOrEqual(ADD_ON_MAX_COUNT);
      store().answer(round.answer);
      jest.advanceTimersByTime(ADD_ON_RIGHT_MS);
    }
    expect(store().progress).toBe(spec().perStage - 1);
  });

  it('a wrong answer is a strike, shows the true count, then carries on from it', () => {
    store().begin();
    const first = store().round!;
    expect(store().answer(first.answer + 1)).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().status).toBe('playing');
    expect(store().result).toEqual({ given: first.answer + 1, correct: first.answer, right: false });
    jest.advanceTimersByTime(ADD_ON_WRONG_MS - 1);
    expect(store().round).toBe(first);
    jest.advanceTimersByTime(1);
    expect(store().result).toBeNull();
    expect(store().round).not.toBe(first);
    // Resynced: the next round starts from the true count, not the player's.
    expect(store().countSoFar).toBe(first.answer);
    expect(store().round!.countSoFar).toBe(first.answer);
  });

  it('a peek stage shows its opening count for peekMs, takes no answers meanwhile, then hides it', () => {
    reachPeekStage();
    const peekMs = addOnStage(spec(), 1).peekMs!;
    expect(peekMs).toBe(1000);
    expect(store().peeking).toBe(true);
    expect(store().countShown).toBe(true);
    const round = store().round!;
    expect(store().answer(round.answer)).toBe(false);
    expect(store().result).toBeNull();
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(peekMs - 1);
    expect(store().countShown).toBe(true);
    jest.advanceTimersByTime(1);
    expect(store().peeking).toBe(false);
    expect(store().countShown).toBe(false);
    expect(store().round).toBe(round);
    // It stays hidden for the rest of the stage, right or wrong.
    expect(store().answer(round.answer)).toBe(true);
    jest.advanceTimersByTime(ADD_ON_RIGHT_MS);
    expect(store().countShown).toBe(false);
    const next = store().round!;
    expect(next.countSoFar).toBe(round.answer);
    store().answer(next.answer - 1);
    jest.advanceTimersByTime(ADD_ON_WRONG_MS);
    expect(store().countShown).toBe(false);
    expect(store().countSoFar).toBe(next.answer);
  });

  it('the first stage never hides the count', () => {
    store().begin();
    expect(addOnStage(spec(), 0).peekMs).toBeUndefined();
    jest.advanceTimersByTime(5000);
    expect(store().countShown).toBe(true);
    store().answer(store().round!.answer);
    jest.advanceTimersByTime(ADD_ON_RIGHT_MS);
    expect(store().countShown).toBe(true);
  });

  it('strikes past the limit fail the run and leave no timers', () => {
    store().begin();
    for (let i = 0; i < spec().strikes; i++) {
      store().answer(store().round!.answer + 2);
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(ADD_ON_WRONG_MS);
    }
    expect(store().misses).toBe(spec().strikes);
    store().answer(store().round!.answer + 2);
    expect(store().misses).toBe(spec().strikes + 1);
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().answer(0)).toBe(false);
  });

  it('reset during a peek, or while an answer shows, leaves no timers', () => {
    reachPeekStage();
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
    expect(store().status).toBe('idle');
    expect(store().round).toBeNull();
    expect(store().peeking).toBe(false);

    store().begin();
    store().answer(store().round!.answer + 1);
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(5000);
    expect(store().status).toBe('idle');
    expect(store().round).toBeNull();
  });

  it('a perfect run banks a star a stage and ends as the core defines', () => {
    store().begin();
    playStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(900);
    expect(store().stage).toBe(1);
    expect(store().progress).toBe(0);
    playStageRight();
    expect(store().stars).toBe(2);
    expect(store().status).toBe('cleared');
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(6, 3)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().peeking).toBe(true);
    passPeek();
    expect(store().round!.cards.length).toBeGreaterThanOrEqual(3);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe(spec().countCheck ? 'countCheck' : 'levelComplete');
    expect(jest.getTimerCount()).toBe(0);
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(6, 3)]).toBe(3);
  });

  it('Stop at the clear keeps two stars and ends the run', () => {
    reachPeekStage();
    playStageRight();
    store().stopRun();
    expect(store().status).toBe(spec().countCheck ? 'countCheck' : 'levelComplete');
    expect(store().stars).toBe(2);
  });

  it('answers outside play are ignored', () => {
    expect(store().answer(0)).toBe(false);
    expect(store().misses).toBe(0);
    expect(store().result).toBeNull();
  });
});
