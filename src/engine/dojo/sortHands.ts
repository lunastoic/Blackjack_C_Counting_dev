import type { PlayerAction } from '../blackjack/rules';
import { Card, makeCard, Rank, Suit, SUITS } from '../cards/card';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import { CHART_UP_RANKS, ChartHand, chartHandLabel, chartPlay } from './chart';
import type { SortHandsLevel } from './games';

/**
 * Sort the Hands — Io Inferno's level 4. Hands slide down one at a time, each
 * with the dealer's upcard; the player drops each into HIT, STAND, DOUBLE or
 * SPLIT. Every answer comes from the strategy chart (doubling and splitting
 * both on the table).
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

/** The four bins, left to right. */
export const SORT_BINS: readonly PlayerAction[] = ['hit', 'stand', 'double', 'split'];

export const SORT_BIN_LABELS: Readonly<Record<PlayerAction, string>> = {
  hit: 'HIT',
  stand: 'STAND',
  double: 'DOUBLE',
  split: 'SPLIT',
};

/** Each bin is the answer at least this often in a wave (when the wave is long enough). */
export const SORT_MIN_PER_BIN = 2;

export interface SortHand {
  /** One per chart cell: "hard-12-3". Two hands with the same key are the same hand. */
  readonly key: string;
  readonly hand: ChartHand;
  /** The dealer's column on the chart (a ten-value card is '10'). */
  readonly up: Rank;
  /** The cards on the tile. A ten may be drawn as a face card. */
  readonly cards: readonly [Card, Card];
  readonly upCard: Card;
  /** The book play: the bin this hand belongs in. */
  readonly answer: PlayerAction;
}

