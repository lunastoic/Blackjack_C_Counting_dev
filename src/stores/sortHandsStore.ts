import { create } from 'zustand';
import type { PlayerAction } from '../engine/blackjack/rules';
import type { SortHandsLevel } from '../engine/dojo';
import {
  dealSortHand,
  dealSortWave,
  sortFeedbackLine,
  SortHand,
  sortHandsAnswerMs,
} from '../engine/dojo/sortHands';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Sort the Hands — Io Inferno's level 4. One wave per stage; each wave is a
 * queue dealt up front. The front hand is live, on a clock. A right bin
 * counts one toward the wave; a wrong bin or a run-out clock is a strike, and
 * that hand is swapped for a fresh one at the back of the queue.
 */

/** A hand on the lane. */
export interface QueuedSortHand extends SortHand {
  readonly id: number;
}

/** What the last answer came to. It stays up until the next answer. */
export interface SortResult {
  readonly handId: number;
  /** The bin picked; null when the clock ran out. */
  readonly picked: PlayerAction | null;
  readonly correct: PlayerAction;
  readonly right: boolean;
  /** "YES: STAND." / "NO: 12 AGAINST 3 IS A HIT." */
  readonly line: string;
  readonly serial: number;
}

export type SortTally = Readonly<Record<PlayerAction, number>>;

export interface SortHandsState extends GameCoreState<SortHandsLevel> {
  /** The wave's hands still to sort; the first is the live one. */
  readonly queue: readonly QueuedSortHand[];
  /** Hands sorted right into each bin this wave. */
  readonly tally: SortTally;
  readonly result: SortResult | null;
  /** The beat after an answer: the right bin is lit and no answer is taken. */
  readonly judging: boolean;
  /** Each hand's time this wave (ms). */
  readonly answerMs: number;
  /** Put the front hand in a bin. Returns whether it belonged there. */
  readonly sort: (bin: PlayerAction) => boolean;
}

/** How long the right bin stays lit after a right answer, and after a miss (longer: there is a line to read). */
export const SORT_RIGHT_BEAT_MS = 700;
export const SORT_MISS_BEAT_MS = 1000;
/** A new front hand slides into place before its clock starts. */
export const SORT_SLIDE_MS = 260;

const EMPTY_TALLY: SortTally = { hit: 0, stand: 0, double: 0, split: 0 };

let rng: Rng = defaultRng;
let handSerial = 0;
let resultSerial = 0;

/** Deterministic waves for tests. Pass nothing to restore the default. */
export function __setSortHandsRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function queued(hand: SortHand): QueuedSortHand {
  handSerial += 1;
  return { ...hand, id: handSerial };
}

export const useSortHandsStore = create<SortHandsState>()((set, get) => {
  let clockStart: ReturnType<typeof setTimeout> | undefined;
  /** The last hand shown, so a new wave does not open with it. */
  let lastKey: string | undefined;

  /** Start the front hand's clock once it has slid into place. */
  function armClock(): void {
    core.cancel(clockStart);
    clockStart = core.schedule(() => {
      clockStart = undefined;
      const { status, judging, queue, answerMs } = get();
      if (status === 'playing' && !judging && queue.length > 0) {
        core.startClock(answerMs, () => miss(null));
      }
    }, SORT_SLIDE_MS);
  }

  function disarmClock(): void {
    core.cancel(clockStart);
    clockStart = undefined;
    core.stopClock();
  }

  function show(front: QueuedSortHand, picked: PlayerAction | null): void {
    resultSerial += 1;
    lastKey = front.key;
    set({
      judging: true,
      result: {
        handId: front.id,
        picked,
        correct: front.answer,
        right: picked === front.answer,
        line: sortFeedbackLine(front, picked),
        serial: resultSerial,
      },
    });
  }

  /** The beat is over: the next hand is live. */
  function advance(queue: readonly QueuedSortHand[]): void {
    set({ queue, judging: false });
    armClock();
  }

  /** A wrong bin (or no bin in time): a strike, and a fresh hand for the same bin joins the back. */
  function miss(picked: PlayerAction | null): void {
    const { queue, spec } = get();
    const front = queue[0];
    if (!front || !spec) {
      return;
    }
    show(front, picked);
    if (!core.strike()) {
      return;
    }
    core.schedule(() => {
      const rest = get().queue.slice(1);
      const avoid = new Set([front.key, ...rest.map((hand) => hand.key)]);
      advance([...rest, queued(dealSortHand(spec.deckCount, rng, { answer: front.answer, avoid }))]);
    }, SORT_MISS_BEAT_MS);
  }

  const core = createGameCore<SortHandsLevel, SortHandsState>(
    set,
    get,
    {
      game: 'sortHands',
      stageTarget: (spec) => spec.handsPerWave,
      startStage: (spec, stage) => {
        armClock();
        return {
          queue: dealSortWave(spec.deckCount, spec.handsPerWave, rng, lastKey).map(queued),
          tally: EMPTY_TALLY,
          result: null,
          judging: false,
          answerMs: sortHandsAnswerMs(spec, stage),
        };
      },
      idle: () => {
        clockStart = undefined;
        lastKey = undefined;
        return { queue: [], tally: EMPTY_TALLY, result: null, judging: false, answerMs: 0 };
      },
      nextStageMs: 1400,
    },
    { mapId: 2, level: 4 },
  );

  return {
    ...core.initial,
    ...core.actions,
    queue: [],
    tally: EMPTY_TALLY,
    result: null,
    judging: false,
    answerMs: 0,

    sort: (bin) => {
      const { status, judging, queue, tally } = get();
      const front = queue[0];
      if (status !== 'playing' || judging || !front) {
        return false;
      }
      disarmClock();
      if (bin !== front.answer) {
        miss(bin);
        return false;
      }
      show(front, bin);
      set({ tally: { ...tally, [bin]: tally[bin] + 1 } });
      // The last hand of a wave ends the stage here; the core takes it from there.
      if (core.right() === 'playing') {
        core.schedule(() => advance(get().queue.slice(1)), SORT_RIGHT_BEAT_MS);
      }
      return true;
    },
  };
});
