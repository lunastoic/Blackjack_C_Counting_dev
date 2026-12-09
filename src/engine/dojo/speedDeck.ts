import { Card, hiLoValue } from '../cards/card';
import { Rng } from '../shoe/rng';
import { createShoe } from '../shoe/shoe';
import type { SpeedDeckLevel } from './games';

/**
 * Speed Deck: one shuffled deck, flipped a card at a time with a few held
 * back. The answer is the Hi-Lo running count of the flipped cards only; the
 * stopwatch (first flip to lock-in) decides the stars.
 */
export interface SpeedDeckRound {
  /** The cards the player flips, in order. */
  readonly flipped: readonly Card[];
  /** The cards that stay face down. They are not in the count. */
  readonly held: readonly Card[];
  /** The Hi-Lo running count of `flipped`. */
  readonly count: number;
}

/** The reel's range for the final count. */
export const SPEED_DECK_REEL = { min: -20, max: 20 } as const;

/** The Hi-Lo running count of `cards`. */
export function speedDeckCount(cards: readonly Card[]): number {
  return cards.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
}

/** Shuffles a fresh deck and holds the last `spec.heldBack` cards back. */
export function buildSpeedDeck(spec: SpeedDeckLevel, rng: Rng): SpeedDeckRound {
  const deck = createShoe(1, rng).cards;
  const heldBack = Math.max(0, Math.min(deck.length - 1, Math.round(spec.heldBack)));
  const flipped = deck.slice(0, deck.length - heldBack);
  return { flipped, held: deck.slice(deck.length - heldBack), count: speedDeckCount(flipped) };
}

/**
 * The stopwatch in whole tenths of a second, rounded down. The screen shows
 * this number and the stars are scored on it, so the two always agree.
 */
export function speedDeckTenths(elapsedMs: number): number {
  return Math.max(0, Math.floor(elapsedMs / 100));
}

/** "27.4" */
export function speedDeckSeconds(elapsedMs: number): string {
  return (speedDeckTenths(elapsedMs) / 10).toFixed(1);
}

/**
 * Stars for one round. A wrong count scores nothing. A right count inside
 * the first limit (40.0 counts) is one star; under the second is two; under
 * the third is three.
 */
export function speedDeckStars(spec: SpeedDeckLevel, right: boolean, elapsedMs: number): number {
  if (!right) {
    return 0;
  }
  const tenths = speedDeckTenths(elapsedMs);
  const [one, two, three] = spec.starSeconds;
  if (tenths > one * 10) {
    return 0;
  }
  if (tenths < three * 10) {
    return 3;
  }
  return tenths < two * 10 ? 2 : 1;
}

/** The level's stars: the best round. */
export function speedDeckBestStars(roundStars: readonly number[]): number {
  return roundStars.reduce((best, stars) => Math.max(best, stars), 0);
}
