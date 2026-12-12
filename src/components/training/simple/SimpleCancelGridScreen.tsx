import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { nextStarTarget, remaining, STAR_COUNT } from '../../../engine/dojo';
import { haptics } from '../../../services/haptics';
import { useCancelGridStore } from '../../../stores/cancelGridStore';
import { colors } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CARD_ASPECT } from '../../game/PlayingCard';
import { CancelGridBoard, GRID_GAP, gridCardWidth } from '../CancelGridBoard';
import { TrainingMeter } from '../TrainingMeter';
import { SimpleButton, SimpleNote } from './SimpleLevelParts';
import { ShellGame, SimpleLevelShell } from './SimpleLevelShell';

interface SimpleCancelGridScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** The calls on offer: a grid never leaves more than three of one sign, and never asks when nothing is left. */
const CALL_ROWS: readonly (readonly number[])[] = [
  [-3, -2, -1],
  [1, 2, 3],
];
/** The stage's side padding, which the meter reaches back across. */
const STAGE_PAD = 16;
/** How much taller the foot is with the answer buttons up: the cards are sized as if it always were. */
const ANSWER_ROOM = 80;

/** The right moves so far, counted off the store as the board changes. */
interface RightTally {
  readonly serial: number;
  readonly cleared: number;
  readonly done: number;
  readonly right: number;
}

function noop() {}

/**
 * Cancel Out in the simple layout: the grid under the draining meter, drag a
 * +1 onto a −1 or tap a 7, 8 or 9, then call what is left on six big buttons.
 * The run itself is the cancel-grid store's, untouched.
 */
