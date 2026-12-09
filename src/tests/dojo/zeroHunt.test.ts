import { hiLoValue } from '../../engine/cards/card';
import { isClearingStars, trainingLevelSpec } from '../../engine/dojo';
import {
  dealZeroTable,
  formatZeroHuntCount,
  ZERO_HUNT_MAX_CARDS,
  ZERO_HUNT_MIN_CARDS,
  ZERO_HUNT_REEL_MAX,
  ZERO_HUNT_REEL_MIN,
  ZERO_HUNT_TOTAL_LIMIT,
  zeroHandCount,
  zeroHandIndexes,
  zeroHandsFor,
  zeroHuntMeterMs,
  zeroHuntResultLine,
  zeroHuntSeats,
  zeroTableKey,
  ZeroTable,
  zeroTableTotal,
} from '../../engine/dojo/zeroHunt';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';
import {
  __setZeroHuntRngForTests,
  useZeroHuntStore,
  ZERO_HUNT_RIGHT_MS,
  ZERO_HUNT_WRONG_MS,
} from '../../stores/zeroHuntStore';

const store = () => useZeroHuntStore.getState();

/** The Hi-Lo sum, straight off `hiLoValue`. */
function hiLoSum(table: ZeroTable): number {
  return table.hands.reduce(
    (sum, hand) => sum + hand.cards.reduce((inner: number, card) => inner + hiLoValue(card.rank), 0),
    0,
  );
}

function expectTableShape(table: ZeroTable, seats: number): void {
  expect(table.hands).toHaveLength(seats);
  const ids = new Set<string>();
  table.hands.forEach((hand, index) => {
    expect(hand.cards.length).toBeGreaterThanOrEqual(ZERO_HUNT_MIN_CARDS);
    expect(hand.cards.length).toBeLessThanOrEqual(ZERO_HUNT_MAX_CARDS);
    expect(hand.count).toBe(hand.cards.reduce((sum: number, card) => sum + hiLoValue(card.rank), 0));
    expect(hand.count).toBe(zeroHandCount(hand.cards));
    expect(hand.label).toBe(index === seats - 1 ? 'DEALER' : `SEAT ${index + 1}`);
    for (const card of hand.cards) {
      expect(card.visibility).toBe('faceUp');
      expect(ids.has(card.id)).toBe(false);
      ids.add(card.id);
    }
  });
  const zeros = zeroHandIndexes(table).length;
  expect(zeros).toBeGreaterThanOrEqual(1);
  expect(zeros).toBeLessThanOrEqual(seats - 1);
  expect(table.total).toBe(hiLoSum(table));
  expect(table.total).toBe(zeroTableTotal(table.hands));
  expect(Math.abs(table.total)).toBeLessThanOrEqual(ZERO_HUNT_TOTAL_LIMIT);
  expect(table.total).toBeGreaterThanOrEqual(ZERO_HUNT_REEL_MIN);
  expect(table.total).toBeLessThanOrEqual(ZERO_HUNT_REEL_MAX);
  // The total is the count of the hands that are not 0.
  const lit = table.hands.filter((hand) => hand.count !== 0);
  expect(lit.reduce((sum, hand) => sum + hand.count, 0)).toBe(table.total);
}

