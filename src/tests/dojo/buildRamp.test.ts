import { BET_SPREAD_MAX, betUnitsForTrueCount } from '../../engine/betting/betRamp';
import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  judgeRamp,
  RAMP_MAX_CHIPS,
  RAMP_RULE_LINE,
  rampBet,
  rampCanAdd,
  rampCanCheck,
  rampCanRemove,
  rampCountLabel,
  rampHintLine,
  rampLockedCount,
  rampStageDoneLine,
  RampStep,
  rampStepCount,
  rampStepIsRight,
  rampSteps,
  rampTrueCounts,
  rampUnitsLabel,
  rampWithChips,
} from '../../engine/dojo/buildRamp';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { __setBuildRampRngForTests, RAMP_NEXT_STAGE_MS, useBuildRampStore } from '../../stores/buildRampStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useBuildRampStore.getState();

/** Puts exactly `chips` on a step, one chip at a time. */
function setChips(index: number, chips: number): void {
  let guard = 0;
  while (store().steps[index].chips < chips && guard++ < 20) {
    store().addChip(index);
  }
  while (store().steps[index].chips > chips && guard++ < 40) {
    store().removeChip(index);
  }
}

/** Stacks the engine's bet on every step that is not locked. */
function buildRight(): void {
  store().steps.forEach((step, index) => {
    if (!step.locked) {
      setChips(index, betUnitsForTrueCount(step.trueCount));
    }
  });
}

/** Builds the ramp right and taps DONE: the stage ends. */
function playStageRight(): void {
  buildRight();
  expect(store().done()).toBe(true);
}

function step(trueCount: number, chips: number, locked = false, wrong = false): RampStep {
  return { trueCount, chips, locked, wrong };
}

describe('build the ramp — the steps', () => {
  it("the bet on a step is the engine's own ramp: true count take one off, 1 to 8", () => {
    for (let trueCount = -3; trueCount <= 14; trueCount++) {
      expect(rampBet(trueCount)).toBe(betUnitsForTrueCount(trueCount));
      expect(rampStepIsRight(step(trueCount, betUnitsForTrueCount(trueCount)))).toBe(true);
      expect(rampStepIsRight(step(trueCount, betUnitsForTrueCount(trueCount) + 1))).toBe(false);
    }
    expect([1, 2, 3, 4, 5, 6].map(rampBet)).toEqual([1, 1, 2, 3, 4, 5]);
    expect([4, 5, 6, 7, 8, 9].map(rampBet)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(RAMP_MAX_CHIPS).toBe(BET_SPREAD_MAX);
  });

  it('a plain stage runs in order; a shuffled one holds the same counts, never in order', () => {
    expect(rampTrueCounts({ from: 1, to: 6, shuffled: false })).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rampStepCount({ from: 4, to: 9, shuffled: true })).toBe(6);
    for (let seed = 1; seed <= 80; seed++) {
      const mixed = rampTrueCounts({ from: 4, to: 9, shuffled: true }, seededRng(seed));
      expect([...mixed].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9]);
      expect(mixed).not.toEqual([4, 5, 6, 7, 8, 9]);
    }
    // An rng that never moves anything still comes out shuffled.
    const stuck = rampTrueCounts({ from: 1, to: 6, shuffled: true }, () => 0.999999);
    expect([...stuck].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(stuck).not.toEqual([1, 2, 3, 4, 5, 6]);
    expect(rampSteps({ from: 1, to: 3, shuffled: false })).toEqual([step(1, 0), step(2, 0), step(3, 0)]);
  });

  it('chips go on up to 8 and come off down to none; a locked step does not change', () => {
    expect(rampCanAdd(step(4, 7))).toBe(true);
    expect(rampCanAdd(step(4, 8))).toBe(false);
    expect(rampCanAdd(step(4, 3, true))).toBe(false);
    expect(rampCanAdd(undefined)).toBe(false);
    expect(rampCanRemove(step(4, 1))).toBe(true);
    expect(rampCanRemove(step(4, 0))).toBe(false);
    expect(rampCanRemove(step(4, 3, true))).toBe(false);
    const steps = [step(3, 2, false, true), step(4, 8)];
    expect(rampWithChips(steps, 0, 1)).toEqual([step(3, 3), step(4, 8)]);
    expect(rampWithChips(steps, 1, 1)[1].chips).toBe(8);
    expect(rampWithChips(steps, 1, -1)[1].chips).toBe(7);
  });

  it('DONE checks every unlocked step: right ones lock, wrong and empty ones are marked', () => {
    const steps = [step(1, 1), step(2, 2), step(3, 0), step(4, 3, true)];
    expect(rampCanCheck(steps)).toBe(true);
    const verdict = judgeRamp(steps);
    expect(verdict.steps).toEqual([step(1, 1, true), step(2, 2, false, true), step(3, 0, false, true), step(4, 3, true)]);
    expect(verdict).toMatchObject({ locked: 1, wrong: 2, complete: false });
    expect(rampLockedCount(verdict.steps)).toBe(2);
    expect(judgeRamp([step(2, 1), step(9, 8)])).toMatchObject({ locked: 2, wrong: 0, complete: true });
    // Nothing to check until an unlocked step holds a chip.
    expect(rampCanCheck([step(1, 0), step(4, 3, true)])).toBe(false);
  });

  it('says it in plain words', () => {
    expect(RAMP_RULE_LINE).toBe('BET = TRUE COUNT TAKE ONE OFF, 1 TO 8');
    expect(rampCountLabel(4)).toBe('+4');
    expect(rampCountLabel(0)).toBe('0');
    expect(rampUnitsLabel(1)).toBe('1 UNIT');
    expect(rampUnitsLabel(3)).toBe('3 UNITS');
    expect(rampHintLine([step(1, 0), step(2, 0)])).toBe('DRAG A CHIP, OR TAP A STEP');
    expect(rampHintLine([step(1, 1), step(2, 0)])).toBe('FILL EVERY STEP, THEN TAP DONE');
    expect(rampHintLine([step(1, 1, true), step(2, 0), step(3, 0)])).toBe('2 STEPS TO FIX');
    expect(rampHintLine([step(1, 1, true), step(2, 0)])).toBe('1 STEP TO FIX');
    const { stages } = trainingLevelSpec(4, 1) as { stages: Parameters<typeof rampStageDoneLine>[0] };
    expect(rampStageDoneLine(stages, 0)).toBe('RAMP BUILT. SHUFFLED STEPS NEXT.');
    expect(rampStageDoneLine(stages, 1)).toBe('RAMP BUILT. UP TO +9 NEXT.');
    expect(rampStageDoneLine(stages, 2)).toBe('RAMP BUILT.');
  });
});

