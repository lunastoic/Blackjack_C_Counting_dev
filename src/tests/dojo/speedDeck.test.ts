import { hiLoValue } from '../../engine/cards/card';
import { flashLevelKey, SpeedDeckLevel, trainingLevelSpec } from '../../engine/dojo';
import {
  buildSpeedDeck,
  speedDeckBestStars,
  speedDeckCount,
  speedDeckSeconds,
  speedDeckStars,
} from '../../engine/dojo/speedDeck';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { __setSpeedDeckRngForTests, useSpeedDeckStore } from '../../stores/speedDeckStore';

const store = () => useSpeedDeckStore.getState();
const spec = trainingLevelSpec(6, 1) as SpeedDeckLevel;
const key = flashLevelKey(6, 1);

/** Flips the whole deck with no time passing. */
function flipAll(): void {
  const total = store().deck!.flipped.length;
  for (let i = 0; i < total; i++) {
    store().flip();
  }
}

/**
 * Plays the deck on the felt: flips it out, lets `seconds` pass on the
 * stopwatch, locks in a right (or wrong) count.
 */
function playRound(seconds: number, right = true): void {
  flipAll();
  expect(store().phase).toBe('asking');
  jest.advanceTimersByTime(Math.round(seconds * 1000));
  store().answer(store().deck!.count + (right ? 0 : 1));
  expect(store().phase).toBe('result');
}

/** Plays a whole run: one entry per deck, a number of seconds or 'wrong'. */
function playRun(rounds: readonly (number | 'wrong')[]): void {
  store().begin();
  for (const round of rounds) {
    playRound(round === 'wrong' ? 20 : round, round !== 'wrong');
    store().next();
  }
}

describe('speed deck — the engine', () => {
  it('is Kepler level 1: three decks, four held back, 40 / 30 / 25 seconds', () => {
    expect(spec).toMatchObject({
      mode: 'game',
      game: 'speedDeck',
      rounds: 3,
      heldBack: 4,
      starSeconds: [40, 30, 25],
      unit: 'ROUNDS',
    });
  });

  it('counts only the flipped cards: a full deck split into flipped and held back', () => {
    const random = seededRng(11);
    const counts = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const round = buildSpeedDeck(spec, random);
      expect(round.flipped).toHaveLength(52 - spec.heldBack);
      expect(round.held).toHaveLength(spec.heldBack);
      const ids = new Set([...round.flipped, ...round.held].map((card) => card.id));
      expect(ids.size).toBe(52);

      const flippedSum = round.flipped.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
      const heldSum = round.held.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
      expect(round.count).toBe(flippedSum);
      expect(speedDeckCount(round.flipped)).toBe(flippedSum);
      // A whole deck counts to 0, so the answer is what the held cards take away.
      expect(round.count + heldSum).toBe(0);
      counts.add(round.count);
    }
    // The held cards keep it from always ending on 0.
    expect(counts.size).toBeGreaterThan(1);
  });

  it('scores a right count on the stopwatch: 40.0 is in, under 30 and under 25 add stars', () => {
    expect(speedDeckStars(spec, true, 40000)).toBe(1);
    expect(speedDeckStars(spec, true, 40100)).toBe(0);
    expect(speedDeckStars(spec, true, 30000)).toBe(1);
    expect(speedDeckStars(spec, true, 29900)).toBe(2);
    expect(speedDeckStars(spec, true, 25000)).toBe(2);
    expect(speedDeckStars(spec, true, 24900)).toBe(3);
    expect(speedDeckStars(spec, true, 0)).toBe(3);
  });

  it('a wrong count scores nothing, however fast', () => {
    expect(speedDeckStars(spec, false, 5000)).toBe(0);
    expect(speedDeckStars(spec, false, 24900)).toBe(0);
  });

  it('scores on the tenths the stopwatch shows', () => {
    expect(speedDeckSeconds(27449)).toBe('27.4');
    expect(speedDeckSeconds(29999)).toBe('29.9');
    expect(speedDeckStars(spec, true, 29999)).toBe(2);
    expect(speedDeckSeconds(40099)).toBe('40.0');
    expect(speedDeckStars(spec, true, 40099)).toBe(1);
  });

  it('takes the best round for the level', () => {
    expect(speedDeckBestStars([])).toBe(0);
    expect(speedDeckBestStars([0, 0, 0])).toBe(0);
    expect(speedDeckBestStars([1, 3, 0])).toBe(3);
    expect(speedDeckBestStars([2, 1, 1])).toBe(2);
  });
});

