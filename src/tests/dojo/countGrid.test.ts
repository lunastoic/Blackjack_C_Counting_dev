import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import type { CountGridLevel } from '../../engine/dojo';
import {
  COUNT_GRID_COLUMNS,
  COUNT_GRID_GAPS,
  COUNT_GRID_MAX_COUNT,
  COUNT_GRID_MIN_COUNT,
  COUNT_GRID_ROWS,
  countGridGapsLeft,
  fillCountGridCell,
  formatGridCount,
  formatGridDecks,
  gridSumLine,
  gridTrueCount,
  isCountGridDone,
  makeCountGridBoard,
  trayFill,
} from '../../engine/dojo/countGrid';
import { floorTrueCount, trueCount } from '../../engine/counting/trueCount';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import {
  __setCountGridRngForTests,
  COUNT_GRID_NEXT_BOARD_MS,
  useCountGridStore,
} from '../../stores/countGridStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useCountGridStore.getState();

function gridSpec(level: number): CountGridLevel {
  return trainingLevelSpec(3, level) as CountGridLevel;
}

/** The first open gap on the felt. */
function openGap(): { row: number; col: number; answer: number } {
  const board = store().board!;
  for (let row = 0; row < board.cells.length; row++) {
    for (let col = 0; col < board.cells[row].length; col++) {
      const cell = board.cells[row][col];
      if (cell.gap && !cell.filled) {
        return { row, col, answer: cell.answer };
      }
    }
  }
  throw new Error('no open gap');
}

/** Fills every open gap of the board on the felt with its right tile. */
function fillBoardRight(): void {
  const board = store().board!;
  board.cells.forEach((row, rowIndex) =>
    row.forEach((cell, col) => {
      if (cell.gap && !cell.filled && store().status === 'playing') {
        expect(board.tiles).toContain(cell.answer);
        expect(store().place(rowIndex, col, cell.answer)).toBe(true);
      }
    }),
  );
}

/** Fills the stage's boards, waiting out the pause between them. */
function fillStageRight(): void {
  const stage = store().stage;
  let guard = 0;
  while (store().status === 'playing' && store().stage === stage && guard++ < 20) {
    fillBoardRight();
    if (store().status === 'playing') {
      expect(store().boardDone).toBe(true);
      jest.advanceTimersByTime(COUNT_GRID_NEXT_BOARD_MS);
    }
  }
}

describe('count grid — the sum', () => {
  it('rounds down, away from zero for minus counts, with the engine helper', () => {
    expect(gridTrueCount(9, 2.5)).toBe(3);
    expect(gridTrueCount(7, 2)).toBe(3);
    expect(gridTrueCount(-5, 2)).toBe(-3);
    expect(gridTrueCount(-7, 2.5)).toBe(-3);
    expect(gridTrueCount(-1, 3)).toBe(-1);
    expect(gridTrueCount(-6, 3)).toBe(-2);
    expect(gridTrueCount(2, 5)).toBe(0);
    for (let count = -COUNT_GRID_MAX_COUNT; count <= COUNT_GRID_MAX_COUNT; count++) {
      for (const decks of [1, 1.5, 2, 2.5, 3, 3.5, 4, 5]) {
        expect(gridTrueCount(count, decks)).toBe(trueCount(count, decks * 52));
        expect(gridTrueCount(count, decks)).toBe(floorTrueCount(count / decks));
      }
    }
  });

  it('writes counts, decks and the sum line', () => {
    expect(formatGridCount(3)).toBe('+3');
    expect(formatGridCount(-3)).toBe('−3');
    expect(formatGridCount(0)).toBe('0');
    expect(formatGridDecks(2)).toBe('2');
    expect(formatGridDecks(2.5)).toBe('2½');
    expect(gridSumLine(9, 2.5)).toBe('+9 ÷ 2½ = +3');
    expect(gridSumLine(-5, 2)).toBe('−5 ÷ 2 = −3');
  });

  it('a tray fills with the cards already dealt', () => {
    expect(trayFill(6, 2)).toBeCloseTo(4 / 6);
    expect(trayFill(8, 2.5)).toBeCloseTo(5.5 / 8);
    expect(trayFill(6, 6)).toBe(0);
  });
});

