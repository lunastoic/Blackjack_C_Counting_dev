import { create } from 'zustand';
import type { RideCountLevel } from '../engine/dojo';
import {
  planRide,
  RIDE_LEVER_MAX,
  RIDE_START_COUNT,
  RIDE_WALK_LEVER,
  rideCountLever,
  rideFailLine,
  rideStepAt,
  rideStepMs,
  rideWon,
} from '../engine/dojo/rideCount';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Ride the Count — Ganymede Grand's level 4. One 60-second ride per star: the
 * true count moves every few seconds and the bet lever has to follow it. A
 * fixed tick adds up the time in step; out of step for three seconds in one
 * go is a strike, and a ride finished under the level's share ends the run.
 */
export interface RideCountState extends GameCoreState<RideCountLevel> {
  /** The ride's true count at every step. */
  readonly plan: readonly number[];
  readonly stepIndex: number;
  readonly trueCount: number;
  /** Where the lever is: 0 WALK, 1 to 8 units. */
  readonly lever: number;
  readonly elapsedMs: number;
  /** Time in step so far (the grace after a count change counts). */
  readonly inStepMs: number;
  /** How long the lever has been out of step in one go. */
  readonly outRunMs: number;
  /** What is left of the grace after the last count change. */
  readonly graceMs: number;
  /** The last true counts, oldest first, for the chart. */
  readonly history: readonly number[];
  /** Why a finished ride did not count ("IN STEP 71% · NEED 80%"); null after a strike-out. */
  readonly failReason: string | null;
  /** Move the lever: 0 for WALK, 1 to 8 units. */
  readonly setLever: (lever: number) => void;
}

/** How often the ride moves on (ms). */
export const RIDE_TICK_MS = 100;
/** After the count moves, this long passes before the lever counts as out of step (ms). */
export const RIDE_GRACE_MS = 900;
/** True counts the chart keeps. */
export const RIDE_HISTORY = 10;

type RideBoard = Pick<
  RideCountState,
  'plan' | 'stepIndex' | 'trueCount' | 'lever' | 'elapsedMs' | 'inStepMs' | 'outRunMs' | 'graceMs' | 'history' | 'failReason'
>;

const AT_REST: RideBoard = {
  plan: [],
  stepIndex: 0,
  trueCount: RIDE_START_COUNT,
  lever: 1,
  elapsedMs: 0,
  inStepMs: 0,
  outRunMs: 0,
  graceMs: 0,
  history: [],
  failReason: null,
};

let rng: Rng = defaultRng;

/** Deterministic rides for tests. Pass nothing to restore the default. */
export function __setRideCountRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const useRideCountStore = create<RideCountState>()((set, get) => {
  let tickTimer: ReturnType<typeof setTimeout> | undefined;

  /** The ride is over under the level's share: the run ends here, whatever strikes were left. */
  function failRide(reason: string): void {
    const { misses, spec } = get();
    set({ failReason: reason });
    // The core ends a run through its strikes; the strike dots keep what was really used.
    const limit = (spec?.strikes ?? 0) + 1;
    for (let i = 0; i < limit && get().status === 'playing'; i++) {
      core.strike();
    }
    set({ misses });
  }

  function tick(): void {
    tickTimer = undefined;
    const state = get();
    const { spec } = state;
    if (!spec || state.status !== 'playing') {
      return;
    }
    let { inStepMs, outRunMs, graceMs, stepIndex, trueCount, history } = state;
    let struck = false;

    // The slice just ridden, against the count it was ridden at.
    const matched = state.lever === rideCountLever(trueCount, spec.walkAt);
    if (matched || graceMs > 0) {
      inStepMs += RIDE_TICK_MS;
      if (matched) {
        outRunMs = 0;
      }
    } else {
      outRunMs += RIDE_TICK_MS;
      if (outRunMs >= spec.strikeAfterMs) {
        outRunMs = 0;
        struck = true;
      }
    }
    graceMs = Math.max(0, graceMs - RIDE_TICK_MS);
    const elapsedMs = state.elapsedMs + RIDE_TICK_MS;
    const over = elapsedMs >= spec.rideMs;

    if (!over) {
      const next = rideStepAt(state.plan.length, rideStepMs(spec, state.stage), elapsedMs);
      if (next !== stepIndex) {
        stepIndex = next;
        trueCount = state.plan[next];
        history = [...history, trueCount].slice(-RIDE_HISTORY);
        graceMs = RIDE_GRACE_MS;
      }
    }

    set({
      inStepMs,
      outRunMs,
      graceMs,
      stepIndex,
      trueCount,
      history,
      elapsedMs,
      // The last second lands with the star, so the stage is not done before the ride is judged.
      progress: Math.min(Math.floor(elapsedMs / 1000), state.target - 1),
    });

    if (struck && !core.strike()) {
      return;
    }
    if (over) {
      if (rideWon(spec, inStepMs)) {
        core.right(get().target - get().progress);
      } else {
        set({ progress: get().target });
        failRide(rideFailLine(spec, inStepMs));
      }
      return;
    }
    tickTimer = core.schedule(tick, RIDE_TICK_MS);
  }

  const core = createGameCore<RideCountLevel, RideCountState>(
    set,
    get,
    {
      game: 'rideCount',
      stageTarget: (spec) => Math.max(1, Math.round(spec.rideMs / 1000)),
      startStage: (spec, stage) => {
        core.cancel(tickTimer);
        tickTimer = core.schedule(tick, RIDE_TICK_MS);
        const plan = planRide(spec, stage, rng);
        return {
          ...AT_REST,
          plan,
          trueCount: plan[0],
          lever: rideCountLever(plan[0], spec.walkAt),
          history: [plan[0]],
        };
      },
      idle: () => ({ ...AT_REST }),
      nextStageMs: 1400,
    },
    { mapId: 4, level: 4 },
  );

  return {
    ...core.initial,
    ...core.actions,
    ...AT_REST,

    setLever: (lever) => {
      if (get().status !== 'playing' || !Number.isFinite(lever)) {
        return;
      }
      const next = Math.max(RIDE_WALK_LEVER, Math.min(RIDE_LEVER_MAX, Math.round(lever)));
      if (next !== get().lever) {
        set({ lever: next });
      }
    },
  };
});
