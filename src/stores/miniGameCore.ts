import {
  GameLevel,
  gameStageCount,
  hasCleanRunStar,
  isClearingStars,
  STAR_COUNT,
  trainingLevelSpec,
} from '../engine/dojo';
import { useDailyGoalStore } from './dailyGoalStore';
import { TrainingLevelOutcome, useDojoStore } from './dojoStore';
import type { StarBank } from './trainingStore';

/**
 * The run every hands-on game shares (see `engine/dojo/games.ts`):
 *
 *   idle ──begin──▶ playing ──(stage done)──▶ feedback ──▶ playing (next stage)
 *                     │              └──(second star)──▶ cleared ──keepGoing / stopRun
 *                     └── strikes past the limit ──▶ failed
 *   a clearing run ends ──▶ countCheck (when the level has one) ──▶ levelComplete
 *
 * One stage per star. A game's own store spreads `core.initial` and
 * `core.actions` into its state, keeps its board beside them, and calls
 * `core.right()` / `core.strike()` as the player answers. The core owns the
 * stars, the strikes, the timers and the per-answer clock.
 */
export type GameStatus =
  | 'idle'
  | 'playing'
  | 'feedback'
  | 'cleared'
  | 'countCheck'
  | 'levelComplete'
  | 'failed';

/** The per-answer clock: the shell draws it draining; the core fires the timeout. */
export interface GameClock {
  /** `Date.now()` when it started. */
  readonly startedAt: number;
  readonly durationMs: number;
  /** Bumps with every restart, so the bar restarts even on equal durations. */
  readonly serial: number;
}

export interface GameCoreState<Spec extends GameLevel = GameLevel> {
  readonly mapId: number;
  readonly level: number;
  readonly spec: Spec | null;
  readonly status: GameStatus;
  /** 0-based stage on the felt. */
  readonly stage: number;
  /** Stages a run has (one per star, two for a game with a clean-run star). */
  readonly stageCount: number;
  /** Right answers (rows, pairs, hands…) this stage, and what the stage asks for. */
  readonly progress: number;
  readonly target: number;
  readonly stagesDone: number;
  readonly misses: number;
  /** Bump on every miss / right answer, so the felt can react. */
  readonly missSerial: number;
  readonly rightSerial: number;
  readonly stars: number;
  readonly starBank: StarBank | null;
  readonly outcome: TrainingLevelOutcome | null;
  readonly clock: GameClock | null;

  readonly load: (mapId: number, level: number) => void;
  readonly begin: () => void;
  readonly keepGoing: () => void;
  readonly stopRun: () => void;
  /** The count check after a clearing run is over. */
  readonly finishCountCheck: () => void;
  readonly reset: () => void;
}

export type GameCoreData<Spec extends GameLevel> = Omit<
  GameCoreState<Spec>,
  'load' | 'begin' | 'keepGoing' | 'stopRun' | 'finishCountCheck' | 'reset'
>;

export interface GameCoreHooks<Spec extends GameLevel, S> {
  readonly game: Spec['game'];
  /** Right answers stage `stage` asks for. */
  readonly stageTarget: (spec: Spec, stage: number) => number;
  /** Lay out stage `stage`: return the game's own state for it. Runs before the stage goes live. */
  readonly startStage: (spec: Spec, stage: number) => Partial<S>;
  /** The game's own state at rest (before `begin`, after `reset`). */
  readonly idle: () => Partial<S>;
  /** A beat between one stage and the next (ms). Default 900. */
  readonly nextStageMs?: number;
}

type Timer = ReturnType<typeof setTimeout>;

/** What `right()` led to. */
export type RightResult = 'playing' | 'stageDone' | 'ended';

