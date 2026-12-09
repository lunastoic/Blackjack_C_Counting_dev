import type { PlayerAction } from '../blackjack/rules';
import { Card, makeCard, Rank, Suit, SUITS } from '../cards/card';
import { CARDS_PER_DECK } from '../cards/deck';
import { trueCount } from '../counting/trueCount';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';
import { COUNT_PLAYS, INDEX_PLAYS, IndexPlay } from '../strategy/indexPlays';
import { CHART_UP_RANKS, chartPlay } from './chart';
import type { ChartOrChangeLevel } from './games';

/**
 * Chart or Change — Titan Mirage's level 4. Hands slide down one at a time,
 * each with a count on it; the player drops each into CHART PLAY (play it as
 * normal) or CHANGE IT (the count has reached this hand's number).
 *
 * The count plays are the engine's own (`COUNT_PLAYS`): a hand is CHANGE when
 * the true count is at its index or higher. Hands that are not count plays
 * at all are always CHART.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type ChangeBin = 'chart' | 'change';

/** The two bins, left to right. */
export const CHANGE_BINS: readonly ChangeBin[] = ['chart', 'change'];

export const CHANGE_BIN_LABELS: Readonly<Record<ChangeBin, string>> = {
  chart: 'CHART PLAY',
  change: 'CHANGE IT',
};

/** The small line under each bin's name. */
export const CHANGE_BIN_HINTS: Readonly<Record<ChangeBin, string>> = {
  chart: 'PLAY IT AS NORMAL',
  change: 'COUNT IS HIGH ENOUGH',
};

/** Share of a stage's hands that are not count plays, when the stage mixes them in. */
export const CHANGE_PLAIN_SHARE = 0.25;
/** A count play that changes is shown at its index or up to this far above it. */
export const CHANGE_ABOVE_MAX = 3;
/** A count play that stays on the chart is shown this close under its index. */
export const CHANGE_BELOW_MAX = 2;
/** A hand that never changes is shown at any count in this range. */
export const CHANGE_PLAIN_COUNT_MIN = -3;
export const CHANGE_PLAIN_COUNT_MAX = 6;
/** The discard tray never shows less than this many decks left (so every true count has a running count). */
const MIN_DECKS_LEFT = 1;

export type ChangeHandKind = 'change' | 'near' | 'plain';

/** What the tray and the running count show when the true count is not printed. */
export interface ChangeShoe {
  readonly deckCount: number;
  readonly runningCount: number;
  readonly cardsDealt: number;
  readonly cardsRemaining: number;
  /** In half-deck steps. */
  readonly decksLeft: number;
}

export interface ChangeHand {
  /** Hand and count: "15v10@3". Two hands with the same key are the same question. */
  readonly key: string;
  /** The hand alone: "15v10". */
  readonly handKey: string;
  readonly kind: ChangeHandKind;
  /** The count play that covers this hand; null for a hand that never changes. */
  readonly play: IndexPlay | null;
  /** The player's hard total. */
  readonly total: number;
  /** The dealer's column on the chart (a ten-value card is '10'). */
  readonly up: Rank;
  /** The cards on the tile. A ten may be drawn as a face card. */
  readonly cards: readonly [Card, Card];
  readonly upCard: Card;
  readonly trueCount: number;
  readonly shoe: ChangeShoe;
  /** The chart's play for this hand. */
  readonly chartAction: PlayerAction;
  /** The bin this hand belongs in. */
  readonly answer: ChangeBin;
}

interface Cell {
  readonly handKey: string;
  readonly kind: ChangeHandKind;
  readonly play: IndexPlay | null;
  readonly total: number;
  readonly up: Rank;
  readonly trueCount: number;
}

const TEN_FACES: readonly Rank[] = ['10', 'J', 'Q', 'K'];

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function rankFor(value: number): Rank {
  return value === 11 ? 'A' : (String(value) as Rank);
}

function upValue(up: Rank): number {
  return up === 'A' ? 11 : Number(up);
}

/** The count plays this game deals: the engine's, hard totals only. */
export function changePlays(): readonly (IndexPlay & { readonly hand: number })[] {
  return COUNT_PLAYS.filter((play): play is IndexPlay & { readonly hand: number } => typeof play.hand === 'number');
}

