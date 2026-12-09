import { create } from 'zustand';
import type { ZeroHuntLevel } from '../engine/dojo';
import {
  dealZeroTable,
  ZeroHuntResultKind,
  zeroHuntMeterMs,
  zeroHuntResultLine,
  zeroHuntSeats,
  ZeroTable,
} from '../engine/dojo/zeroHunt';
import { defaultRng, Rng } from '../engine/shoe/rng';
import { createGameCore, GameCoreState } from './miniGameCore';

/**
 * Zero Hunt — Kepler Fortune's level 2. One table at a time, on a meter. Tap
 * a hand that adds to 0 and it fades (free help); tap one that does not and
 * it is a strike. Lock the table's total in on the reel: right counts toward
 * the stage, wrong is a strike, and either way a new table follows. The
 * meter running out is a strike and a new table too. 3 seats, then 5, then 7.
 */
export interface ZeroHuntResult {
  readonly kind: ZeroHuntResultKind;
  /** What the player locked in; null when the meter ran out. */
  readonly guess: number | null;
  readonly total: number;
  /** "THE TABLE WAS +3" */
  readonly line: string;
}

/** The last tap on a hand that was not 0, so the felt can shake it. */
export interface ZeroHuntWrongTap {
  readonly index: number;
  readonly serial: number;
}

export interface ZeroHuntState extends GameCoreState<ZeroHuntLevel> {
  readonly table: ZeroTable | null;
  /** The hands the player has faded (indexes into `table.hands`). */
  readonly faded: readonly number[];
  readonly wrongTap: ZeroHuntWrongTap | null;
  /** Set while the answer shows, before the next table. Taps are ignored meanwhile. */
  readonly result: ZeroHuntResult | null;
  /** Bumps with every table dealt, so the felt can deal it in and the reel can go back to 0. */
  readonly dealSerial: number;
  /** Tap hand `index`. True when it adds to 0 (it fades); false is a strike. */
  readonly tapHand: (index: number) => boolean;
  /** Lock `value` in as the table's total. Returns whether it was right. */
  readonly lockIn: (value: number) => boolean;
}

/** How long the answer stays up before the next table (ms). */
export const ZERO_HUNT_RIGHT_MS = 700;
export const ZERO_HUNT_WRONG_MS = 1500;

let rng: Rng = defaultRng;
let dealSerial = 0;
let tapSerial = 0;

/** Deterministic tables for tests. Pass nothing to restore the default. */
export function __setZeroHuntRngForTests(next?: Rng): void {
  rng = next ?? defaultRng;
}

type Board = Pick<ZeroHuntState, 'table' | 'faded' | 'wrongTap' | 'result' | 'dealSerial'>;

export const useZeroHuntStore = create<ZeroHuntState>()((set, get) => {
  function deal(spec: ZeroHuntLevel, stage: number): Board {
    dealSerial += 1;
    return {
      table: dealZeroTable(zeroHuntSeats(spec, stage), rng, get().table),
      faded: [],
      wrongTap: null,
      result: null,
      dealSerial,
    };
  }

  function startTableClock(): void {
    const { spec, stage, status, result } = get();
    if (!spec || status !== 'playing' || result) {
      return;
    }
    core.startClock(zeroHuntMeterMs(spec, stage), timeOut);
  }

  /** After the answer has shown: the next table, if the run is still on this stage. */
  function nextTable(): void {
    const { spec, stage, status } = get();
    if (!spec || status !== 'playing') {
      return;
    }
    set(deal(spec, stage));
    startTableClock();
  }

  function show(kind: ZeroHuntResultKind, guess: number | null, total: number): void {
    set({ result: { kind, guess, total, line: zeroHuntResultLine(kind, total) } });
  }

  function timeOut(): void {
    const { table, result } = get();
    if (!table || result) {
      return;
    }
    show('timeout', null, table.total);
    if (core.strike()) {
      core.schedule(nextTable, ZERO_HUNT_WRONG_MS);
    }
  }

  const core = createGameCore<ZeroHuntLevel, ZeroHuntState>(
    set,
    get,
    {
      game: 'zeroHunt',
      stageTarget: (spec) => spec.perStage,
      startStage: (spec, stage) => {
        // The core clears the clock as the stage goes live, so the first
        // table's meter starts just after.
        core.schedule(startTableClock, 0);
        return deal(spec, stage);
      },
      idle: () => ({ table: null, faded: [], wrongTap: null, result: null }),
      nextStageMs: 1400,
    },
    { mapId: 6, level: 2 },
  );

  return {
    ...core.initial,
    ...core.actions,
    table: null,
    faded: [],
    wrongTap: null,
    result: null,
    dealSerial: 0,

    tapHand: (index) => {
      const { status, table, faded, result } = get();
      const hand = table?.hands[index];
      if (status !== 'playing' || !hand || result || faded.includes(index)) {
        return false;
      }
      if (hand.count === 0) {
        set({ faded: [...faded, index] });
        return true;
      }
      tapSerial += 1;
      set({ wrongTap: { index, serial: tapSerial } });
      // The table stays out and its meter keeps draining; the last strike ends the run.
      core.strike();
      return false;
    },

    lockIn: (value) => {
      const { status, table, result } = get();
      if (status !== 'playing' || !table || result) {
        return false;
      }
      core.stopClock();
      const right = value === table.total;
      show(right ? 'right' : 'wrong', value, table.total);
      if (right) {
        // Finishing the stage hands over to the core; otherwise the next table follows the beat.
        if (core.right() === 'playing') {
          core.schedule(nextTable, ZERO_HUNT_RIGHT_MS);
        }
      } else if (core.strike()) {
        core.schedule(nextTable, ZERO_HUNT_WRONG_MS);
      }
      return right;
    },
  };
});
