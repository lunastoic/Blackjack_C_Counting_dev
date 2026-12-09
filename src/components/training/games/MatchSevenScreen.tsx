import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  formatSevenCount,
  MATCH_SEVEN_COLUMNS,
  matchSevenStage,
  SevenTile,
} from '../../../engine/dojo/matchSeven';
import { useMatchSevenStore } from '../../../stores/matchSevenStore';
import { colors, fonts } from '../../../theme';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface MatchSevenScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** The stage's side padding (see SimpleLevelShell). */
const STAGE_PADDING = 16;
const COLUMN_GAP = 6;
const COLUMN_MAX_WIDTH = 68;
const COLUMN_HEIGHT = 210;
const COLUMN_LABEL_HEIGHT = 40;
const TILE_HEIGHT = 48;
const TILE_GAP = 6;
const TRAY_GAP = 10;
/** Tiles on the tray's first row; the rest wrap under it. */
const TRAY_PER_ROW = 4;
/** No column is under the finger. */
const NO_COLUMN = -1;

/**
 * Match the Seven: a line of true counts and a tray of seven hands. Drag each
 * hand onto the count where its play changes (or tap the hand, then the
 * count). The tray sits in the same container as the columns, after them, so
 * a carried tile is always drawn on top.
 */
export function MatchSevenScreen({ mapId, level }: MatchSevenScreenProps) {
  const game = useMatchSevenStore();
  const { tiles, placed, labels, status, stage, spec, boardDone, lastMiss, timedOut } = game;
  const window = useWindowDimensions();
  const [picked, setPicked] = useState<string | null>(null);
  const lineRef = useRef<View>(null);
  /** The count line's top-left corner on screen, for landing a dragged tile. */
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  /** The column under a carried tile, as an index into the line. */
  const hover = useSharedValue(NO_COLUMN);

  useEffect(() => {
    useMatchSevenStore.getState().load(mapId, level);
    return () => {
      useMatchSevenStore.getState().reset();
    };
  }, [mapId, level]);

  const columnCount = MATCH_SEVEN_COLUMNS.length;
  const columnWidth = Math.max(
    44,
    Math.min(
      COLUMN_MAX_WIDTH,
      Math.floor((window.width - STAGE_PADDING * 2 - COLUMN_GAP * (columnCount - 1)) / columnCount),
    ),
  );
  const tileWidth = columnWidth - 6;
  const playing = status === 'playing' && !boardDone;
  // A tile picked on one board is not carried to the next.
  const selected =
    playing && picked !== null && !placed.includes(picked) ? (tiles.find((tile) => tile.id === picked) ?? null) : null;

  function measure() {
    lineRef.current?.measureInWindow((x, y) => {
      originX.value = x;
      originY.value = y;
    });
  }

  function place(tileId: string, column: number) {
    useMatchSevenStore.getState().place(tileId, column);
    setPicked(null);
  }

  /** A tile let go over the line: `index` is the column under it. */
  function onDrop(tileId: string, index: number) {
    const column = MATCH_SEVEN_COLUMNS[index];
    if (column !== undefined) {
      place(tileId, column);
    }
  }

  const stages = spec?.stages ?? [];
  const here = spec ? matchSevenStage(spec, stage) : undefined;
  const next = stages[stage + 1];
  function nextLine(): string {
    if (!next || !here) {
      return '';
    }
    if (next.clockMs && !here.clockMs) {
      return 'Against the clock';
    }
    if (here.labels && !next.labels) {
      return 'No play labels';
    }
    return 'One more board';
  }
  const coming = nextLine();

  function noteLine(): { text: string; tone?: 'right' | 'wrong' } {
    if (boardDone) {
      return { text: 'ALL SEVEN. THIS IS YOUR CHEAT SHEET.', tone: 'right' };
    }
    if (lastMiss) {
      return { text: lastMiss.line, tone: 'wrong' };
    }
    return { text: 'TRUE COUNT WHERE THE PLAY CHANGES' };
  }
  const note = noteLine();

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      showClock={Boolean(here?.clockMs)}
      prompt={
        boardDone
          ? 'Board done'
          : selected
            ? `Tap a count for ${selected.label}`
            : 'Drag each hand to its count'
      }
      stageDoneLine={coming ? `Star earned. ${coming} next.` : 'Star earned'}
      stretchLine={coming ? `${coming} for the third star.` : undefined}
      failTitle={timedOut ? 'Out of time' : undefined}
      failLine={timedOut ? 'The clock ran out before all 7 were placed.' : 'A wrong count costs a strike.'}
    >
      <View style={styles.board}>
        <View ref={lineRef} onLayout={measure} style={styles.line}>
          {MATCH_SEVEN_COLUMNS.map((column, index) => (
            <CountColumn
              key={column}
              column={column}
              index={index}
              width={columnWidth}
              tileWidth={tileWidth}
              tiles={placed
                .map((id) => tiles.find((tile) => tile.id === id))
                .filter((tile): tile is SevenTile => tile !== undefined && tile.answer === column)}
              hover={hover}
              missSerial={lastMiss && lastMiss.column === column ? lastMiss.serial : 0}
              canTap={selected !== null}
              onPress={() => (selected ? place(selected.id, column) : undefined)}
            />
          ))}
        </View>
        <SimpleNote tone={note.tone}>{note.text}</SimpleNote>
        <View style={[styles.tray, { width: tileWidth * TRAY_PER_ROW + TRAY_GAP * (TRAY_PER_ROW - 1) }]}>
          {tiles.map((tile) =>
            placed.includes(tile.id) ? (
              <View key={tile.id} style={{ width: tileWidth, height: TILE_HEIGHT }} />
            ) : (
              <DragTile
                key={tile.id}
                tile={tile}
                width={tileWidth}
                showPlay={labels}
                selected={selected?.id === tile.id}
                disabled={!playing}
                columnWidth={columnWidth}
                columnCount={columnCount}
                originX={originX}
                originY={originY}
                hover={hover}
                onPickUp={measure}
                onDrop={onDrop}
                onTap={() => setPicked(selected?.id === tile.id ? null : tile.id)}
              />
            ),
          )}
        </View>
      </View>
    </SimpleLevelShell>
  );
}

