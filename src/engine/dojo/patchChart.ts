import type { PlayerAction } from '../blackjack/rules';
import type { Rank } from '../cards/card';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import { COUNT_PLAYS, IndexPlay } from '../strategy/indexPlays';
import { CHART_LETTERS, CHART_UP_LABELS, CHART_UP_RANKS, ChartHand, chartHandLabel, chartRow } from './chart';

/**
 * Patch the Chart — Titan Mirage's level 3. A slice of the hard-totals chart
 * with a true count on top; the player drops S and D patches on the few boxes
 * the count changes and leaves the rest alone. The chart comes from the
 * strategy engine and the changes from `COUNT_PLAYS`, so the board can never
 * disagree with the tables.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type PatchLetter = 'S' | 'D';

export const PATCH_LETTERS: readonly PatchLetter[] = ['S', 'D'];

/** The rows of the board: the hard totals the count plays live on. */
export const PATCH_HANDS: readonly ChartHand[] = [10, 12, 15, 16].map((value) => ({
  kind: 'hard' as const,
  value,
}));

export const PATCH_COLUMNS = CHART_UP_RANKS.length;

/** The true counts a board can show. */
export const PATCH_MIN_COUNT = -1;
export const PATCH_MAX_COUNT = 5;
/** Every stage has a board at this count or higher: the one with the most patches. */
export const PATCH_HIGH_COUNT = 4;

export const PATCH_COUNTS: readonly number[] = Array.from(
  { length: PATCH_MAX_COUNT - PATCH_MIN_COUNT + 1 },
  (_, i) => PATCH_MIN_COUNT + i,
);

export interface PatchCell {
  /** The chart's play, and the letter it is drawn as. */
  readonly play: PlayerAction;
  readonly letter: string;
  /** The count play that lives in this box (it changes at `index` or higher), if any. */
  readonly countPlay: { readonly patch: PatchLetter; readonly index: number } | null;
  /** The patch this box needs at the board's count; null when it does not change. */
  readonly change: PatchLetter | null;
  readonly patched: boolean;
}

export interface PatchRow {
  /** "16". */
  readonly label: string;
  readonly cells: readonly PatchCell[];
}

export interface PatchBoard {
  readonly trueCount: number;
  readonly rows: readonly PatchRow[];
}

export interface PatchSpot {
  readonly row: number;
  readonly col: number;
  readonly patch: PatchLetter;
}

/** "+4", "0", "−1". */
export function formatPatchCount(value: number): string {
  if (value === 0) {
    return '0';
  }
  return value > 0 ? `+${value}` : `−${Math.abs(value)}`;
}

function upValue(rank: Rank): number {
  return rank === 'A' ? 11 : Number(rank);
}

function patchLetterFor(action: PlayerAction): PatchLetter | null {
  if (action === 'stand') {
    return 'S';
  }
  return action === 'double' ? 'D' : null;
}

/** The count play for a hard total against an upcard, if the ladder teaches one. */
function countPlayAt(hand: ChartHand, up: Rank): IndexPlay | null {
  return COUNT_PLAYS.find((play) => play.hand === hand.value && play.up === upValue(up)) ?? null;
}

/** The board at a true count, nothing patched yet. */
export function makePatchBoard(trueCount: number, decks: number): PatchBoard {
  return {
    trueCount,
    rows: PATCH_HANDS.map((hand) => {
      const plays = chartRow(hand, { decks });
      return {
        label: chartHandLabel(hand),
        cells: plays.map((play, col) => {
          const indexPlay = countPlayAt(hand, CHART_UP_RANKS[col]);
          const patch = indexPlay ? patchLetterFor(indexPlay.action) : null;
          // A count play the chart already agrees with is nothing to patch.
          const countPlay =
            indexPlay && patch && indexPlay.action !== play ? { patch, index: indexPlay.index } : null;
          return {
            play,
            letter: CHART_LETTERS[play],
            countPlay,
            change: countPlay && countPlay.index <= trueCount ? countPlay.patch : null,
            patched: false,
          };
        }),
      };
    }),
  };
}

