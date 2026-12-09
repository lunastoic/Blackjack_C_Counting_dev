import { betUnitsForTrueCount } from '../../engine/betting/betRamp';
import { trainingLevelSpec } from '../../engine/dojo';
import type { RideCountLevel } from '../../engine/dojo';
import {
  planRide,
  RIDE_HIGH_COUNT,
  RIDE_LEVER_MAX,
  RIDE_MAX_COUNT,
  RIDE_MAX_MOVE,
  RIDE_MIN_COUNT,
  RIDE_START_COUNT,
  RIDE_WALK_LEVER,
  rideCountLabel,
  rideCountLever,
  rideFailLine,
  rideInStepPercent,
  rideLeverLabel,
  rideStepCount,
  rideWalkVisits,
} from '../../engine/dojo/rideCount';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import {
  __setRideCountRngForTests,
  RIDE_GRACE_MS,
  RIDE_TICK_MS,
  useRideCountStore,
} from '../../stores/rideCountStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useRideCountStore.getState();
const SPEC = trainingLevelSpec(4, 4) as RideCountLevel;

function expectGoodPlan(plan: readonly number[], stage: number): void {
  expect(plan).toHaveLength(rideStepCount(SPEC, stage));
  expect(plan[0]).toBe(RIDE_START_COUNT);
  for (let i = 0; i < plan.length; i++) {
    expect(Number.isInteger(plan[i])).toBe(true);
    expect(plan[i]).toBeGreaterThanOrEqual(RIDE_MIN_COUNT);
    expect(plan[i]).toBeLessThanOrEqual(RIDE_MAX_COUNT);
    if (i > 0) {
      const move = Math.abs(plan[i] - plan[i - 1]);
      expect(move).toBeGreaterThanOrEqual(1);
      expect(move).toBeLessThanOrEqual(RIDE_MAX_MOVE);
    }
  }
  expect(rideWalkVisits(plan, SPEC.walkAt)).toBeGreaterThanOrEqual(2);
  expect(Math.max(...plan)).toBeGreaterThanOrEqual(RIDE_HIGH_COUNT);
}

describe('ride the count — the ride', () => {
  it('is Ganymede Grand level 4: three 60-second rides, each faster', () => {
    expect(SPEC).toMatchObject({
      mode: 'game',
      game: 'rideCount',
      rideMs: 60000,
      inStepShare: 0.8,
      strikeAfterMs: 3000,
      walkAt: -2,
      strikes: 3,
      unit: 'SECONDS',
    });
    expect(SPEC.stepMs).toEqual([3200, 2600, 2000]);
    expect([0, 1, 2].map((stage) => rideStepCount(SPEC, stage))).toEqual([19, 24, 30]);
  });

  it('plans rides in bounds that move one or two every step, walk twice and climb high once', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = seededRng(seed);
      for (const stage of [0, 1, 2]) {
        expectGoodPlan(planRide(SPEC, stage, random), stage);
      }
    }
  });

  it('plans a good ride even on a stuck rng', () => {
    for (const stuck of [0, 0.5, 0.999]) {
      for (const stage of [0, 1, 2]) {
        expectGoodPlan(
          planRide(SPEC, stage, () => stuck),
          stage,
        );
      }
    }
  });

  it('plans the same ride for the same seed, and different rides for different seeds', () => {
    for (const stage of [0, 1, 2]) {
      expect(planRide(SPEC, stage, seededRng(42))).toEqual(planRide(SPEC, stage, seededRng(42)));
    }
    const rides = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      rides.add(planRide(SPEC, 2, seededRng(seed)).join(','));
    }
    expect(rides.size).toBeGreaterThan(30);
  });

  it('puts the lever where the bet ramp does, and on WALK at the walk count or lower', () => {
    for (let count = RIDE_MIN_COUNT - 2; count <= RIDE_MAX_COUNT + 2; count++) {
      const lever = rideCountLever(count, SPEC.walkAt);
      if (count <= SPEC.walkAt) {
        expect(lever).toBe(RIDE_WALK_LEVER);
      } else {
        expect(lever).toBe(betUnitsForTrueCount(count));
        expect(lever).toBeGreaterThanOrEqual(1);
        expect(lever).toBeLessThanOrEqual(RIDE_LEVER_MAX);
      }
    }
    expect(rideCountLever(-2, -2)).toBe(0);
    expect(rideCountLever(-1, -2)).toBe(1);
    expect(rideCountLever(2, -2)).toBe(1);
    expect(rideCountLever(4, -2)).toBe(3);
    expect(rideCountLever(10, -2)).toBe(8);
  });

  it('labels the lever, the count and a ride that fell short', () => {
    expect(rideLeverLabel(0)).toBe('WALK');
    expect(rideLeverLabel(1)).toBe('1 UNIT');
    expect(rideLeverLabel(3)).toBe('3 UNITS');
    expect(rideCountLabel(4)).toBe('+4');
    expect(rideCountLabel(0)).toBe('0');
    expect(rideCountLabel(-2)).toBe('−2');
    expect(rideInStepPercent(0, 0)).toBe(100);
    expect(rideInStepPercent(47990, 60000)).toBe(79);
    expect(rideFailLine(SPEC, 42600)).toBe('IN STEP 71% · NEED 80%');
  });
});

