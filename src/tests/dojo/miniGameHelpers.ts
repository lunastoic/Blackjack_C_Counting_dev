import { betUnitsForTrueCount } from '../../engine/betting/betRamp';
import { chipsForAmount } from '../../engine/dojo/makeBet';
import { patchesMissing } from '../../engine/dojo/patchChart';
import { rideCountLever } from '../../engine/dojo/rideCount';
import {
  chipRushBet,
  GameLevel,
  isMiniGame,
  trainingLevelSpec,
} from '../../engine/dojo';
import { frontCard, useChipRushStore } from '../../stores/chipRushStore';
import { useBetterShoeStore } from '../../stores/betterShoeStore';
import { useCountGridStore } from '../../stores/countGridStore';
import { useDealItOutStore } from '../../stores/dealItOutStore';
import { useBuildRampStore } from '../../stores/buildRampStore';
import { useMakeBetStore } from '../../stores/makeBetStore';
import { useRideCountStore } from '../../stores/rideCountStore';
import { usePatchChartStore } from '../../stores/patchChartStore';
import { useInsureOrPassStore } from '../../stores/insureOrPassStore';
import { useMatchSevenStore } from '../../stores/matchSevenStore';
import { useChartOrChangeStore } from '../../stores/chartOrChangeStore';
import { useAddOnStore } from '../../stores/addOnStore';
import { useSpeedDeckStore } from '../../stores/speedDeckStore';
import { useZeroHuntStore } from '../../stores/zeroHuntStore';
import { usePitchTableStore } from '../../stores/pitchTableStore';
import { useHeatCheckStore } from '../../stores/heatCheckStore';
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
    case 'betterShoe': {
      const game = useBetterShoeStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.result && state.round) {
          state.pick(state.round.best);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'countGrid':
    case 'trayGrid': {
      const game = useCountGridStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && state.board && !state.boardDone) {
          state.board.cells.forEach((row, r) =>
            row.forEach((cell, c) => {
              if (cell.gap && !cell.filled && game().status === 'playing') {
                game().place(r, c, cell.answer);
              }
            }),
          );
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'dealItOut': {
      const game = useDealItOutStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.judging && state.puzzle) {
          let rounds = 0;
          while (game().dealRound() && rounds++ < 100) {
            // One chip in every box until the pile can't go round.
          }
          game().lockIn();
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'buildRamp': {
      const game = useBuildRampStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing') {
          state.steps.forEach((step, index) => {
            if (step.locked) {
              return;
            }
            const want = betUnitsForTrueCount(step.trueCount);
            for (let n = 0; n < 9 && game().steps[index].chips < want; n++) {
              game().addChip(index);
            }
            for (let n = 0; n < 9 && game().steps[index].chips > want; n++) {
              game().removeChip(index);
            }
          });
          if (game().done()) {
            continue;
          }
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'makeBet': {
      const game = useMakeBetStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.judging && state.ask && state.spec) {
          for (const chip of chipsForAmount(state.ask.amount, state.spec.chips)) {
            state.addChip(chip);
          }
          game().betIt();
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'rideCount': {
      const game = useRideCountStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 20000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && state.spec) {
          state.setLever(rideCountLever(state.trueCount, state.spec.walkAt));
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'patchChart': {
      const game = usePatchChartStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && state.board && !state.boardDone) {
          for (const spot of patchesMissing(state.board)) {
            state.place(spot.row, spot.col, spot.patch);
          }
          game().done();
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'insureOrPass': {
      const game = useInsureOrPassStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 8000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.result && state.call) {
          state.answer(state.call.answer);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'matchSeven': {
      const game = useMatchSevenStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 5000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        const tile =
          state.status === 'playing' && !state.boardDone
            ? state.tiles.find((entry) => !state.placed.includes(entry.id))
            : undefined;
        if (tile) {
          state.place(tile.id, tile.answer);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'chartOrChange': {
      const game = useChartOrChangeStore.getState;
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
    case 'addOn': {
      const game = useAddOnStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 8000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.result && !state.peeking && state.round) {
          state.answer(state.round.answer);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'speedDeck': {
      const game = useSpeedDeckStore.getState;
      game().load(mapId, level);
      game().begin();
      while (game().status === 'playing' && guard++ < 5000) {
        if (game().phase === 'flipping') {
          game().flip();
          continue;
        }
        if (game().phase === 'result') {
          game().next();
          continue;
        }
        game().answer(game().deck!.count);
      }
      return game().stars;
    }
    case 'zeroHunt': {
      const game = useZeroHuntStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 8000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.result && state.table) {
          state.lockIn(state.table.total);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
    case 'pitchTable': {
      const game = usePitchTableStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 20000) {
        const state = game();
        if (state.phase === 'asking') {
          state.answer(state.plan!.checks[state.checkIndex].correct);
        } else {
          jest.advanceTimersByTime(100);
        }
      }
      return game().stars;
    }
    case 'heatCheck': {
      const game = useHeatCheckStore.getState;
      game().load(mapId, level);
      game().begin();
      while (!over(game().status) && guard++ < 8000) {
        const state = game();
        if (gameBeat(state)) {
          continue;
        }
        if (state.status === 'playing' && !state.judging && state.queue.length > 0) {
          state.sort(state.queue[0].verdict);
          continue;
        }
        jest.advanceTimersByTime(100);
      }
      return game().stars;
    }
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
