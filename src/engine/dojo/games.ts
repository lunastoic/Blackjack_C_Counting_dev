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
  /** A bet asked at a true count of −2 or lower is WALK (answered as 0 units). */
  readonly walk?: boolean;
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

/**
 * Build the Ramp: a step for each true count. Stack chips on every step
 * until each holds its bet (true count take one off, 1 to 8 units), then
 * tap DONE. One ramp per star.
 */
export interface BuildRampLevel extends GameBase {
  readonly game: 'buildRamp';
  /** One ramp per star: the true counts on its steps, and whether they come shuffled. */
  readonly stages: readonly { readonly from: number; readonly to: number; readonly shuffled: boolean }[];
}

/**
 * Make the Bet: a bankroll and a true count. One unit is the bankroll
 * ÷ 1,000; push real chip colours into the circle until the money is right.
 */
export interface MakeBetLevel extends GameBase {
  readonly game: 'makeBet';
  readonly perStage: number;
  /** One per star: the bankrolls a bet may be asked on. */
  readonly stages: readonly { readonly bankrolls: readonly number[] }[];
  /** Chip values on offer, in dollars, lowest first. */
  readonly chips: readonly number[];
}

/**
 * Ride the Count: the true count moves across the screen like a line on a
 * chart. Slide the bet lever so the bet always matches it; at `walkAt` or
 * lower the right place for the lever is WALK.
 */
export interface RideCountLevel extends GameBase {
  readonly game: 'rideCount';
  /** How long one ride (one star) lasts. */
  readonly rideMs: number;
  /** Share of the ride the lever must be in step for the ride to count. */
  readonly inStepShare: number;
  /** Out of step for this long in one go is a strike. */
  readonly strikeAfterMs: number;
  /** True count at or under which the bet is to walk away. */
  readonly walkAt: number;
  /** How often the count moves, per star: slower first. */
  readonly stepMs: readonly number[];
}

/**
 * Insure or Pass: the dealer shows an Ace. Push the chip onto the insurance
 * line at a true count of +3 or higher, flick it away below that.
 */
export interface InsureOrPassLevel extends GameBase {
  readonly game: 'insureOrPass';
  readonly perStage: number;
  readonly deckCount: DeckCount;
  /** One per star: whether the true count is given (else running count and decks left), and the clock. */
  readonly stages: readonly { readonly showTrue: boolean; readonly answerMs?: number }[];
}

/**
 * Match the Seven: seven hand tiles and a count line from 0 to +4. Drop each
 * hand on the true count where its play changes.
 */
export interface MatchSevenLevel extends GameBase {
  readonly game: 'matchSeven';
  /** One board per star: whether tiles carry their play label, and a clock for the whole board. */
  readonly stages: readonly { readonly labels: boolean; readonly clockMs?: number }[];
}

/**
 * Patch the Chart: the chart you know with a true count on top. Drop S and D
 * patches on the few boxes that change at that count; leave the rest alone.
 */
export interface PatchChartLevel extends GameBase {
  readonly game: 'patchChart';
  readonly deckCount: DeckCount;
  readonly boardsPerStage: number;
  /** Stars (stages) in the run. */
  readonly stageCount: number;
}

/**
 * Chart or Change: hands slide down, each with a count. Drop it in CHART
 * PLAY if it plays as normal, or CHANGE IT if the count has reached its number.
 */
export interface ChartOrChangeLevel extends GameBase {
  readonly game: 'chartOrChange';
  readonly deckCount: DeckCount;
  readonly perStage: number;
  /** Share of hands whose play changes. */
  readonly changeShare: number;
  readonly stages: readonly {
    /** The true count is printed on the hand (else running count and a tray). */
    readonly showTrue: boolean;
    readonly answerMs: number;
    /** Hands that are not count plays at all are mixed in. */
    readonly plainHands: boolean;
  }[];
}

/**
 * Speed Deck: one deck flipped a card at a time with a few held back. Set
 * the final count on the reel; the stopwatch decides the stars.
 */
export interface SpeedDeckLevel extends GameBase {
  readonly game: 'speedDeck';
  /** Fresh decks in the run. The best round sets the stars. */
  readonly rounds: number;
  /** Cards held back, so the deck does not have to end on 0. */
  readonly heldBack: number;
  /** A right count inside these many seconds earns 1, 2 and 3 stars. */
  readonly starSeconds: readonly [number, number, number];
}

/**
 * Zero Hunt: a full round on the table. Tap every hand that adds to 0 so it
 * fades, then count only what is still lit and set the total on the reel.
 */
export interface ZeroHuntLevel extends GameBase {
  readonly game: 'zeroHunt';
  readonly perStage: number;
  /** Hands on the table (the dealer's included) for each star's stage. */
  readonly seatsByStage: readonly number[];
  /** The meter that drains while the cards are out, per stage. */
  readonly meterMs: readonly number[];
}

/**
 * Add On: you hold the count so far while the old cards lie face down. A
 * few new cards land; add only those and set the new total on the reel.
 */
export interface AddOnLevel extends GameBase {
  readonly game: 'addOn';
  readonly perStage: number;
  readonly stages: readonly {
    readonly minCards: number;
    readonly maxCards: number;
    /** The count so far is shown only this long at the start of the stage, then hidden. */
    readonly peekMs?: number;
  }[];
}

/**
 * Heat Check: things a player might do at the table slide down. Sort each
 * into LOOKS NORMAL or GETS NOTICED.
 */
export interface HeatCheckLevel extends GameBase {
  readonly game: 'heatCheck';
  readonly perStage: number;
  readonly stageCount: number;
}

/**
 * Pitch Table: a hand-dealt game where the other players' cards stay face
 * down until a hand busts or is settled. Keep the running count through the
 * bursts; a count check comes every few rounds.
 */
export interface PitchTableLevel extends GameBase {
  readonly game: 'pitchTable';
  readonly deckCount: DeckCount;
  readonly seats: number;
  readonly rounds: number;
  /** A count check after every this many rounds. */
  readonly checkEvery: number;
  /** How long a settled hand stays face up before it is scooped. */
  readonly flipMs: number;
}

export type GameLevel =
  | SpeedDeckLevel
  | ZeroHuntLevel
  | AddOnLevel
  | HeatCheckLevel
  | PitchTableLevel
  | InsureOrPassLevel
  | MatchSevenLevel
  | PatchChartLevel
  | ChartOrChangeLevel
  | BetterShoeLevel
  | BuildRampLevel
  | MakeBetLevel
  | RideCountLevel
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
    case 'patchChart':
    case 'heatCheck':
      return spec.stageCount;
    case 'zeroHunt':
      return spec.seatsByStage.length;
    case 'addOn':
      return spec.stages.length;
    case 'speedDeck':
    case 'pitchTable':
      // One run, scored at the end like the Shoe Run.
      return 1;
    case 'insureOrPass':
    case 'matchSeven':
    case 'chartOrChange':
    case 'buildRamp':
    case 'makeBet':
    case 'betterShoe':
    case 'countGrid':
    case 'trayGrid':
      return spec.stages.length;
    case 'dealItOut':
      return spec.decksByStage.length;
    case 'rideCount':
      return spec.stepMs.length;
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
