import { create } from 'zustand';
import type { ChartOrChangeLevel } from '../engine/dojo';
import {
  ChangeBin,
  changeFeedbackLine,
  ChangeHand,
  dealChangeHands,
} from '../engine/dojo/chartOrChange';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Chart or Change — Titan Mirage's level 4. One stage per star; hands are
 * dealt in blocks and slide down a lane. The front hand is live, on a clock.
 * The right bin counts one toward the stage; a wrong bin or a run-out clock
 * is a strike. A missed hand is not replaced: the lane just keeps dealing
 * until the stage has its right answers.
 */

/** A hand on the lane. */
export interface QueuedChangeHand extends ChangeHand {
  readonly id: number;
}

/** What the last answer came to. It stays up until the next answer. */
export interface ChangeResult {
  readonly handId: number;
  /** The bin picked; null when the clock ran out. */
  readonly picked: ChangeBin | null;
  readonly correct: ChangeBin;
  readonly right: boolean;
  /** "YES: CHANGE IT." / "15 V 10 STANDS AT +4. +3 IS CHART PLAY." */
  readonly line: string;
  readonly serial: number;
}

export type ChangeTally = Readonly<Record<ChangeBin, number>>;

export interface ChartOrChangeState extends GameCoreState<ChartOrChangeLevel> {
  /** The hands still to come; the first is the live one. It is topped up as it runs short. */
  readonly queue: readonly QueuedChangeHand[];
  /** Hands sorted right into each bin this stage. */
  readonly tally: ChangeTally;
  readonly result: ChangeResult | null;
  /** The beat after an answer: the right bin is lit and no answer is taken. */
  readonly judging: boolean;
  /** Each hand's time this stage (ms). */
  readonly answerMs: number;
  /** The true count is printed on the hand (else the running count and a tray). */
  readonly showTrue: boolean;
  /** Put the front hand in a bin. Returns whether it belonged there. */
  readonly sort: (bin: ChangeBin) => boolean;
}

/** How long the right bin stays lit after a right answer, and after a miss (longer: there is a line to read). */
export const CHANGE_RIGHT_BEAT_MS = 700;
export const CHANGE_MISS_BEAT_MS = 1900;
/** A new front hand slides into place before its clock starts. */
export const CHANGE_SLIDE_MS = 260;
/** The lane is topped up with another block when fewer hands than this are left. */
export const CHANGE_QUEUE_MIN = 3;

const EMPTY_TALLY: ChangeTally = { chart: 0, change: 0 };

let rng: Rng = defaultRng;
let handSerial = 0;
let resultSerial = 0;

/** Deterministic deals for tests. Pass nothing to restore the default. */
export function __setChartOrChangeRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function queued(hand: ChangeHand): QueuedChangeHand {
  handSerial += 1;
  return { ...hand, id: handSerial };
}

export const useChartOrChangeStore = create<ChartOrChangeState>()((set, get) => {
  let clockStart: ReturnType<typeof setTimeout> | undefined;
  /** The last hand shown, so the next block does not open with it. */
  let lastHandKey: string | undefined;

  /** Start the front hand's clock once it has slid into place. */
  function armClock(): void {
    core.cancel(clockStart);
    clockStart = core.schedule(() => {
      clockStart = undefined;
      const { status, judging, queue, answerMs } = get();
      if (status === 'playing' && !judging && queue.length > 0) {
        core.startClock(answerMs, () => miss(null));
      }
    }, CHANGE_SLIDE_MS);
  }

  function disarmClock(): void {
    core.cancel(clockStart);
    clockStart = undefined;
    core.stopClock();
  }

  function show(front: QueuedChangeHand, picked: ChangeBin | null): void {
    resultSerial += 1;
    set({
      judging: true,
      result: {
        handId: front.id,
        picked,
        correct: front.answer,
        right: picked === front.answer,
        line: changeFeedbackLine(front, picked),
        serial: resultSerial,
      },
    });
  }

  /** The beat is over: the front hand leaves and the next one is live. */
  function advance(): void {
    const { spec, stage } = get();
    let queue = get().queue.slice(1);
    if (spec && queue.length < CHANGE_QUEUE_MIN) {
      const tail = queue[queue.length - 1]?.handKey ?? lastHandKey;
      queue = [...queue, ...dealChangeHands(spec, spec.stages[stage], spec.perStage, rng, tail).map(queued)];
    }
    set({ queue, judging: false });
    armClock();
  }

  /** A wrong bin (or no bin in time): a strike. The hand is not replaced. */
  function miss(picked: ChangeBin | null): void {
    const front = get().queue[0];
    if (!front) {
      return;
    }
    lastHandKey = front.handKey;
    show(front, picked);
    if (!core.strike()) {
      return;
    }
    core.schedule(advance, CHANGE_MISS_BEAT_MS);
  }

  const core = createGameCore<ChartOrChangeLevel, ChartOrChangeState>(
    set,
    get,
    {
      game: 'chartOrChange',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec, stage) => {
        // The core clears the clock after this hook, so the clock starts on a timer.
        armClock();
        const rules = spec.stages[stage];
        return {
          queue: dealChangeHands(spec, rules, spec.perStage, rng, lastHandKey).map(queued),
          tally: EMPTY_TALLY,
          result: null,
          judging: false,
          answerMs: rules.answerMs,
          showTrue: rules.showTrue,
        };
      },
      idle: () => {
        clockStart = undefined;
        lastHandKey = undefined;
        return { queue: [], tally: EMPTY_TALLY, result: null, judging: false, answerMs: 0, showTrue: true };
      },
      nextStageMs: 1400,
    },
    { mapId: 5, level: 4 },
  );

  return {
    ...core.initial,
    ...core.actions,
    queue: [],
    tally: EMPTY_TALLY,
    result: null,
    judging: false,
    answerMs: 0,
    showTrue: true,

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
      lastHandKey = front.handKey;
      show(front, bin);
      set({ tally: { ...tally, [bin]: tally[bin] + 1 } });
      // The last hand of a stage ends it here; the core takes it from there.
      if (core.right() === 'playing') {
        core.schedule(advance, CHANGE_RIGHT_BEAT_MS);
      }
      return true;
    },
  };
});
