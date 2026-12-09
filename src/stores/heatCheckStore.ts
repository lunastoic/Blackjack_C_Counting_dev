import { create } from 'zustand';
import type { HeatCheckLevel } from '../engine/dojo';
import { dealHeatCards, HeatCard, heatFeedbackLine, HeatVerdict } from '../engine/dojo/heatCheck';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Heat Check — Kepler Fortune's level 4. One stage per star; things a player
 * might do slide down a lane and the front one is live. There is no clock.
 * The right bin counts one toward the stage; a wrong bin is a strike and the
 * card's reason is shown. A missed card is not replaced: the lane just keeps
 * dealing until the stage has its right answers.
 */

/** A card on the lane. */
export interface QueuedHeatCard extends HeatCard {
  /** Unique on the lane (the card's own `id` is its place in the list). */
  readonly key: number;
}

/** What the last answer came to. It stays up until the next answer. */
export interface HeatResult {
  readonly cardKey: number;
  readonly picked: HeatVerdict;
  readonly correct: HeatVerdict;
  readonly right: boolean;
  /** "YES: LOOKS NORMAL." after a right bin; the card's `why` after a wrong one. */
  readonly line: string;
  readonly serial: number;
}

export type HeatTally = Readonly<Record<HeatVerdict, number>>;

export interface HeatCheckState extends GameCoreState<HeatCheckLevel> {
  /** The cards still to come; the first is the live one. It is topped up as it runs short. */
  readonly queue: readonly QueuedHeatCard[];
  /** Cards sorted right into each bin this stage. */
  readonly tally: HeatTally;
  readonly result: HeatResult | null;
  /** The beat after an answer: the right bin is lit and no answer is taken. */
  readonly judging: boolean;
  /** Put the front card in a bin. Returns whether it belonged there. */
  readonly sort: (bin: HeatVerdict) => boolean;
}

/** How long the right bin stays lit after a right answer, and after a miss (longer: there is a reason to read). */
export const HEAT_RIGHT_BEAT_MS = 500;
export const HEAT_MISS_BEAT_MS = 2200;
/** The lane is topped up when fewer cards than this are left, this many at a time. */
export const HEAT_QUEUE_MIN = 3;
export const HEAT_TOP_UP = 4;

const EMPTY_TALLY: HeatTally = { normal: 0, noticed: 0 };

let rng: Rng = defaultRng;
let cardSerial = 0;
let resultSerial = 0;

/** Deterministic deals for tests. Pass nothing to restore the default. */
export function __setHeatCheckRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function queued(card: HeatCard): QueuedHeatCard {
  cardSerial += 1;
  return { ...card, key: cardSerial };
}

export const useHeatCheckStore = create<HeatCheckState>()((set, get) => {
  /** Cards answered this run: later stages prefer the others. */
  let seen = new Set<string>();
  /** Cards dealt this stage: none comes twice in a stage. */
  let dealt = new Set<string>();

  /** The verdicts dealt this stage, in order, so a run of one verdict does not cross a top-up. */
  let order: HeatVerdict[] = [];

  function deal(count: number): QueuedHeatCard[] {
    const cards = dealHeatCards(count, rng, { seen, exclude: dealt, tail: order });
    for (const card of cards) {
      dealt.add(card.id);
      order.push(card.verdict);
    }
    return cards.map(queued);
  }

  function show(front: QueuedHeatCard, picked: HeatVerdict): void {
    resultSerial += 1;
    seen.add(front.id);
    set({
      judging: true,
      result: {
        cardKey: front.key,
        picked,
        correct: front.verdict,
        right: picked === front.verdict,
        line: heatFeedbackLine(front, picked),
        serial: resultSerial,
      },
    });
  }

  /** The beat is over: the front card leaves and the next one is live. */
  function advance(): void {
    const { queue: before, target, progress } = get();
    let queue = before.slice(1);
    // Only a stage with misses needs more than it was dealt.
    if (queue.length < Math.min(HEAT_QUEUE_MIN, target - progress)) {
      queue = [...queue, ...deal(HEAT_TOP_UP)];
    }
    set({ queue, judging: false });
  }

  const core = createGameCore<HeatCheckLevel, HeatCheckState>(
    set,
    get,
    {
      game: 'heatCheck',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec) => {
        dealt = new Set<string>();
        order = [];
        return { queue: deal(spec.perStage), tally: EMPTY_TALLY, result: null, judging: false };
      },
      idle: () => {
        seen = new Set<string>();
        dealt = new Set<string>();
        order = [];
        return { queue: [], tally: EMPTY_TALLY, result: null, judging: false };
      },
      nextStageMs: 1400,
    },
    { mapId: 6, level: 4 },
  );

  return {
    ...core.initial,
    ...core.actions,
    queue: [],
    tally: EMPTY_TALLY,
    result: null,
    judging: false,

    sort: (bin) => {
      const { status, judging, queue, tally } = get();
      const front = queue[0];
      if (status !== 'playing' || judging || !front) {
        return false;
      }
      show(front, bin);
      if (bin !== front.verdict) {
        // A strike. The card is not replaced; its reason stays up for a beat.
        if (core.strike()) {
          core.schedule(advance, HEAT_MISS_BEAT_MS);
        }
        return false;
      }
      set({ tally: { ...tally, [bin]: tally[bin] + 1 } });
      // The last card of a stage ends it here; the core takes it from there.
      if (core.right() === 'playing') {
        core.schedule(advance, HEAT_RIGHT_BEAT_MS);
      }
      return true;
    },
  };
});
