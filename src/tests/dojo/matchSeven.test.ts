import { chartPlay, flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import type { ChartHand } from '../../engine/dojo';
import type { Rank } from '../../engine/cards/card';
import {
  dealSevenTiles,
  formatSevenCount,
  isSevenMatch,
  MATCH_SEVEN_COLUMNS,
  MATCH_SEVEN_INSURANCE_ID,
  matchSevenStage,
  sevenMissLine,
  sevenTilesAt,
  SEVEN_TILES,
} from '../../engine/dojo/matchSeven';
import { seededRng } from '../../engine/shoe/rng';
import {
  COUNT_PLAYS,
  indexAction,
  INSURANCE_INDEX,
  shouldTakeInsurance,
} from '../../engine/strategy/indexPlays';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  __setMatchSevenRngForTests,
  MATCH_SEVEN_HOLD_MS,
  useMatchSevenStore,
} from '../../stores/matchSevenStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useMatchSevenStore.getState();

function wrongColumn(answer: number): number {
  return MATCH_SEVEN_COLUMNS.find((column) => column !== answer)!;
}

/** Places every tile still in the tray on its own count. */
function placeBoardRight(): void {
  for (const tile of store().tiles) {
    if (store().status === 'playing' && !store().placed.includes(tile.id)) {
      expect(store().place(tile.id, tile.answer)).toBe(true);
    }
  }
}

describe('match the seven — the tiles', () => {
  it('is insurance and the six count plays, each on the index the engine gives', () => {
    expect(SEVEN_TILES).toHaveLength(7);
    const insurance = SEVEN_TILES.find((tile) => tile.id === MATCH_SEVEN_INSURANCE_ID)!;
    expect(insurance).toMatchObject({ label: 'INSURANCE', play: 'INSURE', answer: INSURANCE_INDEX });
    expect(shouldTakeInsurance(insurance.answer)).toBe(true);
    expect(shouldTakeInsurance(insurance.answer - 1)).toBe(false);
    for (const play of COUNT_PLAYS) {
      const tile = SEVEN_TILES.find((candidate) => candidate.id === play.id)!;
      expect(tile.answer).toBe(play.index);
      expect(tile.play).toBe(play.action.toUpperCase());
    }
    expect(SEVEN_TILES.map((tile) => tile.label)).toEqual([
      'INSURANCE',
      '16 v 10',
      '12 v 3',
      '12 v 2',
      '15 v 10',
      '10 v 10',
      '10 v A',
    ]);
  });

  it('agrees with the chart: under its count each hand plays the chart, from it up the tile\'s play', () => {
    const available = { canDouble: true, canSplit: true };
    for (const play of COUNT_PLAYS) {
      const tile = SEVEN_TILES.find((candidate) => candidate.id === play.id)!;
      const hand: ChartHand = { kind: 'hard', value: play.hand as number };
      const up: Rank = play.up === 11 ? 'A' : (String(play.up) as Rank);
      const chart = chartPlay(hand, up, { decks: 6 });
      expect(chart).toBe(play.below);
      expect(chart.toUpperCase()).not.toBe(tile.play);
      expect(indexAction(play, tile.answer - 1, available)).toBe(chart);
      expect(indexAction(play, tile.answer, available).toUpperCase()).toBe(tile.play);
    }
  });

  it('has a count line from 0 to +4, with +1 left empty', () => {
    expect(MATCH_SEVEN_COLUMNS).toEqual([0, 1, 2, 3, 4]);
    expect(MATCH_SEVEN_COLUMNS.map((column) => sevenTilesAt(column).length)).toEqual([1, 0, 1, 2, 3]);
    expect(MATCH_SEVEN_COLUMNS.map(formatSevenCount)).toEqual(['0', '+1', '+2', '+3', '+4']);
  });

  it('deals all seven, shuffled', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const tiles = dealSevenTiles(seededRng(seed));
      expect(new Set(tiles.map((tile) => tile.id))).toEqual(new Set(SEVEN_TILES.map((tile) => tile.id)));
      expect(tiles).toHaveLength(7);
      orders.add(tiles.map((tile) => tile.id).join());
    }
    expect(orders.size).toBeGreaterThan(10);
  });

  it('matches a tile only on its own count, and a miss line never gives the answer', () => {
    for (const tile of SEVEN_TILES) {
      for (const column of MATCH_SEVEN_COLUMNS) {
        expect(isSevenMatch(tile, column)).toBe(column === tile.answer);
      }
    }
    expect(sevenMissLine(2)).toBe('NOT +2');
    expect(sevenMissLine(0)).toBe('NOT 0');
  });

  it('reads a stage past the list as the last one', () => {
    const spec = { stages: [{ labels: true }, { labels: false, clockMs: 100 }] };
    expect(matchSevenStage(spec, 0)).toEqual({ labels: true });
    expect(matchSevenStage(spec, 5)).toEqual({ labels: false, clockMs: 100 });
  });
});

