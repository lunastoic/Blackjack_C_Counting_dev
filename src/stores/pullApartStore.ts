import { create } from 'zustand';
import type { PullApartLevel } from '../engine/dojo';
import { dealPullPair, pullApartReason, PullMove, PullPair } from '../engine/dojo/pullApart';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Pull Apart — Io Inferno's level 3. One pair at a time against the dealer's
 * card, on a clock: SPLIT or KEEP. A right answer counts toward the stage; a
 * wrong one, or the clock running out, is a strike and a new pair. Three
 * stages: the pairs that never depend on the dealer, the ones that do, then
 * everything mixed.
 */
export interface PullApartResult {
  /** What the player did; null when the clock ran out. */
  readonly move: PullMove | null;
  readonly right: boolean;
  /** The line under the cards: "TWO 8s: ALWAYS SPLIT." */
  readonly reason: string;
}

export interface PullApartState extends GameCoreState<PullApartLevel> {
  readonly pair: PullPair | null;
  /** Set while the answer's reason shows, before the next pair. */
  readonly result: PullApartResult | null;
  /** Bumps with every pair dealt, so the felt can deal it in. */
  readonly dealSerial: number;
  /** SPLIT or KEEP the pair on the felt. Returns whether it was right. */
  readonly answer: (move: PullMove) => boolean;
}

/** How long the reason stays up before the next pair (ms). */
export const PULL_APART_FEEDBACK_MS = 900;

let rng: Rng = defaultRng;
let dealSerial = 0;

/** Deterministic pairs for tests. Pass nothing to restore the default. */
export function __setPullApartRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const usePullApartStore = create<PullApartState>()((set, get) => {
  function deal(spec: PullApartLevel, stage: number): Pick<PullApartState, 'pair' | 'result' | 'dealSerial'> {
    dealSerial += 1;
    return { pair: dealPullPair(stage, spec.deckCount, rng, get().pair), result: null, dealSerial };
  }

  function startPairClock(): void {
    const { spec, stage, status, result } = get();
    if (!spec || status !== 'playing' || result) {
      return;
    }
    core.startClock(spec.answerMs[Math.min(stage, spec.answerMs.length - 1)], timeOut);
  }

  /** After the reason has shown: the next pair, if the run is still on this stage. */
  function nextPair(): void {
    const { spec, stage, status } = get();
    if (!spec || status !== 'playing') {
      return;
    }
    set(deal(spec, stage));
    startPairClock();
  }

  function timeOut(): void {
    const { spec, pair, result } = get();
    if (!spec || !pair || result) {
      return;
    }
    set({ result: { move: null, right: false, reason: `TOO SLOW. ${pullApartReason(pair.value, spec.deckCount)}` } });
    if (core.strike()) {
      core.schedule(nextPair, PULL_APART_FEEDBACK_MS);
    }
  }

  const core = createGameCore<PullApartLevel, PullApartState>(
    set,
    get,
    {
      game: 'pullApart',
      stageTarget: (spec) => spec.pairsPerStage,
      startStage: (spec, stage) => {
        // The core clears the clock as the stage goes live, so the first
        // pair's clock starts just after.
        core.schedule(startPairClock, 0);
        return deal(spec, stage);
      },
      idle: () => ({ pair: null, result: null }),
      nextStageMs: 1400,
    },
    { mapId: 2, level: 3 },
  );

  return {
    ...core.initial,
    ...core.actions,
    pair: null,
    result: null,
    dealSerial: 0,

    answer: (move) => {
      const { status, spec, pair, result } = get();
      if (status !== 'playing' || !spec || !pair || result) {
        return false;
      }
      core.stopClock();
      const right = move === pair.answer;
      set({ result: { move, right, reason: pullApartReason(pair.value, spec.deckCount) } });
      if (right) {
        // Finishing the stage hands over to the core; otherwise the next pair follows the reason.
        if (core.right() === 'playing') {
          core.schedule(nextPair, PULL_APART_FEEDBACK_MS);
        }
      } else if (core.strike()) {
        core.schedule(nextPair, PULL_APART_FEEDBACK_MS);
      }
      return right;
    },
  };
});