/** Every box the board's count changes, patched or not. */
export function patchSpots(board: PatchBoard): PatchSpot[] {
  return board.rows.flatMap((row, rowIndex) =>
    row.cells.flatMap((cell, col) => (cell.change ? [{ row: rowIndex, col, patch: cell.change }] : [])),
  );
}

/** The boxes that change and are still waiting for their patch. */
export function patchesMissing(board: PatchBoard): PatchSpot[] {
  return patchSpots(board).filter((spot) => !board.rows[spot.row].cells[spot.col].patched);
}

export function isPatchBoardDone(board: PatchBoard): boolean {
  return patchesMissing(board).length === 0;
}

/** The board with one box patched. */
export function patchCell(board: PatchBoard, rowIndex: number, col: number): PatchBoard {
  return {
    ...board,
    rows: board.rows.map((row, index) =>
      index === rowIndex
        ? { ...row, cells: row.cells.map((cell, c) => (c === col ? { ...cell, patched: true } : cell)) }
        : row,
    ),
  };
}

/** "16 V 10". */
export function patchSpotLabel(board: PatchBoard, row: number, col: number): string {
  return `${board.rows[row].label} V ${CHART_UP_LABELS[col]}`;
}

function patchVerb(patch: PatchLetter): string {
  return patch === 'S' ? 'STANDS' : 'DOUBLES';
}

/** "16 V 10 STANDS AT 0 OR HIGHER" — for a box that changes at the board's count. */
export function patchRuleLine(board: PatchBoard, row: number, col: number): string {
  const cell = board.rows[row].cells[col];
  const spot = patchSpotLabel(board, row, col);
  if (!cell.countPlay) {
    return `${spot} DOES NOT CHANGE`;
  }
  return `${spot} ${patchVerb(cell.countPlay.patch)} AT ${formatPatchCount(cell.countPlay.index)} OR HIGHER`;
}

/**
 * Why a patch dropped on a box was wrong: "12 V 4 DOES NOT CHANGE",
 * "15 V 10 STANDS AT +4, NOT +3", or — the wrong letter on a box that does
 * change — "10 V 10 DOUBLES AT +4 OR HIGHER".
 */
export function patchMissLine(board: PatchBoard, row: number, col: number): string {
  const cell = board.rows[row].cells[col];
  if (cell.countPlay && !cell.change) {
    return `${patchSpotLabel(board, row, col)} ${patchVerb(cell.countPlay.patch)} AT ${formatPatchCount(
      cell.countPlay.index,
    )}, NOT ${formatPatchCount(board.trueCount)}`;
  }
  return patchRuleLine(board, row, col);
}

/**
 * The true counts for one stage's boards: all different (while there are
 * counts to go round), always one under 0 (nothing changes) and one at +4 or
 * higher, in a random order that never opens on `previous` — the count the
 * stage before ended on.
 */
export function pickPatchCounts(boards: number, rng: Rng = defaultRng, previous: number | null = null): number[] {
  const lows = PATCH_COUNTS.filter((count) => count < 0);
  const highs = PATCH_COUNTS.filter((count) => count >= PATCH_HIGH_COUNT);
  const low = lows[Math.floor(rng() * lows.length)];
  const high = highs[Math.floor(rng() * highs.length)];
  const rest = fisherYatesShuffle(
    PATCH_COUNTS.filter((count) => count !== low && count !== high),
    rng,
  );
  const picked = [low, high, ...rest].slice(0, Math.max(0, Math.min(boards, PATCH_COUNTS.length)));
  const counts = fisherYatesShuffle(picked, rng);
  // A stage longer than the list of counts goes round again, never twice running.
  while (counts.length < boards) {
    const last = counts[counts.length - 1];
    const options = PATCH_COUNTS.filter((count) => count !== last);
    counts.push(options[Math.floor(rng() * options.length)]);
  }
  if (counts.length > 1 && counts[0] === previous) {
    const swap = 1 + Math.floor(rng() * (counts.length - 1));
    [counts[0], counts[swap]] = [counts[swap], counts[0]];
  }
  return counts;
}
