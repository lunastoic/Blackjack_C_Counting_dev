import type { PlayerAction } from '../blackjack/rules';
import type { Rank } from '../cards/card';
import { recommendAction } from '../strategy/recommend';

/**
 * The basic-strategy chart as a grid, for the games that draw it (Chart Fill,
 * Paint the Doubles, Pull Apart's board, Patch the Chart). Every cell comes
 * from the strategy engine, so the games can never disagree with the tables.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

/** Dealer upcards across the top of the chart, left to right. */
export const CHART_UP_RANKS: readonly Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];
/** Column headers: the ten-value cards share one column. */
export const CHART_UP_LABELS: readonly string[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];

export type ChartHandKind = 'hard' | 'soft' | 'pair';

export interface ChartHand {
  readonly kind: ChartHandKind;
  /**
   * hard — the total (5–19) · soft — the card beside the Ace (2–9) ·
   * pair — the value of each card (2–10, 11 for Aces).
   */
  readonly value: number;
}

function rankOf(value: number): Rank {
  return value === 11 ? 'A' : (String(value) as Rank);
}

/** Two cards that make the hand, never a pair unless it is one. */
export function chartHandRanks(hand: ChartHand): readonly [Rank, Rank] {
  if (hand.kind === 'pair') {
    return [rankOf(hand.value), rankOf(hand.value)];
  }
  if (hand.kind === 'soft') {
    return ['A', rankOf(hand.value)];
  }
  // A hard total (5–19) from two different, non-Ace cards.
  const high = Math.min(10, hand.value - 2);
  return [rankOf(high), rankOf(hand.value - high)];
}

/** The row label: "16", "A-7", "8-8". */
export function chartHandLabel(hand: ChartHand): string {
  if (hand.kind === 'hard') {
    return String(hand.value);
  }
  const card = hand.value === 11 ? 'A' : String(hand.value);
  return hand.kind === 'soft' ? `A-${card}` : `${card}-${card}`;
}

export interface ChartOptions {
  readonly decks: number;
  /** Doubling is on the table (default true). Off, a double reads as its fallback. */
  readonly canDouble?: boolean;
  /** Splitting is on the table (default true). */
  readonly canSplit?: boolean;
}

/** The book play for a two-card hand against a dealer upcard. */
export function chartPlay(hand: ChartHand, up: Rank, options: ChartOptions): PlayerAction {
  const [first, second] = chartHandRanks(hand);
  return recommendAction(
    { cards: [{ rank: first }, { rank: second }], isFromSplit: false },
    up,
    { canDouble: options.canDouble ?? true, canSplit: options.canSplit ?? true },
    options.decks,
  ).preferredAction;
}

/** One chart row: the play under each of `CHART_UP_RANKS`. */
export function chartRow(hand: ChartHand, options: ChartOptions): PlayerAction[] {
  return CHART_UP_RANKS.map((up) => chartPlay(hand, up, options));
}

/** The letter a play is drawn as on the chart. */
export const CHART_LETTERS: Readonly<Record<PlayerAction, string>> = {
  hit: 'H',
  stand: 'S',
  double: 'D',
  split: 'P',
};
