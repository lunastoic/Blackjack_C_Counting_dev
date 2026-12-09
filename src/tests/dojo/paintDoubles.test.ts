import { CHART_UP_RANKS, chartPlay, flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  emptyPaint,
  makePaintRows,
  PAINT_COLUMNS,
  PAINT_HANDS,
  PAINT_MIXED_ROWS,
  paintStageHands,
  paintStageRowCount,
  paintWrongCols,
} from '../../engine/dojo/paintDoubles';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  __setPaintDoublesRngForTests,
  PAINT_MISS_SHOW_MS,
  usePaintDoublesStore,
} from '../../stores/paintDoublesStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => usePaintDoublesStore.getState();

/** Paints the active row as the book has it. */
function paintActiveRight(): void {
  const row = store().rows[store().activeRow];
  row.answers.forEach((answer, col) => store().paint(col, answer));
}

/** Paints the active row with exactly one box wrong. */
function paintActiveWrong(): void {
  paintActiveRight();
  store().toggle(0);
}

/** Paints and checks every row right until the stage ends (status leaves 'playing'). */
function playStageRight(): void {
  let guard = 0;
  while (store().status === 'playing' && guard++ < 50) {
    paintActiveRight();
    expect(store().checkRow()).toBe(true);
  }
}

describe('paint the doubles — the rows', () => {
  it('has hard 8–11 and soft A-2 to A-7, and every box agrees with the chart', () => {
    for (const decks of [1, 2, 6] as const) {
      const hard = makePaintRows('hard', decks);
      const soft = makePaintRows('soft', decks);
      expect(hard.map((row) => row.label)).toEqual(['8', '9', '10', '11']);
      expect(soft.map((row) => row.label)).toEqual(['A-2', 'A-3', 'A-4', 'A-5', 'A-6', 'A-7']);
      for (const row of [...hard, ...soft]) {
        expect(row.answers).toHaveLength(PAINT_COLUMNS);
        row.answers.forEach((answer, col) => {
          expect(answer).toBe(chartPlay(row.hand, CHART_UP_RANKS[col], { decks }) === 'double');
        });
      }
    }
  });

  it('doubles 11 against a 6 and never doubles a soft hand against a 10', () => {
    const six = CHART_UP_RANKS.indexOf('6');
    const ten = CHART_UP_RANKS.indexOf('10');
    expect(makePaintRows('hard', 2)[3].answers[six]).toBe(true);
    for (const row of makePaintRows('soft', 2)) {
      expect(row.answers[ten]).toBe(false);
    }
  });

  it('the mixed stage picks six different rows of the ten, shuffled by the seed', () => {
    const all = [...PAINT_HANDS.hard, ...PAINT_HANDS.soft];
    const a = paintStageHands('mixed', seededRng(4));
    const b = paintStageHands('mixed', seededRng(4));
    expect(a).toEqual(b);
    expect(a).toHaveLength(PAINT_MIXED_ROWS);
    expect(new Set(a.map((hand) => `${hand.kind}${hand.value}`)).size).toBe(PAINT_MIXED_ROWS);
    for (const hand of a) {
      expect(all).toContainEqual(hand);
    }
    const orders = new Set(
      [1, 2, 3, 4, 5].map((seed) =>
        paintStageHands('mixed', seededRng(seed))
          .map((hand) => `${hand.kind}${hand.value}`)
          .join(),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
    expect(paintStageRowCount('hard')).toBe(4);
    expect(paintStageRowCount('soft')).toBe(6);
    expect(paintStageRowCount('mixed')).toBe(6);
  });

  it('lists the wrong boxes: painted where the book does not double, or a double left bare', () => {
    const row = makePaintRows('hard', 2)[3];
    expect(paintWrongCols(row, row.answers)).toEqual([]);
    const bare = emptyPaint();
    expect(paintWrongCols(row, bare)).toEqual(row.answers.flatMap((answer, col) => (answer ? [col] : [])));
    const flipped = row.answers.map((answer, col) => (col === 2 ? !answer : answer));
    expect(paintWrongCols(row, flipped)).toEqual([2]);
  });
});

describe('paint the doubles — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setPaintDoublesRngForTests(seededRng(9));
    store().load(2, 2);
  });

  afterEach(() => {
    store().reset();
    __setPaintDoublesRngForTests();
    jest.useRealTimers();
  });

  it('is Io level 2: hard, soft, then mixed; three strikes; rows are the unit', () => {
    expect(trainingLevelSpec(2, 2)).toMatchObject({
      mode: 'game',
      game: 'paintDoubles',
      stages: ['hard', 'soft', 'mixed'],
      strikes: 3,
      unit: 'ROWS',
    });
    expect(store().spec?.game).toBe('paintDoubles');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().target).toBe(4);
    expect(store().rows).toHaveLength(0);
  });

  it('begins on the top hard row with nothing painted', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().rows.map((row) => row.label)).toEqual(['8', '9', '10', '11']);
    expect(store().activeRow).toBe(0);
    expect(store().painted).toEqual(emptyPaint());
    expect(store().target).toBe(4);
  });

  it('paint sets a box, toggle flips it, and boxes off the row are ignored', () => {
    store().begin();
    store().paint(3, true);
    store().paint(3, true);
    expect(store().painted[3]).toBe(true);
    store().toggle(3);
    expect(store().painted[3]).toBe(false);
    store().toggle(4);
    expect(store().painted[4]).toBe(true);
    store().paint(4, false);
    store().paint(-1, true);
    store().paint(PAINT_COLUMNS, true);
    store().toggle(1.5);
    expect(store().painted).toEqual(emptyPaint());
  });

  it('a row painted as the book has it locks and moves on; a row with no doubles is right left empty', () => {
    store().begin();
    const rows = store().rows;
    const noDoubles = rows.findIndex((row) => row.answers.every((answer) => !answer));
    for (let index = 0; index < rows.length - 1; index++) {
      if (index === noDoubles) {
        // Nothing to paint: ROW DONE on the bare row is the answer.
        expect(store().painted).toEqual(emptyPaint());
      } else {
        paintActiveRight();
      }
      expect(store().checkRow()).toBe(true);
      expect(store().activeRow).toBe(index + 1);
      expect(store().progress).toBe(index + 1);
      expect(store().lastRowDone).toBe(rows[index].label);
      expect(store().painted).toEqual(emptyPaint());
    }
    expect(store().misses).toBe(0);
  });

  it('a wrong box costs a strike, shows the wrong boxes, then wipes the row to be painted again', () => {
    store().begin();
    store().checkRow();
    // Row 9 has doubles: paint all but one of them, and one box too many.
    expect(store().activeRow).toBeGreaterThanOrEqual(0);
    const index = store().rows.findIndex((row, i) => i >= store().activeRow && row.answers.some(Boolean));
    while (store().activeRow < index) {
      paintActiveRight();
      store().checkRow();
    }
    const misses = store().misses;
    const row = store().rows[index];
    const missed = row.answers.indexOf(true);
    const extra = row.answers.indexOf(false);
    paintActiveRight();
    store().paint(missed, false);
    store().paint(extra, true);
    const rightSerial = store().rightSerial;
    expect(store().checkRow()).toBe(false);
    expect(store().misses).toBe(misses + 1);
    expect(store().rightSerial).toBe(rightSerial);
    expect(store().lastMiss).toMatchObject({ row: index, cols: [missed, extra].sort((a, b) => a - b) });
    expect(store().activeRow).toBe(index);
    // While the miss is on show the row cannot be painted or checked.
    expect(store().showingMiss).toBe(true);
    expect(store().painted[extra]).toBe(true);
    store().toggle(extra);
    expect(store().painted[extra]).toBe(true);
    expect(store().checkRow()).toBe(false);
    expect(store().misses).toBe(misses + 1);
    jest.advanceTimersByTime(PAINT_MISS_SHOW_MS);
    expect(store().showingMiss).toBe(false);
    expect(store().painted).toEqual(emptyPaint());
    expect(store().activeRow).toBe(index);
    // The same row, painted right this time.
    const serial = store().lastMiss!.serial;
    paintActiveRight();
    expect(store().checkRow()).toBe(true);
    expect(store().activeRow).toBe(index + 1);
    // A second miss carries a new serial.
    if (store().status === 'playing') {
      paintActiveWrong();
      store().checkRow();
      expect(store().lastMiss!.serial).toBeGreaterThan(serial);
    }
  });

  it('strikes past the limit end the run as failed, with no timers left', () => {
    store().begin();
    for (let strike = 1; strike <= 3; strike++) {
      paintActiveWrong();
      expect(store().checkRow()).toBe(false);
      expect(store().status).toBe('playing');
      expect(store().misses).toBe(strike);
      jest.advanceTimersByTime(PAINT_MISS_SHOW_MS);
    }
    paintActiveWrong();
    expect(store().checkRow()).toBe(false);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    // Nothing moves after the run is over.
    store().toggle(2);
    expect(store().checkRow()).toBe(false);
    expect(store().misses).toBe(4);
  });

  it('a perfect run: a star per stage, a pause at the clear, three stars and the count check', () => {
    store().begin();
    playStageRight();
    expect(store().stagesDone).toBe(1);
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    expect(store().activeRow).toBe(4);
    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().target).toBe(6);
    expect(store().progress).toBe(0);
    expect(store().activeRow).toBe(0);
    expect(store().rows.map((row) => row.label)).toEqual(['A-2', 'A-3', 'A-4', 'A-5', 'A-6', 'A-7']);
    playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 2)]).toBe(2);
    store().keepGoing();
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(2);
    expect(store().rows).toHaveLength(PAINT_MIXED_ROWS);
    expect(store().target).toBe(PAINT_MIXED_ROWS);
    playStageRight();
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe('countCheck');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(2, 2)]).toBe(3);
  });

  it('Stop at the clear banks two stars and goes to the count check', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1400);
    playStageRight();
    store().stopRun();
    expect(store().status).toBe('countCheck');
    expect(store().stars).toBe(2);
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
  });

  it('painting and checking outside play are ignored', () => {
    store().toggle(0);
    expect(store().painted).toEqual(emptyPaint());
    expect(store().checkRow()).toBe(false);
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    store().toggle(0);
    expect(store().painted).toEqual(emptyPaint());
    expect(store().checkRow()).toBe(false);
    expect(store().misses).toBe(0);
  });
});