interface TileFaceProps {
  readonly tile: SevenTile;
  readonly showPlay: boolean;
}

/** What is printed on a tile: the hand, and its play when the stage shows it. */
function TileFace({ tile, showPlay }: TileFaceProps) {
  return (
    <>
      <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
        {tile.label}
      </Text>
      {showPlay ? (
        <Text style={styles.tilePlay} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {tile.play}
        </Text>
      ) : null}
    </>
  );
}

interface CountColumnProps {
  readonly column: number;
  readonly index: number;
  readonly width: number;
  readonly tileWidth: number;
  /** The tiles locked in here, first placed at the bottom. */
  readonly tiles: readonly SevenTile[];
  readonly hover: SharedValue<number>;
  readonly missSerial: number;
  readonly canTap: boolean;
  readonly onPress: () => void;
}

function CountColumn({ column, index, width, tileWidth, tiles, hover, missSerial, canTap, onPress }: CountColumnProps) {
  const shake = useSharedValue(0);
  useEffect(() => {
    if (missSerial > 0) {
      shake.value = withSequence(
        withTiming(-5, { duration: 50 }),
        withTiming(5, { duration: 70 }),
        withTiming(-3, { duration: 60 }),
        withTiming(0, { duration: 50 }),
      );
    }
  }, [missSerial, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: hover.value === index ? 1 : 0 }));
  const count = formatSevenCount(column);
  const held = tiles.map((tile) => tile.label).join(', ');

  return (
    <Animated.View style={shakeStyle}>
      <Pressable
        onPress={onPress}
        disabled={!canTap}
        accessibilityRole="button"
        accessibilityLabel={`True count ${count}${held ? `, holds ${held}` : ', empty'}`}
        style={[styles.column, { width }]}
      >
        <View style={[styles.slot, canTap && styles.slotOpen]}>
          <Animated.View style={[styles.slotGlow, glowStyle]} pointerEvents="none" />
          {tiles.map((tile) => (
            <View key={tile.id} style={[styles.tile, styles.tileLocked, { width: tileWidth }]}>
              {/* A locked tile always shows its play: the finished board is the cheat sheet. */}
              <TileFace tile={tile} showPlay />
            </View>
          ))}
        </View>
        <Text style={styles.count}>{count}</Text>
      </Pressable>
    </Animated.View>
  );
}