describe('count grid — the board', () => {
  const levels = [3, 4] as const;

  it('every box of every board is the helper’s true count', () => {
    for (const level of levels) {
      const spec = gridSpec(level);
      spec.stages.forEach((stage, stageIndex) => {
        const rng = seededRng(100 * level + stageIndex);
        for (let i = 0; i < 200; i++) {
          const board = makeCountGridBoard(stage, rng);
          expect(board.counts).toHaveLength(COUNT_GRID_ROWS);
          expect(board.decks).toHaveLength(COUNT_GRID_COLUMNS);
          board.cells.forEach((row, rowIndex) => {
            expect(row).toHaveLength(COUNT_GRID_COLUMNS);
            row.forEach((cell, col) => {
              expect(cell.answer).toBe(trueCount(board.counts[rowIndex], board.decks[col] * 52));
              expect(cell.filled).toBe(false);
              expect(Object.is(cell.answer, -0)).toBe(false);
            });
          });
        }
      });
    }
  });

  it('rows and columns are distinct and sorted, and follow the stage', () => {
    for (const level of levels) {
      const spec = gridSpec(level);
      spec.stages.forEach((stage, stageIndex) => {
        const rng = seededRng(7 * level + stageIndex);
        for (let i = 0; i < 200; i++) {
          const board = makeCountGridBoard(stage, rng);
          expect(new Set(board.decks).size).toBe(COUNT_GRID_COLUMNS);
          expect(new Set(board.counts).size).toBe(COUNT_GRID_ROWS);
          expect([...board.decks].sort((a, b) => a - b)).toEqual(board.decks);
          expect([...board.counts].sort((a, b) => a - b)).toEqual(board.counts);
          for (const count of board.counts) {
            expect(Math.abs(count)).toBeGreaterThanOrEqual(COUNT_GRID_MIN_COUNT);
            expect(Math.abs(count)).toBeLessThanOrEqual(COUNT_GRID_MAX_COUNT);
          }
          const halves = board.decks.filter((decks) => decks % 1 !== 0);
          const minus = board.counts.filter((count) => count < 0);
          expect(halves.length > 0).toBe(stage.halfDecks);
          expect(minus.length > 0).toBe(stage.negatives);
          if (stage.negatives) {
            expect(minus.length).toBeLessThan(COUNT_GRID_ROWS);
          }
          for (const decks of board.decks) {
            expect(decks).toBeGreaterThanOrEqual(1);
            expect(decks).toBeLessThanOrEqual(5);
            if (stage.trayDecks) {
              expect(decks).toBeLessThan(stage.trayDecks);
            }
          }
          expect(board.trayDecks).toBe(stage.trayDecks ?? null);
          expect(board.trayMarks).toBe(stage.trayMarks ?? false);
        }
      });
    }
  });

  it('cuts six gaps, no more than two in a line, and offers every answer plus a decoy or two', () => {
    for (const level of levels) {
      const spec = gridSpec(level);
      spec.stages.forEach((stage, stageIndex) => {
        const rng = seededRng(31 * level + stageIndex);
        for (let i = 0; i < 200; i++) {
          const board = makeCountGridBoard(stage, rng);
          expect(countGridGapsLeft(board)).toBe(COUNT_GRID_GAPS);
          for (let line = 0; line < COUNT_GRID_ROWS; line++) {
            expect(board.cells[line].filter((cell) => cell.gap).length).toBeLessThanOrEqual(2);
            expect(board.cells.filter((row) => row[line].gap).length).toBeLessThanOrEqual(2);
          }
          const needed = new Set(board.cells.flatMap((row) => row.filter((cell) => cell.gap).map((cell) => cell.answer)));
          for (const answer of needed) {
            expect(board.tiles).toContain(answer);
          }
          const decoys = board.tiles.filter((tile) => !needed.has(tile));
          expect(decoys.length).toBeGreaterThanOrEqual(1);
          expect(decoys.length).toBeLessThanOrEqual(2);
          expect(new Set(board.tiles).size).toBe(board.tiles.length);
          expect(board.tiles.length).toBeLessThanOrEqual(7);
          expect([...board.tiles].sort((a, b) => a - b)).toEqual(board.tiles);
        }
      });
    }
  });

  it('fills one gap at a time until the board is done', () => {
    let board = makeCountGridBoard(gridSpec(3).stages[0], seededRng(3));
    expect(isCountGridDone(board)).toBe(false);
    board.cells.forEach((row, rowIndex) =>
      row.forEach((cell, col) => {
        if (cell.gap) {
          board = fillCountGridCell(board, rowIndex, col);
        }
      }),
    );
    expect(isCountGridDone(board)).toBe(true);
  });
});

