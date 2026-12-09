import { CARDS_PER_DECK } from '../cards/deck';
import { trueCount } from '../counting/trueCount';
import { defaultRng, Rng } from '../shoe/rng';
import type { BetterShoeLevel } from './games';

/**
 * Better Shoe — Europa Ice's level 1. Two (later three) shoes side by side,
 * each with a running count and a discard tray. The better shoe is the one
 * with the higher true count: running count ÷ decks left, rounded down. A big
 * running count means little with four decks still to come, and a small one
 * means a lot near the end of the shoe.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export interface BetterShoe {
  readonly runningCount: number;
  /** Decks still to come, in half-deck steps. */
  readonly decksLeft: number;
  /** Decks in the discard tray. */
  readonly decksDealt: number;
  /** Running count ÷ decks left, rounded down. */
  readonly trueCount: number;
}

export interface BetterShoeRound {
  readonly shoes: readonly BetterShoe[];
  /** Index of the shoe with the highest true count. */
  readonly best: number;
  /** A shoe with a bigger running count than the best one is on show. */
  readonly trap: boolean;
}

/** The share of rounds where the biggest running count is not the better shoe. */
export const BETTER_SHOE_TRAP_SHARE = 0.55;
/** Running counts stay within this either side of zero. */
export const BETTER_SHOE_MAX_COUNT = 12;
const MIN_COUNT = -6;
const HALF = 0.5;

/** The true count of a shoe, with the repo's rounding. */
export function betterShoeTrueCount(runningCount: number, decksLeft: number): number {
  return trueCount(runningCount, Math.round(decksLeft * CARDS_PER_DECK));
}

export function makeBetterShoe(runningCount: number, decksLeft: number, shoeDecks: number): BetterShoe {
  return {
    runningCount,
    decksLeft,
    decksDealt: shoeDecks - decksLeft,
    trueCount: betterShoeTrueCount(runningCount, decksLeft),
  };
}

/** Decks left a shoe may show: 1, 1½ … up to half a deck short of the full shoe. */
export function betterShoeDeckChoices(shoeDecks: number): number[] {
  const choices: number[] = [];
  for (let decks = 1; decks <= shoeDecks - HALF; decks += HALF) {
    choices.push(decks);
  }
  return choices;
}

function intBetween(low: number, high: number, rng: Rng): number {
  return low + Math.floor(rng() * (high - low + 1));
}

/**
 * A running count for a shoe with `decksDealt` in the tray: mostly positive,
 * sometimes zero or negative, and never further from zero than the cards
 * dealt could plausibly have taken it.
 */
function dealRunningCount(decksDealt: number, rng: Rng): number {
  const reach = Math.max(2, Math.min(BETTER_SHOE_MAX_COUNT, Math.round(decksDealt * 6)));
  const roll = rng();
  if (roll < 0.1) {
    return 0;
  }
  if (roll < 0.28) {
    return -intBetween(1, Math.min(-MIN_COUNT, reach), rng);
  }
  return intBetween(1, reach, rng);
}

function assemble(shoes: readonly BetterShoe[]): BetterShoeRound {
  let best = 0;
  shoes.forEach((shoe, index) => {
    if (shoe.trueCount > shoes[best].trueCount) {
      best = index;
    }
  });
  return {
    shoes,
    best,
    trap: shoes.some((shoe) => shoe.runningCount > shoes[best].runningCount),
  };
}

/** Every shoe has its own true count and its own tray, so there is one answer and something to read. */
function isFairRound(shoes: readonly BetterShoe[]): boolean {
  return shoes.every((shoe, index) =>
    shoes.every(
      (other, otherIndex) =>
        index === otherIndex || (shoe.trueCount !== other.trueCount && shoe.decksLeft !== other.decksLeft),
    ),
  );
}

