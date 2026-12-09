import { create } from 'zustand';
import type { DealItOutLevel } from '../engine/dojo';
import {
  canDealRound,
  dealMissLine,
  DealPuzzle,
  dealPuzzleStage,
  dealSumLine,
  DealVerdict,
  judgeDeal,
} from '../engine/dojo/dealItOut';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Deal It Out — Europa Ice's level 2. One deck count per stage; each stage is
 * a queue of puzzles dealt up front. The player moves chips between the pile
 * and the boxes freely, then locks in. A right lock-in counts one toward the
 * stage; a wrong one is a strike and the chips stay where they are.
 */

/** What the last lock-in came to. A miss clears with the next chip moved. */
export interface DealResult {
  readonly verdict: DealVerdict;
  readonly right: boolean;
  /** "+11 ÷ 3 = +3, 2 LEFT OVER" / "BOXES ARE NOT EQUAL" */
  readonly line: string;
  readonly serial: number;
}

export interface DealItOutState extends GameCoreState<DealItOutLevel> {
  /** The puzzle on the felt. */
  readonly puzzle: DealPuzzle | null;
  /** The stage's puzzles still to come after this one. */
  readonly queue: readonly DealPuzzle[];
  /** Chips not yet dealt. */
  readonly pile: number;
  /** Chips in each deck's box. */
  readonly boxes: readonly number[];
  readonly result: DealResult | null;
  /** The beat after a right lock-in: the sum is up and no move is taken. */
  readonly judging: boolean;
  /** One chip from the pile into a box. Returns whether it moved. */
  readonly deal: (box: number) => boolean;
  /** One chip from a box back to the pile. */
  readonly takeBack: (box: number) => boolean;
  /** One chip into every box, when the pile holds enough. */
  readonly dealRound: () => boolean;
  /** Returns whether every box held the true count. */
  readonly lockIn: () => boolean;
}

/** How long the sum stays up after a right lock-in. */
export const DEAL_RIGHT_BEAT_MS = 1100;
/** The beat between one stage and the next: the last sum is still up. */
export const DEAL_NEXT_STAGE_MS = 1500;

let rng: Rng = defaultRng;
let resultSerial = 0;

/** Deterministic puzzles for tests. Pass nothing to restore the default. */
export function __setDealItOutRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function laidOut(puzzle: DealPuzzle): Pick<DealItOutState, 'puzzle' | 'pile' | 'boxes'> {
  return { puzzle, pile: puzzle.count, boxes: Array.from({ length: puzzle.decks }, () => 0) };
}

const AT_REST = { puzzle: null, queue: [], pile: 0, boxes: [], result: null, judging: false } as const;

export const useDealItOutStore = create<DealItOutState>()((set, get) => {
  /** The last puzzle shown, so the next stage does not open with it. */
  let lastKey: string | undefined;

  function live(): boolean {
    const { status, judging, puzzle } = get();
    return status === 'playing' && !judging && puzzle !== null;
  }

  const core = createGameCore<DealItOutLevel, DealItOutState>(
    set,
    get,
    {
      game: 'dealItOut',
      stageTarget: (spec) => spec.puzzlesPerStage,
      startStage: (spec, stage) => {
        const decks = spec.decksByStage[Math.min(stage, spec.decksByStage.length - 1)];
        const [first, ...rest] = dealPuzzleStage(decks, spec.maxCount, spec.puzzlesPerStage, rng, lastKey);
        lastKey = first.key;
        return { ...laidOut(first), queue: rest, result: null, judging: false };
      },
      idle: () => {
        lastKey = undefined;
        return { ...AT_REST };
      },
      nextStageMs: DEAL_NEXT_STAGE_MS,
    },
    { mapId: 3, level: 2 },
  );

  return {
    ...core.initial,
    ...core.actions,
    ...AT_REST,

    deal: (box) => {
      const { pile, boxes } = get();
      if (!live() || pile <= 0 || !Number.isInteger(box) || box < 0 || box >= boxes.length) {
        return false;
      }
      set({ pile: pile - 1, boxes: boxes.map((held, index) => (index === box ? held + 1 : held)), result: null });
      return true;
    },

    takeBack: (box) => {
      const { pile, boxes } = get();
      if (!live() || !Number.isInteger(box) || !(boxes[box] > 0)) {
        return false;
      }
      set({ pile: pile + 1, boxes: boxes.map((held, index) => (index === box ? held - 1 : held)), result: null });
      return true;
    },

    dealRound: () => {
      const { pile, boxes } = get();
      if (!live() || !canDealRound(pile, boxes)) {
        return false;
      }
      set({ pile: pile - boxes.length, boxes: boxes.map((held) => held + 1), result: null });
      return true;
    },

    lockIn: () => {
      const { puzzle, boxes } = get();
      if (!live() || !puzzle) {
        return false;
      }
      const verdict = judgeDeal(puzzle, boxes);
      resultSerial += 1;
      if (verdict !== 'right') {
        // The chips stay where they are, so the player can fix it.
        set({ result: { verdict, right: false, line: dealMissLine(verdict), serial: resultSerial } });
        core.strike();
        return false;
      }
      set({ judging: true, result: { verdict, right: true, line: dealSumLine(puzzle), serial: resultSerial } });
      // The last puzzle of a stage ends the stage here; the core takes it from there.
      if (core.right() === 'playing') {
        core.schedule(() => {
          const [next, ...rest] = get().queue;
          if (!next) {
            return;
          }
          lastKey = next.key;
          set({ ...laidOut(next), queue: rest, result: null, judging: false });
        }, DEAL_RIGHT_BEAT_MS);
      }
      return true;
    },
  };
});
