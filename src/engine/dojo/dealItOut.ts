import { CARDS_PER_DECK } from '../cards/deck';
import { trueCount } from '../counting/trueCount';
import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';

/**
 * Deal It Out — Europa Ice's level 2. The running count is a pile of chips
 * and each deck left is an empty box. The player shares the chips so every
 * box holds the same number; what one box holds is the true count. Chips that
 * cannot make another full round stay in the pile: that is rounding down.
 *
 * Only plus counts (a chip cannot be a minus), and always enough chips for at
 * least one full round, so the answer is never zero.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export interface DealPuzzle {
  /** "11/3". Two puzzles with the same key are the same puzzle. */
  readonly key: string;
  /** The running count: chips in the pile at the start. */
  readonly count: number;
  /** Decks left: the boxes. */
  readonly decks: number;
  /** The true count: what every box holds when the puzzle is solved. */
  readonly answer: number;
  /** Chips that stay in the pile. */
  readonly remainder: number;
}

/** At least this share of a stage's puzzles leave chips in the pile (when the counts allow it). */
export const DEAL_REMAINDER_SHARE = 0.5;

/** The puzzle for a running count and the decks left. The rounding is the engine's own true count. */
export function makeDealPuzzle(count: number, decks: number): DealPuzzle {
  const answer = trueCount(count, decks * CARDS_PER_DECK);
  return { key: `${count}/${decks}`, count, decks, answer, remainder: count - answer * decks };
}

/** Every puzzle a stage can ask: counts from one full round up to `maxCount`. */
export function dealPuzzlePool(decks: number, maxCount: number): DealPuzzle[] {
  const boxes = Math.max(1, Math.floor(decks));
  const top = Math.max(boxes, Math.floor(maxCount));
  const pool: DealPuzzle[] = [];
  for (let count = boxes; count <= top; count++) {
    pool.push(makeDealPuzzle(count, boxes));
  }
  return pool;
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/**
 * A stage's puzzles, dealt up front: half leave chips in the pile (more when
 * few counts come out even), no puzzle comes up twice while there are fresh
 * ones, and none ever follows itself. `avoidFirst` is a key the stage must not open with.
 */
export function dealPuzzleStage(
  decks: number,
  maxCount: number,
  count: number,
  rng: Rng = defaultRng,
  avoidFirst?: string,
): DealPuzzle[] {
  const pool = dealPuzzlePool(decks, maxCount);
  const withRemainder = Math.ceil(count * DEAL_REMAINDER_SHARE);
  // Which turns leave chips behind.
  const plan = fisherYatesShuffle(
    Array.from({ length: count }, (_, index) => index < withRemainder),
    rng,
  );
  const used = new Set<string>();
  const stage: DealPuzzle[] = [];
  let last = avoidFirst;

  for (const wantRemainder of plan) {
    const notLast = pool.filter((puzzle) => puzzle.key !== last);
    const fresh = notLast.filter((puzzle) => !used.has(puzzle.key));
    // Half the turns leave chips behind and half come out even, while there are fresh puzzles of that kind.
    const wanted = fresh.filter((puzzle) => puzzle.remainder > 0 === wantRemainder);
    const choices = [wanted, fresh, notLast, pool].find((list) => list.length > 0)!;
    const puzzle = pick(choices, rng);
    used.add(puzzle.key);
    stage.push(puzzle);
    last = puzzle.key;
  }
  return stage;
}

/** Whether the pile can still put one chip in every box. */
export function canDealRound(pile: number, boxes: readonly number[]): boolean {
  return boxes.length > 0 && pile >= boxes.length;
}

export function boxesAreEqual(boxes: readonly number[]): boolean {
  return boxes.every((box) => box === boxes[0]);
}

export type DealVerdict = 'right' | 'unequal' | 'fullRound';

/**
 * A lock-in: right only when every box holds the true count. Unequal boxes
 * are one mistake; equal boxes with a full round still in the pile another.
 */
export function judgeDeal(puzzle: DealPuzzle, boxes: readonly number[]): DealVerdict {
  if (boxes.length !== puzzle.decks || !boxesAreEqual(boxes)) {
    return 'unequal';
  }
  return boxes[0] === puzzle.answer ? 'right' : 'fullRound';
}

/** "+11", "0". */
export function dealCountLabel(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function decksLabel(decks: number): string {
  return `${decks} ${decks === 1 ? 'DECK' : 'DECKS'}`;
}

/** "RUNNING COUNT +11 · 3 DECKS LEFT" */
export function dealHeaderLine(puzzle: Pick<DealPuzzle, 'count' | 'decks'>): string {
  return `RUNNING COUNT ${dealCountLabel(puzzle.count)} · ${decksLabel(puzzle.decks)} LEFT`;
}

/** "+11 ÷ 3 = +3, 2 LEFT OVER" / "+12 ÷ 3 = +4, NONE LEFT OVER" */
export function dealSumLine(puzzle: DealPuzzle): string {
  const left = puzzle.remainder > 0 ? `${puzzle.remainder} LEFT OVER` : 'NONE LEFT OVER';
  return `${dealCountLabel(puzzle.count)} ÷ ${puzzle.decks} = ${dealCountLabel(puzzle.answer)}, ${left}`;
}

/** Why a lock-in was a strike. */
export function dealMissLine(verdict: Exclude<DealVerdict, 'right'>): string {
  return verdict === 'unequal' ? 'BOXES ARE NOT EQUAL' : 'THE PILE STILL HAS A FULL ROUND';
}

/**
 * The line under the boxes while the player works. Once the boxes are level
 * and the pile cannot go round again it says so: "2 CHIPS CAN'T GO ROUND 3
 * DECKS. LEAVE THEM."
 */
export function dealHintLine(puzzle: DealPuzzle, pile: number, boxes: readonly number[]): string {
  const dealt = boxes.some((box) => box > 0);
  if (!dealt || !boxesAreEqual(boxes) || canDealRound(pile, boxes)) {
    return 'DRAG A CHIP, OR TAP A BOX';
  }
  if (pile === 0) {
    return 'EVERY BOX IS EQUAL. LOCK IT IN.';
  }
  return `${pile} ${pile === 1 ? "CHIP CAN'T" : "CHIPS CAN'T"} GO ROUND ${decksLabel(puzzle.decks)}. ${
    pile === 1 ? 'LEAVE IT.' : 'LEAVE THEM.'
  }`;
}

/** "2 DECKS DONE. 3 DECKS NEXT." — the line between stages. */
export function dealStageDoneLine(decksByStage: readonly number[], stage: number): string {
  const done = decksByStage[stage];
  const next = decksByStage[stage + 1];
  if (done === undefined) {
    return 'STAGE DONE';
  }
  return next === undefined ? `${decksLabel(done)} DONE.` : `${decksLabel(done)} DONE. ${decksLabel(next)} NEXT.`;
}
