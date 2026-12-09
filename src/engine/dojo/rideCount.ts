import { BET_SPREAD_MAX, betUnitsForTrueCount } from '../betting/betRamp';
import { defaultRng, Rng } from '../shoe/rng';
import type { RideCountLevel } from './games';

/**
 * Ride the Count — Ganymede Grand's level 4. The true count moves like a
 * line on a chart and the player slides a bet lever to follow it: the ramp's
 * units for the count, or WALK at the level's walk count and lower.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

/** The lowest and highest true count a ride reaches. */
export const RIDE_MIN_COUNT = -4;
export const RIDE_MAX_COUNT = 10;
/** Every ride starts here. */
export const RIDE_START_COUNT = 1;
/** A ride climbs at least this high once. */
export const RIDE_HIGH_COUNT = 6;
/** The biggest move the count makes in one step. */
export const RIDE_MAX_MOVE = 2;
/** Separate trips into walk territory every ride makes, at the least. */
export const RIDE_WALK_VISITS = 2;

/** The lever's stops: WALK at the bottom, then 1 to 8 units. */
export const RIDE_WALK_LEVER = 0;
export const RIDE_LEVER_MAX = BET_SPREAD_MAX;
export const RIDE_LEVER_STOPS = RIDE_LEVER_MAX + 1;

/** Where the lever belongs at `trueCount`: WALK (0) at `walkAt` or lower, otherwise the ramp's units. */
export function rideCountLever(trueCount: number, walkAt: number): number {
  return trueCount <= walkAt ? RIDE_WALK_LEVER : betUnitsForTrueCount(trueCount);
}

/** "WALK", "1 UNIT", "3 UNITS". */
export function rideLeverLabel(lever: number): string {
  if (lever <= RIDE_WALK_LEVER) {
    return 'WALK';
  }
  return `${lever} UNIT${lever === 1 ? '' : 'S'}`;
}

/** "+4", "0", "−2". */
export function rideCountLabel(trueCount: number): string {
  if (trueCount > 0) {
    return `+${trueCount}`;
  }
  return trueCount < 0 ? `−${Math.abs(trueCount)}` : '0';
}

/** How often the count moves on stage `stage` (ms). */
export function rideStepMs(spec: RideCountLevel, stage: number): number {
  return spec.stepMs[Math.max(0, Math.min(stage, spec.stepMs.length - 1))];
}

/** Count steps a ride on stage `stage` is made of. */
export function rideStepCount(spec: RideCountLevel, stage: number): number {
  return Math.max(1, Math.ceil(spec.rideMs / rideStepMs(spec, stage)));
}

/** Which step of the plan is on screen `elapsedMs` into the ride. */
export function rideStepAt(stepCount: number, stepMs: number, elapsedMs: number): number {
  return Math.max(0, Math.min(stepCount - 1, Math.floor(elapsedMs / stepMs)));
}

/** Whole percent of `totalMs` spent in step, rounded down (79.9% reads 79%). */
export function rideInStepPercent(inStepMs: number, totalMs: number): number {
  if (totalMs <= 0) {
    return 100;
  }
  return Math.max(0, Math.min(100, Math.floor((inStepMs / totalMs) * 100 + 1e-9)));
}

/** Whether a finished ride counts. */
export function rideWon(spec: RideCountLevel, inStepMs: number): boolean {
  return inStepMs / spec.rideMs >= spec.inStepShare;
}

/** Why a finished ride did not count: "IN STEP 71% · NEED 80%". */
export function rideFailLine(spec: RideCountLevel, inStepMs: number): string {
  return `IN STEP ${rideInStepPercent(inStepMs, spec.rideMs)}% · NEED ${Math.round(spec.inStepShare * 100)}%`;
}

/** Separate trips a plan makes to `walkAt` or lower. */
export function rideWalkVisits(plan: readonly number[], walkAt: number): number {
  let visits = 0;
  for (let i = 0; i < plan.length; i++) {
    if (plan[i] <= walkAt && (i === 0 || plan[i - 1] > walkAt)) {
      visits += 1;
    }
  }
  return visits;
}