describe.each([
  { level: 3, game: 'countGrid', trays: false },
  { level: 4, game: 'trayGrid', trays: true },
] as const)('$game — the level', ({ level, game, trays }) => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setCountGridRngForTests(seededRng(5 + level));
    store().load(3, level);
  });

  afterEach(() => {
    store().reset();
    __setCountGridRngForTests();
    jest.useRealTimers();
  });

  it(`is Europa Ice level ${level}: three stages of three boards, three strikes`, () => {
    expect(trainingLevelSpec(3, level)).toMatchObject({
      mode: 'game',
      game,
      boardsPerStage: 3,
      strikes: 3,
      unit: 'BOARDS',
    });
    expect(store().spec?.game).toBe(game);
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(3);
    expect(store().board).toBeNull();
  });

  it('lays out a board for the stage on begin', () => {
    store().begin();
    expect(store().status).toBe('playing');
    const board = store().board!;
    expect(board.trayDecks).toBe(trays ? 6 : null);
    expect(board.trayMarks).toBe(trays);
    expect(board.decks.every((decks) => decks % 1 === 0)).toBe(true);
    expect(board.counts.every((count) => count > 0)).toBe(true);
  });

  it('a right tile fills its gap; a full board counts one and the next comes after a pause', () => {
    store().begin();
    const first = store().board!;
    const gap = openGap();
    expect(store().place(gap.row, gap.col, gap.answer)).toBe(true);
    expect(store().board!.cells[gap.row][gap.col].filled).toBe(true);
    expect(store().progress).toBe(0);
    // A filled gap, or a box that never was one, takes no tile and costs nothing.
    expect(store().place(gap.row, gap.col, gap.answer + 1)).toBe(false);
    const printed = first.cells[0].findIndex((cell) => !cell.gap);
    expect(store().place(0, printed, 99)).toBe(false);
    expect(store().misses).toBe(0);

    fillBoardRight();
    expect(store().progress).toBe(1);
    expect(store().boardDone).toBe(true);
    expect(store().status).toBe('playing');
    const serial = store().boardSerial;
    jest.advanceTimersByTime(COUNT_GRID_NEXT_BOARD_MS);
    expect(store().boardDone).toBe(false);
    expect(store().boardSerial).toBe(serial + 1);
    expect(countGridGapsLeft(store().board!)).toBe(COUNT_GRID_GAPS);
  });

  it('a wrong tile bounces back, leaves the gap open and costs a strike; the fourth ends the run', () => {
    store().begin();
    const gap = openGap();
    const board = store().board!;
    for (let miss = 1; miss <= 3; miss++) {
      expect(store().place(gap.row, gap.col, gap.answer + 1)).toBe(false);
      expect(store().misses).toBe(miss);
      expect(store().status).toBe('playing');
    }
    expect(store().lastMiss).toMatchObject({
      row: gap.row,
      col: gap.col,
      value: gap.answer + 1,
      line: gridSumLine(board.counts[gap.row], board.decks[gap.col]),
    });
    expect(store().board!.cells[gap.row][gap.col].filled).toBe(false);
    // The right tile clears the miss line.
    expect(store().place(gap.row, gap.col, gap.answer)).toBe(true);
    expect(store().lastMiss).toBeNull();
    const next = openGap();
    store().place(next.row, next.col, next.answer - 1);
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a perfect run: a star per stage, a pause after the second, three stars and the level complete', () => {
    const spec = gridSpec(level);
    store().begin();
    fillStageRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(1500);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().board!.decks.some((decks) => decks % 1 !== 0)).toBe(true);
    expect(store().board!.trayMarks).toBe(false);

    fillStageRight();
    expect(store().stars).toBe(2);
    expect(store().status).toBe('cleared');
    store().keepGoing();
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(2);
    expect(store().board!.counts.some((count) => count < 0)).toBe(true);
    expect(store().board!.trayDecks).toBe(trays ? 8 : null);

    fillStageRight();
    expect(store().stars).toBe(3);
    expect(store().status).toBe(spec.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(store().misses).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(3, level)]).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stopping after the second star ends the run with two', () => {
    store().begin();
    fillStageRight();
    jest.advanceTimersByTime(1500);
    fillStageRight();
    expect(store().status).toBe('cleared');
    store().stopRun();
    expect(store().status).toBe(gridSpec(level).countCheck ? 'countCheck' : 'levelComplete');
    expect(store().stars).toBe(2);
  });
});

describe('count grid — one store, two levels', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setCountGridRngForTests(seededRng(9));
  });

  afterEach(() => {
    store().reset();
    __setCountGridRngForTests();
    jest.useRealTimers();
  });

  it('switches between the levels, dropping the other level’s pending board', () => {
    store().load(3, 3);
    store().begin();
    fillBoardRight();
    expect(jest.getTimerCount()).toBe(1);
    store().load(3, 4);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().spec?.game).toBe('trayGrid');
    expect(store().status).toBe('idle');
    store().begin();
    expect(store().board!.trayDecks).toBe(6);
    fillBoardRight();
    store().load(3, 3);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().spec?.game).toBe('countGrid');
    store().begin();
    expect(store().board!.trayDecks).toBeNull();
  });

  it('a level that is not a grid loads no spec', () => {
    store().load(3, 1);
    expect(store().spec).toBeNull();
    store().begin();
    expect(store().status).toBe('idle');
  });
});
