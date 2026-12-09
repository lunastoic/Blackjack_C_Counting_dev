import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { PlayerAction } from '../../../engine/blackjack/rules';
import { CHART_UP_LABELS } from '../../../engine/dojo';
import {
  formatPatchCount,
  PATCH_COLUMNS,
  PATCH_LETTERS,
  PatchCell,
  PatchLetter,
  patchSpots,
} from '../../../engine/dojo/patchChart';
import { playSound } from '../../../services/audio';
import { haptics } from '../../../services/haptics';
import { usePatchChartStore } from '../../../stores/patchChartStore';
import { colors, fonts } from '../../../theme';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface PatchChartScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const LABEL_WIDTH = 30;
const CELL_GAP = 3;
const CELL_HEIGHT = 40;
const HEAD_HEIGHT = 22;
const TILE_WIDTH = 84;
const TILE_HEIGHT = 76;

const PLAY_FACE: Readonly<Record<PlayerAction, { face: string; deep: string }>> = {
  stand: { face: colors.arcadeGreen, deep: colors.arcadeGreenDeep },
  hit: { face: colors.arcadeRed, deep: colors.arcadeRedDeep },
  double: { face: colors.arcadeBlue, deep: colors.arcadeBlueDeep },
  split: { face: colors.arcadeNeutral, deep: colors.arcadeNeutralDeep },
};

const PATCH_FACE: Readonly<Record<PatchLetter, { face: string; deep: string; name: string }>> = {
  S: { face: colors.arcadeGreen, deep: colors.arcadeGreenDeep, name: 'Stand' },
  D: { face: colors.arcadeBlue, deep: colors.arcadeBlueDeep, name: 'Double' },
};

const PLAY_NAMES: Readonly<Record<PlayerAction, string>> = {
  stand: 'stand',
  hit: 'hit',
  double: 'double',
  split: 'split',
};

/** Cell width that fits ten columns and the label into `width`. */
function cellWidth(width: number): number {
  return Math.max(18, Math.floor((width - LABEL_WIDTH - CELL_GAP * PATCH_COLUMNS) / PATCH_COLUMNS));
}

/**
 * Patch the Chart: the chart you know with a true count on top. Drag an S or
 * D patch onto each box that count changes (or tap a patch, then a box), then
 * press DONE. A patch on a box that does not change is a strike.
 */
