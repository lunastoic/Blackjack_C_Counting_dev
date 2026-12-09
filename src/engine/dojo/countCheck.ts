import { Card, hiLoValue, withVisibility } from '../cards/card';
import { createDeck } from '../cards/deck';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';

/**
 * The count check that closes maps 2's game levels: ten cards, two at a time,
 * and after each pair the running count is set on a line. It keeps the count
 * in the player's hands while the map teaches strategy.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

/** Pairs in one check, and the cards in each. */
export const COUNT_CHECK_PAIRS = 5;
export const COUNT_CHECK_GROUP = 2;
/** The count line runs from −this to +this; a check never leaves it. */
export const COUNT_CHECK_BOUND = 5;

export interface CountCheckStep {
  readonly cards: readonly Card[];
  /** The running count once these cards are in. */
  readonly count: number;
}

/** Ten cards off a shuffled deck, in pairs, re-dealt until the count stays on the line. */
export function makeCountCheck(rng: Rng = defaultRng): CountCheckStep[] {
  const needed = COUNT_CHECK_PAIRS * COUNT_CHECK_GROUP;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const cards = fisherYatesShuffle(createDeck(), rng)
      .slice(0, needed)
      .map((card) => withVisibility(card, 'faceUp'));
    const steps: CountCheckStep[] = [];
    let count = 0;
    for (let index = 0; index < needed; index += COUNT_CHECK_GROUP) {
      const group = cards.slice(index, index + COUNT_CHECK_GROUP);
      count += group.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
      steps.push({ cards: group, count });
    }
    if (steps.every((step) => Math.abs(step.count) <= COUNT_CHECK_BOUND)) {
      return steps;
    }
  }
  // Ten cards cannot run past ±10, and almost every deal stays inside ±5.
  throw new Error('makeCountCheck: no deal stayed on the count line');
}

/** The tick on the line nearest to `share` (0 = far left, 1 = far right). */
export function countCheckValueAt(share: number): number {
  const clamped = Math.min(1, Math.max(0, share));
  return Math.round(clamped * COUNT_CHECK_BOUND * 2) - COUNT_CHECK_BOUND;
}

/** Where `count` sits on the line, 0 to 1. */
export function countCheckShare(count: number): number {
  return (count + COUNT_CHECK_BOUND) / (COUNT_CHECK_BOUND * 2);
}
