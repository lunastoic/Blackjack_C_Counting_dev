import { create } from 'zustand';
import type { PatchChartLevel } from '../engine/dojo';
import {
  makePatchBoard,
  PatchBoard,
  patchCell,
  patchesMissing,
  PatchLetter,
  patchMissLine,
  patchRuleLine,
  PatchSpot,
  pickPatchCounts,
} from '../engine/dojo/patchChart';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Patch the Chart — Titan Mirage's level 3. One stage per star, five boards
 * per stage, each at a different true count. A right patch sticks; a patch on
 * a box that does not change (or the wrong letter on one that does) bounces
 * back and costs a strike. DONE ends the board: with every changing box
 * patched it counts one; with some missing it costs a strike, the missing
 * boxes flash and the board stays to be finished.
 */
export interface PatchChartMiss {
  readonly row: number;
  readonly col: number;
  readonly letter: PatchLetter;
  /** Why: "12 V 4 DOES NOT CHANGE". */
  readonly line: string;
  readonly serial: number;
}

/** DONE pressed with boxes still to patch. */
export interface PatchChartShort {
  readonly spots: readonly PatchSpot[];
  /** The first missed box's rule: "16 V 10 STANDS AT 0 OR HIGHER". */
  readonly line: string;
  readonly serial: number;
}

export interface PatchChartState extends GameCoreState<PatchChartLevel> {
  readonly board: PatchBoard | null;
  /** The true counts of this stage's boards, in order. */
  readonly counts: readonly number[];
  /** The board is finished; the next one (or the next stage) is on its way. */
  readonly boardDone: boolean;
  /** Bumps with every new board. */
  readonly boardSerial: number;
  readonly lastMiss: PatchChartMiss | null;
  readonly lastShort: PatchChartShort | null;
  /** Drop the patch `letter` on a box. Returns whether it belonged there. */
  readonly place: (row: number, col: number, letter: PatchLetter) => boolean;
  /** "That is every box that changes." Returns whether it was. */
  readonly done: () => boolean;
}

/** The pause between one board and the next (ms). */
export const PATCH_CHART_NEXT_BOARD_MS = 900;

let rng: Rng = defaultRng;
let missSerial = 0;
let boardSerial = 0;
/** The count on the board shown last, so the next stage never opens on it. */
let lastCount: number | null = null;

/** Deterministic boards for tests. Pass nothing to restore the default. */
export function __setPatchChartRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const usePatchChartStore = create<PatchChartState>()((set, get) => {
  function boardAt(spec: PatchChartLevel, counts: readonly number[], index: number): Partial<PatchChartState> {
    boardSerial += 1;
    lastCount = counts[index];
    return {
      board: makePatchBoard(counts[index], spec.deckCount),
      boardDone: false,
      boardSerial,
      lastMiss: null,
      lastShort: null,
    };
  }

  const core = createGameCore<PatchChartLevel, PatchChartState>(
    set,
    get,
    {
      game: 'patchChart',
      stageTarget: (spec) => spec.boardsPerStage,
      startStage: (spec) => {
        const counts = pickPatchCounts(spec.boardsPerStage, rng, lastCount);
        return { counts, ...boardAt(spec, counts, 0) };
      },
      idle: () => {
        lastCount = null;
        return { board: null, counts: [], boardDone: false, lastMiss: null, lastShort: null };
      },
      nextStageMs: 900,
    },
    { mapId: 5, level: 3 },
  );

  return {
    ...core.initial,
    ...core.actions,
    board: null,
    counts: [],
    boardDone: false,
    boardSerial: 0,
    lastMiss: null,
    lastShort: null,

    place: (row, col, letter) => {
      const { status, board, boardDone } = get();
      const cell = board?.rows[row]?.cells[col];
      if (status !== 'playing' || !board || boardDone || !cell || cell.patched) {
        return false;
      }
      if (cell.change !== letter) {
        missSerial += 1;
        set({
          lastMiss: { row, col, letter, line: patchMissLine(board, row, col), serial: missSerial },
          lastShort: null,
        });
        core.strike();
        return false;
      }
      set({ board: patchCell(board, row, col), lastMiss: null, lastShort: null });
      return true;
    },

    done: () => {
      const { status, board, boardDone, spec, counts } = get();
      if (status !== 'playing' || !board || boardDone || !spec) {
        return false;
      }
      const missing = patchesMissing(board);
      if (missing.length > 0) {
        missSerial += 1;
        set({
          lastMiss: null,
          lastShort: {
            spots: missing,
            line: patchRuleLine(board, missing[0].row, missing[0].col),
            serial: missSerial,
          },
        });
        core.strike();
        return false;
      }
      set({ boardDone: true, lastMiss: null, lastShort: null });
      if (core.right() === 'playing') {
        // More boards in this stage: a beat to look at the finished one first.
        core.schedule(() => {
          const now = get();
          if (now.status === 'playing') {
            set(boardAt(spec, counts, now.progress));
          }
        }, PATCH_CHART_NEXT_BOARD_MS);
      }
      return true;
    },
  };
});