function planIsGood(plan: readonly number[], walkAt: number): boolean {
  return rideWalkVisits(plan, walkAt) >= RIDE_WALK_VISITS && plan.some((count) => count >= RIDE_HIGH_COUNT);
}

type Goal = 'walk' | 'out' | 'high';

/** The orders a ride takes its landmarks in. */
const GOAL_ORDERS: readonly (readonly Goal[])[] = [
  ['walk', 'out', 'walk', 'high'],
  ['high', 'walk', 'out', 'walk'],
  ['walk', 'high', 'walk'],
];

function goalReached(goal: Goal, count: number, walkAt: number): boolean {
  if (goal === 'walk') {
    return count <= walkAt;
  }
  return goal === 'high' ? count >= RIDE_HIGH_COUNT : count > walkAt;
}

/** One walk that heads for its landmarks, then roams. It may run out of steps before it has seen them all. */
function roam(steps: number, walkAt: number, rng: Rng): number[] {
  const goals = [...GOAL_ORDERS[Math.floor(rng() * GOAL_ORDERS.length) % GOAL_ORDERS.length]];
  const span = RIDE_MAX_COUNT - RIDE_MIN_COUNT + 1;
  let count = RIDE_START_COUNT;
  let wander = count;
  const plan = [count];
  while (plan.length < steps) {
    while (goals.length > 0 && goalReached(goals[0], count, walkAt)) {
      goals.shift();
    }
    let direction: number;
    if (goals.length > 0) {
      direction = goals[0] === 'walk' ? -1 : 1;
    } else {
      // Nothing left to see: head for somewhere new on the chart.
      if (wander === count) {
        // Any count but this one.
        const hop = 1 + (Math.floor(rng() * (span - 1)) % (span - 1));
        wander = RIDE_MIN_COUNT + ((count - RIDE_MIN_COUNT + hop) % span);
      }
      direction = wander > count ? 1 : -1;
    }
    if (rng() < 0.15) {
      direction = -direction;
    }
    const size = rng() < 0.5 ? 1 : RIDE_MAX_MOVE;
    let next = count + direction * size;
    if (next < RIDE_MIN_COUNT || next > RIDE_MAX_COUNT) {
      next = count - direction * size;
    }
    if (goals.length === 0 && (next - wander) * (count - wander) <= 0) {
      // Reached or passed the spot: pick another next step.
      wander = next;
    }
    count = next;
    plan.push(count);
  }
  return plan;
}

/** A ride that always has its landmarks, for an rng that never finds one. */
const SAFE_RIDE: readonly number[] = [1, 0, -2, -3, -1, -3, -1, 1, 3, 5, 7, 6, 4, 2, 0, -2, -1, 1, 3, 2];

function safeRide(steps: number): number[] {
  const plan: number[] = [];
  for (let i = 0; i < steps; i++) {
    // After the first lap the cycle starts again from its second step (2 → 0).
    plan.push(i < SAFE_RIDE.length ? SAFE_RIDE[i] : SAFE_RIDE[1 + ((i - SAFE_RIDE.length) % (SAFE_RIDE.length - 1))]);
  }
  return plan;
}

const PLAN_TRIES = 300;

/**
 * A whole ride for stage `stage`: the true count at every step. It starts at
 * +1, stays between −4 and +10, moves by one or two every step (never stays
 * put), drops into walk territory at least twice and climbs to +6 or higher
 * at least once. The same rng gives the same ride.
 */
export function planRide(spec: RideCountLevel, stage: number, rng: Rng = defaultRng): number[] {
  const steps = rideStepCount(spec, stage);
  for (let attempt = 0; attempt < PLAN_TRIES; attempt++) {
    const plan = roam(steps, spec.walkAt, rng);
    if (planIsGood(plan, spec.walkAt)) {
      return plan;
    }
  }
  return safeRide(steps);
}
