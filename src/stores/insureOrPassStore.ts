import { create } from 'zustand';
import type { InsureOrPassLevel } from '../engine/dojo';
import { dealInsureCall, InsureCall, InsureMove, insureReason } from '../engine/dojo/insureOrPass';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Insure or Pass — Titan Mirage's level 1. One call at a time: the dealer
 * shows an Ace, the count is on the felt, INSURE or PASS. A right call counts
 * toward the stage; a wrong one, or the clock running out, is a strike and a
 * new call. One stage per star: the true count given, then the running count
 * and decks left, then the true count on a two-second clock.
 */
export interface InsureOrPassResult {
  /** What the player did; null when the clock ran out. */
  readonly move: InsureMove | null;
  readonly right: boolean;
  /** The line under the chip: "+2 IS UNDER +3: PASS". */
  readonly reason: string;
}

export interface InsureOrPassState extends GameCoreState<InsureOrPassLevel> {
  readonly call: InsureCall | null;
  /** Set while the answer's reason shows, before the next call. */
  readonly result: InsureOrPassResult | null;
  /** Bumps with every call dealt, so the felt can deal it in. */
  readonly dealSerial: number;
  /** INSURE or PASS the call on the felt. Returns whether it was right. */
  readonly answer: (move: InsureMove) => boolean;
}

/** How long the reason stays up before the next call (ms). */
export const INSURE_RIGHT_MS = 600;
export const INSURE_WRONG_MS = 1400;

let rng: Rng = defaultRng;
let dealSerial = 0;

/** Deterministic calls for tests. Pass nothing to restore the default. */
export function __setInsureOrPassRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function stageOf(spec: InsureOrPassLevel, stage: number): InsureOrPassLevel['stages'][number] {
  return spec.stages[Math.min(stage, spec.stages.length - 1)];
}

export const useInsureOrPassStore = create<InsureOrPassState>()((set, get) => {
  function deal(spec: InsureOrPassLevel, stage: number): Pick<InsureOrPassState, 'call' | 'result' | 'dealSerial'> {
    dealSerial += 1;
    return {
      call: dealInsureCall(stageOf(spec, stage).showTrue, spec.deckCount, rng, get().call),
      result: null,
      dealSerial,
    };
  }

  /** The clock runs from the moment a call appears, on the stages that have one. */
  function startCallClock(): void {
    const { spec, stage, status, result } = get();
    if (!spec || status !== 'playing' || result) {
      return;
    }
    const answerMs = stageOf(spec, stage).answerMs;
    if (answerMs !== undefined) {
      core.startClock(answerMs, timeOut);
    }
  }

  /** After the reason has shown: the next call, if the run is still on this stage. */
  function nextCall(): void {
    const { spec, stage, status } = get();
    if (!spec || status !== 'playing') {
      return;
    }
    set(deal(spec, stage));
    startCallClock();
  }

  function timeOut(): void {
    const { spec, call, result } = get();
    if (!spec || !call || result) {
      return;
    }
    set({ result: { move: null, right: false, reason: `TOO SLOW. ${insureReason(call)}` } });
    if (core.strike()) {
      core.schedule(nextCall, INSURE_WRONG_MS);
    }
  }

  const core = createGameCore<InsureOrPassLevel, InsureOrPassState>(
    set,
    get,
    {
      game: 'insureOrPass',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec, stage) => {
        // The core clears the clock as the stage goes live, so the first
        // call's clock starts just after.
        core.schedule(startCallClock, 0);
        return deal(spec, stage);
      },
      idle: () => ({ call: null, result: null }),
      nextStageMs: 1400,
    },
    { mapId: 5, level: 1 },
  );

  return {
    ...core.initial,
    ...core.actions,
    call: null,
    result: null,
    dealSerial: 0,

    answer: (move) => {
      const { status, spec, call, result } = get();
      if (status !== 'playing' || !spec || !call || result) {
        return false;
      }
      core.stopClock();
      const right = move === call.answer;
      set({ result: { move, right, reason: insureReason(call) } });
      if (right) {
        // Finishing the stage hands over to the core; otherwise the next call follows the reason.
        if (core.right() === 'playing') {
          core.schedule(nextCall, INSURE_RIGHT_MS);
        }
      } else if (core.strike()) {
        core.schedule(nextCall, INSURE_WRONG_MS);
      }
      return right;
    },
  };
});
