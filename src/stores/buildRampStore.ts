import { create } from 'zustand';
import type { BuildRampLevel } from '../engine/dojo';
import {
  judgeRamp,
  RAMP_RULE_LINE,
  rampCanAdd,
  rampCanCheck,
  rampCanRemove,
  RampStep,
  rampStepCount,
  rampSteps,
  rampWithChips,
} from '../engine/dojo/buildRamp';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Build the Ramp — Ganymede Grand's level 1. One ramp per stage. The player
 * adds and removes chips on the steps freely, then taps DONE: right steps
 * lock and count toward the stage; if any step is wrong the tap is one strike
 * and the chips stay where they are.
 */

/** What the last DONE came to. */
export interface RampResult {
  readonly right: boolean;
  readonly line: string;
  /** Bumps with every DONE, so wrong steps shake again. */
  readonly serial: number;
}

export interface BuildRampState extends GameCoreState<BuildRampLevel> {
  /** The steps on the felt, left to right. */
  readonly steps: readonly RampStep[];
  readonly result: RampResult | null;
  /** One chip onto a step. Returns whether it went on. */
  readonly addChip: (step: number) => boolean;
  /** One chip off a step. */
  readonly removeChip: (step: number) => boolean;
  /** Check every step not yet locked. Returns whether none was wrong. */
  readonly done: () => boolean;
}

/** The beat between one stage and the next: the staircase is still up. */
export const RAMP_NEXT_STAGE_MS = 1600;

let rng: Rng = defaultRng;
let resultSerial = 0;

/** Deterministic step order for tests. Pass nothing to restore the default. */
export function __setBuildRampRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function stageOf(spec: BuildRampLevel, stage: number) {
  return spec.stages[Math.min(stage, spec.stages.length - 1)];
}

export const useBuildRampStore = create<BuildRampState>()((set, get) => {
  const core = createGameCore<BuildRampLevel, BuildRampState>(
    set,
    get,
    {
      game: 'buildRamp',
      stageTarget: (spec, stage) => rampStepCount(stageOf(spec, stage)),
      startStage: (spec, stage) => ({ steps: rampSteps(stageOf(spec, stage), rng), result: null }),
      idle: () => ({ steps: [], result: null }),
      nextStageMs: RAMP_NEXT_STAGE_MS,
    },
    { mapId: 4, level: 1 },
  );

  function stepAt(index: number): RampStep | undefined {
    return get().status === 'playing' && Number.isInteger(index) ? get().steps[index] : undefined;
  }

  return {
    ...core.initial,
    ...core.actions,
    steps: [],
    result: null,

    addChip: (step) => {
      if (!rampCanAdd(stepAt(step))) {
        return false;
      }
      set({ steps: rampWithChips(get().steps, step, 1) });
      return true;
    },

    removeChip: (step) => {
      if (!rampCanRemove(stepAt(step))) {
        return false;
      }
      set({ steps: rampWithChips(get().steps, step, -1) });
      return true;
    },

    done: () => {
      const { status, steps, progress } = get();
      if (status !== 'playing' || !rampCanCheck(steps)) {
        return false;
      }
      const verdict = judgeRamp(steps);
      resultSerial += 1;
      if (verdict.wrong > 0) {
        // The tap is a miss: steps that were right still lock and count, quietly.
        set({
          steps: verdict.steps,
          progress: progress + verdict.locked,
          result: { right: false, line: RAMP_RULE_LINE, serial: resultSerial },
        });
        core.strike();
        return false;
      }
      set({ steps: verdict.steps, result: { right: true, line: 'RAMP BUILT', serial: resultSerial } });
      core.right(verdict.locked);
      return true;
    },
  };
});
