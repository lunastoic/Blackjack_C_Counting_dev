import { create } from 'zustand';
import {
  isClearingStars,
  QuestionKind,
  ShoeCountLevel,
  speedProfile,
  STAR_COUNT,
  StreamFrame,
  trainingLevelSpec,
} from '../engine/dojo';
import { buildShoeCount, ShoeCountPlan, ShoeCountStop, shoeCountStars } from '../engine/dojo/shoeCount';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { useDailyGoalStore } from './dailyGoalStore';
import { useDojoStore } from './dojoStore';
import type { GameCoreState } from './miniGameCore';

/**
 * Shoe Run — the table before each boss. The shoe deals itself on a timer;
 * at each stop the deal pauses and the player answers on the reel:
 *
 *   idle ──begin──▶ dealing ──(stop)──▶ asking ──answer──▶ result ──▶ dealing …
 *                                          └──(final stop)──▶ levelComplete / failed
 *
 * It carries the shared game state so it draws in the simple level shell,
 * but runs its own clock: there are no stages and no strikes. The final count
 * right is the first star, each check stop right adds one, and two clear it.
 */
export type ShoeCountPhase = 'idle' | 'dealing' | 'asking' | 'result' | 'done';

export interface ShoeCountResult {
  readonly kind: QuestionKind;
  readonly given: number;
  readonly correct: number;
  readonly right: boolean;
  readonly final: boolean;
}

export interface ShoeCountState extends GameCoreState<ShoeCountLevel> {
  readonly phase: ShoeCountPhase;
  readonly plan: ShoeCountPlan | null;
  /** The frame on the felt. */
  readonly frameIndex: number;
  /** The stop the deal is paused on, and which of its questions is open. */
  readonly stopIndex: number;
  readonly askIndex: number;
  /** Check stops answered right (every question of the stop). */
  readonly checksRight: number;
  /** The stop being answered has a wrong part already. */
  readonly stopMissed: boolean;
  readonly lastResult: ShoeCountResult | null;
  /** The final count was right. Null until it is asked. */
  readonly finalRight: boolean | null;
  /** Answer the open question. */
  readonly answer: (value: number) => void;
}

/** How long an answer's result shows before the deal carries on (ms). */
const RESULT_MS = 1500;
/** Beat before the first card lands. */
const OPENING_MS = 600;

type Timer = ReturnType<typeof setTimeout>;
let timer: Timer | undefined;
let rng: Rng = defaultRng;
let bankSerial = 0;

/** Deterministic shoes for tests. Pass nothing to restore the default. */
export function __setShoeCountRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function clearTimer(): void {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
}

function specFor(mapId: number, level: number): ShoeCountLevel | null {
  try {
    const spec = trainingLevelSpec(mapId, level);
    return spec.mode === 'game' && spec.game === 'shoeCount' ? spec : null;
  } catch {
    return null;
  }
}

function frameDelay(frame: StreamFrame, spec: ShoeCountLevel): number {
  const beats = speedProfile(spec.speed).table;
  switch (frame.beat) {
    case 'card':
      return beats.card;
    case 'hit':
    case 'split':
      return beats.hit;
    case 'holeFlip':
      return beats.holeFlip;
    case 'settle':
    case 'collect':
      return beats.collect;
  }
}

