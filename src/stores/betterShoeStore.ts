import { create } from 'zustand';
import type { BetterShoeLevel } from '../engine/dojo';
import { BetterShoeRound, dealBetterShoeStageRound } from '../engine/dojo/betterShoe';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Better Shoe — Europa Ice's level 1. One round at a time: two (later three)
 * shoes, tap the one with the higher true count. A right tap counts toward
 * the stage; a wrong one is a strike. Either way the sums show for a beat,
 * then the next round is dealt. No clock.
 */
export interface BetterShoeResult {
  /** The shoe the player tapped. */
  readonly picked: number;
  readonly right: boolean;
}

export interface BetterShoeState extends GameCoreState<BetterShoeLevel> {
  readonly round: BetterShoeRound | null;
  /** Set while the sums show, before the next round. Taps are ignored meanwhile. */
  readonly result: BetterShoeResult | null;
  /** Bumps with every round dealt, so the felt can deal it in. */
  readonly dealSerial: number;
  /** Tap shoe `index`. Returns whether it was the better one. */
  readonly pick: (index: number) => boolean;
}

/** How long the sums stay up before the next round (ms). */
export const BETTER_SHOE_RIGHT_MS = 900;
export const BETTER_SHOE_WRONG_MS = 1500;

let rng: Rng = defaultRng;
let dealSerial = 0;

/** Deterministic rounds for tests. Pass nothing to restore the default. */
export function __setBetterShoeRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const useBetterShoeStore = create<BetterShoeState>()((set, get) => {
  function deal(spec: BetterShoeLevel, stage: number): Pick<BetterShoeState, 'round' | 'result' | 'dealSerial'> {
    dealSerial += 1;
    return { round: dealBetterShoeStageRound(spec, stage, rng, get().round), result: null, dealSerial };
  }

  /** After the sums have shown: the next round, if the run is still on this stage. */
  function nextRound(): void {
    const { spec, stage, status } = get();
    if (!spec || status !== 'playing') {
      return;
    }
    set(deal(spec, stage));
  }

  const core = createGameCore<BetterShoeLevel, BetterShoeState>(
    set,
    get,
    {
      game: 'betterShoe',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec, stage) => deal(spec, stage),
      idle: () => ({ round: null, result: null }),
      nextStageMs: 1400,
    },
    { mapId: 3, level: 1 },
  );

  return {
    ...core.initial,
    ...core.actions,
    round: null,
    result: null,
    dealSerial: 0,

    pick: (index) => {
      const { status, round, result } = get();
      if (status !== 'playing' || !round || result || !round.shoes[index]) {
        return false;
      }
      const right = index === round.best;
      set({ result: { picked: index, right } });
      if (right) {
        // Finishing the stage hands over to the core; otherwise the next round follows the sums.
        if (core.right() === 'playing') {
          core.schedule(nextRound, BETTER_SHOE_RIGHT_MS);
        }
      } else if (core.strike()) {
        core.schedule(nextRound, BETTER_SHOE_WRONG_MS);
      }
      return right;
    },
  };
});