/** The hands the game deals: the rows of the chart worth sorting. */
export const SORT_CHART_HANDS: readonly ChartHand[] = [
  ...[8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map((value) => ({ kind: 'hard' as const, value })),
  ...[2, 3, 4, 5, 6, 7, 8, 9].map((value) => ({ kind: 'soft' as const, value })),
  ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((value) => ({ kind: 'pair' as const, value })),
];

interface Cell {
  readonly key: string;
  readonly hand: ChartHand;
  readonly up: Rank;
  readonly answer: PlayerAction;
}

function cellKey(hand: ChartHand, up: Rank): string {
  return `${hand.kind}-${hand.value}-${up}`;
}

/** Every hand-against-upcard the game can deal, with its book play. */
function sortCells(decks: number): Cell[] {
  return SORT_CHART_HANDS.flatMap((hand) =>
    CHART_UP_RANKS.map((up) => ({ key: cellKey(hand, up), hand, up, answer: chartPlay(hand, up, { decks }) })),
  );
}

const TEN_FACES: readonly Rank[] = ['10', 'J', 'Q', 'K'];

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function rankFor(value: number): Rank {
  return value === 11 ? 'A' : (String(value) as Rank);
}

/** The two cards of a hand, low card and high card in a random order. */
function handRanks(hand: ChartHand, rng: Rng): [Rank, Rank] {
  if (hand.kind === 'pair') {
    return [rankFor(hand.value), rankFor(hand.value)];
  }
  if (hand.kind === 'soft') {
    return ['A', rankFor(hand.value)];
  }
  // A hard total from two different cards, neither an Ace; a ten may be a face card.
  const high = Math.min(10, hand.value - 2);
  const low = hand.value - high;
  const highRank = high === 10 ? pick(TEN_FACES, rng) : rankFor(high);
  return rng() < 0.5 ? [highRank, rankFor(low)] : [rankFor(low), highRank];
}

function face(rank: Rank, suit: Suit): Card {
  return makeCard(rank, suit, { visibility: 'faceUp' });
}

function dress(cell: Cell, rng: Rng): SortHand {
  const [first, second] = handRanks(cell.hand, rng);
  const suits = fisherYatesShuffle(SUITS, rng);
  const upRank = cell.up === '10' ? pick(TEN_FACES, rng) : cell.up;
  return {
    key: cell.key,
    hand: cell.hand,
    up: cell.up,
    cards: [face(first, suits[0]), face(second, suits[1])],
    upCard: face(upRank, pick(SUITS, rng)),
    answer: cell.answer,
  };
}

/**
 * One hand, drawn from the chart. `answer` asks for a hand that belongs in
 * that bin; `avoid` holds the keys it must not repeat.
 */
export function dealSortHand(
  decks: number,
  rng: Rng = defaultRng,
  options: { readonly answer?: PlayerAction; readonly avoid?: ReadonlySet<string> } = {},
): SortHand {
  const cells = sortCells(decks);
  const wanted = options.answer ? cells.filter((cell) => cell.answer === options.answer) : cells;
  const fresh = wanted.filter((cell) => !options.avoid?.has(cell.key));
  return dress(pick(fresh.length > 0 ? fresh : wanted.length > 0 ? wanted : cells, rng), rng);
}

/**
 * A wave's queue, dealt up front: every bin is the answer at least
 * `SORT_MIN_PER_BIN` times, hard totals, soft hands and pairs are all in it,
 * and no hand comes up twice. `avoidFirst` is a hand the queue must not open
 * with (the last one of the wave before).
 */
export function dealSortWave(
  decks: number,
  count: number,
  rng: Rng = defaultRng,
  avoidFirst?: string,
): SortHand[] {
  const cells = sortCells(decks);
  const used = new Set<string>();
  const picked: Cell[] = [];

  function take(from: readonly Cell[]): boolean {
    const open = from.filter((cell) => !used.has(cell.key));
    if (open.length === 0 || picked.length >= count) {
      return false;
    }
    const cell = pick(open, rng);
    used.add(cell.key);
    picked.push(cell);
    return true;
  }

  const perBin = Math.min(SORT_MIN_PER_BIN, Math.floor(count / SORT_BINS.length));
  for (const answer of SORT_BINS) {
    const bin = cells.filter((cell) => cell.answer === answer);
    // Splits are always pairs; the first two of every other bin are a hard total and a soft hand.
    const kinds = answer === 'split' ? [] : (['hard', 'soft'] as const);
    for (let n = 0; n < perBin; n++) {
      const kind = kinds[n];
      if (!(kind && take(bin.filter((cell) => cell.hand.kind === kind)))) {
        take(bin);
      }
    }
  }
  while (picked.length < count && take(cells)) {
    // The rest come from anywhere on the chart.
  }

  const queue = fisherYatesShuffle(picked, rng);
  if (queue.length > 1 && queue[0].key === avoidFirst) {
    [queue[0], queue[queue.length - 1]] = [queue[queue.length - 1], queue[0]];
  }
  return queue.map((cell) => dress(cell, rng));
}

/** Each hand's time (ms) in wave `wave` (0-based): eases from the first wave's to the last's. */
export function sortHandsAnswerMs(
  spec: Pick<SortHandsLevel, 'waves' | 'answerMsStart' | 'answerMsEnd'>,
  wave: number,
): number {
  if (spec.waves <= 1) {
    return spec.answerMsStart;
  }
  const t = Math.min(1, Math.max(0, wave / (spec.waves - 1)));
  return Math.round(spec.answerMsStart + (spec.answerMsEnd - spec.answerMsStart) * t);
}

/** How many times each bin is the answer in a queue. */
export function sortBinCounts(hands: readonly Pick<SortHand, 'answer'>[]): Record<PlayerAction, number> {
  const counts: Record<PlayerAction, number> = { hit: 0, stand: 0, double: 0, split: 0 };
  for (const hand of hands) {
    counts[hand.answer] += 1;
  }
  return counts;
}

/** "12 AGAINST 3", "A-7 AGAINST 10", "8-8 AGAINST ACE". */
export function sortHandLabel(hand: Pick<SortHand, 'hand' | 'up'>): string {
  return `${chartHandLabel(hand.hand)} AGAINST ${hand.up === 'A' ? 'ACE' : hand.up}`;
}

/**
 * The line shown after an answer: "YES: STAND.", "NO: 12 AGAINST 3 IS A HIT.",
 * or, when the clock ran out (`picked` null), "TOO SLOW: 12 AGAINST 3 IS A HIT."
 */
export function sortFeedbackLine(hand: Pick<SortHand, 'hand' | 'up' | 'answer'>, picked: PlayerAction | null): string {
  const bin = SORT_BIN_LABELS[hand.answer];
  if (picked === hand.answer) {
    return `YES: ${bin}.`;
  }
  return `${picked ? 'NO' : 'TOO SLOW'}: ${sortHandLabel(hand)} IS A ${bin}.`;
}
