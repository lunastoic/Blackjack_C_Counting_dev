import { CHART_LETTERS, CHART_UP_RANKS, chartPlay, flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  formatPatchCount,
  isPatchBoardDone,
  makePatchBoard,
  PATCH_COUNTS,
  PATCH_HANDS,
  PATCH_HIGH_COUNT,
  patchCell,
  patchesMissing,
  patchMissLine,
  patchRuleLine,
  patchSpots,
  pickPatchCounts,
} from '../../engine/dojo/patchChart';
import { seededRng } from '../../engine/shoe/rng';
import { COUNT_PLAYS } from '../../engine/strategy/indexPlays';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  __setPatchChartRngForTests,
  PATCH_CHART_NEXT_BOARD_MS,
  usePatchChartStore,
} from '../../stores/patchChartStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => usePatchChartStore.getState();

const DECKS = 6;

/** Row and column of a spot on the board: total 16 against a 10 is (3, 8). */
function at(total: number, up: number): { row: number; col: number } {
  return {
    row: PATCH_HANDS.findIndex((hand) => hand.value === total),
    col: CHART_UP_RANKS.indexOf(up === 11 ? 'A' : (String(up) as (typeof CHART_UP_RANKS)[number])),
  };
}

/** Patches every changing box of the board on the felt, then presses DONE. */
function patchBoardRight(): void {
  for (const spot of patchesMissing(store().board!)) {
    expect(store().place(spot.row, spot.col, spot.patch)).toBe(true);
  }
  expect(store().done()).toBe(true);
}

/** Plays the stage's boards right, waiting out the pause between them. */
function patchStageRight(): number[] {
  const stage = store().stage;
  const seen: number[] = [];
  let guard = 0;
  while (store().status === 'playing' && store().stage === stage && guard++ < 20) {
    seen.push(store().board!.trueCount);
    patchBoardRight();
    if (store().status === 'playing') {
      expect(store().boardDone).toBe(true);
      jest.advanceTimersByTime(PATCH_CHART_NEXT_BOARD_MS);
    }
  }
  return seen;
}

describe('patch the chart — the board', () => {
  it('every box shows the book play from the chart', () => {
    const board = makePatchBoard(3, DECKS);
    expect(board.rows.map((row) => row.label)).toEqual(['10', '12', '15', '16']);
    board.rows.forEach((row, rowIndex) => {
      expect(row.cells).toHaveLength(CHART_UP_RANKS.length);
      row.cells.forEach((cell, col) => {
        const play = chartPlay(PATCH_HANDS[rowIndex], CHART_UP_RANKS[col], { decks: DECKS });
        expect(cell.play).toBe(play);
        expect(cell.letter).toBe(CHART_LETTERS[play]);
        expect(cell.patched).toBe(false);
      });
    });
  });

  it('the boxes that change are the count plays at or under the count, and only where the chart differs', () => {
    for (const count of PATCH_COUNTS) {
      const board = makePatchBoard(count, DECKS);
      const expected = COUNT_PLAYS.filter((play) => {
        if (typeof play.hand !== 'number' || play.index > count) {
          return false;
        }
        const up = CHART_UP_RANKS[at(play.hand, play.up).col];
        return chartPlay({ kind: 'hard', value: play.hand }, up, { decks: DECKS }) !== play.action;
      }).map((play) => ({
        ...at(play.hand as number, play.up),
        patch: play.action === 'stand' ? 'S' : 'D',
      }));
      const spots = patchSpots(board);
      expect(spots).toHaveLength(expected.length);
      for (const spot of expected) {
        expect(spots).toContainEqual(spot);
      }
    }
  });

  it('a higher count needs more patches: none under 0, two at +2, six at +4', () => {
    const changes = (count: number) => patchSpots(makePatchBoard(count, DECKS)).length;
    expect(PATCH_COUNTS.map(changes)).toEqual([0, 1, 1, 2, 3, 6, 6]);
    expect(isPatchBoardDone(makePatchBoard(-1, DECKS))).toBe(true);
    const sixteen = at(16, 10);
    const zero = makePatchBoard(0, DECKS);
    expect(zero.rows[sixteen.row].cells[sixteen.col]).toMatchObject({ letter: 'H', change: 'S' });
    expect(isPatchBoardDone(zero)).toBe(false);
    expect(isPatchBoardDone(patchCell(zero, sixteen.row, sixteen.col))).toBe(true);
  });

  it('says why a box was wrong', () => {
    const board = makePatchBoard(3, DECKS);
    const plain = at(12, 4);
    const later = at(15, 10);
    const now = at(16, 10);
    const double = at(10, 10);
    expect(patchMissLine(board, plain.row, plain.col)).toBe('12 V 4 DOES NOT CHANGE');
    expect(patchMissLine(board, later.row, later.col)).toBe('15 V 10 STANDS AT +4, NOT +3');
    expect(patchMissLine(board, double.row, double.col)).toBe('10 V 10 DOUBLES AT +4, NOT +3');
    expect(patchRuleLine(board, now.row, now.col)).toBe('16 V 10 STANDS AT 0 OR HIGHER');
    expect(patchMissLine(board, now.row, now.col)).toBe('16 V 10 STANDS AT 0 OR HIGHER');
    expect(formatPatchCount(-1)).toBe('−1');
    expect(formatPatchCount(0)).toBe('0');
  });

  it("a stage's counts are all different, with a no-change board and one at +4 or higher", () => {
    const random = seededRng(3);
    let previous: number | null = null;
    for (let i = 0; i < 200; i++) {
      const counts = pickPatchCounts(5, random, previous);
      expect(counts).toHaveLength(5);
      expect(new Set(counts).size).toBe(5);
      expect(counts.every((count) => PATCH_COUNTS.includes(count))).toBe(true);
      expect(counts.some((count) => count < 0)).toBe(true);
      expect(counts.some((count) => count >= PATCH_HIGH_COUNT)).toBe(true);
      expect(counts[0]).not.toBe(previous);
      previous = counts[counts.length - 1];
    }
  });
});