export function sameBetterShoeRound(a: BetterShoeRound | null, b: BetterShoeRound | null): boolean {
  if (!a || !b || a.shoes.length !== b.shoes.length) {
    return false;
  }
  return a.shoes.every(
    (shoe, index) =>
      shoe.runningCount === b.shoes[index].runningCount && shoe.decksLeft === b.shoes[index].decksLeft,
  );
}

/** A round that is always fair, for the (never seen) case the dealer runs out of tries. */
function fallbackRound(count: number, shoeDecks: number, flip: boolean): BetterShoeRound {
  const choices = betterShoeDeckChoices(shoeDecks);
  const most = choices[choices.length - 1];
  const middle = choices[Math.floor(choices.length / 2)];
  // 1 deck left with +3 (TC +3) beats a bigger count deep in a full shoe.
  const shoes = [
    makeBetterShoe(flip ? 4 : 3, 1, shoeDecks),
    makeBetterShoe(Math.floor(most) + 1, most, shoeDecks),
    makeBetterShoe(-1, middle, shoeDecks),
  ].slice(0, count);
  return assemble(flip ? [...shoes].reverse() : shoes);
}

/**
 * Deal one round of `count` shoes. True counts never tie, a good share of
 * rounds are traps, and the round is never the same as `previous`.
 */
export function dealBetterShoeRound(
  count: number,
  shoeDecks: number,
  rng: Rng = defaultRng,
  previous: BetterShoeRound | null = null,
): BetterShoeRound {
  const choices = betterShoeDeckChoices(shoeDecks);
  const shoeCount = Math.max(2, Math.min(count, choices.length));
  const wantTrap = rng() < BETTER_SHOE_TRAP_SHARE;
  for (let attempt = 0; attempt < 400; attempt++) {
    const shoes: BetterShoe[] = [];
    for (let i = 0; i < shoeCount; i++) {
      const decksLeft = choices[Math.floor(rng() * choices.length)];
      shoes.push(makeBetterShoe(dealRunningCount(shoeDecks - decksLeft, rng), decksLeft, shoeDecks));
    }
    if (!isFairRound(shoes)) {
      continue;
    }
    const round = assemble(shoes);
    if (round.trap !== wantTrap || sameBetterShoeRound(round, previous)) {
      continue;
    }
    return round;
  }
  const round = fallbackRound(shoeCount, shoeDecks, false);
  return sameBetterShoeRound(round, previous) ? fallbackRound(shoeCount, shoeDecks, true) : round;
}

/** The round for stage `stage` of the level. */
export function dealBetterShoeStageRound(
  spec: BetterShoeLevel,
  stage: number,
  rng: Rng = defaultRng,
  previous: BetterShoeRound | null = null,
): BetterShoeRound {
  const { shoes } = spec.stages[Math.min(stage, spec.stages.length - 1)];
  return dealBetterShoeRound(shoes, spec.shoeDecks, rng, previous);
}

/** "+6", "0", "−2" (a real minus sign). */
export function formatShoeCount(value: number): string {
  if (value > 0) {
    return `+${value}`;
  }
  return value < 0 ? `−${Math.abs(value)}` : '0';
}

/** "3", "1½" — decks as the tray shows them. */
export function formatShoeDecks(decks: number): string {
  const whole = Math.floor(decks);
  const half = decks - whole >= HALF;
  if (!half) {
    return String(whole);
  }
  return whole === 0 ? '½' : `${whole}½`;
}

/** "4 DECKS LEFT", "1 DECK LEFT", "1½ DECKS LEFT". */
export function shoeDecksLeftLabel(decks: number): string {
  return `${formatShoeDecks(decks)} ${decks === 1 ? 'DECK' : 'DECKS'} LEFT`;
}

/** The sum that settles it: "+6 ÷ 3 = +2". */
export function betterShoeSum(shoe: BetterShoe): string {
  return `${formatShoeCount(shoe.runningCount)} ÷ ${formatShoeDecks(shoe.decksLeft)} = ${formatShoeCount(shoe.trueCount)}`;
}