describe('build the ramp — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setBuildRampRngForTests(seededRng(7));
    store().load(4, 1);
  });

  afterEach(() => {
    store().reset();
    __setBuildRampRngForTests();
    jest.useRealTimers();
  });

  it('is Ganymede level 1: three ramps of six steps, three strikes, no clock', () => {
    expect(trainingLevelSpec(4, 1)).toMatchObject({
      mode: 'game',
      game: 'buildRamp',
      stages: [
        { from: 1, to: 6, shuffled: false },
        { from: 1, to: 6, shuffled: true },
        { from: 4, to: 9, shuffled: true },
      ],
      strikes: 3,
      unit: 'STEPS',
    });
    expect(store().spec?.game).toBe('buildRamp');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().steps).toHaveLength(0);
  });

  it('begin lays out six empty steps, +1 to +6 in order', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().steps.map((s) => s.trueCount)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(store().steps.every((s) => s.chips === 0 && !s.locked && !s.wrong)).toBe(true);
    expect(store().target).toBe(6);
    expect(store().progress).toBe(0);
    expect(store().clock).toBeNull();
    expect(store().result).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('chips go on and come off one at a time, eight at the most', () => {
    store().begin();
    expect(store().addChip(3)).toBe(true);
    expect(store().addChip(3)).toBe(true);
    expect(store().steps[3].chips).toBe(2);
    expect(store().removeChip(3)).toBe(true);
    expect(store().steps[3].chips).toBe(1);
    expect(store().removeChip(0)).toBe(false);
    for (let n = 0; n < 12; n++) {
      store().addChip(5);
    }
    expect(store().steps[5].chips).toBe(8);
    expect(store().addChip(5)).toBe(false);
    expect(store().addChip(6)).toBe(false);
    expect(store().addChip(-1)).toBe(false);
    expect(store().addChip(1.5)).toBe(false);
    expect(store().misses).toBe(0);
  });

  it('DONE does nothing until a step holds a chip', () => {
    store().begin();
    expect(store().done()).toBe(false);
    expect(store().misses).toBe(0);
    expect(store().result).toBeNull();
  });

  it('a wrong step is ONE strike for the tap: right steps lock, wrong ones keep their chips', () => {
    store().begin();
    setChips(0, 1); // +1 → 1, right
    setChips(1, 2); // +2 → 1, wrong
    setChips(3, 3); // +4 → 3, right
    setChips(4, 8); // +5 → 4, wrong
    const rights = store().rightSerial;
    expect(store().done()).toBe(false);
    // Four steps wrong (two of them empty), one strike.
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(2);
    expect(store().rightSerial).toBe(rights);
    expect(store().status).toBe('playing');
    expect(store().result).toMatchObject({ right: false, line: RAMP_RULE_LINE });
    expect(store().steps.map((s) => s.locked)).toEqual([true, false, false, true, false, false]);
    expect(store().steps.map((s) => s.wrong)).toEqual([false, true, true, false, true, true]);
    expect(store().steps.map((s) => s.chips)).toEqual([1, 2, 0, 3, 8, 0]);
    // Locked steps cannot change.
    expect(store().addChip(0)).toBe(false);
    expect(store().removeChip(3)).toBe(false);
    // Changing a wrong step clears its red mark.
    expect(store().removeChip(1)).toBe(true);
    expect(store().steps[1]).toMatchObject({ chips: 1, wrong: false });
    expect(store().steps[4].wrong).toBe(true);
    // Fix the rest: the ramp is built, no more strikes.
    buildRight();
    expect(store().done()).toBe(true);
    expect(store().progress).toBe(6);
    expect(store().misses).toBe(1);
    expect(store().stars).toBe(1);
    expect(store().steps.every((s) => s.locked && !s.wrong)).toBe(true);
    expect(store().steps.map((s) => s.chips)).toEqual([1, 1, 2, 3, 4, 5]);
    expect(store().result?.right).toBe(true);
  });

  it('after a miss, DONE waits for a chip on a step that is not locked', () => {
    store().begin();
    setChips(0, 1);
    setChips(1, 0);
    expect(store().done()).toBe(false);
    expect(store().misses).toBe(1);
    // Only empty steps are left unlocked: another tap is not another strike.
    expect(store().done()).toBe(false);
    expect(store().misses).toBe(1);
  });

  it('a strike past the limit ends the run as failed, with no timers left', () => {
    store().begin();
    store().addChip(0);
    store().addChip(0); // +1 holds 2: wrong
    for (let n = 0; n < 3; n++) {
      expect(store().done()).toBe(false);
      expect(store().status).toBe('playing');
    }
    expect(store().done()).toBe(false);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().addChip(1)).toBe(false);
    expect(store().removeChip(0)).toBe(false);
    expect(store().done()).toBe(false);
    expect(store().misses).toBe(4);
  });

  it('there is no clock: waiting costs nothing', () => {
    store().begin();
    jest.advanceTimersByTime(10 * 60 * 1000);
    expect(store().status).toBe('playing');
    expect(store().misses).toBe(0);
    expect(store().clock).toBeNull();
  });

  it('a perfect run: a star a ramp, shuffled for star 2, up to +9 for star 3, then level complete', () => {
    const spec = store().spec!;
    store().begin();
    playStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(RAMP_NEXT_STAGE_MS);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().result).toBeNull();
    const second = store().steps.map((s) => s.trueCount);
    expect([...second].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(second).not.toEqual([1, 2, 3, 4, 5, 6]);
    expect(store().steps.every((s) => s.chips === 0 && !s.locked)).toBe(true);
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(4, 1)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    const third = store().steps.map((s) => s.trueCount);
    expect([...third].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9]);
    playStageRight();
    // +9 holds the top of the spread.
    expect(store().steps.find((s) => s.trueCount === 9)!.chips).toBe(BET_SPREAD_MAX);
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    // The core sends a clearing run to the count check when the level has one.
    expect(store().status).toBe(spec.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(4, 1)]).toBe(3);
  });

  it('Stop at the clear banks two stars', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(RAMP_NEXT_STAGE_MS);
    playStageRight();
    store().stopRun();
    expect(store().stars).toBe(2);
    expect(['countCheck', 'levelComplete']).toContain(store().status);
  });

  it('moves outside play are ignored', () => {
    expect(store().addChip(0)).toBe(false);
    expect(store().done()).toBe(false);
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().addChip(0)).toBe(false);
    expect(store().removeChip(0)).toBe(false);
    expect(store().done()).toBe(false);
    expect(store().misses).toBe(0);
  });
});