describe('patch the chart — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setPatchChartRngForTests(seededRng(5));
    store().load(5, 3);
  });

  afterEach(() => {
    store().reset();
    __setPatchChartRngForTests();
    jest.useRealTimers();
  });

  /** Plays right boards until the one on the felt has the wanted number of changes. */
  function reachBoard(wanted: (changes: number) => boolean): void {
    let guard = 0;
    while (!wanted(patchSpots(store().board!).length) && guard++ < 5) {
      patchBoardRight();
      jest.advanceTimersByTime(PATCH_CHART_NEXT_BOARD_MS);
    }
    expect(wanted(patchSpots(store().board!).length)).toBe(true);
    expect(store().status).toBe('playing');
  }

  it('is Titan Mirage level 3: five boards a star, three stars, two strikes', () => {
    expect(trainingLevelSpec(5, 3)).toMatchObject({
      mode: 'game',
      game: 'patchChart',
      boardsPerStage: 5,
      stageCount: 3,
      strikes: 2,
      unit: 'BOARDS',
    });
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(5);
    expect(store().board).toBeNull();
  });

  it('a right patch sticks; DONE with every box patched counts the board and deals the next', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().counts).toHaveLength(5);
    expect(store().board!.trueCount).toBe(store().counts[0]);
    reachBoard((changes) => changes > 0);
    const before = store().progress;
    const serial = store().boardSerial;
    const [spot] = patchesMissing(store().board!);
    expect(store().place(spot.row, spot.col, spot.patch)).toBe(true);
    expect(store().board!.rows[spot.row].cells[spot.col].patched).toBe(true);
    // A patched box takes no second patch, and costs nothing.
    expect(store().place(spot.row, spot.col, spot.patch)).toBe(false);
    expect(store().misses).toBe(0);
    expect(store().progress).toBe(before);
    patchBoardRight();
    expect(store().progress).toBe(before + 1);
    expect(store().boardDone).toBe(true);
    // Nothing moves on a finished board.
    expect(store().done()).toBe(false);
    expect(store().progress).toBe(before + 1);
    jest.advanceTimersByTime(PATCH_CHART_NEXT_BOARD_MS);
    expect(store().boardDone).toBe(false);
    expect(store().boardSerial).toBe(serial + 1);
    expect(store().board!.trueCount).toBe(store().counts[before + 1]);
    expect(store().misses).toBe(0);
  });

  it('on a no-change board DONE straight away is right', () => {
    store().begin();
    reachBoard((changes) => changes === 0);
    expect(store().board!.trueCount).toBeLessThan(0);
    const before = store().progress;
    expect(store().done()).toBe(true);
    expect(store().progress).toBe(before + 1);
    expect(store().misses).toBe(0);
  });

  it('a patch on a box that does not change, or the wrong letter, is a strike and does not stick', () => {
    store().begin();
    reachBoard((changes) => changes > 0);
    const plain = at(12, 4);
    expect(store().place(plain.row, plain.col, 'S')).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().lastMiss).toMatchObject({ ...plain, letter: 'S', line: '12 V 4 DOES NOT CHANGE' });
    expect(store().board!.rows[plain.row].cells[plain.col].patched).toBe(false);
    const [spot] = patchesMissing(store().board!);
    const wrong = spot.patch === 'S' ? 'D' : 'S';
    expect(store().place(spot.row, spot.col, wrong)).toBe(false);
    expect(store().misses).toBe(2);
    expect(store().board!.rows[spot.row].cells[spot.col].patched).toBe(false);
    expect(store().status).toBe('playing');
    // The third strike ends the run.
    store().place(plain.row, plain.col, 'D');
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('DONE with boxes missing is a strike; the board stays to be finished', () => {
    store().begin();
    reachBoard((changes) => changes > 0);
    const before = store().progress;
    const missing = patchesMissing(store().board!);
    expect(store().done()).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(before);
    expect(store().boardDone).toBe(false);
    expect(store().lastShort!.spots).toEqual(missing);
    expect(store().lastShort!.line).toBe(patchRuleLine(store().board!, missing[0].row, missing[0].col));
    patchBoardRight();
    expect(store().progress).toBe(before + 1);
    expect(store().lastShort).toBeNull();
  });

  it('a perfect run: five different counts a stage, three stars, level complete', () => {
    store().begin();
    const first = patchStageRight();
    expect(first).toHaveLength(5);
    expect(new Set(first).size).toBe(5);
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(900);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().board!.trueCount).not.toBe(first[first.length - 1]);
    const second = patchStageRight();
    expect(new Set(second).size).toBe(5);
    expect(store().stars).toBe(2);
    expect(store().status).toBe('cleared');
    store().keepGoing();
    expect(store().status).toBe('playing');
    expect(store().board!.trueCount).not.toBe(second[second.length - 1]);
    patchStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    // No count check on this level: the run ends complete.
    expect(store().status).toBe(store().spec?.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(5, 3)]).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stopping at the clear keeps two stars', () => {
    store().begin();
    patchStageRight();
    jest.advanceTimersByTime(900);
    patchStageRight();
    expect(store().status).toBe('cleared');
    store().stopRun();
    expect(store().status).toBe('levelComplete');
    expect(store().stars).toBe(2);
  });
});