describe('match the seven — the run', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setMatchSevenRngForTests(seededRng(7));
    store().load(5, 2);
  });

  afterEach(() => {
    store().reset();
    __setMatchSevenRngForTests();
    jest.useRealTimers();
  });

  it('is Titan level 2: three boards, labels then none then a clock, two strikes', () => {
    const spec = trainingLevelSpec(5, 2);
    expect(spec).toMatchObject({ mode: 'game', game: 'matchSeven', strikes: 2, unit: 'PLACED' });
    expect(store().spec).toBe(spec);
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().spec!.stages[0]).toEqual({ labels: true });
    expect(store().spec!.stages[1]).toEqual({ labels: false });
    expect(store().spec!.stages[2].labels).toBe(false);
    expect(store().spec!.stages[2].clockMs).toBeGreaterThan(0);
  });

  it('begins with seven shuffled tiles, labels on, no clock', () => {
    store().begin();
    jest.advanceTimersByTime(1);
    expect(store().status).toBe('playing');
    expect(store().tiles).toHaveLength(7);
    expect(store().placed).toEqual([]);
    expect(store().labels).toBe(true);
    expect(store().target).toBe(7);
    expect(store().clock).toBeNull();
  });

  it('a right column locks the tile in; it cannot be placed twice', () => {
    store().begin();
    const tile = store().tiles[0];
    expect(store().place(tile.id, tile.answer)).toBe(true);
    expect(store().placed).toEqual([tile.id]);
    expect(store().progress).toBe(1);
    expect(store().place(tile.id, tile.answer)).toBe(false);
    expect(store().progress).toBe(1);
    expect(store().misses).toBe(0);
  });

  it('a wrong column is a strike, leaves the tile in the tray and says only NOT that count', () => {
    store().begin();
    const tile = store().tiles[0];
    const column = wrongColumn(tile.answer);
    expect(store().place(tile.id, column)).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().placed).toEqual([]);
    expect(store().progress).toBe(0);
    expect(store().lastMiss).toMatchObject({ tileId: tile.id, column, line: `NOT ${formatSevenCount(column)}` });
    expect(store().lastMiss!.line).not.toContain(formatSevenCount(tile.answer));
    // The next right tile clears the line.
    expect(store().place(tile.id, tile.answer)).toBe(true);
    expect(store().lastMiss).toBeNull();
  });

  it('ignores a column that is not on the line', () => {
    store().begin();
    expect(store().place(store().tiles[0].id, 9)).toBe(false);
    expect(store().misses).toBe(0);
  });

  it('strikes past the limit end the run as failed, with no timers left', () => {
    store().begin();
    const tile = store().tiles[0];
    const column = wrongColumn(tile.answer);
    store().place(tile.id, column);
    store().place(tile.id, column);
    expect(store().status).toBe('playing');
    store().place(tile.id, column);
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(3);
    expect(store().timedOut).toBe(false);
    expect(store().stars).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    expect(store().place(tile.id, tile.answer)).toBe(false);
  });

  it('a finished board earns a star and stays up before the next, which hides the plays', () => {
    store().begin();
    placeBoardRight();
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    expect(store().boardDone).toBe(true);
    expect(store().placed).toHaveLength(7);
    jest.advanceTimersByTime(MATCH_SEVEN_HOLD_MS - 1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(1);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().labels).toBe(false);
    expect(store().placed).toEqual([]);
    expect(store().boardDone).toBe(false);
  });

  it('a perfect run: cleared at two stars, the last board held up, then three stars and level complete', () => {
    store().begin();
    placeBoardRight();
    jest.advanceTimersByTime(MATCH_SEVEN_HOLD_MS);
    placeBoardRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    store().keepGoing();
    jest.advanceTimersByTime(1);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(2);
    expect(store().clock).not.toBeNull();
    expect(store().clock!.durationMs).toBe(store().spec!.stages[2].clockMs);

    placeBoardRight();
    // The last board is held up as the cheat sheet: the clock is off, the star still to come.
    expect(store().boardDone).toBe(true);
    expect(store().clock).toBeNull();
    expect(store().status).toBe('playing');
    expect(store().stars).toBe(2);
    jest.advanceTimersByTime(MATCH_SEVEN_HOLD_MS);
    expect(store().stars).toBe(3);
    expect(store().progress).toBe(7);
    expect(store().status).toBe(store().spec!.countCheck ? 'countCheck' : 'levelComplete');
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(store().misses).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(5, 2)]).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stopping at two stars ends the run complete', () => {
    store().begin();
    placeBoardRight();
    jest.advanceTimersByTime(MATCH_SEVEN_HOLD_MS);
    placeBoardRight();
    store().stopRun();
    expect(store().status).toBe(store().spec!.countCheck ? 'countCheck' : 'levelComplete');
    expect(store().stars).toBe(2);
  });

  function reachClockBoard(): void {
    store().begin();
    placeBoardRight();
    jest.advanceTimersByTime(MATCH_SEVEN_HOLD_MS);
    placeBoardRight();
    store().keepGoing();
    jest.advanceTimersByTime(1);
  }

  it('the clock is one for the whole board: placing a tile does not restart it', () => {
    reachClockBoard();
    const clock = store().clock!;
    jest.advanceTimersByTime(5000);
    const tile = store().tiles[0];
    store().place(tile.id, tile.answer);
    expect(store().clock).toBe(clock);
    store().place(store().tiles[1].id, wrongColumn(store().tiles[1].answer));
    expect(store().clock).toBe(clock);
  });

  it('the clock running out costs every strike and ends the run; the two stars stay banked', () => {
    reachClockBoard();
    const clockMs = store().spec!.stages[2].clockMs!;
    const tile = store().tiles[0];
    store().place(tile.id, tile.answer);
    jest.advanceTimersByTime(clockMs - 2);
    expect(store().status).toBe('playing');
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(2);
    expect(store().timedOut).toBe(true);
    expect(store().misses).toBe(store().spec!.strikes + 1);
    expect(store().clock).toBeNull();
    expect(store().stars).toBe(2);
    // The core ends a run that already holds its clearing stars as complete, not failed.
    expect(store().status).toBe(store().spec!.countCheck ? 'countCheck' : 'levelComplete');
    expect(store().place(store().tiles[1].id, store().tiles[1].answer)).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('the clock running out adds to strikes already taken, and still ends the run', () => {
    reachClockBoard();
    const tile = store().tiles[0];
    store().place(tile.id, wrongColumn(tile.answer));
    expect(store().misses).toBe(1);
    jest.advanceTimersByTime(store().spec!.stages[2].clockMs!);
    expect(store().timedOut).toBe(true);
    expect(store().misses).toBe(store().spec!.strikes + 1);
    expect(store().status).not.toBe('playing');
  });

  it('the clock cannot run out on a finished board', () => {
    reachClockBoard();
    jest.advanceTimersByTime(store().spec!.stages[2].clockMs! - 500);
    placeBoardRight();
    jest.advanceTimersByTime(MATCH_SEVEN_HOLD_MS);
    expect(store().stars).toBe(3);
    expect(store().status).not.toBe('failed');
  });

  it('try again after a fail deals a fresh first board', () => {
    store().begin();
    const tile = store().tiles[0];
    for (let n = 0; n < 3; n++) {
      store().place(tile.id, wrongColumn(tile.answer));
    }
    expect(store().status).toBe('failed');
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(0);
    expect(store().misses).toBe(0);
    expect(store().placed).toEqual([]);
    expect(store().labels).toBe(true);
    expect(store().lastMiss).toBeNull();
  });
});
