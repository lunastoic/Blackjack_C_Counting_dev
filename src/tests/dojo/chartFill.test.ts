import {
  CHART_UP_RANKS,
  chartPlay,
  COUNT_CHECK_BOUND,
  COUNT_CHECK_PAIRS,
  countCheckShare,
  countCheckValueAt,
  FILL_HANDS,
  fillTilesLeft,
  flashLevelKey,
  isFillRowDone,
  makeCountCheck,
  makeFillBoard,
  trainingLevelSpec,
} from '../../engine/dojo';
import { hiLoValue } from '../../engine/cards/card';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { __setChartFillRngForTests, useChartFillStore } from '../../stores/chartFillStore';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useChartFillStore.getState();

/** Fills every open gap of the board on the felt with its right tile. */
function fillBoardRight(): void {
  const board = store().board!;
  board.rows.forEach((row, rowIndex) =>
    row.cells.forEach((cell, col) => {
      if (cell.gap && store().status === 'playing') {
        expect(store().place(rowIndex, col, cell.answer)).toBe(true);
      }
    }),
  );
}

describe('chart fill — the board', () => {
  it('every cell is the book play with doubling off: stand or hit', () => {
    for (const kind of ['hard', 'soft'] as const) {
      const board = makeFillBoard(kind, 2, 2, seededRng(4));
      expect(board.rows).toHaveLength(5);
      board.rows.forEach((row, rowIndex) => {
        row.cells.forEach((cell, col) => {
          const play = chartPlay(FILL_HANDS[kind][rowIndex], CHART_UP_RANKS[col], {
            decks: 2,
            canDouble: false,
            canSplit: false,
          });
          expect(cell.answer).toBe(play === 'stand' ? 'S' : 'H');
        });
      });
    }
  });

  it('cuts the asked number of gaps in each row, one of them on the line where the row turns', () => {
    const board = makeFillBoard('hard', 2, 2, seededRng(7));
    for (const row of board.rows) {
      const gaps = row.cells.flatMap((cell, col) => (cell.gap ? [col] : []));
      expect(gaps).toHaveLength(2);
      const turn = row.cells.findIndex((cell, col) => col > 0 && cell.answer !== row.cells[col - 1].answer);
      if (turn > 0) {
        expect(gaps.some((col) => col === turn || col === turn - 1)).toBe(true);
      }
      expect(isFillRowDone(row)).toBe(false);
    }
    const left = fillTilesLeft(board);
    expect(left.S + left.H).toBe(10);
  });
});

describe('count check', () => {
  it('deals five pairs whose running count never leaves the line', () => {
    const random = seededRng(11);
    for (let i = 0; i < 50; i++) {
      const steps = makeCountCheck(random);
      expect(steps).toHaveLength(COUNT_CHECK_PAIRS);
      let count = 0;
      for (const step of steps) {
        expect(step.cards).toHaveLength(2);
        count += step.cards.reduce((sum, card) => sum + hiLoValue(card.rank), 0);
        expect(step.count).toBe(count);
        expect(Math.abs(step.count)).toBeLessThanOrEqual(COUNT_CHECK_BOUND);
      }
    }
  });

  it('maps the line to counts and back', () => {
    expect(countCheckValueAt(0)).toBe(-COUNT_CHECK_BOUND);
    expect(countCheckValueAt(0.5)).toBe(0);
    expect(countCheckValueAt(1)).toBe(COUNT_CHECK_BOUND);
    expect(countCheckValueAt(countCheckShare(3))).toBe(3);
    expect(countCheckValueAt(-2)).toBe(-COUNT_CHECK_BOUND);
  });
});

describe('chart fill — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setChartFillRngForTests(seededRng(5));
    store().load(2, 1);
  });

  afterEach(() => {
    store().reset();
    __setChartFillRngForTests();
    jest.useRealTimers();
  });

  it('is Io Inferno level 1: two boards, three strikes, a count check at the end', () => {
    expect(trainingLevelSpec(2, 1)).toMatchObject({
      mode: 'game',
      game: 'chartFill',
      boards: ['hard', 'soft'],
      strikes: 3,
      countCheck: true,
    });
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(2);
    expect(store().target).toBe(5);
  });

  it('a right tile fills its gap; a finished row counts one', () => {
    store().begin();
    expect(store().status).toBe('playing');
    const row = store().board!.rows[0];
    const gaps = row.cells.flatMap((cell, col) => (cell.gap ? [col] : []));
    expect(store().place(0, gaps[0], row.cells[gaps[0]].answer)).toBe(true);
    expect(store().progress).toBe(0);
    expect(store().place(0, gaps[1], row.cells[gaps[1]].answer)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().lastRowDone).toBe(row.label);
    // A filled gap, or a cell that never was one, takes no tile.
    expect(store().place(0, gaps[0], 'S')).toBe(false);
    expect(store().misses).toBe(0);
  });

  it('a wrong tile bounces back and costs a strike; the fourth ends the run', () => {
    store().begin();
    const row = store().board!.rows[0];
    const col = row.cells.findIndex((cell) => cell.gap);
    const wrong = row.cells[col].answer === 'S' ? 'H' : 'S';
    for (let miss = 1; miss <= 3; miss++) {
      expect(store().place(0, col, wrong)).toBe(false);
      expect(store().misses).toBe(miss);
      expect(store().status).toBe('playing');
    }
    expect(store().lastMiss).toMatchObject({ row: 0, col, tile: wrong });
    expect(store().board!.rows[0].cells[col].filled).toBe(false);
    store().place(0, col, wrong);
    expect(store().status).toBe('failed');
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('both boards clean earn three stars, then the count check, then the level is complete', () => {
    store().begin();
    fillBoardRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(1500);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().board!.kind).toBe('soft');
    fillBoardRight();
    expect(store().stars).toBe(3);
    expect(store().status).toBe('countCheck');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 1)]).toBe(3);
    expect(useDojoStore.getState().isFlashLevelUnlocked(2, 2)).toBe(true);
  });

  it('both boards with a strike on the way clear the level with two stars', () => {
    store().begin();
    const row = store().board!.rows[0];
    const col = row.cells.findIndex((cell) => cell.gap);
    store().place(0, col, row.cells[col].answer === 'S' ? 'H' : 'S');
    fillBoardRight();
    jest.advanceTimersByTime(1500);
    fillBoardRight();
    expect(store().stars).toBe(2);
    expect(store().status).toBe('countCheck');
  });
});