export function SimpleCancelGridScreen({ mapId, level }: SimpleCancelGridScreenProps) {
  const state = useCancelGridStore();
  const { spec, status, grid, gridSerial, gridsDone, selected, misses, lastMiss } = state;
  const { leftover, wrongCall, stars, targets, starBank, outcome, meter, meterDrainMs, timedOut } = state;
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    useCancelGridStore.getState().load(mapId, level);
    return () => {
      useCancelGridStore.getState().reset();
    };
  }, [mapId, level]);

  // Every clear on the board and every finished grid is one right move.
  const cleared = grid ? grid.cells.length - remaining(grid).length : 0;
  const [tally, setTally] = useState<RightTally>({ serial: gridSerial, cleared, done: gridsDone, right: 0 });
  if (tally.serial !== gridSerial || tally.cleared !== cleared || tally.done !== gridsDone) {
    const newRun = gridSerial < tally.serial || gridsDone < tally.done;
    const sameGrid = gridSerial === tally.serial;
    const gained = gridsDone > tally.done || (sameGrid && cleared > tally.cleared);
    const restarted = sameGrid && cleared < tally.cleared;
    setTally({
      serial: gridSerial,
      cleared,
      done: gridsDone,
      right: newRun || restarted ? 0 : tally.right + (gained ? 1 : 0),
    });
  }

  // The wrong call's beat: the store holds `feedback` with the leftover still up.
  const callMissed = status === 'feedback' && leftover !== null;
  const calling = status === 'asking' || callMissed;

  let shellStatus: ShellGame['status'];
  if (status === 'asking' || callMissed) {
    shellStatus = 'playing';
  } else {
    shellStatus = status;
  }

  const game: ShellGame = {
    spec: spec ? { ...spec, unit: 'GRIDS', strikes: spec.strikes } : null,
    status: shellStatus,
    progress: gridsDone,
    target: nextStarTarget(targets, stars),
    misses,
    missSerial: misses,
    rightSerial: tally.right,
    stars,
    starBank,
    outcome,
    clock: null,
    stagesDone: gridsDone,
    begin: state.begin,
    keepGoing: state.keepGoing,
    stopRun: state.stopRun,
    finishCountCheck: noop,
    reset: state.reset,
  };

  function onBoardLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if (width !== box.width || height !== box.height) {
      setBox({ width, height });
    }
  }

  function onDrop(from: number, to: number) {
    useCancelGridStore.getState().drop(from, to);
  }

  function onTap(id: number) {
    const store = useCancelGridStore.getState();
    const ok = store.tap(id);
    // Picking a +1 / −1 is only a pick: a light tap, no sound.
    if (ok && useCancelGridStore.getState().selected !== null) {
      void haptics.lightTap();
    }
  }

  // The cards keep one size whichever foot is up.
  const roomHeight = box.height - (calling ? 0 : ANSWER_ROOM);
  const cardWidth = grid && box.width > 0 && roomHeight > 0 ? gridCardWidth(grid, box.width, roomHeight) : 0;
  const cardHeight = Math.round(cardWidth / CARD_ASPECT);

  let prompt = 'Drag +1 onto −1 to cancel';
  if (callMissed) {
    prompt = `It was ${formatCount(leftover ?? 0)}`;
  } else if (calling) {
    prompt = 'What’s left?';
  }

  const controls = calling ? (
    <View style={styles.calls}>
      {CALL_ROWS.map((row) => (
        <View key={row[0]} style={styles.callRow}>
          {row.map((value) => {
            const isAnswer = callMissed && value === leftover;
            const isMiss = callMissed && value === wrongCall;
            return (
              <SimpleButton
                key={value}
                label={formatCount(value)}
                large
                variant={isAnswer ? 'green' : isMiss ? 'red' : 'dark'}
                disabled={status !== 'asking' && !isAnswer && !isMiss}
                onPress={() => {
                  if (useCancelGridStore.getState().status === 'asking') {
                    useCancelGridStore.getState().answer(value);
                  }
                }}
                style={styles.call}
                accessibilityLabel={`Answer ${value > 0 ? 'plus' : 'minus'} ${Math.abs(value)}`}
              />
            );
          })}
        </View>
      ))}
    </View>
  ) : (
    <SimpleNote>TAP A 7, 8 OR 9 TO CLEAR IT</SimpleNote>
  );

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={prompt}
      controls={controls}
      stageDoneLine="Grid cleared. Next grid."
      stretchLine="One more grid for the third star."
      failTitle={timedOut ? 'Out of time' : undefined}
      failLine={
        timedOut
          ? 'The meter drains while the grid is up. Every clear tops it up.'
          : 'A drop that doesn’t cancel or a wrong count costs a strike.'
      }
      completeTitle={stars >= STAR_COUNT ? undefined : `${gridsDone} grid${gridsDone === 1 ? '' : 's'} cleared.`}
    >
      <View style={styles.stage}>
        <View style={styles.meter}>
          <TrainingMeter meter={meter} drainMs={meterDrainMs} />
        </View>
        <View style={styles.boardArea} onLayout={onBoardLayout}>
          {grid && cardWidth > 0 ? (
            <View>
              {/* The dashed outline of every slot shows where a card has gone. */}
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                {grid.cells.map((cell, index) =>
                  cell ? null : (
                    <View
                      key={index}
                      style={[
                        styles.gap,
                        {
                          left: (index % grid.cols) * (cardWidth + GRID_GAP),
                          top: Math.floor(index / grid.cols) * (cardHeight + GRID_GAP),
                          width: cardWidth,
                          height: cardHeight,
                        },
                      ]}
                    />
                  ),
                )}
              </View>
              <CancelGridBoard
                grid={grid}
                serial={gridSerial}
                cardWidth={cardWidth}
                selected={selected}
                miss={lastMiss}
                disabled={status !== 'playing'}
                onDrop={onDrop}
                onTap={onTap}
              />
            </View>
          ) : null}
        </View>
      </View>
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    alignSelf: 'stretch',
  },
  meter: {
    marginHorizontal: -STAGE_PAD,
    marginTop: -8,
  },
  boardArea: {
    flex: 1,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gap: {
    position: 'absolute',
    borderRadius: 6,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.arcadeHighlight,
  },
  calls: {
    gap: 8,
  },
  callRow: {
    flexDirection: 'row',
    gap: 8,
  },
  call: {
    flex: 1,
    minHeight: 64,
  },
});