export const useShoeCountStore = create<ShoeCountState>()((set, get) => {
  function idle(mapId: number, level: number) {
    const spec = specFor(mapId, level);
    return {
      mapId,
      level,
      spec,
      status: 'idle' as const,
      phase: 'idle' as const,
      stage: 0,
      stageCount: 1,
      progress: 0,
      target: (spec?.checks ?? 0) + 1,
      stagesDone: 0,
      misses: 0,
      stars: 0,
      starBank: null,
      outcome: null,
      clock: null,
      plan: null,
      frameIndex: -1,
      stopIndex: -1,
      askIndex: 0,
      checksRight: 0,
      stopMissed: false,
      lastResult: null,
      finalRight: null,
    };
  }

  function currentStop(): ShoeCountStop | null {
    const { plan, stopIndex } = get();
    return plan?.stops[stopIndex] ?? null;
  }

  /** Put the next frame on the felt; pause if it is a stop. */
  function advance(): void {
    timer = undefined;
    const { plan, spec, frameIndex, progress } = get();
    if (!plan || !spec) {
      return;
    }
    const next = frameIndex + 1;
    if (next >= plan.frames.length) {
      return;
    }
    const stopIndex = plan.stops.findIndex((stop, index) => index >= progress && stop.frameIndex === next);
    if (stopIndex >= 0) {
      set({ frameIndex: next, phase: 'asking', stopIndex, askIndex: 0, stopMissed: false, lastResult: null });
      return;
    }
    set({ frameIndex: next });
    timer = setTimeout(advance, frameDelay(plan.frames[next], spec));
  }

  function finish(finalRight: boolean): void {
    const { mapId, level, checksRight } = get();
    const stars = shoeCountStars(finalRight, checksRight);
    const dojo = useDojoStore.getState();
    dojo.recordTrainingBest(mapId, level, stars, 0);
    if (stars > 0) {
      const banked = dojo.completeTrainingLevel(mapId, level, stars);
      dojo.touchPractice();
      bankSerial += 1;
      set({
        stars,
        starBank: { stars, chips: banked.chipsAwarded, serial: bankSerial },
        outcome: {
          stars: banked.stars,
          firstClear: banked.firstClear,
          tableUnlocked: banked.tableUnlocked,
          chipsAwarded: banked.chipsAwarded,
          progression: banked.progression,
        },
      });
    }
    set({
      phase: 'done',
      finalRight,
      stagesDone: 1,
      status: isClearingStars(stars) ? 'levelComplete' : 'failed',
    });
  }

  return {
    ...idle(2, 7),
    missSerial: 0,
    rightSerial: 0,

    load: (mapId, level) => {
      clearTimer();
      set(idle(mapId, level));
    },

    begin: () => {
      clearTimer();
      const { mapId, level } = get();
      const fresh = idle(mapId, level);
      if (!fresh.spec) {
        set(fresh);
        return;
      }
      set({ ...fresh, status: 'playing', phase: 'dealing', plan: buildShoeCount(fresh.spec, rng) });
      timer = setTimeout(advance, OPENING_MS);
    },

    answer: (value) => {
      const stop = currentStop();
      const { phase, askIndex, stopMissed } = get();
      if (phase !== 'asking' || !stop) {
        return;
      }
      const ask = stop.asks[askIndex];
      const right = value === ask.correct;
      const missed = stopMissed || !right;
      const lastOfStop = askIndex + 1 >= stop.asks.length;
      useDailyGoalStore.getState().noteTrainingAnswer();
      set({
        phase: 'result',
        stopMissed: missed,
        lastResult: { kind: ask.kind, given: value, correct: ask.correct, right, final: stop.final },
        misses: get().misses + (right ? 0 : 1),
        missSerial: get().missSerial + (right ? 0 : 1),
        rightSerial: get().rightSerial + (right ? 1 : 0),
      });
      if (!lastOfStop) {
        timer = setTimeout(() => {
          timer = undefined;
          set({ phase: 'asking', askIndex: askIndex + 1 });
        }, RESULT_MS);
        return;
      }
      if (stop.final) {
        set({ progress: get().progress + 1 });
        timer = setTimeout(() => {
          timer = undefined;
          finish(right);
        }, RESULT_MS);
        return;
      }
      set({ progress: get().progress + 1, checksRight: get().checksRight + (missed ? 0 : 1) });
      timer = setTimeout(() => {
        set({ phase: 'dealing' });
        advance();
      }, RESULT_MS);
    },

    // One run, no stages: these parts of the shared shape have nothing to do.
    keepGoing: () => undefined,
    stopRun: () => undefined,
    finishCountCheck: () => undefined,

    reset: () => {
      clearTimer();
      const { mapId, level } = get();
      set(idle(mapId, level));
    },
  };
});

/** Stars a perfect shoe earns: the final count and every check stop. */
export const SHOE_COUNT_MAX_STARS = STAR_COUNT;
