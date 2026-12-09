import { flashLevelKey, pendingGate, trainingLevelSpec, levelAfter, levelLabel, ShoeCountLevel } from '../../engine/dojo';
import { buildShoeCount, shoeCountCheckShares, shoeCountStars } from '../../engine/dojo/shoeCount';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { __setShoeCountRngForTests, useShoeCountStore } from '../../stores/shoeCountStore';

const store = () => useShoeCountStore.getState();
const spec = trainingLevelSpec(2, 7) as ShoeCountLevel;

/** Deals on until the shoe stops to ask, or the run is over. */
function runToStop(): void {
  let guard = 0;
  while (store().phase !== 'asking' && store().phase !== 'done' && guard++ < 5000) {
    jest.advanceTimersByTime(200);
  }
}

/** Answers every question of the stop the shoe is paused on. */
function answerStop(right: boolean): void {
  const stop = store().plan!.stops[store().stopIndex];
  for (const ask of stop.asks) {
    expect(store().phase).toBe('asking');
    store().answer(right ? ask.correct : ask.correct + 1);
    jest.advanceTimersByTime(1600);
  }
}

describe('shoe run — the plan', () => {
  it('is the table before Io Inferno’s boss: level 6A, then the boss as 6B', () => {
    expect(spec).toMatchObject({ mode: 'game', game: 'shoeCount', deckCount: 2, seats: 3, checks: 2 });
    expect(levelLabel(2, 7)).toBe('6A');
    expect(levelLabel(2, 6)).toBe('6B');
    expect(levelLabel(2, 3)).toBe('3');
    expect(levelLabel(1, 6)).toBe('6');
    expect(levelAfter(2, 5)).toBe(6);
    expect(levelAfter(2, 7)).toBe(6);
    expect(levelAfter(2, 6)).toBeNull();
    expect(pendingGate({}, 2)).toBe(7);
    expect(pendingGate({ [flashLevelKey(2, 7)]: 2 }, 2)).toBeNull();
    expect(pendingGate({}, 1)).toBeNull();
  });

  it('puts the check stops inside their zone, apart, and the final stop near the end', () => {
    const random = seededRng(21);
    for (let i = 0; i < 40; i++) {
      const shares = shoeCountCheckShares(spec, random);
      expect(shares).toHaveLength(2);
      expect(shares[0]).toBeGreaterThanOrEqual(0.25);
      expect(shares[1]).toBeLessThanOrEqual(0.75);
      expect(shares[1] - shares[0]).toBeGreaterThanOrEqual(0.12 - 1e-9);

      const plan = buildShoeCount(spec, random);
      const stops = plan.stops;
      expect(stops[stops.length - 1].final).toBe(true);
      expect(stops[stops.length - 1].frameIndex).toBe(plan.frames.length - 1);
      const last = plan.frames[plan.frames.length - 1];
      expect(last.cardsDrawn / plan.totalCards).toBeGreaterThanOrEqual(0.8);
      expect(last.cardsDrawn / plan.totalCards).toBeLessThanOrEqual(0.93);
      for (const stop of stops) {
        const frame = plan.frames[stop.frameIndex];
        expect(frame.card).not.toBeNull();
        expect(stop.asks[0]).toEqual({ kind: 'runningCount', correct: frame.runningCount });
      }
      expect(stops.map((stop) => stop.frameIndex)).toEqual([...stops.map((stop) => stop.frameIndex)].sort((a, b) => a - b));
    }
  });

  it('scores the final count first: nothing without it, then a star per check stop', () => {
    expect(shoeCountStars(false, 2)).toBe(0);
    expect(shoeCountStars(true, 0)).toBe(1);
    expect(shoeCountStars(true, 1)).toBe(2);
    expect(shoeCountStars(true, 2)).toBe(3);
  });
});

describe('shoe run — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setShoeCountRngForTests(seededRng(8));
    store().load(2, 7);
  });

  afterEach(() => {
    store().reset();
    __setShoeCountRngForTests();
    jest.useRealTimers();
  });

  it('deals by itself and pauses at each stop until it is answered', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().phase).toBe('dealing');
    runToStop();
    expect(store().phase).toBe('asking');
    expect(store().stopIndex).toBe(0);
    expect(store().progress).toBe(0);
    const frame = store().frameIndex;
    jest.advanceTimersByTime(20000);
    expect(store().frameIndex).toBe(frame);
    expect(store().phase).toBe('asking');
  });

  it('every stop right earns three stars and clears the gate', () => {
    store().begin();
    runToStop();
    answerStop(true);
    expect(store().progress).toBe(1);
    expect(store().checksRight).toBe(1);
    runToStop();
    expect(store().stopIndex).toBe(1);
    answerStop(true);
    runToStop();
    expect(store().plan!.stops[store().stopIndex].final).toBe(true);
    answerStop(true);
    expect(store().status).toBe('levelComplete');
    expect(store().stars).toBe(3);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 7)]).toBe(3);
    expect(pendingGate(useDojoStore.getState().flashLevels, 2)).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a missed check stop shows the count and costs its star; one right still clears', () => {
    store().begin();
    runToStop();
    const correct = store().plan!.stops[0].asks[0].correct;
    store().answer(correct + 2);
    expect(store().lastResult).toMatchObject({ right: false, correct, given: correct + 2 });
    jest.advanceTimersByTime(1600);
    runToStop();
    answerStop(true);
    runToStop();
    answerStop(true);
    expect(store().stars).toBe(2);
    expect(store().status).toBe('levelComplete');
  });

  it('a wrong final count earns nothing, whatever the check stops', () => {
    store().begin();
    runToStop();
    answerStop(true);
    runToStop();
    answerStop(true);
    runToStop();
    answerStop(false);
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(store().finalRight).toBe(false);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 7)]).toBeUndefined();
  });

  it('the final count alone is one star: banked, but the gate stays shut', () => {
    store().begin();
    runToStop();
    answerStop(false);
    runToStop();
    answerStop(false);
    runToStop();
    answerStop(true);
    expect(store().stars).toBe(1);
    expect(store().status).toBe('failed');
    expect(pendingGate(useDojoStore.getState().flashLevels, 2)).toBe(7);
  });
});
