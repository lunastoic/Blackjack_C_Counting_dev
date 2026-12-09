import type { DeckCount } from '../shoe/shoe';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import { CHART_UP_RANKS, ChartHand, chartHandLabel, chartPlay } from './chart';
import type { PaintDoublesLevel } from './games';

/**
 * Paint the Doubles — Io Inferno's level 2. An empty piece of the strategy
 * chart; the player swipes along each row to paint the boxes where the book
 * says double, then checks the row. Some rows have no doubles at all: leaving
 * such a row empty is the right answer.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type PaintStageKind = PaintDoublesLevel['stages'][number];

export interface PaintRow {
  readonly hand: ChartHand;
  /** "9", "A-6". */
  readonly label: string;
  /** Under each of `CHART_UP_RANKS`: is this box a double? */
  readonly answers: readonly boolean[];
}

export const PAINT_COLUMNS = CHART_UP_RANKS.length;

/** The hands down the side of the hard and the soft stage, top to bottom. */
export const PAINT_HANDS: Readonly<Record<'hard' | 'soft', readonly ChartHand[]>> = {
  hard: [8, 9, 10, 11].map((value) => ({ kind: 'hard' as const, value })),
  // A-2 to A-7.
  soft: [2, 3, 4, 5, 6, 7].map((value) => ({ kind: 'soft' as const, value })),
};

/** Rows the mixed stage picks out of the ten. */
export const PAINT_MIXED_ROWS = 6;

/** Rows a stage asks for. */
export function paintStageRowCount(kind: PaintStageKind): number {
  return kind === 'mixed' ? PAINT_MIXED_ROWS : PAINT_HANDS[kind].length;
}

/** Where the book doubles along one row. */
export function paintRowAnswers(hand: ChartHand, decks: DeckCount): boolean[] {
  return CHART_UP_RANKS.map((up) => chartPlay(hand, up, { decks }) === 'double');
}

/** The hands of a stage, top to bottom. The mixed stage picks six of the ten and shuffles them. */
export function paintStageHands(kind: PaintStageKind, rng: Rng = defaultRng): ChartHand[] {
  if (kind !== 'mixed') {
    return [...PAINT_HANDS[kind]];
  }
  return fisherYatesShuffle([...PAINT_HANDS.hard, ...PAINT_HANDS.soft], rng).slice(0, PAINT_MIXED_ROWS);
}

export function makePaintRows(kind: PaintStageKind, decks: DeckCount, rng: Rng = defaultRng): PaintRow[] {
  return paintStageHands(kind, rng).map((hand) => ({
    hand,
    label: chartHandLabel(hand),
    answers: paintRowAnswers(hand, decks),
  }));
}

/** A row with nothing painted. */
export function emptyPaint(): boolean[] {
  return Array.from({ length: PAINT_COLUMNS }, () => false);
}

/** The columns where the paint disagrees with the book: painted but not a double, or a double left bare. */
export function paintWrongCols(row: PaintRow, painted: readonly boolean[]): number[] {
  const wrong: number[] = [];
  row.answers.forEach((answer, col) => {
    if (answer !== (painted[col] ?? false)) {
      wrong.push(col);
    }
  });
  return wrong;
}