interface DragTileProps {
  readonly tile: SevenTile;
  readonly width: number;
  readonly showPlay: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly columnWidth: number;
  readonly columnCount: number;
  readonly originX: SharedValue<number>;
  readonly originY: SharedValue<number>;
  readonly hover: SharedValue<number>;
  readonly onPickUp: () => void;
  readonly onDrop: (tileId: string, index: number) => void;
  readonly onTap: () => void;
}

function DragTile({
  tile,
  width,
  showPlay,
  selected,
  disabled,
  columnWidth,
  columnCount,
  originX,
  originY,
  hover,
  onPickUp,
  onDrop,
  onTap,
}: DragTileProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);
  const tileId = tile.id;

  /** The column under a point on screen, or NO_COLUMN. */
  function columnAt(x: number, y: number): number {
    'worklet';
    const top = originY.value;
    if (y < top - 12 || y > top + COLUMN_HEIGHT + COLUMN_LABEL_HEIGHT) {
      return NO_COLUMN;
    }
    const index = Math.floor((x - originX.value + COLUMN_GAP / 2) / (columnWidth + COLUMN_GAP));
    return index >= 0 && index < columnCount ? index : NO_COLUMN;
  }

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
      // The tile is carried by its middle; it lands a little above the finger.
      hover.set(columnAt(event.absoluteX, event.absoluteY - 18));
    })
    .onEnd((event) => {
      const index = columnAt(event.absoluteX, event.absoluteY - 18);
      if (index !== NO_COLUMN) {
        runOnJS(onDrop)(tileId, index);
      }
    })
    .onFinalize(() => {
      // A right tile leaves the tray as it lands; a wrong one bounces back here.
      hover.set(NO_COLUMN);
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
    transform: [
      { translateX: dx.value },
      { translateY: dy.value },
      { scale: 1 + lifted.value * 0.1 },
      { rotate: `${lifted.value * -6}deg` },
    ],
    zIndex: lifted.value > 0 ? 10 : 0,
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        style={[styles.tile, { width }, selected && styles.tileSelected, disabled && styles.tileDisabled, style]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${tile.label}${showPlay ? `, ${tile.play}` : ''} tile`}
        accessibilityHint="Drag onto a true count, or tap it and then tap a count"
        accessibilityState={{ selected, disabled }}
      >
        <TileFace tile={tile} showPlay={showPlay} />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  board: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 12,
  },
  line: {
    flexDirection: 'row',
    gap: COLUMN_GAP,
  },
  column: {
    alignItems: 'center',
  },
  slot: {
    alignSelf: 'stretch',
    height: COLUMN_HEIGHT,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.simpleDim,
    backgroundColor: colors.simpleSlot,
    flexDirection: 'column-reverse',
    alignItems: 'center',
    gap: TILE_GAP,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  slotOpen: {
    borderColor: colors.arcadeGold,
  },
  slotGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.arcadeGoldEdge,
  },
  count: {
    height: COLUMN_LABEL_HEIGHT,
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: COLUMN_LABEL_HEIGHT,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  tray: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: TRAY_GAP,
    zIndex: 5,
  },
  tile: {
    height: TILE_HEIGHT,
    borderRadius: 10,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeCream,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  tileSelected: {
    borderColor: colors.arcadeGold,
  },
  tileLocked: {
    borderColor: colors.arcadeGreen,
  },
  tileDisabled: {
    opacity: 0.4,
  },
  tileLabel: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 22,
    color: colors.arcadeInkOnLight,
    textAlign: 'center',
    includeFontPadding: false,
  },
  tilePlay: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 13,
    lineHeight: 14,
    letterSpacing: 1,
    color: colors.arcadeRedDeep,
    textAlign: 'center',
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
});