describe('zero hunt — the tables', () => {
  it('counts every hand as the Hi-Lo sum of its cards, for many seeds', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = seededRng(seed);
      for (const seats of [3, 5, 7]) {
        let previous: ZeroTable | null = null;
        for (let i = 0; i < 12; i++) {
          const table = dealZeroTable(seats, random, previous);
          expectTableShape(table, seats);
          if (previous) {
            expect(zeroTableKey(table)).not.toBe(zeroTableKey(previous));
          }
          previous = table;
        }
      }
    }
  });

  it('makes roughly half the hands 0, and the tables vary', () => {
    const random = seededRng(4);
    for (const seats of [3, 5, 7]) {
      let zeros = 0;
      const totals = new Set<number>();
      const sizes = new Set<number>();
      const deals = 400;
      for (let i = 0; i < deals; i++) {
        const table = dealZeroTable(seats, random);
        const count = zeroHandIndexes(table).length;
        expect(count / seats).toBeGreaterThanOrEqual(0.3);
        expect(count / seats).toBeLessThanOrEqual(0.7);
        zeros += count;
        totals.add(table.total);
        table.hands.forEach((hand) => sizes.add(hand.cards.length));
      }
      const share = zeros / (deals * seats);
      expect(share).toBeGreaterThanOrEqual(0.4);
      expect(share).toBeLessThanOrEqual(0.6);
      expect(totals.size).toBeGreaterThan(3);
      expect([...sizes].sort()).toEqual([2, 3, 4]);
    }
  });

  it('picks 1–2 zero hands of 3, 2–3 of 5 and 3–4 of 7', () => {
    const random = seededRng(8);
    const seen: Record<number, Set<number>> = { 3: new Set(), 5: new Set(), 7: new Set() };
    for (let i = 0; i < 300; i++) {
      for (const seats of [3, 5, 7]) {
        seen[seats].add(zeroHandsFor(seats, random));
      }
    }
    expect([...seen[3]].sort()).toEqual([1, 2]);
    expect([...seen[5]].sort()).toEqual([2, 3]);
    expect([...seen[7]].sort()).toEqual([3, 4]);
  });

  it('keeps the rules and never repeats a table even on a stuck rng', () => {
    for (const stuck of [() => 0, () => 0.5, () => 0.999999]) {
      for (const seats of [3, 5, 7]) {
        const first = dealZeroTable(seats, stuck);
        expectTableShape(first, seats);
        const second = dealZeroTable(seats, stuck, first);
        expectTableShape(second, seats);
        expect(zeroTableKey(second)).not.toBe(zeroTableKey(first));
      }
    }
  });

  it('reads the level spec per stage and words the answer', () => {
    const spec = trainingLevelSpec(6, 2);
    if (spec.mode !== 'game' || spec.game !== 'zeroHunt') {
      throw new Error('Map 6 level 2 should be Zero Hunt');
    }
    expect([0, 1, 2, 9].map((stage) => zeroHuntSeats(spec, stage))).toEqual([3, 5, 7, 7]);
    expect([0, 1, 2, 9].map((stage) => zeroHuntMeterMs(spec, stage))).toEqual([20000, 26000, 32000, 32000]);
    expect(formatZeroHuntCount(3)).toBe('+3');
    expect(formatZeroHuntCount(-2)).toBe('-2');
    expect(formatZeroHuntCount(0)).toBe('0');
    expect(zeroHuntResultLine('wrong', 3)).toBe('THE TABLE WAS +3');
    expect(zeroHuntResultLine('timeout', 3)).toBe('TOO SLOW · THE TABLE WAS +3');
    expect(zeroHuntResultLine('right', -1)).toBe('YES. THE TABLE IS -1');
  });
});

