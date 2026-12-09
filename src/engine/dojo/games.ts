import type { DeckCount } from '../shoe/shoe';
import type { QuestionKind, SpeedPreset } from './training';

/**
 * The hands-on games — the levels of maps 2 to 6 that are boards to touch
 * rather than questions to answer. Every one is `mode: 'game'` with a `game`
 * name, runs on the shared core (`stores/miniGameCore.ts`) and is drawn inside
 * the simple level shell: one stage per star, strikes for the whole run.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

interface GameBase {
  readonly mode: 'game';
  readonly level: number;
  readonly title: string;
  /** One or two sentences: what the level is. */
  readonly brief: string;
  /** Three short lines for the clipboard's "Your mission". */
  readonly mission: readonly [string, string, string];
  /** The clipboard photo's caption, e.g. "S OR H?". */
  readonly tag: string;
  readonly speed: SpeedPreset;
  /** Misses the run survives; one more ends it. */
  readonly strikes: number;
  /** What a stage counts, as the progress line says it: "ROWS", "PAIRS". */
  readonly unit: string;
  /** Ends with the count check: ten cards, two at a time. */
  readonly countCheck?: boolean;
}

/** Chart Fill: drag S and H tiles into the gaps of a piece of the chart. */
export interface ChartFillLevel extends GameBase {
  readonly game: 'chartFill';
  readonly deckCount: DeckCount;
  /** One board per stage. */
  readonly boards: readonly ('hard' | 'soft')[];
  /** Gaps cut into each row. */
  readonly gapsPerRow: number;
}

/** Paint the Doubles: swipe along each row to paint the boxes where you double. */
export interface PaintDoublesLevel extends GameBase {
  readonly game: 'paintDoubles';
  readonly deckCount: DeckCount;
  /** One set of rows per stage: hard 8–11, soft A2–A7, then both shuffled. */
  readonly stages: readonly ('hard' | 'soft' | 'mixed')[];
}

/** Pull Apart: a pair against the dealer's card — pull apart to split, push together to keep. */
export interface PullApartLevel extends GameBase {
  readonly game: 'pullApart';
  readonly deckCount: DeckCount;
  readonly pairsPerStage: number;
  /** Each answer's time on the meter (ms), per stage. */
  readonly answerMs: readonly number[];
}

/** Sort the Hands: drag each hand into HIT, STAND, DOUBLE or SPLIT. */
export interface SortHandsLevel extends GameBase {
  readonly game: 'sortHands';
  readonly deckCount: DeckCount;
  readonly waves: number;
  readonly handsPerWave: number;
  /** Each hand's time on the meter (ms), first wave and last. */
  readonly answerMsStart: number;
  readonly answerMsEnd: number;
}

/**
 * Shoe Run: a table that deals and plays itself while the player only counts.
 * It pauses for check stops on the way, then stops for good at a random card
 * near the end of the shoe and asks for the running count.
 */
export interface ShoeCountLevel extends GameBase {
  readonly game: 'shoeCount';
  readonly deckCount: DeckCount;
  readonly seats: number;
  /** Check stops on the way, at random cards between `checkZone` shares of the shoe. */
  readonly checks: number;
  readonly checkZone: { readonly min: number; readonly max: number };
  /** What a check stop asks, in order. The final stop always asks the running count alone. */
  readonly checkAsks: readonly QuestionKind[];
  /** The final stop lands at a random card between these shares of the shoe. */
  readonly finalZone: { readonly min: number; readonly max: number };
}

/**
 * Better Shoe: two (later three) shoes side by side, each with a running
 * count and a discard tray. Tap the one with the highest true count.
 */
export interface BetterShoeLevel extends GameBase {
  readonly game: 'betterShoe';
  /** Right answers that finish a stage. */
  readonly perStage: number;
  /** One per star: how many shoes to choose from, and whether decks left is printed. */
  readonly stages: readonly { readonly shoes: 2 | 3; readonly showDecks: boolean }[];
  /** Size of the shoes on show, in decks. */
  readonly shoeDecks: DeckCount;
}

/**
 * Deal It Out: the running count is a pile of chips, each deck left a box.
 * Share the chips so every box holds the same; one box is the true count,
 * and what can't make another round stays in the pile.
 */
export interface DealItOutLevel extends GameBase {
  readonly game: 'dealItOut';
  readonly puzzlesPerStage: number;
  /** Decks left (boxes) for each star's stage. */
  readonly decksByStage: readonly number[];
  /** The largest running count (chips in the pile). */
  readonly maxCount: number;
}

/**
 * Count Grid: running counts down the side, decks left across the top, each
 * box the true count. Drag number tiles into the gaps. With `trays` the top
 * row is pictures of a discard tray instead of numbers (Tray Grid).
 */
export interface CountGridLevel extends GameBase {
  readonly game: 'countGrid' | 'trayGrid';
  readonly boardsPerStage: number;
  readonly stages: readonly {
    /** Half decks across the top. */
    readonly halfDecks: boolean;
    /** Minus counts down the side. */
    readonly negatives: boolean;
    /** Tray Grid only: the shoe the trays belong to, and whether they carry deck marks. */
    readonly trayDecks?: DeckCount;
    readonly trayMarks?: boolean;
  }[];
}

export type GameLevel =
  | BetterShoeLevel
  | DealItOutLevel
  | CountGridLevel
  | ChartFillLevel
  | PaintDoublesLevel
  | PullApartLevel
  | SortHandsLevel
  | ShoeCountLevel;

export type GameName = GameLevel['game'];

/** Stages (one per star) a game runs through. */
export function gameStageCount(spec: GameLevel): number {
  switch (spec.game) {
    case 'betterShoe':
    case 'countGrid':
    case 'trayGrid':
      return spec.stages.length;
    case 'dealItOut':
      return spec.decksByStage.length;
    case 'chartFill':
      return spec.boards.length;
    case 'paintDoubles':
      return spec.stages.length;
    case 'pullApart':
      return 3;
    case 'sortHands':
      return spec.waves;
    case 'shoeCount':
      // One run: the final count is the first star, each check stop another.
      return 1;
  }
}

/**
 * Chart Fill has two boards, so its third star is the clean run: both boards
 * filled without a strike.
 */
export function hasCleanRunStar(spec: GameLevel): boolean {
  return spec.game === 'chartFill';
}
