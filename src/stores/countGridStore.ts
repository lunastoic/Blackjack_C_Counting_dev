import { create } from 'zustand';
import type { CountGridLevel } from '../engine/dojo';
import {
  CountGridBoard,
  fillCountGridCell,
  gridSumLine,
  isCountGridDone,
  makeCountGridBoard,
} from '../engine/dojo/countGrid';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Count Grid and Tray Grid — Europa Ice's levels 3 and 4, one store for both
 * (`load(mapId, level)` picks the spec; Tray Grid's stages carry `trayDecks`).
 * One stage per star, a few boards per stage; a board with every gap filled
 * counts one, then a short pause and the next board. A wrong tile bounces
 * back, leaves the gap open and costs a strike. The tiles can be used again
 * and again.
 */
export interface CountGridMiss {
  readonly row: number;
  readonly col: number;
  /** The tile that did not belong. */
  readonly value: number;
  /** The sum behind the box: "+9 ÷ 2½ = +3". */
  readonly line: string;
  readonly serial: number;
}

export interface CountGridState extends GameCoreState<CountGridLevel> {
  readonly board: CountGridBoard | null;
  /** Every gap is filled; the next board (or stage) is on its way. */
  readonly boardDone: boolean;
  /** Bumps with every new board. */
  readonly boardSerial: number;
  readonly lastMiss: CountGridMiss | null;
  /** Drop the tile `value` on a gap. Returns whether it belonged there. */
  readonly place: (row: number, col: number, value: number) => boolean;
}

/** The pause between one board and the next (ms). */
export const COUNT_GRID_NEXT_BOARD_MS = 900;

let rng: Rng = defaultRng;
let missSerial = 0;
let boardSerial = 0;

/** Deterministic boards for tests. Pass nothing to restore the default. */
export function __setCountGridRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const useCountGridStore = create<CountGridState>()((set, get) => {
  function freshBoard(spec: CountGridLevel, stage: number): Partial<CountGridState> {
    boardSerial += 1;
    return {
      board: makeCountGridBoard(spec.stages[stage], rng),
      boardDone: false,
      boardSerial,
      lastMiss: null,
    };
  }

  // The core accepts one game name, and this store serves two: one core each.
  const cores = (['countGrid', 'trayGrid'] as const).map((game) =>
    createGameCore<CountGridLevel, CountGridState>(
      set,
      get,
      {
        game,
        stageTarget: (spec) => spec.boardsPerStage,
        startStage: freshBoard,
        idle: () => ({ board: null, boardDone: false, lastMiss: null }),
        nextStageMs: 1400,
      },
      { mapId: 3, level: 3 },
    ),
  );
  const coreFor = (game: CountGridLevel['game']) => (game === 'trayGrid' ? cores[1] : cores[0]);
  /** The core running the level that is loaded. */
  const core = () => coreFor(get().spec?.game ?? 'countGrid');

  return {
    ...cores[0].initial,
    board: null,
    boardDone: false,
    boardSerial: 0,
    lastMiss: null,

    load: (mapId, level) => {
      // The running core clears its own timers; if the level is the other
      // game's, that game's core then lays out its spec.
      const running = core();
      running.actions.load(mapId, level);
      if (!get().spec) {
        (running === cores[0] ? cores[1] : cores[0]).actions.load(mapId, level);
      }
    },
    begin: () => core().actions.begin(),
    keepGoing: () => core().actions.keepGoing(),
    stopRun: () => core().actions.stopRun(),
    finishCountCheck: () => core().actions.finishCountCheck(),
    reset: () => core().actions.reset(),

    place: (row, col, value) => {
      const { status, board, boardDone, spec, stage } = get();
      const cell = board?.cells[row]?.[col];
      if (status !== 'playing' || !spec || !board || boardDone || !cell || !cell.gap || cell.filled) {
        return false;
      }
      if (cell.answer !== value) {
        missSerial += 1;
        set({
          lastMiss: {
            row,
            col,
            value,
            line: gridSumLine(board.counts[row], board.decks[col]),
            serial: missSerial,
          },
        });
        core().strike();
        return false;
      }
      const next = fillCountGridCell(board, row, col);
      if (!isCountGridDone(next)) {
        set({ board: next, lastMiss: null });
        return true;
      }
      set({ board: next, boardDone: true, lastMiss: null });
      if (core().right() === 'playing') {
        // More boards in this stage: a beat to look at the finished one first.
        core().schedule(() => {
          if (get().status === 'playing') {
            set(freshBoard(spec, stage));
          }
        }, COUNT_GRID_NEXT_BOARD_MS);
      }
      return true;
    },
  };
});
