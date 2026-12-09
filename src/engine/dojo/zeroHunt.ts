import { Card, hiLoValue, makeCard, Rank, RANKS, Suit, SUITS } from '../cards/card';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import type { ZeroHuntLevel } from './games';

/**
 * Zero Hunt — Kepler Fortune's level 2. A full round lies face up: tap every
 * hand that adds to 0 so it fades, then set the count of the whole table
 * (which is the count of the hands still lit) on the reel.
 *
 * Every count is read off `hiLoValue`; nothing here re-states the Hi-Lo table.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export const ZERO_HUNT_STAGES = 3;

/** The reel's range, and the range every table's total stays well inside. */
export const ZERO_HUNT_REEL_MIN = -15;
export const ZERO_HUNT_REEL_MAX = 15;
export const ZERO_HUNT_TOTAL_LIMIT = 6;

export const ZERO_HUNT_MIN_CARDS = 2;
export const ZERO_HUNT_MAX_CARDS = 4;

export interface ZeroHand {
  /** "SEAT 1" … or "DEALER" (the last hand on the table). */
  readonly label: string;
  /** 2–4 face-up cards. */
  readonly cards: readonly Card[];
  /** The Hi-Lo sum of the cards. */
  readonly count: number;
}

export interface ZeroTable {
  readonly hands: readonly ZeroHand[];
  /** The Hi-Lo sum of every card on the table. */
  readonly total: number;
}

/** How a table ended. */
export type ZeroHuntResultKind = 'right' | 'wrong' | 'timeout';

/** The Hi-Lo sum of `cards`. */
export function zeroHandCount(cards: readonly Pick<Card, 'rank'>[]): number {
  return cards.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
}

/** The Hi-Lo sum of every hand on a table. */
export function zeroTableTotal(hands: readonly Pick<ZeroHand, 'cards'>[]): number {
  return hands.reduce((sum, hand) => sum + zeroHandCount(hand.cards), 0);
}

