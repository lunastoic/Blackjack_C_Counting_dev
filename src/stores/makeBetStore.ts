import { create } from 'zustand';
import type { MakeBetLevel } from '../engine/dojo';
import {
  BetAsk,
  betSumLine,
  chipsTotal,
  judgeBet,
  MAKE_BET_MAX_CHIPS,
  makeBetTrueCounts,
  nextBetAsk,
} from '../engine/dojo/makeBet';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Make the Bet — Ganymede Grand's level 3. One set of bankrolls per stage. A
 * bet comes up (bankroll + true count); the player pushes chips into the
 * circle and bets it. The right money counts one toward the stage. The wrong
 * money is a strike: the sum shows, then a new bet comes up on a clear circle.
 */

/** What the last BET IT came to. */
export interface BetResult {
  readonly right: boolean;
  /** "+4 → 3 UNITS × $10 = $30" */
  readonly line: string;
  /** Dollars that were in the circle. */
  readonly total: number;
  readonly serial: number;
}

export interface MakeBetState extends GameCoreState<MakeBetLevel> {
  /** The bet being asked. */
  readonly ask: BetAsk | null;
  /** Chip values in the circle, in the order they were pushed. */
  readonly chips: readonly number[];
  readonly result: BetResult | null;
  /** The beat after BET IT: the sum is up and no move is taken. */
  readonly judging: boolean;
  /** One chip of this value into the circle. Returns whether it went in. */
  readonly addChip: (value: number) => boolean;
  /** One chip of this value back out of the circle. */
  readonly removeChip: (value: number) => boolean;
  /** Every chip back out. */
  readonly clearChips: () => boolean;
  /** Returns whether the money was right. An empty circle is not a bet. */
  readonly betIt: () => boolean;
}

/** How long the sum stays up after a right bet. */
export const MAKE_BET_RIGHT_BEAT_MS = 900;
/** How long the sum stays up, in red, after a wrong one. */
export const MAKE_BET_WRONG_BEAT_MS = 1600;
/** The beat between one stage and the next: the last sum is still up. */
export const MAKE_BET_NEXT_STAGE_MS = 1500;

let rng: Rng = defaultRng;
let resultSerial = 0;

/** Deterministic bets for tests. Pass nothing to restore the default. */
export function __setMakeBetRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

const AT_REST = { ask: null, chips: [], result: null, judging: false } as const;

export const useMakeBetStore = create<MakeBetState>()((set, get) => {
  /** The last bet asked, so the next one is never the same. */
  let lastKey: string | undefined;
  /** True counts asked since the range was last walked through. */
  let usedTrueCounts = new Set<number>();

  function live(): boolean {
    const { status, judging, ask } = get();
    return status === 'playing' && !judging && ask !== null;
  }

  function deal(spec: MakeBetLevel, stage: number): BetAsk {
    const { bankrolls } = spec.stages[Math.min(stage, spec.stages.length - 1)];
    if (usedTrueCounts.size >= makeBetTrueCounts().length) {
      usedTrueCounts = new Set();
    }
    const ask = nextBetAsk(bankrolls, rng, lastKey, usedTrueCounts);
    usedTrueCounts.add(ask.trueCount);
    lastKey = ask.key;
    return ask;
  }

  function nextBet(): void {
    const { spec, stage, status } = get();
    if (!spec || status !== 'playing') {
      return;
    }
    set({ ask: deal(spec, stage), chips: [], result: null, judging: false });
  }

  const core = createGameCore<MakeBetLevel, MakeBetState>(
    set,
    get,
    {
      game: 'makeBet',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec, stage) => {
        // Each stage walks the whole range of true counts afresh.
        usedTrueCounts = new Set();
        return { ask: deal(spec, stage), chips: [], result: null, judging: false };
      },
      idle: () => {
        lastKey = undefined;
        usedTrueCounts = new Set();
        return { ...AT_REST };
      },
      nextStageMs: MAKE_BET_NEXT_STAGE_MS,
    },
    { mapId: 4, level: 3 },
  );

  return {
    ...core.initial,
    ...core.actions,
    ...AT_REST,

    addChip: (value) => {
      const { spec, chips } = get();
      if (!live() || !spec?.chips.includes(value) || chips.length >= MAKE_BET_MAX_CHIPS) {
        return false;
      }
      set({ chips: [...chips, value] });
      return true;
    },

    removeChip: (value) => {
      const { chips } = get();
      const index = chips.lastIndexOf(value);
      if (!live() || index < 0) {
        return false;
      }
      set({ chips: chips.filter((_, at) => at !== index) });
      return true;
    },

    clearChips: () => {
      if (!live() || get().chips.length === 0) {
        return false;
      }
      set({ chips: [] });
      return true;
    },

    betIt: () => {
      const { ask, chips } = get();
      if (!live() || !ask || chips.length === 0) {
        return false;
      }
      const right = judgeBet(ask, chips);
      resultSerial += 1;
      set({
        judging: true,
        result: { right, line: betSumLine(ask), total: chipsTotal(chips), serial: resultSerial },
      });
      if (!right) {
        // The sum stays up in red, then a new bet on a clear circle (unless that was the last strike).
        if (core.strike()) {
          core.schedule(nextBet, MAKE_BET_WRONG_BEAT_MS);
        }
        return false;
      }
      // The last bet of a stage ends the stage here; the core takes it from there.
      if (core.right() === 'playing') {
        core.schedule(nextBet, MAKE_BET_RIGHT_BEAT_MS);
      }
      return true;
    },
  };
});
