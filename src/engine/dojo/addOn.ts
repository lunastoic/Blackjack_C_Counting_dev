import { Card, hiLoValue } from '../cards/card';
import { defaultRng, Rng } from '../shoe/rng';
import { cardsRemaining, createShoe, draw, Shoe } from '../shoe/shoe';
import type { AddOnLevel } from './games';

/**
 * Add On — Kepler's level 3. The player is handed the count so far while the
 * old cards lie face down. A few new cards land face up; the answer is the
 * count so far plus the Hi-Lo sum of only those. The answer then becomes the
 * count so far for the next round: the count carries on, as it does at a table.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export interface AddOnRound {
  /** The count before the new cards. */
  readonly countSoFar: number;
  /** The new cards, face up, in the order they land. */
  readonly cards: readonly Card[];
  /** The Hi-Lo sum of the new cards. */
  readonly sum: number;
  /** `countSoFar + sum`: what the reel should read. */
  readonly answer: number;
}

export interface AddOnDeal {
  readonly round: AddOnRound;
  /** The supply after the deal: pass it to the next deal. */
  readonly supply: Shoe;
}

export type AddOnStage = AddOnLevel['stages'][number];

/** A stage opens with a count so far between these. */
export const ADD_ON_START_MIN = -4;
export const ADD_ON_START_MAX = 6;
/** The carried count never leaves this range. */
export const ADD_ON_MIN_COUNT = -12;
export const ADD_ON_MAX_COUNT = 12;
/** The reel's range: a little wider than the count can go. */
export const ADD_ON_REEL_MIN = -15;
export const ADD_ON_REEL_MAX = 15;
/** Decks in the supply the new cards are dealt from. */
export const ADD_ON_DECKS = 6;
/** Fewer cards than this left in the supply: shuffle a fresh one before the round. */
export const ADD_ON_RESHUFFLE_AT = 26;

function intBetween(low: number, high: number, rng: Rng): number {
  return low + Math.floor(rng() * (high - low + 1));
}

/** The stage spec for stage `stage` (the last one repeats past the end). */
export function addOnStage(spec: AddOnLevel, stage: number): AddOnStage {
  return spec.stages[Math.max(0, Math.min(stage, spec.stages.length - 1))];
}

/** The count so far a stage opens with. */
export function startAddOnCount(rng: Rng = defaultRng): number {
  return intBetween(ADD_ON_START_MIN, ADD_ON_START_MAX, rng);
}

/** A freshly shuffled supply. */
export function createAddOnSupply(rng: Rng = defaultRng): Shoe {
  return createShoe(ADD_ON_DECKS, rng);
}

/** The Hi-Lo sum of some cards, by the shared card values. */
export function addOnSum(cards: readonly Pick<Card, 'rank'>[]): number {
  return cards.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
}

function inBounds(count: number): boolean {
  return count >= ADD_ON_MIN_COUNT && count <= ADD_ON_MAX_COUNT;
}

/**
 * Deal one round on top of `countSoFar`: between the stage's `minCards` and
 * `maxCards` new cards off the supply. A card that would push the count out
 * of bounds is passed over (burned), so the carried count always stays inside.
 */
export function dealAddOnRound(
  stage: Pick<AddOnStage, 'minCards' | 'maxCards'>,
  countSoFar: number,
  supply: Shoe | null,
  rng: Rng = defaultRng,
): AddOnDeal {
  const min = Math.max(1, stage.minCards);
  const max = Math.max(min, stage.maxCards);
  const wanted = intBetween(min, max, rng);
  let shoe = supply && cardsRemaining(supply) >= ADD_ON_RESHUFFLE_AT ? supply : createAddOnSupply(rng);
  const cards: Card[] = [];
  let count = countSoFar;
  while (cards.length < wanted) {
    if (cardsRemaining(shoe) === 0) {
      shoe = createAddOnSupply(rng);
    }
    const drawn = draw(shoe, 'faceUp');
    shoe = drawn.shoe;
    const next = count + hiLoValue(drawn.card.rank);
    // A count already out of bounds (never dealt here) may only move back in.
    if (inBounds(next) || Math.abs(next) < Math.abs(count)) {
      cards.push(drawn.card);
      count = next;
    }
  }
  const sum = addOnSum(cards);
  return { round: { countSoFar, cards, sum, answer: countSoFar + sum }, supply: shoe };
}

/** The round for stage `stage` of the level. */
export function dealAddOnStageRound(
  spec: AddOnLevel,
  stage: number,
  countSoFar: number,
  supply: Shoe | null,
  rng: Rng = defaultRng,
): AddOnDeal {
  return dealAddOnRound(addOnStage(spec, stage), countSoFar, supply, rng);
}

/** "+6", "0", "−2" (a real minus sign). */
export function formatAddOnCount(value: number): string {
  if (value > 0) {
    return `+${value}`;
  }
  return value < 0 ? `−${Math.abs(value)}` : '0';
}