describe('speed deck — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setSpeedDeckRngForTests(seededRng(8));
    store().load(6, 1);
  });

  afterEach(() => {
    store().reset();
    __setSpeedDeckRngForTests();
    jest.useRealTimers();
  });

  it('loads at rest with the shared shape the shell reads', () => {
    expect(store()).toMatchObject({
      status: 'idle',
      phase: 'idle',
      progress: 0,
      target: spec.rounds,
      stars: 0,
      misses: 0,
      clock: null,
    });
    expect(store().spec).toBe(spec);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('the stopwatch waits for the first flip, then runs until the count is locked in', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().phase).toBe('flipping');
    jest.advanceTimersByTime(5000);
    expect(store().startedAt).toBeNull();
    expect(store().elapsedMs).toBe(0);
    expect(jest.getTimerCount()).toBe(0);

    store().flip();
    expect(store().flipped).toBe(1);
    expect(store().startedAt).not.toBeNull();
    jest.advanceTimersByTime(1250);
    // Refreshed about ten times a second.
    expect(store().elapsedMs).toBe(1200);

    flipAll();
    jest.advanceTimersByTime(10000);
    store().answer(store().deck!.count);
    expect(store().lastResult).toMatchObject({ right: true, elapsedMs: 11250, stars: 3 });
    expect(store().elapsedMs).toBe(11250);
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(5000);
    expect(store().elapsedMs).toBe(11250);
  });

  it('flips are ignored once the deck is out, and the held cards are never shown', () => {
    store().begin();
    const deck = store().deck!;
    const total = deck.flipped.length;
    expect(total).toBe(52 - spec.heldBack);
    for (let i = 0; i < total; i++) {
      expect(store().phase).toBe('flipping');
      store().flip();
    }
    expect(store().phase).toBe('asking');
    expect(store().flipped).toBe(total);
    store().flip();
    store().flip();
    expect(store().flipped).toBe(total);
    expect(store().phase).toBe('asking');
    expect(store().deck).toBe(deck);
    // The answer is the count of exactly the cards that were flipped.
    expect(deck.count).toBe(deck.flipped.reduce((sum, card) => sum + hiLoValue(card.rank), 0));
  });

  it('an answer before the deck is out, or a second answer, does nothing', () => {
    store().begin();
    store().flip();
    store().answer(0);
    expect(store().phase).toBe('flipping');
    expect(store().results).toHaveLength(0);
    flipAll();
    store().answer(store().deck!.count);
    store().answer(store().deck!.count + 3);
    expect(store().results).toHaveLength(1);
    expect(store().lastResult!.right).toBe(true);
  });

  it.each([
    [40, 1],
    [40.1, 0],
    [29.9, 2],
    [24.9, 3],
  ])('a right count in %s seconds is %s star(s)', (seconds, stars) => {
    // The serials only ever climb (the shell plays a sound on each bump).
    const { rightSerial, missSerial } = store();
    store().begin();
    playRound(seconds);
    expect(store().lastResult).toMatchObject({ right: true, stars });
    expect(store().stars).toBe(stars);
    expect(store().rightSerial).toBe(rightSerial + 1);
    expect(store().missSerial).toBe(missSerial);
  });

  it('a wrong count does not score that round', () => {
    const { missSerial } = store();
    store().begin();
    const correct = store().deck!.count;
    playRound(10, false);
    expect(store().lastResult).toMatchObject({ right: false, stars: 0, correct, given: correct + 1 });
    expect(store().stars).toBe(0);
    expect(store().bestMs).toBeNull();
    expect(store().misses).toBe(1);
    expect(store().missSerial).toBe(missSerial + 1);
    expect(store().progress).toBe(1);
  });

  it('each round is a fresh deck with the stopwatch back at zero', () => {
    store().begin();
    const first = store().deck!;
    playRound(27.4);
    expect(store().progress).toBe(1);
    store().next();
    expect(store()).toMatchObject({ phase: 'flipping', round: 1, flipped: 0, startedAt: null, elapsedMs: 0 });
    expect(store().lastResult).toBeNull();
    expect(store().deck).not.toBe(first);
    expect(store().deck!.flipped.map((card) => card.id)).not.toEqual(first.flipped.map((card) => card.id));
    expect(store().status).toBe('playing');
    // `next` only moves on from a result.
    store().next();
    expect(store().round).toBe(1);
  });

  it('the best round sets the stars', () => {
    playRun([36.2, 24.9, 'wrong']);
    expect(store().results.map((result) => result.stars)).toEqual([1, 3, 0]);
    expect(store().stars).toBe(3);
    expect(store().bestMs).toBe(24900);
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[key]).toBe(3);
  });

  it('three stars: level complete, three banked', () => {
    playRun([24.9, 24.9, 24.9]);
    expect(store().status).toBe('levelComplete');
    expect(store().phase).toBe('done');
    expect(store().stars).toBe(3);
    expect(store().progress).toBe(spec.rounds);
    expect(store().starBank).toMatchObject({ stars: 3 });
    expect(store().outcome).toMatchObject({ stars: 3, firstClear: true });
    expect(useDojoStore.getState().flashLevels[key]).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('two stars: level complete, two banked', () => {
    playRun(['wrong', 29.9, 38]);
    expect(store().status).toBe('levelComplete');
    expect(store().stars).toBe(2);
    expect(store().outcome).toMatchObject({ stars: 2, firstClear: true });
    expect(useDojoStore.getState().flashLevels[key]).toBe(2);
  });

  it('one star: banked, but the run is not cleared', () => {
    playRun([36.2, 'wrong', 40.1]);
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(1);
    expect(store().bestMs).toBe(36200);
    expect(store().starBank).toMatchObject({ stars: 1 });
    expect(store().outcome).toMatchObject({ stars: 1, firstClear: false });
    expect(useDojoStore.getState().flashLevels[key]).toBe(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('no round scored: failed, nothing banked', () => {
    playRun(['wrong', 40.1, 'wrong']);
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(store().starBank).toBeNull();
    expect(store().outcome).toBeNull();
    // A right count that was too slow is still the best time to show.
    expect(store().bestMs).toBe(40100);
    expect(useDojoStore.getState().flashLevels[key]).toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('banks when the last deck is answered, before the result is dismissed', () => {
    store().begin();
    playRound(24.9);
    store().next();
    playRound(24.9);
    expect(useDojoStore.getState().flashLevels[key]).toBeUndefined();
    store().next();
    playRound(24.9);
    expect(store().status).toBe('playing');
    expect(useDojoStore.getState().flashLevels[key]).toBe(3);
    store().next();
    expect(store().status).toBe('levelComplete');
    // Nothing more happens after the run is over.
    store().next();
    store().flip();
    store().answer(0);
    expect(store().results).toHaveLength(spec.rounds);
    expect(store().phase).toBe('done');
  });

  it('a later, worse run never lowers the banked stars', () => {
    playRun([24.9, 24.9, 24.9]);
    playRun([36.2, 'wrong', 'wrong']);
    expect(store().stars).toBe(1);
    expect(store().status).toBe('failed');
    expect(useDojoStore.getState().flashLevels[key]).toBe(3);
  });

  it('leaves no timer behind on reset, on a restart, or on load', () => {
    store().begin();
    store().flip();
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
    expect(store()).toMatchObject({ status: 'idle', phase: 'idle', deck: null, elapsedMs: 0, startedAt: null });

    store().begin();
    store().flip();
    store().flip();
    expect(jest.getTimerCount()).toBe(1);
    store().begin();
    expect(jest.getTimerCount()).toBe(0);
    expect(store().flipped).toBe(0);

    store().flip();
    store().load(6, 1);
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(1000);
    expect(store().elapsedMs).toBe(0);
  });

  it('a level that is not Speed Deck does not start', () => {
    store().load(2, 7);
    expect(store().spec).toBeNull();
    store().begin();
    expect(store().status).toBe('idle');
    store().flip();
    expect(store().flipped).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });
});
