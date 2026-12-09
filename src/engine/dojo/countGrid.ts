import { CARDS_PER_DECK } from '../cards/deck';
import { trueCount } from '../counting/trueCount';
import type { DeckCount } from '../shoe/shoe';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import type { CountGridLevel } from './games';

/**
 * Count Grid and Tray Grid — Europa Ice's levels 3 and 4. A times table for
 * the true count: running counts down the side, decks left across the top,
 * and every box is the one divided by the other, rounded down. Some boxes are
 * cut out; the player drags number tiles into them. In Tray Grid the decks
 * left are not printed: each column is headed by a picture of the discard
 * tray, and the player reads the decks left from it.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type CountGridStage = CountGridLevel['stages'][number];

export interface CountGridCell {
  /** The true count that belongs here. */
  readonly answer: number;
  /** Cut out for the player to fill. */
  readonly gap: boolean;
  readonly filled: boolean;
}

export interface CountGridBoard {
  /** Running counts down the side, lowest first. */
  readonly counts: readonly number[];
  /** Decks left across the top, fewest first (halves allowed: 2.5). */
  readonly decks: readonly number[];
  /** `cells[row][col]` = counts[row] ÷ decks[col], rounded down. */
  readonly cells: readonly (readonly CountGridCell[])[];
  /** The tiles on offer: every answer the gaps need plus a decoy or two, sorted. Each can be used again. */
  readonly tiles: readonly number[];
  /** Tray Grid: the shoe the trays belong to (null: the decks left are printed). */
  readonly trayDecks: DeckCount | null;
  readonly trayMarks: boolean;
}

export const COUNT_GRID_ROWS = 4;
export const COUNT_GRID_COLUMNS = 4;
export const COUNT_GRID_GAPS = 6;
/** The size of a running count on the side: 2 … 16, plus or minus. */
export const COUNT_GRID_MIN_COUNT = 2;
export const COUNT_GRID_MAX_COUNT = 16;

const WHOLE_DECKS = [1, 2, 3, 4, 5] as const;
const HALF_DECKS = [1.5, 2.5, 3.5] as const;
/** No more than this many gaps in one row or one column, so the pattern stays readable. */
const GAPS_PER_LINE = 2;
/** A board asks for at most this many different answers when one can be found. */
const EASY_ANSWERS = 4;

/**
 * The true count of a box: running count ÷ decks left, rounded down (also
 * for minus counts: −5 ÷ 2 = −3). The rounding is the engine's own.
 */
export function gridTrueCount(runningCount: number, decksLeft: number): number {
  return trueCount(runningCount, decksLeft * CARDS_PER_DECK);
}

/** "+3", "−2", "0". */
export function formatGridCount(value: number): string {
  if (value === 0) {
    return '0';
  }
  return value > 0 ? `+${value}` : `−${Math.abs(value)}`;
}

/** "2", "2½". */
export function formatGridDecks(decks: number): string {
  const whole = Math.floor(decks);
  return decks === whole ? String(whole) : `${whole === 0 ? '' : whole}½`;
}

/** The sum behind a box: "+9 ÷ 2½ = +3". */
export function gridSumLine(runningCount: number, decksLeft: number): string {
  return `${formatGridCount(runningCount)} ÷ ${formatGridDecks(decksLeft)} = ${formatGridCount(
    gridTrueCount(runningCount, decksLeft),
  )}`;
}

/** How much of a discard tray is filled (0…1): the cards already dealt. */
export function trayFill(trayDecks: number, decksLeft: number): number {
  return Math.min(1, Math.max(0, (trayDecks - decksLeft) / trayDecks));
}

function pickDecks(stage: CountGridStage, rng: Rng): number[] {
  if (!stage.halfDecks) {
    return fisherYatesShuffle(WHOLE_DECKS, rng)
      .slice(0, COUNT_GRID_COLUMNS)
      .sort((a, b) => a - b);
  }
  // Half the columns are half decks, the other half whole.
  const halves = fisherYatesShuffle(HALF_DECKS, rng).slice(0, COUNT_GRID_COLUMNS / 2);
  const wholes = fisherYatesShuffle(WHOLE_DECKS, rng).slice(0, COUNT_GRID_COLUMNS - halves.length);
  return [...halves, ...wholes].sort((a, b) => a - b);
}