export interface GameCore<Spec extends GameLevel> {
  readonly initial: GameCoreData<Spec>;
  readonly actions: Pick<
    GameCoreState<Spec>,
    'load' | 'begin' | 'keepGoing' | 'stopRun' | 'finishCountCheck' | 'reset'
  >;
  /** `count` right answers toward the stage. Finishing the stage banks its star. */
  readonly right: (count?: number) => RightResult;
  /** A miss. Returns false when it ended the run. */
  readonly strike: () => boolean;
  /** Run `fn` after `ms`; cleared with the run. */
  readonly schedule: (fn: () => void, ms: number) => Timer;
  readonly cancel: (timer: Timer | undefined) => void;
  /** Start the per-answer clock; `onExpire` fires if it runs out while playing. */
  readonly startClock: (ms: number, onExpire: () => void) => void;
  readonly stopClock: () => void;
}

let bankSerial = 0;
let clockSerial = 0;

export function createGameCore<Spec extends GameLevel, S extends GameCoreState<Spec>>(
  set: (partial: Partial<S>) => void,
  get: () => S,
  hooks: GameCoreHooks<Spec, S>,
  fallback: { readonly mapId: number; readonly level: number },
): GameCore<Spec> {
  const timers = new Set<Timer>();
  let clockTimer: Timer | undefined;
  let runSettled = false;

  // `set` takes the game's whole state; the core only ever writes its own keys.
  const write = (partial: Partial<GameCoreData<Spec>>) => set(partial as Partial<S>);

  function specFor(mapId: number, level: number): Spec | null {
    try {
      const spec = trainingLevelSpec(mapId, level);
      return spec.mode === 'game' && spec.game === hooks.game ? (spec as Spec) : null;
    } catch {
      return null;
    }
  }

  function clearAllTimers(): void {
    for (const timer of timers) {
      clearTimeout(timer);
    }
    timers.clear();
    clockTimer = undefined;
  }

  function schedule(fn: () => void, ms: number): Timer {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, ms);
    timers.add(timer);
    return timer;
  }

  function cancel(timer: Timer | undefined): void {
    if (timer) {
      clearTimeout(timer);
      timers.delete(timer);
    }
  }

  function stopClock(): void {
    cancel(clockTimer);
    clockTimer = undefined;
    if (get().clock) {
      write({ clock: null });
    }
  }

  function startClock(ms: number, onExpire: () => void): void {
    cancel(clockTimer);
    clockSerial += 1;
    write({ clock: { startedAt: Date.now(), durationMs: ms, serial: clockSerial } });
    clockTimer = schedule(() => {
      clockTimer = undefined;
      if (get().status === 'playing') {
        write({ clock: null });
        onExpire();
      }
    }, ms);
  }

  function data(mapId: number, level: number): GameCoreData<Spec> {
    const spec = specFor(mapId, level);
    runSettled = false;
    return {
      mapId,
      level,
      spec,
      status: 'idle',
      stage: 0,
      stageCount: spec ? gameStageCount(spec) : STAR_COUNT,
      progress: 0,
      target: spec ? hooks.stageTarget(spec, 0) : 1,
      stagesDone: 0,
      misses: 0,
      missSerial: get()?.missSerial ?? 0,
      rightSerial: get()?.rightSerial ?? 0,
      stars: 0,
      starBank: null,
      outcome: null,
      clock: null,
    };
  }

  function settleRun(): void {
    if (runSettled) {
      return;
    }
    runSettled = true;
    const { mapId, level, stagesDone } = get();
    useDojoStore.getState().recordTrainingBest(mapId, level, stagesDone, 0);
  }

  function endRun(): void {
    clearAllTimers();
    settleRun();
    const { stars, spec } = get();
    const cleared = isClearingStars(stars);
    write({ clock: null, status: cleared ? (spec?.countCheck ? 'countCheck' : 'levelComplete') : 'failed' });
  }

  function bankStars(stars: number): void {
    const { mapId, level, outcome } = get();
    const dojo = useDojoStore.getState();
    const banked = dojo.completeTrainingLevel(mapId, level, stars);
    dojo.touchPractice();
    bankSerial += 1;
    write({
      stars,
      starBank: { stars, chips: banked.chipsAwarded, serial: bankSerial },
      outcome: {
        stars: banked.stars,
        firstClear: banked.firstClear || (outcome?.firstClear ?? false),
        tableUnlocked: banked.tableUnlocked || (outcome?.tableUnlocked ?? false),
        chipsAwarded: banked.chipsAwarded + (outcome?.chipsAwarded ?? 0),
        progression: banked.progression ?? outcome?.progression ?? null,
      },
    });
  }

  function startStage(stage: number): void {
    const { spec } = get();
    if (!spec) {
      return;
    }
    set({
      ...hooks.startStage(spec, stage),
      ...({ status: 'playing', stage, progress: 0, target: hooks.stageTarget(spec, stage), clock: null } as Partial<S>),
    });
  }

  function stageDone(): RightResult {
    const { spec, stage, stageCount, stagesDone, stars, misses } = get();
    if (!spec) {
      return 'ended';
    }
    cancel(clockTimer);
    clockTimer = undefined;
    const done = stagesDone + 1;
    write({ stagesDone: done, clock: null });
    const last = stage + 1 >= stageCount;
    const cleanRun = last && hasCleanRunStar(spec) && misses === 0 ? 1 : 0;
    const reached = Math.min(STAR_COUNT, done + cleanRun);
    if (reached > stars) {
      bankStars(reached);
    }
    if (last || reached >= STAR_COUNT) {
      endRun();
      return 'ended';
    }
    if (isClearingStars(reached) && !isClearingStars(stars)) {
      clearAllTimers();
      write({ status: 'cleared' });
      return 'stageDone';
    }
    write({ status: 'feedback' });
    schedule(() => startStage(stage + 1), hooks.nextStageMs ?? 900);
    return 'stageDone';
  }

  return {
    initial: {
      mapId: fallback.mapId,
      level: fallback.level,
      spec: null,
      status: 'idle',
      stage: 0,
      stageCount: STAR_COUNT,
      progress: 0,
      target: 1,
      stagesDone: 0,
      misses: 0,
      missSerial: 0,
      rightSerial: 0,
      stars: 0,
      starBank: null,
      outcome: null,
      clock: null,
    },

    actions: {
      load: (mapId, level) => {
        clearAllTimers();
        set({ ...hooks.idle(), ...(data(mapId, level) as Partial<S>) });
      },

      begin: () => {
        clearAllTimers();
        const { mapId, level } = get();
        set({ ...hooks.idle(), ...(data(mapId, level) as Partial<S>) });
        startStage(0);
      },

      keepGoing: () => {
        const { status, stage } = get();
        if (status === 'cleared') {
          startStage(stage + 1);
        }
      },

      stopRun: () => {
        if (get().status !== 'cleared') {
          return;
        }
        clearAllTimers();
        settleRun();
        write({ status: get().spec?.countCheck ? 'countCheck' : 'levelComplete' });
      },

      finishCountCheck: () => {
        if (get().status === 'countCheck') {
          write({ status: 'levelComplete' });
        }
      },

      reset: () => {
        clearAllTimers();
        if (get().status === 'cleared') {
          settleRun();
        }
        const { mapId, level } = get();
        set({ ...hooks.idle(), ...(data(mapId, level) as Partial<S>) });
      },
    },

    right: (count = 1) => {
      const { status, progress, target } = get();
      if (status !== 'playing') {
        return 'playing';
      }
      const next = progress + count;
      write({ progress: Math.min(next, target), rightSerial: get().rightSerial + 1 });
      useDailyGoalStore.getState().noteTrainingAnswer();
      return next >= target ? stageDone() : 'playing';
    },

    strike: () => {
      const { status, spec } = get();
      if (status !== 'playing') {
        return true;
      }
      const misses = get().misses + 1;
      write({ misses, missSerial: get().missSerial + 1 });
      if (misses > (spec?.strikes ?? 0)) {
        endRun();
        return false;
      }
      return true;
    },

    schedule,
    cancel,
    startClock,
    stopClock,
  };
}