/** Hard totals a plain hand can be. */
const PLAIN_TOTALS: readonly number[] = [9, 10, 11, 12, 13, 14, 15, 16, 17];

/** Hands no index play covers: they play the chart at every count. */
export function plainChangeSpots(): readonly { readonly total: number; readonly up: Rank }[] {
  return PLAIN_TOTALS.flatMap((total) =>
    CHART_UP_RANKS.filter((up) => !INDEX_PLAYS.some((play) => play.hand === total && play.up === upValue(up))).map(
      (up) => ({ total, up }),
    ),
  );
}

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, n) => from + n);
}

/** Every hand-and-count of one kind the game can deal. */
function cellsOf(kind: ChangeHandKind): Cell[] {
  if (kind === 'plain') {
    return plainChangeSpots().flatMap(({ total, up }) =>
      range(CHANGE_PLAIN_COUNT_MIN, CHANGE_PLAIN_COUNT_MAX).map((count) => ({
        handKey: `${total}v${up}`,
        kind,
        play: null,
        total,
        up,
        trueCount: count,
      })),
    );
  }
  return changePlays().flatMap((play) => {
    const counts =
      kind === 'change'
        ? range(play.index, play.index + CHANGE_ABOVE_MAX)
        : range(play.index - CHANGE_BELOW_MAX, play.index - 1);
    return counts.map((count) => ({
      handKey: play.id,
      kind,
      play,
      total: play.hand,
      up: rankFor(play.up),
      trueCount: count,
    }));
  });
}

function cellKey(cell: Pick<Cell, 'handKey' | 'trueCount'>): string {
  return `${cell.handKey}@${cell.trueCount}`;
}

/** Two cards that make the hard total: different values, neither an Ace; a ten may be a face card. */
function handRanks(total: number, rng: Rng): [Rank, Rank] {
  const high = Math.min(10, total - 2);
  const low = total - high;
  const highRank = high === 10 ? pick(TEN_FACES, rng) : rankFor(high);
  return rng() < 0.5 ? [highRank, rankFor(low)] : [rankFor(low), highRank];
}

function face(rank: Rank, suit: Suit): Card {
  return makeCard(rank, suit, { visibility: 'faceUp' });
}

/**
 * A shoe that reads this true count: decks left in half-deck steps, and a
 * running count that the repo's own `trueCount` turns into `count`.
 */
export function changeShoeFor(count: number, deckCount: number, rng: Rng = defaultRng): ChangeShoe {
  const steps = Math.max(1, Math.round((deckCount - 0.5 - MIN_DECKS_LEFT) * 2) + 1);
  const decksLeft = Math.min(deckCount, MIN_DECKS_LEFT + Math.min(steps - 1, Math.floor(rng() * steps)) / 2);
  const cardsRemaining = decksLeft * CARDS_PER_DECK;
  const low = Math.ceil(count * decksLeft);
  const running = range(low - 1, low + Math.ceil(decksLeft) + 1).filter(
    (value) => trueCount(value, cardsRemaining) === count,
  );
  return {
    deckCount,
    runningCount: pick(running, rng),
    cardsDealt: deckCount * CARDS_PER_DECK - cardsRemaining,
    cardsRemaining,
    decksLeft,
  };
}

function dress(cell: Cell, deckCount: number, rng: Rng): ChangeHand {
  const [first, second] = handRanks(cell.total, rng);
  const suits = fisherYatesShuffle(SUITS, rng);
  const upRank = cell.up === '10' ? pick(TEN_FACES, rng) : cell.up;
  return {
    key: cellKey(cell),
    handKey: cell.handKey,
    kind: cell.kind,
    play: cell.play,
    total: cell.total,
    up: cell.up,
    cards: [face(first, suits[0]), face(second, suits[1])],
    upCard: face(upRank, pick(SUITS, rng)),
    trueCount: cell.trueCount,
    shoe: changeShoeFor(cell.trueCount, deckCount, rng),
    chartAction: chartPlay({ kind: 'hard', value: cell.total }, cell.up, { decks: deckCount }),
    answer: changeBinFor(cell.play, cell.trueCount),
  };
}

/** The bin a hand belongs in: CHANGE when a count play covers it and the true count has reached its index. */
export function changeBinFor(play: Pick<IndexPlay, 'index'> | null, count: number): ChangeBin {
  return play && count >= play.index ? 'change' : 'chart';
}

