import { create } from 'zustand';
import {
  ChartFillLevel,
  FillBoard,
  fillCell,
  FillTile,
  isFillRowDone,
  makeFillBoard,
} from '../engine/dojo';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Chart Fill — Io Inferno's level 1. One board per stage (hard totals, then
 * soft totals); a row with every gap filled counts one toward the stage. A
 * wrong tile bounces back and costs a strike. Both boards clear the level;
 * the third star is a run with no strikes.
 */
export interface ChartFillMiss {
  readonly row: number;
  readonly col: number;
  readonly tile: FillTile;
  readonly serial: number;
}

export interface ChartFillState extends GameCoreState<ChartFillLevel> {
  readonly board: FillBoard | null;
  /** The row finished last, for the "ROW 16 IS DONE" line. */
  readonly lastRowDone: string | null;
  readonly lastMiss: ChartFillMiss | null;
  /** Drop `tile` on a gap. Returns whether it belonged there. */
  readonly place: (row: number, col: number, tile: FillTile) => boolean;
}

let rng: Rng = defaultRng;
let missSerial = 0;

/** Deterministic boards for tests. Pass nothing to restore the default. */
export function __setChartFillRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const useChartFillStore = create<ChartFillState>()((set, get) => {
  const core = createGameCore<ChartFillLevel, ChartFillState>(
    set,
    get,
    {
      game: 'chartFill',
      stageTarget: () => 5,
      startStage: (spec, stage) => ({
        board: makeFillBoard(spec.boards[stage], spec.deckCount, spec.gapsPerRow, rng),
        lastRowDone: null,
        lastMiss: null,
      }),
      idle: () => ({ board: null, lastRowDone: null, lastMiss: null }),
      nextStageMs: 1400,
    },
    { mapId: 2, level: 1 },
  );

  return {
    ...core.initial,
    ...core.actions,
    board: null,
    lastRowDone: null,
    lastMiss: null,

    place: (row, col, tile) => {
      const { status, board } = get();
      const cell = board?.rows[row]?.cells[col];
      if (status !== 'playing' || !board || !cell || !cell.gap || cell.filled) {
        return false;
      }
      if (cell.answer !== tile) {
        missSerial += 1;
        set({ lastMiss: { row, col, tile, serial: missSerial } });
        core.strike();
        return false;
      }
      const next = fillCell(board, row, col);
      const rowDone = isFillRowDone(next.rows[row]);
      set({ board: next, lastRowDone: rowDone ? next.rows[row].label : get().lastRowDone });
      if (rowDone) {
        core.right();
      }
      return true;
    },
  };
});
