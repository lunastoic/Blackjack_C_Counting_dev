import { create } from 'zustand';
import type { MatchSevenLevel } from '../engine/dojo';
import {
  dealSevenTiles,
  isSevenMatch,
  MATCH_SEVEN_COLUMNS,
  matchSevenStage,
  sevenMissLine,
  SEVEN_TILES,
  SevenTile,
} from '../engine/dojo/matchSeven';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Match the Seven — Titan Mirage's level 2. One board per star: seven tiles,
 * shuffled, each to be put on the true count where its play changes. A right
 * column locks the tile in; a wrong one is a strike and the tile goes back.
 * A stage with `clockMs` runs one clock for the whole board, and the run is
 * over when it runs out.
 */
export interface MatchSevenMiss {
  readonly tileId: string;
  readonly column: number;
  /** "NOT +2": never the answer. */
  readonly line: string;
  readonly serial: number;
}

export interface MatchSevenState extends GameCoreState<MatchSevenLevel> {
  /** The board's seven tiles in tray order. */
  readonly tiles: readonly SevenTile[];
  /** Ids of the tiles locked into their column, in the order they were placed. */
  readonly placed: readonly string[];
  /** Whether this stage's tiles carry their play ("STAND"). */
  readonly labels: boolean;
  /** All seven are down: the board is held up as the cheat sheet. */
  readonly boardDone: boolean;
  /** The last wrong column; cleared by the next right one. */
  readonly lastMiss: MatchSevenMiss | null;
  /** The run ended because the board's clock ran out. */
  readonly timedOut: boolean;
  /** Put a tile on a true-count column. Returns whether it belonged there. */
  readonly place: (tileId: string, column: number) => boolean;
}

/** How long a finished board stays up before the run moves on (ms). */
export const MATCH_SEVEN_HOLD_MS = 1500;

let rng: Rng = defaultRng;
let missSerial = 0;

/** Deterministic shuffles for tests. Pass nothing to restore the default. */
export function __setMatchSevenRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

export const useMatchSevenStore = create<MatchSevenState>()((set, get) => {
  /** The whole board's clock, on the stages that have one. */
  function startBoardClock(): void {
    const { spec, stage, status, boardDone } = get();
    const clockMs = spec ? matchSevenStage(spec, stage).clockMs : undefined;
    if (status === 'playing' && !boardDone && clockMs) {
      core.startClock(clockMs, timeOut);
    }
  }

  /** Out of time: the run is over, whatever strikes were left. */
  function timeOut(): void {
    set({ timedOut: true });
    let guard = (get().spec?.strikes ?? 0) + 1;
    while (guard-- > 0 && core.strike()) {
      // Each strike is one closer to the end of the run.
    }
  }

  const core = createGameCore<MatchSevenLevel, MatchSevenState>(
    set,
    get,
    {
      game: 'matchSeven',
      stageTarget: () => SEVEN_TILES.length,
      startStage: (spec, stage) => {
        // The core clears the clock as the stage goes live, so the board's
        // clock starts just after.
        core.schedule(startBoardClock, 0);
        return {
          tiles: dealSevenTiles(rng),
          placed: [],
          labels: matchSevenStage(spec, stage).labels,
          boardDone: false,
          lastMiss: null,
          timedOut: false,
        };
      },
      idle: () => ({ tiles: [], placed: [], labels: true, boardDone: false, lastMiss: null, timedOut: false }),
      nextStageMs: MATCH_SEVEN_HOLD_MS,
    },
    { mapId: 5, level: 2 },
  );

  return {
    ...core.initial,
    ...core.actions,
    tiles: [],
    placed: [],
    labels: true,
    boardDone: false,
    lastMiss: null,
    timedOut: false,

    place: (tileId, column) => {
      const { status, boardDone, tiles, placed, stage, stageCount } = get();
      const tile = tiles.find((candidate) => candidate.id === tileId);
      if (
        status !== 'playing' ||
        boardDone ||
        !tile ||
        placed.includes(tileId) ||
        !MATCH_SEVEN_COLUMNS.includes(column)
      ) {
        return false;
      }
      if (!isSevenMatch(tile, column)) {
        missSerial += 1;
        set({ lastMiss: { tileId, column, line: sevenMissLine(column), serial: missSerial } });
        core.strike();
        return false;
      }
      const nextPlaced = [...placed, tileId];
      const done = nextPlaced.length >= tiles.length;
      set({ placed: nextPlaced, lastMiss: null, boardDone: done });
      if (done && stage + 1 >= stageCount) {
        // The last board ends the run, and the run's end takes the board off
        // the felt. Hold it up first: the clock stops now, the star lands after.
        core.stopClock();
        core.schedule(() => core.right(), MATCH_SEVEN_HOLD_MS);
      } else {
        // Any other finished board stays up through the core's beat between stages.
        core.right();
      }
      return true;
    },
  };
});