/** How many hands of each kind a block of `count` holds. */
export function changeKindCounts(
  count: number,
  changeShare: number,
  plainHands: boolean,
): Record<ChangeHandKind, number> {
  const change = Math.min(count, Math.max(count > 1 ? 1 : 0, Math.round(count * changeShare)));
  const plain = plainHands ? Math.min(count - change, Math.round(count * CHANGE_PLAIN_SHARE)) : 0;
  return { change, plain, near: count - change - plain };
}

/**
 * A block of `count` hands for a stage: `changeShare` of them change, a
 * quarter are plain hands when the stage mixes them in, and the rest are
 * count plays just under their number. The same hand never comes up twice
 * running; `avoid` is the hand shown just before the block.
 */
export function dealChangeHands(
  spec: Pick<ChartOrChangeLevel, 'deckCount' | 'changeShare'>,
  stage: { readonly plainHands: boolean },
  count: number,
  rng: Rng = defaultRng,
  avoid?: string,
): ChangeHand[] {
  const counts = changeKindCounts(count, spec.changeShare, stage.plainHands);
  const kinds = fisherYatesShuffle(
    (['change', 'near', 'plain'] as const).flatMap((kind) => Array.from({ length: counts[kind] }, () => kind)),
    rng,
  );
  const hands: ChangeHand[] = [];
  let last = avoid;
  for (const kind of kinds) {
    const cells = cellsOf(kind);
    const fresh = cells.filter((cell) => cell.handKey !== last);
    const hand = dress(pick(fresh.length > 0 ? fresh : cells, rng), spec.deckCount, rng);
    hands.push(hand);
    last = hand.handKey;
  }
  return hands;
}

/** +3 / 0 / -1: counts always show their sign. */
export function changeCountLabel(count: number): string {
  return count > 0 ? `+${count}` : `${count}`;
}

/** "15 V 10", "10 V ACE". */
export function changeHandLabel(hand: Pick<ChangeHand, 'total' | 'up'>): string {
  return `${hand.total} V ${hand.up === 'A' ? 'ACE' : hand.up}`;
}

/** "2.5 DECKS LEFT", "1 DECK LEFT". */
export function changeDecksLabel(decksLeft: number): string {
  return `${decksLeft} ${decksLeft === 1 ? 'DECK' : 'DECKS'} LEFT`;
}

const ACTION_VERBS: Readonly<Record<PlayerAction, string>> = {
  hit: 'HITS',
  stand: 'STANDS',
  double: 'DOUBLES',
  split: 'SPLITS',
};

/** What the hand is and where it goes: "15 V 10 STANDS AT +4. +3 IS CHART PLAY." */
export function changeRuleLine(hand: Pick<ChangeHand, 'total' | 'up' | 'play' | 'trueCount'>): string {
  const label = changeHandLabel(hand);
  if (!hand.play) {
    return `${label} NEVER CHANGES.`;
  }
  const rule = `${label} ${ACTION_VERBS[hand.play.action]} AT ${changeCountLabel(hand.play.index)}`;
  return hand.trueCount >= hand.play.index
    ? `${rule}: CHANGE IT.`
    : `${rule}. ${changeCountLabel(hand.trueCount)} IS CHART PLAY.`;
}

/**
 * The line shown after an answer: "YES: CHANGE IT.", the hand's rule after a
 * wrong bin, or, when the clock ran out (`picked` null), "TOO SLOW. …".
 */
export function changeFeedbackLine(
  hand: Pick<ChangeHand, 'total' | 'up' | 'play' | 'trueCount' | 'answer'>,
  picked: ChangeBin | null,
): string {
  if (picked === hand.answer) {
    return `YES: ${CHANGE_BIN_LABELS[hand.answer]}.`;
  }
  return picked ? changeRuleLine(hand) : `TOO SLOW. ${changeRuleLine(hand)}`;
}

/** How many times each bin is the answer in a block. */
export function changeBinCounts(hands: readonly Pick<ChangeHand, 'answer'>[]): Record<ChangeBin, number> {
  const counts: Record<ChangeBin, number> = { chart: 0, change: 0 };
  for (const hand of hands) {
    counts[hand.answer] += 1;
  }
  return counts;
}
