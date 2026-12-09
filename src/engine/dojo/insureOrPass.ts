import { Card, makeCard, SUITS } from '../cards/card';
import { CARDS_PER_DECK } from '../cards/deck';
import { trueCount } from '../counting/trueCount';
import { defaultRng, Rng } from '../shoe/rng';
import { INSURANCE_INDEX, shouldTakeInsurance } from '../strategy/indexPlays';
import { betterShoeDeckChoices, formatShoeCount, formatShoeDecks, shoeDecksLeftLabel } from './betterShoe';

/**
 * Insure or Pass — Titan Mirage's level 1. The dealer shows an Ace and the
 * count is on the felt: take insurance at a true count of +3 or higher, pass
 * below that. Some stages give the true count; others give the running count
 * and the decks left, and the player divides (rounding down) first.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type InsureMove = 'insure' | 'pass';

export interface InsureCall {
  /** Whether the felt shows the true count, or the running count and decks left. */
  readonly showTrue: boolean;
  /** Running count ÷ decks left, rounded down. */
  readonly trueCount: number;
  readonly runningCount: number;
  /** Decks still to come, in half-deck steps. */
  readonly decksLeft: number;
  /** The dealer's Ace. */
  readonly dealer: Card;
  readonly answer: InsureMove;
}

/** The true counts a call can land on. */
export const INSURE_MIN_TRUE = -1;
export const INSURE_MAX_TRUE = 6;

/**
 * How often each true count comes up, from `INSURE_MIN_TRUE` up. Half the
 * weight is at +3 or higher, and most of it sits right at the edge (+2, +3).
 */
export const INSURE_TRUE_WEIGHTS: readonly number[] = [1, 1, 2, 5, 5, 2, 1, 1];

/** Of the hidden-true calls, the share dealt at the very top of their range (+8 ÷ 3 = +2). */
export const INSURE_NEAR_MISS_SHARE = 0.4;

/** The true count of a shoe, with the repo's rounding. */
export function insureTrueCount(runningCount: number, decksLeft: number): number {
  return trueCount(runningCount, Math.round(decksLeft * CARDS_PER_DECK));
}

/** The book call at this true count. */
export function insureAnswer(count: number): InsureMove {
  return shouldTakeInsurance(count) ? 'insure' : 'pass';
}

/** The running counts that make `target` the true count with `decksLeft` to come. */
export function insureRunningRange(target: number, decksLeft: number): { low: number; high: number } {
  return { low: Math.ceil(target * decksLeft), high: Math.ceil((target + 1) * decksLeft) - 1 };
}

/** The line on the felt: "TRUE COUNT +3", or "RUNNING COUNT +9 · 2½ DECKS LEFT". */
export function insureCountLine(call: InsureCall): string {
  return call.showTrue
    ? `TRUE COUNT ${formatShoeCount(call.trueCount)}`
    : `RUNNING COUNT ${formatShoeCount(call.runningCount)} · ${shoeDecksLeftLabel(call.decksLeft)}`;
}

/** The one-line reason: "+2 IS UNDER +3: PASS", "+8 ÷ 3 = +2: PASS", "+4 IS +3 OR HIGHER: INSURE". */
export function insureReason(call: InsureCall): string {
  const move = call.answer === 'insure' ? 'INSURE' : 'PASS';
  const count = formatShoeCount(call.trueCount);
  if (!call.showTrue) {
    return `${formatShoeCount(call.runningCount)} ÷ ${formatShoeDecks(call.decksLeft)} = ${count}: ${move}`;
  }
  const edge = formatShoeCount(INSURANCE_INDEX);
  return call.answer === 'insure' ? `${count} IS ${edge} OR HIGHER: ${move}` : `${count} IS UNDER ${edge}: ${move}`;
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

function pickTrue(rng: Rng): number {
  const total = INSURE_TRUE_WEIGHTS.reduce((sum, weight) => sum + weight, 0);
  let roll = rng() * total;
  for (let index = 0; index < INSURE_TRUE_WEIGHTS.length; index++) {
    roll -= INSURE_TRUE_WEIGHTS[index];
    if (roll < 0) {
      return INSURE_MIN_TRUE + index;
    }
  }
  return INSURE_MAX_TRUE;
}

function makeCall(showTrue: boolean, runningCount: number, decksLeft: number, rng: Rng): InsureCall {
  const count = insureTrueCount(runningCount, decksLeft);
  return {
    showTrue,
    trueCount: count,
    runningCount,
    decksLeft,
    dealer: makeCard('A', pick(SUITS, rng), { visibility: 'faceUp' }),
    answer: insureAnswer(count),
  };
}

/** The most decks left a hidden-true-count call asks you to divide by. */
export const INSURE_MAX_DECKS_LEFT = 4;

function pickCall(showTrue: boolean, shoeDecks: number, rng: Rng): InsureCall {
  const target = pickTrue(rng);
  // Four decks left at most, so the sum stays one you can do in your head.
  const decksLeft = pick(
    betterShoeDeckChoices(shoeDecks).filter((decks) => decks <= INSURE_MAX_DECKS_LEFT),
    rng,
  );
  const { low, high } = insureRunningRange(target, decksLeft);
  // Often the biggest running count that still rounds down to the target:
  // +8 with 3 decks left is +2, not +3.
  const runningCount = rng() < INSURE_NEAR_MISS_SHARE ? high : low + Math.floor(rng() * (high - low + 1));
  return makeCall(showTrue, Math.min(high, runningCount), decksLeft, rng);
}

/** Whether two calls look the same on the felt. */
export function sameInsureCall(a: InsureCall, b: InsureCall): boolean {
  if (a.showTrue !== b.showTrue) {
    return false;
  }
  return a.showTrue
    ? a.trueCount === b.trueCount
    : a.runningCount === b.runningCount && a.decksLeft === b.decksLeft;
}

/**
 * Deal a call for a shoe of `shoeDecks`: a true count from −1 to +6, half of
 * them worth insuring. Never the same call as `previous`.
 */
export function dealInsureCall(
  showTrue: boolean,
  shoeDecks: number,
  rng: Rng = defaultRng,
  previous: InsureCall | null = null,
): InsureCall {
  let call = pickCall(showTrue, shoeDecks, rng);
  for (let tries = 0; previous && sameInsureCall(call, previous); tries++) {
    if (tries >= 20) {
      // A stuck rng: step to the next true count, wrapping at the top.
      const next = call.trueCount >= INSURE_MAX_TRUE ? INSURE_MIN_TRUE : call.trueCount + 1;
      call = makeCall(showTrue, insureRunningRange(next, call.decksLeft).low, call.decksLeft, rng);
      break;
    }
    call = pickCall(showTrue, shoeDecks, rng);
  }
  return call;
}
