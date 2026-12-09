import { create } from 'zustand';
import { isClearingStars, SpeedDeckLevel, trainingLevelSpec } from '../engine/dojo';
import {
  buildSpeedDeck,
  speedDeckBestStars,
  SpeedDeckRound,
  speedDeckStars,
} from '../engine/dojo/speedDeck';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { useDailyGoalStore } from './dailyGoalStore';
import { useDojoStore } from './dojoStore';
import type { GameCoreState } from './miniGameCore';

/**
 * Speed Deck — a deck counted down against a stopwatch. The player flips the
 * cards (each `flip` is the next card), so a faster counter finishes sooner:
 *
 *   idle ──begin──▶ flipping ──(deck out)──▶ asking ──answer──▶ result
 *                      ▲                                          │
 *                      └──────────── next (a fresh deck) ─────────┤
 *                                 next (after the last deck) ─────┴──▶ levelComplete / failed
 *
 * The stopwatch starts on the first flip and stops at the answer. It carries
 * the shared game state so it draws in the simple level shell, but there are
 * no stages and no strikes: the best round's time sets the stars, and two
 * clear it. The stars are banked the moment the last deck is answered.
 */
export type SpeedDeckPhase = 'idle' | 'flipping' | 'asking' | 'result' | 'done';

export interface SpeedDeckResult {
  readonly given: number;
  readonly correct: number;
  readonly right: boolean;
  /** First flip to lock-in. */
  readonly elapsedMs: number;
  readonly stars: number;
}

export interface SpeedDeckState extends GameCoreState<SpeedDeckLevel> {
  readonly phase: SpeedDeckPhase;
  /** 0-based deck being played. */
  readonly round: number;
  readonly deck: SpeedDeckRound | null;
  /** Cards flipped so far; the one showing is `deck.flipped[flipped - 1]`. */
  readonly flipped: number;
  /** `Date.now()` at the first flip of this deck. Null until then. */
  readonly startedAt: number | null;
  /** The stopwatch, refreshed about ten times a second while it runs. */
  readonly elapsedMs: number;
  /** One per deck answered, in order. */
  readonly results: readonly SpeedDeckResult[];
  readonly lastResult: SpeedDeckResult | null;
  /** The fastest right count of the run (ms), scored or not. */
  readonly bestMs: number | null;
  /** Flip the next card. Ignored once the deck is out. */
  readonly flip: () => void;
  /** Lock in the final count. Stops the stopwatch. */
  readonly answer: (value: number) => void;
  /** From a result: the next deck, or the end of the run after the last one. */
  readonly next: () => void;
}

/** How often the on-screen stopwatch refreshes (ms). */
const TICK_MS = 100;

type Ticker = ReturnType<typeof setInterval>;
let ticker: Ticker | undefined;
let rng: Rng = defaultRng;
let bankSerial = 0;

/** Deterministic decks for tests. Pass nothing to restore the default. */
export function __setSpeedDeckRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

function stopTicker(): void {
  if (ticker) {
    clearInterval(ticker);
    ticker = undefined;
  }
}

function specFor(mapId: number, level: number): SpeedDeckLevel | null {
  try {
    const spec = trainingLevelSpec(mapId, level);
    return spec.mode === 'game' && spec.game === 'speedDeck' ? spec : null;
  } catch {
    return null;
  }
}

export const useSpeedDeckStore = create<SpeedDeckState>()((set, get) => {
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
      target: spec?.rounds ?? 0,
      stagesDone: 0,
      misses: 0,
      stars: 0,
      starBank: null,
      outcome: null,
      clock: null,
      round: 0,
      deck: null,
      flipped: 0,
      startedAt: null,
      elapsedMs: 0,
      results: [] as readonly SpeedDeckResult[],
      lastResult: null,
      bestMs: null,
    };
  }

  /** The run's stars are final: record them, and bank any that were earned. */
  function bank(stars: number): void {
    const { mapId, level } = get();
    const dojo = useDojoStore.getState();
    dojo.recordTrainingBest(mapId, level, stars, 0);
    if (stars <= 0) {
      return;
    }
    const banked = dojo.completeTrainingLevel(mapId, level, stars);
    dojo.touchPractice();
    bankSerial += 1;
    set({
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

  return {
    ...idle(6, 1),
    missSerial: 0,
    rightSerial: 0,

    load: (mapId, level) => {
      stopTicker();
      set(idle(mapId, level));
    },

    begin: () => {
      stopTicker();
      const { mapId, level } = get();
      const fresh = idle(mapId, level);
      if (!fresh.spec) {
        set(fresh);
        return;
      }
      set({ ...fresh, status: 'playing', phase: 'flipping', deck: buildSpeedDeck(fresh.spec, rng) });
    },

    flip: () => {
      const { phase, deck, flipped, startedAt } = get();
      if (phase !== 'flipping' || !deck || flipped >= deck.flipped.length) {
        return;
      }
      const count = flipped + 1;
      const out = count >= deck.flipped.length;
      if (startedAt === null) {
        const now = Date.now();
        set({ flipped: count, startedAt: now, elapsedMs: 0, phase: out ? 'asking' : 'flipping' });
        stopTicker();
        ticker = setInterval(() => set({ elapsedMs: Date.now() - now }), TICK_MS);
        return;
      }
      set({ flipped: count, phase: out ? 'asking' : 'flipping' });
    },

    answer: (value) => {
      const { phase, deck, spec, startedAt, results, round, bestMs } = get();
      if (phase !== 'asking' || !deck || !spec) {
        return;
      }
      stopTicker();
      const elapsedMs = startedAt === null ? 0 : Math.max(0, Date.now() - startedAt);
      const right = value === deck.count;
      const result: SpeedDeckResult = {
        given: value,
        correct: deck.count,
        right,
        elapsedMs,
        stars: speedDeckStars(spec, right, elapsedMs),
      };
      const all = [...results, result];
      const stars = speedDeckBestStars(all.map((entry) => entry.stars));
      useDailyGoalStore.getState().noteTrainingAnswer();
      set({
        phase: 'result',
        elapsedMs,
        results: all,
        lastResult: result,
        progress: all.length,
        stars,
        bestMs: right ? Math.min(bestMs ?? elapsedMs, elapsedMs) : bestMs,
        misses: get().misses + (right ? 0 : 1),
        missSerial: get().missSerial + (right ? 0 : 1),
        rightSerial: get().rightSerial + (right ? 1 : 0),
      });
      // The last deck: the stars are safe even if the player leaves from here.
      if (round + 1 >= spec.rounds) {
        bank(stars);
      }
    },

    next: () => {
      const { phase, spec, round, stars } = get();
      if (phase !== 'result' || !spec) {
        return;
      }
      if (round + 1 >= spec.rounds) {
        set({ phase: 'done', stagesDone: 1, status: isClearingStars(stars) ? 'levelComplete' : 'failed' });
        return;
      }
      set({
        phase: 'flipping',
        round: round + 1,
        deck: buildSpeedDeck(spec, rng),
        flipped: 0,
        startedAt: null,
        elapsedMs: 0,
        lastResult: null,
      });
    },

    // One run, no stages: these parts of the shared shape have nothing to do.
    keepGoing: () => undefined,
    stopRun: () => undefined,
    finishCountCheck: () => undefined,

    reset: () => {
      stopTicker();
      const { mapId, level } = get();
      set(idle(mapId, level));
    },
  };
});