describe('ride the count — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setRideCountRngForTests(seededRng(7));
    store().load(4, 4);
  });

  afterEach(() => {
    store().reset();
    __setRideCountRngForTests();
    jest.useRealTimers();
  });

  const tick = () => jest.advanceTimersByTime(RIDE_TICK_MS);
  const rightLever = () => rideCountLever(store().trueCount, SPEC.walkAt);
  /** A stop that is wrong for the count on screen. */
  const wrongLever = () => (rightLever() === 4 ? 5 : 4);

  /** Keeps the lever right through every tick until the ride is over (status leaves 'playing'). */
  function rideInStep(): void {
    let guard = 0;
    while (store().status === 'playing' && guard++ < 2000) {
      store().setLever(rightLever());
      tick();
    }
  }

  /** Keeps the lever wrong for `ms`. */
  function rideOutOfStep(ms: number): void {
    for (let t = 0; t < ms && store().status === 'playing'; t += RIDE_TICK_MS) {
      store().setLever(wrongLever());
      tick();
    }
  }

  it('waits at rest: three rides, sixty seconds each', () => {
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(60);
    expect(store().history).toEqual([]);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('begins at +1 with the lever on 1 unit, and ignores the lever before the ride', () => {
    store().setLever(5);
    expect(store().lever).toBe(1);
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().trueCount).toBe(RIDE_START_COUNT);
    expect(store().lever).toBe(1);
    expect(store().history).toEqual([1]);
    expect(store().plan).toHaveLength(19);
    store().setLever(99);
    expect(store().lever).toBe(RIDE_LEVER_MAX);
    store().setLever(-3);
    expect(store().lever).toBe(RIDE_WALK_LEVER);
  });

  it('moves the count along the plan every step and keeps a short history', () => {
    store().begin();
    const { plan } = store();
    jest.advanceTimersByTime(SPEC.stepMs[0] - RIDE_TICK_MS);
    expect(store().trueCount).toBe(plan[0]);
    tick();
    expect(store().trueCount).toBe(plan[1]);
    expect(store().history).toEqual([plan[0], plan[1]]);
    expect(store().elapsedMs).toBe(SPEC.stepMs[0]);
    expect(store().progress).toBe(3);
    // Drive it in step so the ride lasts.
    for (let t = SPEC.stepMs[0]; t < 50000; t += RIDE_TICK_MS) {
      store().setLever(rightLever());
      tick();
    }
    expect(store().trueCount).toBe(plan[Math.floor(50000 / SPEC.stepMs[0])]);
    expect(store().history).toHaveLength(10);
    expect(store().history[9]).toBe(store().trueCount);
    expect(store().progress).toBe(50);
  });

  it('gives a grace after the count moves: in step, with the out-of-step timer on hold', () => {
    store().begin();
    // In step up to the first move, then hands off.
    jest.advanceTimersByTime(SPEC.stepMs[0]);
    expect(store().graceMs).toBe(RIDE_GRACE_MS);
    expect(store().inStepMs).toBe(SPEC.stepMs[0]);
    store().setLever(wrongLever());
    jest.advanceTimersByTime(RIDE_GRACE_MS);
    expect(store().graceMs).toBe(0);
    expect(store().outRunMs).toBe(0);
    expect(store().inStepMs).toBe(SPEC.stepMs[0] + RIDE_GRACE_MS);
    store().setLever(wrongLever());
    tick();
    expect(store().outRunMs).toBe(RIDE_TICK_MS);
    expect(store().inStepMs).toBe(SPEC.stepMs[0] + RIDE_GRACE_MS);
    // Back in step: the timer starts over.
    store().setLever(rightLever());
    tick();
    expect(store().outRunMs).toBe(0);
  });

  it('staying in step for a full ride wins the star', () => {
    store().begin();
    rideInStep();
    expect(store().elapsedMs).toBe(60000);
    expect(store().inStepMs).toBe(60000);
    expect(store().progress).toBe(60);
    expect(store().stars).toBe(1);
    expect(store().misses).toBe(0);
    expect(store().status).toBe('feedback');
    // One right-answer sound for the whole ride.
    expect(store().rightSerial).toBe(1);
    // The next ride follows, faster.
    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().elapsedMs).toBe(0);
    expect(store().plan).toHaveLength(24);
  });

  it('a perfect run reaches three stars and completes the level', () => {
    store().begin();
    rideInStep();
    jest.advanceTimersByTime(1400);
    rideInStep();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    store().keepGoing();
    expect(store().stage).toBe(2);
    expect(store().plan).toHaveLength(30);
    rideInStep();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe(SPEC.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stopping after two stars ends the run with the level cleared', () => {
    store().begin();
    rideInStep();
    jest.advanceTimersByTime(1400);
    rideInStep();
    store().stopRun();
    expect(store().status).toBe(SPEC.countCheck ? 'countCheck' : 'levelComplete');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('three seconds out of step is a strike, and the next one needs three more', () => {
    store().begin();
    rideOutOfStep(2900);
    expect(store().misses).toBe(0);
    expect(store().outRunMs).toBe(2900);
    rideOutOfStep(100);
    expect(store().misses).toBe(1);
    expect(store().outRunMs).toBe(0);
    expect(store().status).toBe('playing');
    // The count moves at 3.2 s and 6.4 s, each time with 900 ms of grace that holds the
    // timer: 200 ms out, grace, 2300 ms out, grace, then the last 500 ms.
    rideOutOfStep(200 + RIDE_GRACE_MS + 2300 + RIDE_GRACE_MS + 400);
    expect(store().misses).toBe(1);
    rideOutOfStep(100);
    expect(store().misses).toBe(2);
  });

  it('four strikes end the run, with nothing left running', () => {
    store().begin();
    rideOutOfStep(60000);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(store().failReason).toBeNull();
    expect(store().elapsedMs).toBeLessThan(60000);
    expect(jest.getTimerCount()).toBe(0);
    // Nothing moves after the run is over.
    const { elapsedMs } = store();
    store().setLever(8);
    jest.advanceTimersByTime(5000);
    expect(store().elapsedMs).toBe(elapsedMs);
    expect(store().lever).not.toBe(8);
  });

  it('a ride finished under 80% in step ends the run, strikes or not', () => {
    store().begin();
    // Out of step in bursts too short to strike: 2.5 s out, half a second in.
    let guard = 0;
    while (store().status === 'playing' && guard++ < 2000) {
      store().setLever(store().elapsedMs % 3000 < 2500 ? wrongLever() : rightLever());
      tick();
    }
    expect(store().elapsedMs).toBe(60000);
    expect(store().inStepMs / 60000).toBeLessThan(0.8);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(0);
    expect(store().stars).toBe(0);
    expect(store().failReason).toBe(rideFailLine(SPEC, store().inStepMs));
    expect(store().failReason).toMatch(/^IN STEP \d+% · NEED 80%$/);
    expect(jest.getTimerCount()).toBe(0);
    // Trying again starts a clean ride.
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().failReason).toBeNull();
    expect(store().misses).toBe(0);
    expect(store().elapsedMs).toBe(0);
  });

  it('exactly 80% in step is enough', () => {
    store().begin();
    // In step for the first 48 seconds; then out in bursts short of a strike.
    let guard = 0;
    while (store().status === 'playing' && guard++ < 2000) {
      const { elapsedMs } = store();
      store().setLever(elapsedMs < 48000 || elapsedMs % 3000 >= 2500 ? rightLever() : wrongLever());
      tick();
    }
    expect(store().inStepMs).toBeGreaterThanOrEqual(48000);
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
  });

  it('a third ride that falls short keeps the two stars already banked', () => {
    store().begin();
    rideInStep();
    jest.advanceTimersByTime(1400);
    rideInStep();
    store().keepGoing();
    let guard = 0;
    while (store().status === 'playing' && guard++ < 2000) {
      store().setLever(store().elapsedMs % 3000 < 2500 ? wrongLever() : rightLever());
      tick();
    }
    expect(store().stars).toBe(2);
    expect(store().status).toBe(SPEC.countCheck ? 'countCheck' : 'levelComplete');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('reset mid-ride stops everything', () => {
    store().begin();
    jest.advanceTimersByTime(5000);
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(store().status).toBe('idle');
    expect(store().elapsedMs).toBe(0);
    expect(store().history).toEqual([]);
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(5000);
    expect(store().elapsedMs).toBe(0);
  });
});