/** "+3", "-2", "0". */
export function formatZeroHuntCount(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

/** The line shown once a table is answered. */
export function zeroHuntResultLine(kind: ZeroHuntResultKind, total: number): string {
  const count = formatZeroHuntCount(total);
  switch (kind) {
    case 'right':
      return `YES. THE TABLE IS ${count}`;
    case 'wrong':
      return `THE TABLE WAS ${count}`;
    case 'timeout':
      return `TOO SLOW · THE TABLE WAS ${count}`;
  }
}

/** Seats (the dealer's included) and the meter for `stage`. */
export function zeroHuntSeats(spec: Pick<ZeroHuntLevel, 'seatsByStage'>, stage: number): number {
  return spec.seatsByStage[Math.max(0, Math.min(stage, spec.seatsByStage.length - 1))];
}

export function zeroHuntMeterMs(spec: Pick<ZeroHuntLevel, 'meterMs'>, stage: number): number {
  return spec.meterMs[Math.max(0, Math.min(stage, spec.meterMs.length - 1))];
}

/** How many of `seats` hands add to 0: roughly 40–60%, at least one, never all. */
export function zeroHandsFor(seats: number, rng: Rng = defaultRng): number {
  const share = 0.4 + rng() * 0.2;
  return Math.max(1, Math.min(seats - 1, Math.round(seats * share)));
}

/** A card's kind for the count: low (+1), neutral (0) or high (−1). */
type Kind = 'L' | 'N' | 'H';

const KIND_VALUE: Readonly<Record<Kind, -1 | 0 | 1>> = { L: 1, N: 0, H: -1 };
const KINDS: readonly Kind[] = ['L', 'N', 'H'];

/** Every rank and suit of a kind, sorted out by `hiLoValue`. */
const KIND_CARDS: Readonly<Record<Kind, readonly { rank: Rank; suit: Suit }[]>> = {
  L: cardsWorth(1),
  N: cardsWorth(0),
  H: cardsWorth(-1),
};

function cardsWorth(value: number): { rank: Rank; suit: Suit }[] {
  return RANKS.filter((rank) => hiLoValue(rank) === value).flatMap((rank) => SUITS.map((suit) => ({ rank, suit })));
}

/** The hands that add to 0: a low with a high, 7s 8s and 9s, and mixes of the two. */
const ZERO_SHAPES: readonly (readonly Kind[])[] = [
  ['L', 'H'],
  ['L', 'H'],
  ['L', 'H'],
  ['N', 'N'],
  ['N', 'N'],
  ['L', 'H', 'N'],
  ['L', 'H', 'N'],
  ['N', 'N', 'N'],
  ['L', 'L', 'H', 'H'],
  ['L', 'H', 'N', 'N'],
];

/** Hand sizes for a hand that is not 0: mostly two cards. */
const LIVE_SIZES: readonly number[] = [2, 2, 2, 3, 3, 4];

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function kindsSum(kinds: readonly Kind[]): number {
  return kinds.reduce((sum, kind) => sum + KIND_VALUE[kind], 0);
}

function zeroShape(rng: Rng): Kind[] {
  return fisherYatesShuffle(pick(ZERO_SHAPES, rng), rng);
}

/** A hand's kinds that do not add to 0. */
function liveShape(rng: Rng): Kind[] {
  for (let tries = 0; tries < 30; tries++) {
    const size = pick(LIVE_SIZES, rng);
    const kinds = Array.from({ length: size }, () => pick(KINDS, rng));
    if (kindsSum(kinds) !== 0) {
      return kinds;
    }
  }
  return ['L', 'N'];
}

/** `count` hands that are not 0, all together within the table's limit. */
function liveShapes(count: number, rng: Rng): Kind[][] {
  for (let tries = 0; tries < 60; tries++) {
    const shapes = Array.from({ length: count }, () => liveShape(rng));
    const total = shapes.reduce((sum, kinds) => sum + kindsSum(kinds), 0);
    if (Math.abs(total) <= ZERO_HUNT_TOTAL_LIMIT) {
      return shapes;
    }
  }
  // A stuck rng: a +1 hand, a −1 hand, a +1 hand… stays within one of 0.
  return Array.from({ length: count }, (_, index): Kind[] => (index % 2 === 0 ? ['L', 'N'] : ['H', 'N']));
}

/** Deals real cards for the kinds, never the same card twice on a table. */
function cardDealer(rng: Rng): (kind: Kind) => Card {
  const used = new Set<string>();
  return (kind) => {
    const pool = KIND_CARDS[kind];
    const start = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
    for (let deckIndex = 0; ; deckIndex++) {
      for (let offset = 0; offset < pool.length; offset++) {
        const { rank, suit } = pool[(start + offset) % pool.length];
        const card = makeCard(rank, suit, { deckIndex, visibility: 'faceUp' });
        if (!used.has(card.id)) {
          used.add(card.id);
          return card;
        }
      }
    }
  };
}

function seatLabel(index: number, seats: number): string {
  return index === seats - 1 ? 'DEALER' : `SEAT ${index + 1}`;
}

/** What makes two tables the same: the same cards in the same hands. */
export function zeroTableKey(table: Pick<ZeroTable, 'hands'>): string {
  return table.hands.map((hand) => hand.cards.map((card) => `${card.rank}${card.suit[0]}`).join(' ')).join(' | ');
}

function buildTable(seats: number, rng: Rng): ZeroTable {
  const zeros = zeroHandsFor(seats, rng);
  const shapes = fisherYatesShuffle(
    [...Array.from({ length: zeros }, () => zeroShape(rng)), ...liveShapes(seats - zeros, rng)],
    rng,
  );
  const draw = cardDealer(rng);
  const hands = shapes.map((kinds, index): ZeroHand => {
    const cards = kinds.map(draw);
    return { label: seatLabel(index, seats), cards, count: zeroHandCount(cards) };
  });
  return { hands, total: zeroTableTotal(hands) };
}

/**
 * Deal a table of `seats` hands (the last one the dealer's): roughly half of
 * them add to 0, at least one does and at least one does not, and the whole
 * table stays within ±`ZERO_HUNT_TOTAL_LIMIT`. Never the same table as `previous`.
 */
export function dealZeroTable(seats: number, rng: Rng = defaultRng, previous: ZeroTable | null = null): ZeroTable {
  const count = Math.max(2, Math.floor(seats));
  let table = buildTable(count, rng);
  if (!previous) {
    return table;
  }
  const before = zeroTableKey(previous);
  for (let tries = 0; tries < 20 && zeroTableKey(table) === before; tries++) {
    table = buildTable(count, rng);
  }
  if (zeroTableKey(table) === before) {
    // A stuck rng: move every hand one seat along instead.
    const moved = [...table.hands.slice(1), table.hands[0]];
    table = {
      hands: moved.map((hand, index) => ({ ...hand, label: seatLabel(index, count) })),
      total: table.total,
    };
  }
  return table;
}

/** The hands that add to 0 (their indexes on the table). */
export function zeroHandIndexes(table: Pick<ZeroTable, 'hands'>): number[] {
  return table.hands.flatMap((hand, index) => (hand.count === 0 ? [index] : []));
}
