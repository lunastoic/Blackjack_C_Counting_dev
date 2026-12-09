import {
  chipRushBet,
  FLIP_MAX,
  FLIP_MIN,
  GameLevel,
  isDivideMatch,
  isMiniGame,
  remainingTiles,
  trainingLevelSpec,
} from '../../engine/dojo';
import { useBusyTableStore } from '../../stores/busyTableStore';
import { frontCard, useChipRushStore } from '../../stores/chipRushStore';
import { useDivideMatchStore } from '../../stores/divideMatchStore';
import { useFlipPointStore } from '../../stores/flipPointStore';
import { useChartFillStore } from '../../stores/chartFillStore';
import { usePaintDoublesStore } from '../../stores/paintDoublesStore';
import { usePullApartStore } from '../../stores/pullApartStore';
import { useShoeCountStore } from '../../stores/shoeCountStore';
import { useSortHandsStore } from '../../stores/sortHandsStore';

/** Plays a level's mini-game to the end, answering everything right. Returns the stars won. */
export function playMiniGamePerfectly(mapId: number, level: number): number {
  const spec = trainingLevelSpec(mapId, level);
  if (!isMiniGame(spec)) {
    throw new Error(`${mapId}:${level} is not a mini-game`);
  }
  switch (spec.mode) {
    case 'game':
      return playGamePerfectly(mapId, level, spec);
    case 'divideMatch': {
      const game = useDivideMatchStore.getState;
      game().load(mapId, level);
      game().begin();
      let guard = 0;
      while (game().status !== 'levelComplete' && game().status !== 'failed' && guard++ < 2000) {
        const state = game();
        if (state.status === 'cleared') {
          state.keepGoing();
        } else if (state.status === 'playing') {
          const grid = state.grid!;
          const left = remainingTiles(grid);
          const pair = left
            .filter((tile) => tile.kind === 'count')
            .flatMap((count) =>
              left
                .filter((tile) => tile.kind === 'deck' && isDivideMatch(count.value, tile.value, grid.target))
                .map((deck) => [count.id, deck.id] as const),
            )[0];
          state.drop(pair[0], pair[1]);
        } else {
          jest.advanceTimersByTime(100);
        }
      }
      return game().stars;
    }
    case 'chipRush': {
      const game = useChipRushStore.getState;
      game().load(mapId, level);
      game().begin();
      let guard = 0;
      while (game().status !== 'levelComplete' && game().status !== 'failed' && guard++ < 5000) {
        const state = game();
        const front = frontCard(state.cards);
        if (state.status === 'cleared') {
          state.keepGoing();
        } else if (state.status === 'playing' && front) {
          state.bet(chipRushBet(front.trueCount));
        } else {
          jest.advanceTimersByTime(100);
        }
      }
      return game().stars;
    }
    case 'flipPoint': {
      const game = useFlipPointStore.getState;
      game().load(mapId, level);
      game().begin();
      let guard = 0;
      while (game().status !== 'levelComplete' && game().status !== 'failed' && guard++ < 2000) {
        const state = game();
        if (state.status === 'cleared') {
          state.keepGoing();
        } else if (state.status === 'sweeping') {
          // Stop the slider on the index (a flip at the very end, just before it).
          const index = state.item!.play.index;
          const value = index >= FLIP_MAX ? index - 0.2 : index;
          const target = ((value - FLIP_MIN) / (FLIP_MAX - FLIP_MIN)) * spec.sweepMs;
          jest.advanceTimersByTime(Math.max(0, Math.round(target - (Date.now() - state.sweepStartedAt!))));
          game().stop();
        } else {
          jest.advanceTimersByTime(100);
        }
      }
      return game().stars;
    }
    case 'busyTable': {
      const game = useBusyTableStore.getState;
      game().load(mapId, level);
      game().begin();
      let guard = 0;
      while (game().status !== 'levelComplete' && game().status !== 'failed' && guard++ < 5000) {
        const state = game();
        if (state.status === 'cleared') {
          state.keepGoing();
        } else if (state.status === 'asking') {
          state.answer(state.deal!.count);
        } else {
          jest.advanceTimersByTime(100);
        }
      }
      return game().stars;
    }
    default:
      throw new Error(`no player for ${spec.mode}`);
  }
}

/** The moves every `mode: 'game'` level shares: keep going at the clear, skip the count check. */
function gameBeat(state: {
  status: string;
  keepGoing(): void;
  finishCountCheck(): void;
}): boolean {
  if (state.status === 'cleared') {
    state.keepGoing();
    return true;
  }
  if (state.status === 'countCheck') {
    state.finishCountCheck();
    return true;
  }
  return false;
}

const over = (status: string): boolean => status === 'levelComplete' || status === 'failed';

/** Plays one of the new games to the end, every answer right. Returns the stars won. */
function playGamePerfectly(mapId: number, level: number, spec: GameLevel): number {
  let guard = 0;
  switch (spec.game) {
    case 'chartFill': {
      const game = useChartFillStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && state.board) {
          let placed = false;
          state.board.rows.forEach((row, rowIndex) =>
            row.cells.forEach((cell, col) => {
              if (cell.gap && game().status === 'playing' && game().place(rowIndex, col, cell.answer)) {
                placed = true;
              }
            }),
          );
          if (placed) {
            continue;
          }
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'paintDoubles': {
      const game = usePaintDoublesStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing') {
          state.rows[state.activeRow].answers.forEach((answer, col) => game().paint(col, answer));
          if (game().checkRow()) {
            continue;
          }
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'pullApart': {
      const game = usePullApartStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.result && state.pair) {
          state.answer(state.pair.answer);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'sortHands': {
      const game = useSortHandsStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 8000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.judging && state.queue.length > 0) {
          state.sort(state.queue[0].answer);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'shoeCount': {
      const game = useShoeCountStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 20000) {
        const state = game();
        if (state.phase === 'asking' && state.plan) {
          state.answer(state.plan.stops[state.stopIndex].asks[state.askIndex].correct);
          continue;
        }
        jest.advanceTimersByTime(200);
      }
      return game().stars;
    }
  }
}
