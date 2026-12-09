import type { DeckCount } from '../shoe/shoe';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import { CHART_UP_RANKS, ChartHand, chartHandLabel, chartRow } from './chart';

/**
 * Chart Fill — Io Inferno's level 1. A piece of the strategy chart with gaps
 * in it; the player drags S (stand) and H (hit) tiles into the gaps. Doubling
 * is not on these boards: a row reads as stand or hit only, so the shape to
 * see is the line between them.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type FillTile = 'S' | 'H';

export interface FillCell {
  /** What belongs here. */
  readonly answer: FillTile;
  /** Cut out for the player to fill. */
  readonly gap: boolean;
  readonly filled: boolean;
}

export interface FillRow {
  readonly label: string;
  readonly cells: readonly FillCell[];
}

export interface FillBoard {
  readonly kind: 'hard' | 'soft';
  readonly rows: readonly FillRow[];
}

/** The hands down the side of each board. */
export const FILL_HANDS: Readonly<Record<FillBoard['kind'], readonly ChartHand[]>> = {
  hard: [12, 13, 14, 15, 16].map((value) => ({ kind: 'hard' as const, value })),
  // Soft 16 to soft 20: two rows that hit, the one that turns, two that stand.
  soft: [5, 6, 7, 8, 9].map((value) => ({ kind: 'soft' as const, value })),
};

export const FILL_COLUMNS = CHART_UP_RANKS.length;

function rowAnswers(hand: ChartHand, decks: DeckCount): FillTile[] {
  return chartRow(hand, { decks, canDouble: false, canSplit: false }).map((play) =>
    play === 'stand' ? 'S' : 'H',
  );
}

/**
 * Which cells of a row to cut: where the row turns from one letter to the
 * other the cells either side go first (that line is the lesson); the rest
 * are picked at random.
 */
function pickGaps(answers: readonly FillTile[], gaps: number, rng: Rng): Set<number> {
  const turn = answers.findIndex((answer, index) => index > 0 && answer !== answers[index - 1]);
  const picked = new Set<number>();
  if (turn > 0) {
    picked.add(rng() < 0.5 ? turn - 1 : turn);
  }
  for (const index of fisherYatesShuffle(
    answers.map((_, i) => i),
    rng,
  )) {
    if (picked.size >= gaps) {
      break;
    }
    picked.add(index);
  }
  return picked;
}

export function makeFillBoard(
  kind: FillBoard['kind'],
  decks: DeckCount,
  gapsPerRow: number,
  rng: Rng = defaultRng,
): FillBoard {
  return {
    kind,
    rows: FILL_HANDS[kind].map((hand) => {
      const answers = rowAnswers(hand, decks);
      const gaps = pickGaps(answers, Math.min(gapsPerRow, answers.length), rng);
      return {
        label: chartHandLabel(hand),
        cells: answers.map((answer, index) => ({ answer, gap: gaps.has(index), filled: false })),
      };
    }),
  };
}

/** Gaps still open on the board for each tile. */
export function fillTilesLeft(board: FillBoard): Readonly<Record<FillTile, number>> {
  const left = { S: 0, H: 0 };
  for (const row of board.rows) {
    for (const cell of row.cells) {
      if (cell.gap && !cell.filled) {
        left[cell.answer] += 1;
      }
    }
  }
  return left;
}

export function isFillRowDone(row: FillRow): boolean {
  return row.cells.every((cell) => !cell.gap || cell.filled);
}

/** The board with one gap filled. */
export function fillCell(board: FillBoard, rowIndex: number, col: number): FillBoard {
  return {
    ...board,
    rows: board.rows.map((row, index) =>
      index === rowIndex
        ? { ...row, cells: row.cells.map((cell, c) => (c === col ? { ...cell, filled: true } : cell)) }
        : row,
    ),
  };
}
