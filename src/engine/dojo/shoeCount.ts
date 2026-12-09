import { CARDS_PER_DECK } from '../cards/deck';
import { defaultRng, Rng } from '../shoe/rng';
import type { ShoeCountLevel } from './games';
import { buildTableScript, QuestionKind, StreamFrame, TableCountLevel, trueCountFromDecks, decksRemainingEstimate } from './training';
import { betOrWalkUnits, betUnitsForTrueCount } from '../betting/betRamp';

/**
 * Shoe Run — the table before each boss. The shoe deals and plays itself;
 * the player only counts. Check stops on the way ask the level's questions
 * and show where a count slipped; the last stop, at a random card near the
 * end, asks for the running count alone.
 *
 * Stars: the final count right is the first star, and each check stop
 * answered right adds one. A wrong final count earns nothing.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export interface ShoeCountAsk {
  readonly kind: QuestionKind;
  readonly correct: number;
}

export interface ShoeCountStop {
  /** The frame the deal pauses on. */
  readonly frameIndex: number;
  readonly asks: readonly ShoeCountAsk[];
  readonly final: boolean;
}

export interface ShoeCountPlan {
  /** The deal, cut off at the final stop. */
  readonly frames: readonly StreamFrame[];
  /** Check stops in order, then the final stop. */
  readonly stops: readonly ShoeCountStop[];
  readonly totalCards: number;
}

/** Check stops keep at least this share of the shoe between them. */
const MIN_STOP_GAP = 0.12;

function tableSpec(spec: ShoeCountLevel, totalCards: number): TableCountLevel {
  return {
    mode: 'tableCount',
    level: spec.level,
    title: spec.title,
    brief: spec.brief,
    speed: spec.speed,
    deckCount: spec.deckCount,
    seats: spec.seats,
    play: 'strategy',
    cardBudget: totalCards,
    checkpoints: 0,
    questions: ['runningCount'],
    questionOrder: 'alternate',
    pass: { minCorrect: 0, maxRunningCountMisses: 0 },
    answerInput: 'entry',
    showDeckScale: false,
    distractions: false,
    exam: false,
  };
}

/** The first frame at or after `cards` drawn that shows a card (never past the end). */
function frameAtCards(frames: readonly StreamFrame[], cards: number): number {
  const index = frames.findIndex((frame) => frame.card !== null && frame.cardsDrawn >= cards);
  if (index >= 0) {
    return index;
  }
  for (let last = frames.length - 1; last >= 0; last -= 1) {
    if (frames[last].card !== null) {
      return last;
    }
  }
  return Math.max(0, frames.length - 1);
}

function ask(kind: QuestionKind, frame: StreamFrame, walk = false): ShoeCountAsk {
  const decks = decksRemainingEstimate(frame.cardsRemaining);
  const trueCount = trueCountFromDecks(frame.runningCount, decks);
  switch (kind) {
    case 'runningCount':
      return { kind, correct: frame.runningCount };
    case 'decksRemaining':
      return { kind, correct: decks };
    case 'trueCount':
      return { kind, correct: trueCount };
    case 'betUnits':
      return { kind, correct: walk ? betOrWalkUnits(trueCount) : betUnitsForTrueCount(trueCount) };
    case 'insurance':
      throw new Error('Shoe Run does not ask insurance');
  }
}

/** Shares of the shoe for the check stops: random inside the zone, in order, kept apart. */
export function shoeCountCheckShares(spec: ShoeCountLevel, random: Rng = defaultRng): number[] {
  const { min, max } = spec.checkZone;
  const span = max - min;
  const gap = spec.checks > 1 ? Math.min(MIN_STOP_GAP, span / spec.checks) : 0;
  // Draw inside the zone shrunk by the gaps, sort, then spread the gaps back in.
  const free = span - gap * (spec.checks - 1);
  return Array.from({ length: spec.checks }, () => random() * free)
    .sort((a, b) => a - b)
    .map((offset, index) => min + offset + gap * index);
}

export function buildShoeCount(spec: ShoeCountLevel, rng: Rng = defaultRng, random: Rng = rng): ShoeCountPlan {
  const totalCards = spec.deckCount * CARDS_PER_DECK;
  const script = buildTableScript(tableSpec(spec, totalCards), rng, random);

  const finalShare = spec.finalZone.min + random() * (spec.finalZone.max - spec.finalZone.min);
  const finalFrame = frameAtCards(script.frames, Math.round(totalCards * finalShare));
  const frames = script.frames.slice(0, finalFrame + 1);

  const checkFrames = shoeCountCheckShares(spec, random)
    .map((share) => frameAtCards(frames, Math.round(totalCards * share)))
    // Two shares can land on one frame in a short shoe; a stop is asked once.
    .filter((frame, index, all) => frame < finalFrame && all.indexOf(frame) === index);

  return {
    frames,
    stops: [
      ...checkFrames.map((frameIndex) => ({
        frameIndex,
        asks: spec.checkAsks.map((kind) => ask(kind, frames[frameIndex], spec.walk)),
        final: false,
      })),
      { frameIndex: finalFrame, asks: [ask('runningCount', frames[finalFrame])], final: true },
    ],
    totalCards,
  };
}

/** Stars for a finished shoe: nothing without the final count; then one, plus one per check stop right. */
export function shoeCountStars(finalRight: boolean, checksRight: number): number {
  return finalRight ? Math.min(3, 1 + checksRight) : 0;
}
