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

export type GameLevel =
  | ChartFillLevel
  | PaintDoublesLevel
  | PullApartLevel
  | SortHandsLevel
  | ShoeCountLevel;

export type GameName = GameLevel['game'];

/** Stages (one per star) a game runs through. */
export function gameStageCount(spec: GameLevel): number {
  switch (spec.game) {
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