function pickCounts(stage: CountGridStage, rng: Rng): number[] {
  const sizes: number[] = [];
  for (let size = COUNT_GRID_MIN_COUNT; size <= COUNT_GRID_MAX_COUNT; size++) {
    sizes.push(size);
  }
  const picked = fisherYatesShuffle(sizes, rng).slice(0, COUNT_GRID_ROWS);
  // With minus counts, half the rows are below zero.
  const minus = stage.negatives ? COUNT_GRID_ROWS / 2 : 0;
  return picked.map((size, index) => (index < minus ? -size : size)).sort((a, b) => a - b);
}

/** Six boxes to cut, never more than two in a row or a column. */
function pickGaps(rng: Rng): Set<number> {
  const order = fisherYatesShuffle(
    Array.from({ length: COUNT_GRID_ROWS * COUNT_GRID_COLUMNS }, (_, index) => index),
    rng,
  );
  const picked = new Set<number>();
  const inRow = new Array<number>(COUNT_GRID_ROWS).fill(0);
  const inCol = new Array<number>(COUNT_GRID_COLUMNS).fill(0);
  for (const index of order) {
    if (picked.size >= COUNT_GRID_GAPS) {
      break;
    }
    const row = Math.floor(index / COUNT_GRID_COLUMNS);
    const col = index % COUNT_GRID_COLUMNS;
    if (inRow[row] < GAPS_PER_LINE && inCol[col] < GAPS_PER_LINE) {
      picked.add(index);
      inRow[row] += 1;
      inCol[col] += 1;
    }
  }
  // The caps can always be met on a 4 × 4 board; this is only a safety net.
  for (const index of order) {
    if (picked.size >= COUNT_GRID_GAPS) {
      break;
    }
    picked.add(index);
  }
  return picked;
}

function answersOf(gaps: ReadonlySet<number>, answers: readonly (readonly number[])[]): number[] {
  const needed = new Set<number>();
  for (const index of gaps) {
    needed.add(answers[Math.floor(index / COUNT_GRID_COLUMNS)][index % COUNT_GRID_COLUMNS]);
  }
  return [...needed];
}

/** The answers the gaps need plus one or two near misses, sorted. */
function pickTiles(needed: readonly number[], rng: Rng): number[] {
  const near = new Set<number>();
  for (const answer of needed) {
    for (const decoy of [answer - 1, answer + 1]) {
      if (!needed.includes(decoy)) {
        near.add(decoy);
      }
    }
  }
  const decoys = fisherYatesShuffle([...near], rng).slice(0, needed.length <= EASY_ANSWERS ? 2 : 1);
  return [...needed, ...decoys].sort((a, b) => a - b);
}

export function makeCountGridBoard(stage: CountGridStage, rng: Rng = defaultRng): CountGridBoard {
  const decks = pickDecks(stage, rng);
  const counts = pickCounts(stage, rng);
  const answers = counts.map((count) => decks.map((left) => gridTrueCount(count, left)));

  // Prefer a cut that asks for few different answers: a short tile tray.
  let gaps = pickGaps(rng);
  for (let attempt = 0; attempt < 12 && answersOf(gaps, answers).length > EASY_ANSWERS; attempt++) {
    const next = pickGaps(rng);
    if (answersOf(next, answers).length < answersOf(gaps, answers).length) {
      gaps = next;
    }
  }

  return {
    counts,
    decks,
    cells: answers.map((row, rowIndex) =>
      row.map((answer, col) => ({
        answer,
        gap: gaps.has(rowIndex * COUNT_GRID_COLUMNS + col),
        filled: false,
      })),
    ),
    tiles: pickTiles(answersOf(gaps, answers), rng),
    trayDecks: stage.trayDecks ?? null,
    trayMarks: stage.trayMarks ?? false,
  };
}

/** Gaps still open on the board. */
export function countGridGapsLeft(board: CountGridBoard): number {
  let left = 0;
  for (const row of board.cells) {
    for (const cell of row) {
      if (cell.gap && !cell.filled) {
        left += 1;
      }
    }
  }
  return left;
}

export function isCountGridDone(board: CountGridBoard): boolean {
  return countGridGapsLeft(board) === 0;
}

/** The board with one gap filled. */
export function fillCountGridCell(board: CountGridBoard, rowIndex: number, col: number): CountGridBoard {
  return {
    ...board,
    cells: board.cells.map((row, index) =>
      index === rowIndex ? row.map((cell, c) => (c === col ? { ...cell, filled: true } : cell)) : row,
    ),
  };
}