export function PatchChartScreen({ mapId, level }: PatchChartScreenProps) {
  const game = usePatchChartStore();
  const { board, status, boardDone, boardSerial, lastMiss, lastShort } = game;
  const [selected, setSelected] = useState<PatchLetter | null>(null);
  const [boardWidth, setBoardWidth] = useState(0);
  const boardRef = useRef<View>(null);
  /** The board's top-left corner on screen, for landing a dragged patch. */
  const origin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    usePatchChartStore.getState().load(mapId, level);
    return () => {
      usePatchChartStore.getState().reset();
    };
  }, [mapId, level]);

  const width = cellWidth(boardWidth);

  function measure() {
    boardRef.current?.measureInWindow((x, y) => {
      origin.current = { x, y };
    });
  }

  function onBoardLayout(event: LayoutChangeEvent) {
    setBoardWidth(event.nativeEvent.layout.width);
    measure();
  }

  function place(row: number, col: number, letter: PatchLetter) {
    if (usePatchChartStore.getState().place(row, col, letter)) {
      // The shell rings a finished board; a single patch gets a tap.
      void haptics.lightTap();
      playSound('chipTap');
    } else {
      setSelected(null);
    }
  }

  /** A patch let go at a point on screen: find the box under it. */
  function onDrop(letter: PatchLetter, x: number, y: number) {
    if (!board || width <= 0) {
      return;
    }
    const col = Math.floor((x - origin.current.x - LABEL_WIDTH - CELL_GAP) / (width + CELL_GAP));
    const row = Math.floor((y - origin.current.y - HEAD_HEIGHT) / (CELL_HEIGHT + CELL_GAP));
    if (board.rows[row]?.cells[col]) {
      place(row, col, letter);
    }
  }

  function onDone() {
    setSelected(null);
    usePatchChartStore.getState().done();
  }

  const playing = status === 'playing' && !boardDone;
  const countText = board ? formatPatchCount(board.trueCount) : '';

  let note = ' ';
  let noteTone: 'right' | 'wrong' | undefined;
  if (lastMiss) {
    note = lastMiss.line;
    noteTone = 'wrong';
  } else if (lastShort) {
    note = lastShort.line;
    noteTone = 'wrong';
  } else if (board && boardDone) {
    const changes = patchSpots(board).length;
    note =
      changes === 0
        ? `RIGHT. NOTHING CHANGES AT ${countText}`
        : `RIGHT. ${changes} ${changes === 1 ? 'BOX CHANGES' : 'BOXES CHANGE'} AT ${countText}`;
    noteTone = 'right';
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={selected ? `Tap a box for ${selected}` : 'Patch the plays that change'}
      stageDoneLine={`${game.target} boards done`}
      stretchLine={`${game.target} more boards for the third star.`}
      failLine="A patch on a box that does not change costs a strike."
      controls={
        <View style={styles.tray}>
          {PATCH_LETTERS.map((letter) => (
            <DragPatch
              key={letter}
              letter={letter}
              selected={selected === letter}
              disabled={!playing}
              onPickUp={measure}
              onDrop={onDrop}
              onTap={() => setSelected(selected === letter ? null : letter)}
            />
          ))}
          <SimpleButton
            label="Done"
            variant="gold"
            large
            disabled={!playing}
            onPress={onDone}
            style={styles.done}
            accessibilityLabel="Done, every box that changes is patched"
          />
        </View>
      }
    >
      {board ? (
        <View style={styles.boardWrap}>
          <View style={styles.countPill} accessible accessibilityLabel={`True count is ${countText}`}>
            <Text style={styles.countLabel}>TRUE COUNT IS</Text>
            <Text style={styles.countValue}>{countText}</Text>
          </View>
          <View style={styles.heads}>
            <Text style={styles.axis}>YOUR TOTAL</Text>
            <Text style={[styles.axis, styles.axisDim]}>DEALER SHOWS</Text>
          </View>
          <View ref={boardRef} onLayout={onBoardLayout} style={styles.board}>
            <View style={[styles.row, { height: HEAD_HEIGHT - CELL_GAP }]}>
              <View style={{ width: LABEL_WIDTH }} />
              {CHART_UP_LABELS.map((label) => (
                <Text key={label} style={[styles.colLabel, { width }]}>
                  {label}
                </Text>
              ))}
            </View>
            {board.rows.map((row, rowIndex) => (
              <View key={row.label} style={styles.row}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                {row.cells.map((cell, col) => (
                  <BoardCell
                    key={`${boardSerial}-${col}`}
                    cell={cell}
                    width={width}
                    missSerial={lastMiss && lastMiss.row === rowIndex && lastMiss.col === col ? lastMiss.serial : 0}
                    flashSerial={
                      lastShort && lastShort.spots.some((spot) => spot.row === rowIndex && spot.col === col)
                        ? lastShort.serial
                        : 0
                    }
                    disabled={!playing || selected === null || cell.patched}
                    onPress={() => (selected ? place(rowIndex, col, selected) : undefined)}
                    label={`${row.label} against ${CHART_UP_LABELS[col]}, ${
                      cell.patched && cell.change
                        ? `patched to ${PATCH_FACE[cell.change].name.toLowerCase()}`
                        : PLAY_NAMES[cell.play]
                    }`}
                  />
                ))}
              </View>
            ))}
          </View>
          <SimpleNote tone={noteTone}>{note}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

interface BoardCellProps {
  readonly cell: PatchCell;
  readonly width: number;
  /** Bumps when a wrong patch lands here: the box shakes it off. */
  readonly missSerial: number;
  /** Bumps when DONE was pressed with this box still to patch: it flashes. */
  readonly flashSerial: number;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly label: string;
}

function BoardCell({ cell, width, missSerial, flashSerial, disabled, onPress, label }: BoardCellProps) {
  const shake = useSharedValue(0);
  const flash = useSharedValue(0);

  useEffect(() => {
    if (missSerial > 0) {
      shake.value = withSequence(
        withTiming(-4, { duration: 50 }),
        withTiming(4, { duration: 70 }),
        withTiming(-3, { duration: 60 }),
        withTiming(0, { duration: 50 }),
      );
    }
  }, [missSerial, shake]);

  useEffect(() => {
    if (flashSerial > 0) {
      flash.value = withSequence(
        withTiming(1, { duration: 140 }),
        withTiming(0, { duration: 180 }),
        withTiming(1, { duration: 140 }),
        withTiming(0, { duration: 180 }),
        withTiming(1, { duration: 140 }),
        withTiming(0, { duration: 320 }),
      );
    }
  }, [flashSerial, flash]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  const patched = cell.patched && cell.change !== null;
  const look = PLAY_FACE[cell.play];
  return (
    <Animated.View style={shakeStyle}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        style={[
          styles.cell,
          { width, backgroundColor: look.face, borderBottomColor: look.deep },
          patched && styles.cellPatched,
        ]}
      >
        <Text style={[styles.cellText, patched && styles.cellTextPatched]}>
          {patched ? cell.change : cell.letter}
        </Text>
        <Animated.View pointerEvents="none" style={[styles.cellFlash, flashStyle]} />
      </Pressable>
    </Animated.View>
  );
}

interface DragPatchProps {
  readonly letter: PatchLetter;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onPickUp: () => void;
  readonly onDrop: (letter: PatchLetter, x: number, y: number) => void;
  readonly onTap: () => void;
}

function DragPatch({ letter, selected, disabled, onPickUp, onDrop, onTap }: DragPatchProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);
  const look = PATCH_FACE[letter];

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(6)
    .onStart(() => {
      lifted.value = withTiming(1, { duration: 100 });
      runOnJS(onPickUp)();
    })
    .onUpdate((event) => {
      dx.value = event.translationX;
      dy.value = event.translationY;
    })
    .onEnd((event) => {
      // The patch is carried by its middle; land it a little above the finger.
      runOnJS(onDrop)(letter, event.absoluteX, event.absoluteY - 18);
    })
    .onFinalize(() => {
      dx.value = withSpring(0, { damping: 18, stiffness: 220 });
      dy.value = withSpring(0, { damping: 18, stiffness: 220 });
      lifted.value = withTiming(0, { duration: 120 });
    });
  const tap = Gesture.Tap()
    .enabled(!disabled)
    .onEnd(() => {
      runOnJS(onTap)();
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1 - lifted.value * 0.5 }],
    zIndex: lifted.value > 0 ? 10 : 0,
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        style={[
          styles.tile,
          { backgroundColor: look.face, borderBottomColor: look.deep },
          selected && styles.tileSelected,
          disabled && styles.tileDisabled,
          style,
        ]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${look.name} patch`}
        accessibilityHint="Drag onto a box, or tap then tap a box"
        accessibilityState={{ selected, disabled }}
      >
        <Text style={styles.tileText}>{letter}</Text>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  boardWrap: {
    alignSelf: 'stretch',
    alignItems: 'stretch',
    gap: 8,
  },
  countPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleSlot,
    marginBottom: 4,
  },
  countLabel: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 24,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  countValue: {
    fontFamily: fonts.display,
    fontSize: 44,
    lineHeight: 46,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  heads: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  axis: {
    fontFamily: fonts.display,
    fontSize: 14,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  axisDim: {
    color: colors.simpleDim,
  },
  board: {
    alignSelf: 'stretch',
    gap: CELL_GAP,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CELL_GAP,
  },
  colLabel: {
    fontFamily: fonts.display,
    fontSize: 16,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rowLabel: {
    width: LABEL_WIDTH,
    fontFamily: fonts.display,
    fontSize: 22,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  cell: {
    height: CELL_HEIGHT,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellPatched: {
    backgroundColor: colors.arcadeMint,
    borderColor: colors.arcadeGold,
    borderBottomColor: colors.arcadeGoldDeep,
  },
  cellText: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 28,
    color: colors.arcadeCream,
    includeFontPadding: false,
    textAlign: 'center',
  },
  cellTextPatched: {
    color: colors.arcadeInkOnLight,
  },
  cellFlash: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -4,
    borderRadius: 6,
    borderWidth: 3,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGlow,
  },
  tray: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingTop: 4,
    zIndex: 5,
  },
  done: {
    flex: 1,
    maxWidth: 130,
  },
  tile: {
    width: TILE_WIDTH,
    height: TILE_HEIGHT,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileSelected: {
    borderColor: colors.arcadeGold,
  },
  tileDisabled: {
    opacity: 0.4,
  },
  tileText: {
    fontFamily: fonts.display,
    fontSize: 50,
    lineHeight: 54,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
});