describe('zero hunt — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setZeroHuntRngForTests(seededRng(9));
    store().load(6, 2);
  });

  afterEach(() => {
    store().reset();
    __setZeroHuntRngForTests();
    jest.useRealTimers();
  });

  /** The first table's meter starts a tick after the stage goes live. */
  const startClock = () => jest.advanceTimersByTime(1);

  const zeroIndex = () => store().table!.hands.findIndex((hand) => hand.count === 0);
  const liveIndex = () => store().table!.hands.findIndex((hand) => hand.count !== 0);
  const wrongTotal = () => (store().table!.total === 0 ? 1 : -store().table!.total);

  /** Fades every 0 hand and locks the right total in, until the stage is over (status leaves 'playing'). */
  function playStageRight(fade = true): void {
    let guard = 0;
    while (store().status === 'playing' && guard++ < 500) {
      if (store().result) {
        jest.advanceTimersByTime(ZERO_HUNT_RIGHT_MS);
        continue;
      }
      const table = store().table!;
      if (fade) {
        for (const index of zeroHandIndexes(table)) {
          expect(store().tapHand(index)).toBe(true);
        }
      }
      expect(store().lockIn(table.total)).toBe(true);
    }
  }

  it('is Kepler Fortune level 2: three stages of eight tables, two strikes, on a meter', () => {
    expect(trainingLevelSpec(6, 2)).toMatchObject({
      mode: 'game',
      game: 'zeroHunt',
      perStage: 8,
      seatsByStage: [3, 5, 7],
      strikes: 2,
      unit: 'TABLES',
    });
    expect(store().spec?.game).toBe('zeroHunt');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(8);
    expect(store().table).toBeNull();
  });

  it('begins with three hands out and starts the meter', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().table!.hands).toHaveLength(3);
    expect(store().faded).toEqual([]);
    expect(store().clock).toBeNull();
    startClock();
    expect(store().clock?.durationMs).toBe(20000);
  });

  it('tapping a hand that adds to 0 fades it and costs nothing', () => {
    store().begin();
    startClock();
    const index = zeroIndex();
    expect(store().tapHand(index)).toBe(true);
    expect(store().faded).toEqual([index]);
    expect(store().misses).toBe(0);
    expect(store().progress).toBe(0);
    expect(store().wrongTap).toBeNull();
    // The meter keeps running, and a second tap on a faded hand does nothing.
    expect(store().clock?.durationMs).toBe(20000);
    expect(store().tapHand(index)).toBe(false);
    expect(store().faded).toEqual([index]);
    expect(store().misses).toBe(0);
  });

  it('tapping a hand that is not 0 is a strike, and the table stays out', () => {
    store().begin();
    startClock();
    const table = store().table!;
    const index = liveIndex();
    expect(store().tapHand(index)).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().missSerial).toBe(1);
    expect(store().wrongTap?.index).toBe(index);
    expect(store().faded).toEqual([]);
    expect(store().status).toBe('playing');
    expect(store().result).toBeNull();
    expect(store().table).toBe(table);
    expect(store().clock?.durationMs).toBe(20000);
    // Tapping it again shakes it again.
    const serial = store().wrongTap!.serial;
    store().tapHand(index);
    expect(store().wrongTap!.serial).toBe(serial + 1);
    expect(store().misses).toBe(2);
    // A tap that is off the table does nothing.
    expect(store().tapHand(99)).toBe(false);
    expect(store().misses).toBe(2);
  });

  it('the right total with every 0 hand faded counts, then a new table follows', () => {
    store().begin();
    startClock();
    const first = store().table!;
    const serial = store().dealSerial;
    for (const index of zeroHandIndexes(first)) {
      store().tapHand(index);
    }
    expect(store().lockIn(first.total)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
    expect(store().result).toEqual({
      kind: 'right',
      guess: first.total,
      total: first.total,
      line: zeroHuntResultLine('right', first.total),
    });
    expect(store().clock).toBeNull();
    // Nothing more happens while the answer shows.
    expect(store().lockIn(first.total)).toBe(false);
    expect(store().tapHand(liveIndex())).toBe(false);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(ZERO_HUNT_RIGHT_MS - 1);
    expect(store().dealSerial).toBe(serial);
    jest.advanceTimersByTime(1);
    expect(store().dealSerial).toBe(serial + 1);
    expect(store().result).toBeNull();
    expect(store().faded).toEqual([]);
    expect(zeroTableKey(store().table!)).not.toBe(zeroTableKey(first));
    expect(store().clock?.durationMs).toBe(20000);
  });

  it('the right total counts without fading anything', () => {
    store().begin();
    const first = store().table!;
    expect(store().lockIn(first.total)).toBe(true);
    expect(store().faded).toEqual([]);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
  });

  it('a wrong total is a strike, shows the answer, and a new table follows', () => {
    store().begin();
    startClock();
    const first = store().table!;
    const serial = store().dealSerial;
    expect(store().lockIn(wrongTotal())).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result).toMatchObject({
      kind: 'wrong',
      total: first.total,
      line: `THE TABLE WAS ${formatZeroHuntCount(first.total)}`,
    });
    expect(store().clock).toBeNull();
    jest.advanceTimersByTime(ZERO_HUNT_WRONG_MS - 1);
    expect(store().table).toBe(first);
    jest.advanceTimersByTime(1);
    expect(store().status).toBe('playing');
    expect(store().result).toBeNull();
    expect(store().dealSerial).toBe(serial + 1);
    expect(zeroTableKey(store().table!)).not.toBe(zeroTableKey(first));
    expect(store().clock?.durationMs).toBe(20000);
  });

  it('the meter running out is a strike and a new table', () => {
    store().begin();
    startClock();
    const first = store().table!;
    const serial = store().dealSerial;
    jest.advanceTimersByTime(19998);
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(2);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result).toEqual({
      kind: 'timeout',
      guess: null,
      total: first.total,
      line: `TOO SLOW · THE TABLE WAS ${formatZeroHuntCount(first.total)}`,
    });
    expect(store().clock).toBeNull();
    jest.advanceTimersByTime(ZERO_HUNT_WRONG_MS);
    expect(store().dealSerial).toBe(serial + 1);
    expect(store().result).toBeNull();
    expect(store().clock?.durationMs).toBe(20000);
  });

  it('the meter stops while the answer shows', () => {
    store().begin();
    startClock();
    store().lockIn(wrongTotal());
    jest.advanceTimersByTime(ZERO_HUNT_WRONG_MS - 1);
    expect(store().misses).toBe(1);
    expect(store().clock).toBeNull();
  });

  it('strikes past the limit end the run as failed: wrong totals', () => {
    store().begin();
    for (let i = 0; i < 2; i++) {
      store().lockIn(wrongTotal());
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(ZERO_HUNT_WRONG_MS);
    }
    store().lockIn(wrongTotal());
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(3);
    expect(store().stars).toBe(0);
    expect(store().clock).toBeNull();
    // Nothing more is dealt.
    const serial = store().dealSerial;
    jest.advanceTimersByTime(60000);
    expect(store().dealSerial).toBe(serial);
    expect(store().status).toBe('failed');
  });

  it('strikes past the limit end the run as failed: wrong taps and the meter', () => {
    store().begin();
    startClock();
    store().tapHand(liveIndex());
    store().tapHand(liveIndex());
    expect(store().status).toBe('playing');
    expect(store().misses).toBe(2);
    store().tapHand(liveIndex());
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(3);
    expect(store().clock).toBeNull();
    // The meter that was running does not strike again.
    jest.advanceTimersByTime(60000);
    expect(store().misses).toBe(3);

    store().begin();
    startClock();
    for (let i = 0; i < 3; i++) {
      expect(store().status).toBe('playing');
      jest.advanceTimersByTime(20000 + ZERO_HUNT_WRONG_MS);
    }
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(3);
  });

  it('a perfect run goes 3 seats, 5, then 7, to 3 stars and the end the core defines', () => {
    const spec = store().spec!;
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().stars).toBe(1);

    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().table!.hands).toHaveLength(5);
    startClock();
    expect(store().clock?.durationMs).toBe(26000);
    playStageRight(false);
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(isClearingStars(store().stars)).toBe(true);

    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().table!.hands).toHaveLength(7);
    startClock();
    expect(store().clock?.durationMs).toBe(32000);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().stagesDone).toBe(3);
    if (spec.countCheck) {
      expect(store().status).toBe('countCheck');
      store().finishCountCheck();
    }
    expect(store().status).toBe('levelComplete');
  });

  it('stopping after the second star ends the run with 2 stars', () => {
    const spec = store().spec!;
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1400);
    playStageRight();
    expect(store().status).toBe('cleared');
    store().stopRun();
    expect(store().status).toBe(spec.countCheck ? 'countCheck' : 'levelComplete');
    expect(store().stars).toBe(2);
  });
});
