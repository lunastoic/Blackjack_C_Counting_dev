import { create } from 'zustand';
import { isClearingStars, PitchTableLevel, speedProfile, trainingLevelSpec } from '../engine/dojo';
import {
  buildPitchTable,
  PitchBeat,
  pitchTableCheckCount,
  PitchTablePlan,
  pitchTableStars,
} from '../engine/dojo/pitchTable';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { useDailyGoalStore } from './dailyGoalStore';
import { useDojoStore } from './dojoStore';
import type { GameCoreState } from './miniGameCore';

/**
 * Pitch Table — a hand-dealt table that plays itself, the players' cards face
 * down until a hand ends. The plan's beats land on a timer; after every few
 * rounds the table pauses and asks the running count on the reel:
 *
 *   idle ──begin──▶ dealing ──(check)──▶ asking ──answer──▶ result ──▶ dealing …
 *                                           └──(last check)──▶ levelComplete / failed
 *
 * It carries the shared game state so it draws in the simple level shell, but
 * runs its own clock: no stages, no strikes. Every check right is three
 * stars, one miss two, two misses one (banked, not a clear).
 */
export type PitchTablePhase = 'idle' | 'dealing' | 'asking' | 'result' | 'done';

export interface PitchTableResult {
  readonly given: number;
  readonly correct: number;
  readonly right: boolean;
}

export interface PitchTableState extends GameCoreState<PitchTableLevel> {
  readonly phase: PitchTablePhase;
  readonly plan: PitchTablePlan | null;
  /** The beat on the felt (-1 before the first card). */
  readonly beatIndex: number;
  /** The check the table is paused on, or the next one to come. */
  readonly checkIndex: number;
  /** Checks answered right (also `progress`). */
  readonly checksRight: number;
  readonly lastResult: PitchTableResult | null;
  /** Answer the open count check. */
  readonly answer: (value: number) => void;
}

/** How long a right answer shows before play goes on (ms). */
export const PITCH_RIGHT_MS = 900;
/** How long a wrong answer shows the right count, so the player can pick it up again (ms). */
export const PITCH_WRONG_MS = 1600;
/** Beat before the first card lands. */
const OPENING_MS = 600;
/** How long the shuffle banner holds. */
const SHUFFLE_MS = 1600;

type Timer = ReturnType<typeof setTimeout>;
let timer: Timer | undefined;
let rng: Rng = defaultRng;
let bankSerial = 0;

/** Deterministic shoes for tests. Pass nothing to restore the default. */
export function __setPitchTableRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function clearTimer(): void {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
}

function specFor(mapId: number, level: number): PitchTableLevel | null {
  try {
    const spec = trainingLevelSpec(mapId, level);
    return spec.mode === 'game' && spec.game === 'pitchTable' ? spec : null;
  } catch {
    return null;
  }
}

/** How long a beat stays on the felt before the next one lands (ms). */
export function pitchBeatMs(beat: PitchBeat, spec: PitchTableLevel): number {
  const beats = speedProfile(spec.speed).table;
  switch (beat.kind) {
    case 'shuffle':
      return SHUFFLE_MS;
    case 'deal':
      return beats.card;
    case 'hit':
    case 'dealerHit':
      return beats.hit;
    case 'holeFlip':
      return beats.holeFlip;
    case 'bust':
    case 'reveal':
      return spec.flipMs;
    case 'clear':
      return beats.collect;
  }
}

export const usePitchTableStore = create<PitchTableState>()((set, get) => {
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
      target: spec ? pitchTableCheckCount(spec) : 0,
      stagesDone: 0,
      misses: 0,
      stars: 0,
      starBank: null,
      outcome: null,
      clock: null,
      plan: null,
      beatIndex: -1,
      checkIndex: 0,
      checksRight: 0,
      lastResult: null,
    };
  }

  function finish(): void {
    timer = undefined;
    const { mapId, level, misses } = get();
    const stars = pitchTableStars(misses);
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
      stagesDone: 1,
      status: isClearingStars(stars) ? 'levelComplete' : 'failed',
    });
  }

  /** Put the next beat on the felt; pause if a count check comes with it. */
  function advance(): void {
    timer = undefined;
    const { plan, spec, beatIndex, checkIndex } = get();
    if (!plan || !spec) {
      return;
    }
    const next = beatIndex + 1;
    if (next >= plan.beats.length) {
      finish();
      return;
    }
    if (plan.checks[checkIndex]?.beatIndex === next) {
      set({ beatIndex: next, phase: 'asking', lastResult: null });
      return;
    }
    set({ beatIndex: next });
    timer = setTimeout(advance, pitchBeatMs(plan.beats[next], spec));
  }

  return {
    ...idle(6, 8),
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
      set({ ...fresh, status: 'playing', phase: 'dealing', plan: buildPitchTable(fresh.spec, rng) });
      timer = setTimeout(advance, OPENING_MS);
    },

    answer: (value) => {
      const { phase, plan, checkIndex, checksRight, misses, missSerial, rightSerial } = get();
      const check = plan?.checks[checkIndex];
      if (phase !== 'asking' || !check) {
        return;
      }
      const right = value === check.correct;
      useDailyGoalStore.getState().noteTrainingAnswer();
      set({
        phase: 'result',
        lastResult: { given: value, correct: check.correct, right },
        checkIndex: checkIndex + 1,
        checksRight: checksRight + (right ? 1 : 0),
        progress: checksRight + (right ? 1 : 0),
        misses: misses + (right ? 0 : 1),
        missSerial: missSerial + (right ? 0 : 1),
        rightSerial: rightSerial + (right ? 1 : 0),
      });
      timer = setTimeout(
        () => {
          set({ phase: 'dealing' });
          advance();
        },
        right ? PITCH_RIGHT_MS : PITCH_WRONG_MS,
      );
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
