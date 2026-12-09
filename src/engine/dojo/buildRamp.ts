import { BET_SPREAD_MAX, betUnitsForTrueCount } from '../betting/betRamp';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import type { BuildRampLevel } from './games';

/**
 * Build the Ramp — Ganymede Grand's level 1. One step for each true count;
 * the player stacks chips on every step until each holds its bet, then taps
 * DONE. Right steps lock; a DONE with any wrong step is one strike and the
 * chips stay so they can be fixed. Built right, the stacks make a staircase:
 * flat at the bottom, then one more chip for each step up.
 *
 * The bet is always the engine's own ramp (`betUnitsForTrueCount`).
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type RampStage = BuildRampLevel['stages'][number];

/** The most chips a step holds: the top of the spread. */
export const RAMP_MAX_CHIPS = BET_SPREAD_MAX;

/** The rule, said after a miss. */
export const RAMP_RULE_LINE = 'BET = TRUE COUNT TAKE ONE OFF, 1 TO 8';

export interface RampStep {
  readonly trueCount: number;
  /** Chips on the step now. */
  readonly chips: number;
  /** Checked and right: it cannot change. */
  readonly locked: boolean;
  /** Checked and wrong; clears when its chips change. */
  readonly wrong: boolean;
}

/** Chips a step must hold: the bet in units at its true count. */
export function rampBet(trueCount: number): number {
  return betUnitsForTrueCount(trueCount);
}

/** Steps a stage has. */
export function rampStepCount(stage: RampStage): number {
  return Math.max(1, Math.floor(stage.to) - Math.floor(stage.from) + 1);
}

function isAscending(values: readonly number[]): boolean {
  return values.every((value, index) => index === 0 || value > values[index - 1]);
}

/**
 * The true counts on a stage's steps, left to right. A shuffled stage never
 * comes out in order (when it has more than one step).
 */
export function rampTrueCounts(stage: RampStage, rng: Rng = defaultRng): number[] {
  const from = Math.floor(stage.from);
  const inOrder = Array.from({ length: rampStepCount(stage) }, (_, index) => from + index);
  if (!stage.shuffled || inOrder.length < 2) {
    return inOrder;
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const mixed = fisherYatesShuffle(inOrder, rng);
    if (!isAscending(mixed)) {
      return mixed;
    }
  }
  // Still in order after every try: move the first step to the end.
  return [...inOrder.slice(1), inOrder[0]];
}

/** A stage's steps, all empty. */
export function rampSteps(stage: RampStage, rng: Rng = defaultRng): RampStep[] {
  return rampTrueCounts(stage, rng).map((trueCount) => ({ trueCount, chips: 0, locked: false, wrong: false }));
}

export function rampStepIsRight(step: Pick<RampStep, 'trueCount' | 'chips'>): boolean {
  return step.chips === rampBet(step.trueCount);
}

/** Whether a chip can go on the step. */
export function rampCanAdd(step: RampStep | undefined): boolean {
  return step !== undefined && !step.locked && step.chips < RAMP_MAX_CHIPS;
}

/** Whether a chip can come off the step. */
export function rampCanRemove(step: RampStep | undefined): boolean {
  return step !== undefined && !step.locked && step.chips > 0;
}

/** The steps with `by` chips more (or fewer) on step `index`; its red mark clears. */
export function rampWithChips(steps: readonly RampStep[], index: number, by: number): RampStep[] {
  return steps.map((step, at) =>
    at === index
      ? { ...step, chips: Math.max(0, Math.min(RAMP_MAX_CHIPS, step.chips + by)), wrong: false }
      : step,
  );
}

/** DONE can be tapped once a step that is not locked holds a chip. */
export function rampCanCheck(steps: readonly RampStep[]): boolean {
  return steps.some((step) => !step.locked && step.chips > 0);
}

export function rampLockedCount(steps: readonly RampStep[]): number {
  return steps.filter((step) => step.locked).length;
}

export interface RampVerdict {
  /** The steps after the check: right ones locked, wrong ones marked. */
  readonly steps: RampStep[];
  /** Steps this check locked. */
  readonly locked: number;
  /** Steps this check found wrong (an empty step is wrong). */
  readonly wrong: number;
  /** Every step is locked. */
  readonly complete: boolean;
}

/** A tap on DONE: every step not yet locked is checked against the ramp. */
export function judgeRamp(steps: readonly RampStep[]): RampVerdict {
  let locked = 0;
  let wrong = 0;
  const checked = steps.map((step) => {
    if (step.locked) {
      return step;
    }
    if (rampStepIsRight(step)) {
      locked += 1;
      return { ...step, locked: true, wrong: false };
    }
    wrong += 1;
    return { ...step, wrong: true };
  });
  return { steps: checked, locked, wrong, complete: wrong === 0 };
}

/** "+4", "0", "-1". */
export function rampCountLabel(trueCount: number): string {
  return trueCount > 0 ? `+${trueCount}` : String(trueCount);
}

/** "1 UNIT", "3 UNITS". */
export function rampUnitsLabel(units: number): string {
  return `${units} ${units === 1 ? 'UNIT' : 'UNITS'}`;
}

/** The line under the steps while the player builds. */
export function rampHintLine(steps: readonly RampStep[]): string {
  const locked = rampLockedCount(steps);
  if (locked > 0) {
    const left = steps.length - locked;
    return `${left} ${left === 1 ? 'STEP' : 'STEPS'} TO FIX`;
  }
  return rampCanCheck(steps) ? 'FILL EVERY STEP, THEN TAP DONE' : 'DRAG A CHIP, OR TAP A STEP';
}

/** "RAMP BUILT. SHUFFLED STEPS NEXT." — the line between stages. */
export function rampStageDoneLine(stages: readonly RampStage[], stage: number): string {
  const next = stages[stage + 1];
  if (!next) {
    return 'RAMP BUILT.';
  }
  const top = Math.floor(next.to);
  if (rampBet(top) >= RAMP_MAX_CHIPS) {
    return `RAMP BUILT. UP TO ${rampCountLabel(top)} NEXT.`;
  }
  return next.shuffled ? 'RAMP BUILT. SHUFFLED STEPS NEXT.' : 'RAMP BUILT. ONE MORE.';
}
