import { create } from 'zustand';
import type { AddOnLevel } from '../engine/dojo';
import { addOnStage, AddOnRound, dealAddOnStageRound, startAddOnCount } from '../engine/dojo/addOn';
import { defaultRng, Rng } from '../engine/shoe/rng';
import type { Shoe } from '../engine/shoe/shoe';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Add On — Kepler's level 3. A stage opens with a count so far; each round a
 * few new cards land and the player sets count so far + those cards on the
 * reel. Right or wrong, the true total becomes the count so far for the next
 * round. On a peek stage the opening count shows for a moment (before the
 * first cards land) and is then held in the player's head. No clock.
 */
export interface AddOnResult {
  /** What the player locked in. */
  readonly given: number;
  /** What it should have been. */
  readonly correct: number;
  readonly right: boolean;
}

export interface AddOnState extends GameCoreState<AddOnLevel> {
  readonly round: AddOnRound | null;
  /** The count before this round's new cards (the true carried count). */
  readonly countSoFar: number;
  /** Whether the count so far is printed on the felt right now. */
  readonly countShown: boolean;
  /** A peek stage is showing its opening count: no cards yet, no answers taken. */
  readonly peeking: boolean;
  /** Set while the answer shows, before the next round. Answers are ignored meanwhile. */
  readonly result: AddOnResult | null;
  /** Cards lying face down in the old pile. */
  readonly pileCount: number;
  /** Bumps with every round dealt, so the felt can deal it in. */
  readonly dealSerial: number;
  /** Bumps with every stage started, so the reel can go back to 0. */
  readonly stageSerial: number;
  /** Lock in `value` as the new count. Returns whether it was right. */
  readonly answer: (value: number) => boolean;
}

/** How long the answer stays up before the next round (ms). */
export const ADD_ON_RIGHT_MS = 600;
export const ADD_ON_WRONG_MS = 1500;
/** Old cards already face down when a stage opens. */
export const ADD_ON_START_PILE = 6;

let rng: Rng = defaultRng;
let dealSerial = 0;
let stageSerial = 0;

/** Deterministic rounds for tests. Pass nothing to restore the default. */
export function __setAddOnRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const useAddOnStore = create<AddOnState>()((set, get) => {
  /** The supply the new cards come off; a fresh one for every run. */
  let supply: Shoe | null = null;

  function deal(spec: AddOnLevel, stage: number, countSoFar: number): Pick<AddOnState, 'round' | 'countSoFar' | 'result' | 'dealSerial'> {
    const dealt = dealAddOnStageRound(spec, stage, countSoFar, supply, rng);
    supply = dealt.supply;
    dealSerial += 1;
    return { round: dealt.round, countSoFar, result: null, dealSerial };
  }

  /** After the answer has shown: the cards go face down on the pile and the next round lands. */
  function nextRound(): void {
    const { spec, stage, status, round, pileCount } = get();
    if (!spec || status !== 'playing' || !round) {
      return;
    }
    set({ ...deal(spec, stage, round.answer), pileCount: pileCount + round.cards.length });
  }

  const core = createGameCore<AddOnLevel, AddOnState>(
    set,
    get,
    {
      game: 'addOn',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec, stage) => {
        const { peekMs } = addOnStage(spec, stage);
        const peeking = peekMs !== undefined && peekMs > 0;
        stageSerial += 1;
        const serial = stageSerial;
        if (peeking) {
          core.schedule(() => {
            if (get().stageSerial === serial && get().peeking) {
              set({ peeking: false, countShown: false });
            }
          }, peekMs);
        }
        return {
          ...deal(spec, stage, startAddOnCount(rng)),
          countShown: true,
          peeking,
          pileCount: ADD_ON_START_PILE,
          stageSerial: serial,
        };
      },
      idle: () => {
        supply = null;
        return { round: null, countSoFar: 0, countShown: true, peeking: false, result: null, pileCount: 0 };
      },
    },
    { mapId: 6, level: 3 },
  );

  return {
    ...core.initial,
    ...core.actions,
    round: null,
    countSoFar: 0,
    countShown: true,
    peeking: false,
    result: null,
    pileCount: 0,
    dealSerial: 0,
    stageSerial: 0,

    answer: (value) => {
      const { status, round, result, peeking } = get();
      if (status !== 'playing' || !round || result || peeking) {
        return false;
      }
      const right = value === round.answer;
      set({ result: { given: value, correct: round.answer, right } });
      if (right) {
        // Finishing the stage hands over to the core; otherwise the next round follows the beat.
        if (core.right() === 'playing') {
          core.schedule(nextRound, ADD_ON_RIGHT_MS);
        }
      } else if (core.strike()) {
        core.schedule(nextRound, ADD_ON_WRONG_MS);
      }
      return right;
    },
  };
});
