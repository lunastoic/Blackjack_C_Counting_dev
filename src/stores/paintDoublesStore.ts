import { create } from 'zustand';
import type { PaintDoublesLevel } from '../engine/dojo';
import {
  emptyPaint,
  makePaintRows,
  PAINT_COLUMNS,
  PaintRow,
  paintStageRowCount,
  paintWrongCols,
} from '../engine/dojo/paintDoubles';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Paint the Doubles — Io Inferno's level 2. One set of rows per stage (hard
 * totals, soft hands, then both mixed). Rows are done top to bottom: the
 * player paints the active row and checks it. An exact match locks the row
 * and counts one toward the stage; any wrong box costs a strike, shows for a
 * moment, then the row is wiped to be painted again.
 */
export interface PaintDoublesMiss {
  readonly row: number;
  /** The boxes that were wrong: painted but not a double, or a double left bare. */
  readonly cols: readonly number[];
  readonly serial: number;
}

/** How long a wrong row stays up (its wrong boxes flashing) before it is wiped. */
export const PAINT_MISS_SHOW_MS = 700;

export interface PaintDoublesState extends GameCoreState<PaintDoublesLevel> {
  readonly rows: readonly PaintRow[];
  /** The row being painted; `rows.length` once the stage is done. */
  readonly activeRow: number;
  /** The paint on the active row, one flag per dealer column. */
  readonly painted: readonly boolean[];
  /** A wrong row is on show: painting waits until it is wiped. */
  readonly showingMiss: boolean;
  /** The row finished last, for the "ROW 9 IS DONE" line. */
  readonly lastRowDone: string | null;
  readonly lastMiss: PaintDoublesMiss | null;
  /** Paint (`on`) or wipe one box of the active row. */
  readonly paint: (col: number, on: boolean) => void;
  readonly toggle: (col: number) => void;
  /** ROW DONE: check the active row. Returns whether it matched the book. */
  readonly checkRow: () => boolean;
}

let rng: Rng = defaultRng;
let missSerial = 0;

/** Deterministic mixed stages for tests. Pass nothing to restore the default. */
export function __setPaintDoublesRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const usePaintDoublesStore = create<PaintDoublesState>()((set, get) => {
  const rest = () => ({
    rows: [] as readonly PaintRow[],
    activeRow: 0,
    painted: emptyPaint() as readonly boolean[],
    showingMiss: false,
    lastRowDone: null,
    lastMiss: null,
  });

  const core = createGameCore<PaintDoublesLevel, PaintDoublesState>(
    set,
    get,
    {
      game: 'paintDoubles',
      stageTarget: (spec, stage) => paintStageRowCount(spec.stages[stage]),
      startStage: (spec, stage) => ({
        ...rest(),
        rows: makePaintRows(spec.stages[stage], spec.deckCount, rng),
      }),
      idle: rest,
      nextStageMs: 1400,
    },
    { mapId: 2, level: 2 },
  );

  function canPaint(col: number): boolean {
    const { status, showingMiss, rows, activeRow } = get();
    return (
      status === 'playing' &&
      !showingMiss &&
      activeRow < rows.length &&
      Number.isInteger(col) &&
      col >= 0 &&
      col < PAINT_COLUMNS
    );
  }

  function paint(col: number, on: boolean): void {
    if (!canPaint(col) || get().painted[col] === on) {
      return;
    }
    set({ painted: get().painted.map((value, index) => (index === col ? on : value)) });
  }

  return {
    ...core.initial,
    ...core.actions,
    ...rest(),

    paint,

    toggle: (col) => {
      if (canPaint(col)) {
        paint(col, !get().painted[col]);
      }
    },

    checkRow: () => {
      const { status, showingMiss, rows, activeRow, painted } = get();
      const row = rows[activeRow];
      if (status !== 'playing' || showingMiss || !row) {
        return false;
      }
      const wrong = paintWrongCols(row, painted);
      if (wrong.length > 0) {
        missSerial += 1;
        set({ lastMiss: { row: activeRow, cols: wrong, serial: missSerial }, showingMiss: true });
        // The wrong boxes show for a beat, then the row is painted again.
        // A strike that ends the run leaves the row as it was.
        if (core.strike()) {
          core.schedule(() => set({ painted: emptyPaint(), showingMiss: false }), PAINT_MISS_SHOW_MS);
        }
        return false;
      }
      // The locked row is drawn from its answers; the paint starts clean on the next.
      set({ activeRow: activeRow + 1, painted: emptyPaint(), lastRowDone: row.label, lastMiss: null });
      core.right();
      return true;
    },
  };
});
