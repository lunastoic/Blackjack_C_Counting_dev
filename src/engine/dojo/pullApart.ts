import { Card, makeCard, Rank, Suit, SUITS } from '../cards/card';
import type { DeckCount } from '../shoe/shoe';
import { defaultRng, Rng } from '../shoe/rng';
import { CHART_UP_LABELS, CHART_UP_RANKS, chartPlay, chartRow } from './chart';

/**
 * Pull Apart — Io Inferno's level 3. A pair against the dealer's card: pull
 * the two cards apart to split them, or push them together to keep the hand.
 * Every answer and every reason line is read off the strategy chart.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type PullMove = 'split' | 'keep';

export const PULL_STAGES = 3;

/** Each card's value in a pair: 2–10, 11 for Aces. */
export const PULL_PAIR_VALUES: readonly number[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const TEN_RANKS: readonly Rank[] = ['10', 'J', 'Q', 'K'];

export interface PullPair {
  /** The value of each card (2–10, 11 for Aces). */
  readonly value: number;
  /** The dealer's column on the chart (`CHART_UP_RANKS`). */
  readonly up: Rank;
  /** The two cards of the pair (same rank, different suits) and the dealer's card. */
  readonly cards: readonly [Card, Card];
  readonly dealer: Card;
  readonly answer: PullMove;
}

/** The book move for a pair of `value`s against the dealer's `up`. */
export function pullApartAnswer(value: number, up: Rank, decks: DeckCount): PullMove {
  return chartPlay({ kind: 'pair', value }, up, { decks }) === 'split' ? 'split' : 'keep';
}

/** The dealer columns a pair of `value`s is split against. */
function splitColumns(value: number, decks: DeckCount): boolean[] {
  return chartRow({ kind: 'pair', value }, { decks }).map((play) => play === 'split');
}

export type PullPairKind = 'always' | 'never' | 'depends';

/** Whether a pair is always split, never split, or split against some dealer cards only. */
export function pullPairKind(value: number, decks: DeckCount): PullPairKind {
  const columns = splitColumns(value, decks);
  if (columns.every(Boolean)) {
    return 'always';
  }
  return columns.some(Boolean) ? 'depends' : 'never';
}

/** The pair values stage `stage` deals: the fixed ones, the dealer-dependent ones, then all. */
export function pullStageValues(stage: number, decks: DeckCount): readonly number[] {
  if (stage >= 2) {
    return PULL_PAIR_VALUES;
  }
  return PULL_PAIR_VALUES.filter((value) => (pullPairKind(value, decks) === 'depends') === (stage === 1));
}

function pairName(value: number): string {
  return value === 11 ? 'ACES' : `${value}s`;
}

function upName(index: number): string {
  return CHART_UP_LABELS[index] === 'A' ? 'ACE' : CHART_UP_LABELS[index];
}

/** "2 TO 7", "5 AND 6", "2 TO 6, 8 AND 9": the dealer cards a pair is split against. */
export function pullSplitRange(value: number, decks: DeckCount): string {
  const columns = splitColumns(value, decks);
  const runs: string[] = [];
  let start = -1;
  for (let index = 0; index <= columns.length; index++) {
    if (columns[index]) {
      start = start < 0 ? index : start;
      continue;
    }
    if (start >= 0) {
      const end = index - 1;
      if (end === start) {
        runs.push(upName(start));
      } else {
        runs.push(`${upName(start)} ${end === start + 1 ? 'AND' : 'TO'} ${upName(end)}`);
      }
      start = -1;
    }
  }
  return runs.join(', ');
}

/** The one-line reason shown after an answer. */
export function pullApartReason(value: number, decks: DeckCount): string {
  const name = pairName(value);
  switch (pullPairKind(value, decks)) {
    case 'always':
      return `TWO ${name}: ALWAYS SPLIT.`;
    case 'never':
      if (value === 10) {
        return 'TWO 10s: NEVER SPLIT. 20 IS A WINNER.';
      }
      if (value === 5) {
        return 'TWO 5s: PLAY IT AS 10.';
      }
      return `TWO ${name}: NEVER SPLIT.`;
    case 'depends':
      return `${name} SPLIT AGAINST ${pullSplitRange(value, decks)}.`;
  }
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/** One value + dealer column for the stage; a dependent pair lands on split or keep evenly. */
function pickSpot(stage: number, decks: DeckCount, rng: Rng): { value: number; up: Rank } {
  if (stage === 1) {
    // Pick the answer first, then a pair that has it, so split and keep come up evenly.
    const want = rng() < 0.5;
    const spots = pullStageValues(1, decks).flatMap((value) =>
      splitColumns(value, decks).flatMap((split, index) =>
        split === want ? [{ value, up: CHART_UP_RANKS[index] }] : [],
      ),
    );
    return pick(spots, rng);
  }
  const value = pick(pullStageValues(stage, decks), rng);
  if (pullPairKind(value, decks) !== 'depends') {
    return { value, up: pick(CHART_UP_RANKS, rng) };
  }
  const want = rng() < 0.5;
  const ups = CHART_UP_RANKS.filter((_, index) => splitColumns(value, decks)[index] === want);
  return { value, up: pick(ups, rng) };
}

/**
 * Deal a pair for `stage` (0 the pairs that never depend on the dealer, 1 the
 * ones that do, 2 everything). Never the same pair and dealer card as `previous`.
 */
export function dealPullPair(
  stage: number,
  decks: DeckCount,
  rng: Rng = defaultRng,
  previous: Pick<PullPair, 'value' | 'up'> | null = null,
): PullPair {
  let spot = pickSpot(stage, decks, rng);
  for (let tries = 0; previous && spot.value === previous.value && spot.up === previous.up; tries++) {
    if (tries >= 20) {
      // A stuck rng: step along the dealer's row instead.
      const next = (CHART_UP_RANKS.indexOf(spot.up) + 1) % CHART_UP_RANKS.length;
      spot =
        pullPairKind(spot.value, decks) === 'depends'
          ? { value: pullStageValues(stage, decks).find((value) => value !== spot.value) ?? spot.value, up: spot.up }
          : { value: spot.value, up: CHART_UP_RANKS[next] };
      break;
    }
    spot = pickSpot(stage, decks, rng);
  }
  const { value, up } = spot;
  // A pair is two of the same rank; any ten-value card can be the dealer's 10.
  const rank: Rank = value === 11 ? 'A' : value === 10 ? pick(TEN_RANKS, rng) : (String(value) as Rank);
  const first = pick(SUITS, rng);
  const second = pick(
    SUITS.filter((suit: Suit) => suit !== first),
    rng,
  );
  const dealerRank = up === '10' ? pick(TEN_RANKS, rng) : up;
  return {
    value,
    up,
    cards: [
      makeCard(rank, first, { visibility: 'faceUp' }),
      makeCard(rank, second, { visibility: 'faceUp' }),
    ],
    dealer: makeCard(dealerRank, pick(SUITS, rng), { visibility: 'faceUp' }),
    answer: pullApartAnswer(value, up, decks),
  };
}
