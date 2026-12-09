import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  COUNT_GRID_COLUMNS,
  CountGridBoard,
  CountGridStage,
  formatGridCount,
  formatGridDecks,
  trayFill,
} from '../../../engine/dojo/countGrid';
import { playSound } from '../../../services/audio';
import { haptics } from '../../../services/haptics';
import { useCountGridStore } from '../../../stores/countGridStore';
import { colors, fonts } from '../../../theme';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface CountGridScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const LABEL_WIDTH = 56;
const CELL_GAP = 6;
const BOARD_MAX_WIDTH = 330;
/** The row of decks-left numbers (Count Grid) or tray pictures (Tray Grid). */
const HEAD_HEIGHT = 24;
const TRAY_HEAD_HEIGHT = 62;
const CELL_HEIGHT = 52;
const TRAY_CELL_HEIGHT = 48;
const TRAY_WIDTH = 38;
const TRAY_HEIGHT = 56;
const TILE_HEIGHT = 60;
const TILE_MAX_WIDTH = 72;
const TILE_GAP = 8;
/** The foot panel's side padding (see SimpleLevelShell). */
const PANEL_PADDING = 20;

/** Cell width that fits the label and four columns into `width`. */
function cellWidth(width: number): number {
  return Math.max(44, Math.floor((width - LABEL_WIDTH - CELL_GAP * COUNT_GRID_COLUMNS) / COUNT_GRID_COLUMNS));
}

/** What a stage adds, for the lines between stages. */
function stageLine(stage: CountGridStage | undefined, previous: CountGridStage | undefined): string {
  if (!stage) {
    return '';
  }
  if (stage.trayDecks && previous?.trayDecks && stage.trayDecks !== previous.trayDecks) {
    return `${stage.trayDecks}-deck trays`;
  }
  if (stage.negatives && !previous?.negatives) {
    return 'Minus counts';
  }
  if (previous?.trayMarks && !stage.trayMarks) {
    return 'No marks, half decks';
  }
  if (stage.halfDecks && !previous?.halfDecks) {
    return 'Half decks';
  }
  return 'Harder boards';
}

/**
 * Count Grid / Tray Grid: a times table for the true count. Drag a number
 * tile into each gap (or tap a tile, then a gap). In Tray Grid the top row
 * is pictures of the discard tray instead of the decks left.
 */
export function CountGridScreen({ mapId, level }: CountGridScreenProps) {
  const game = useCountGridStore();
  const { board, status, stage, spec, boardDone, lastMiss } = game;
  const window = useWindowDimensions();
  const [picked, setPicked] = useState<number | null>(null);
  const [boardWidth, setBoardWidth] = useState(0);
  const boardRef = useRef<View>(null);
  /** The board's top-left corner on screen, for landing a dragged tile. */
  const origin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    useCountGridStore.getState().load(mapId, level);
    return () => {
      useCountGridStore.getState().reset();
    };
  }, [mapId, level]);

  const trays = board ? board.trayDecks !== null : false;
  const width = cellWidth(boardWidth);
  const headHeight = trays ? TRAY_HEAD_HEIGHT : HEAD_HEIGHT;
  const cellHeight = trays ? TRAY_CELL_HEIGHT : CELL_HEIGHT;
  const playing = status === 'playing' && !boardDone;
  // A tile picked on one board is not carried to the next.
  const selected = picked !== null && board?.tiles.includes(picked) ? picked : null;

  function measure() {
    boardRef.current?.measureInWindow((x, y) => {
      origin.current = { x, y };
    });
  }

  function onBoardLayout(event: LayoutChangeEvent) {
    setBoardWidth(event.nativeEvent.layout.width);
    measure();
  }

  function place(row: number, col: number, value: number) {
    if (useCountGridStore.getState().place(row, col, value)) {
      // A finished board is rung by the shell; a single tile gets a tap.
      void haptics.lightTap();
      playSound('chipTap');
    }
    setPicked(null);
  }

  /** A tile let go at a point on screen: find the gap under it. */
  function onDrop(value: number, x: number, y: number) {
    if (!board || boardWidth <= 0) {
      return;
    }
    const col = Math.floor((x - origin.current.x - LABEL_WIDTH - CELL_GAP / 2) / (width + CELL_GAP));
    const row = Math.floor((y - origin.current.y - headHeight + CELL_GAP / 2) / (cellHeight + CELL_GAP));
    const cell = board.cells[row]?.[col];
    if (cell && cell.gap && !cell.filled) {
      place(row, col, value);
    }
  }

  const stages = spec?.stages ?? [];
  const nextLine = stageLine(stages[stage + 1], stages[stage]);
  const tiles = board?.tiles ?? [];
  const tileWidth = Math.max(
    44,
    Math.min(
      TILE_MAX_WIDTH,
      Math.floor((window.width - PANEL_PADDING * 2 - TILE_GAP * (tiles.length - 1)) / Math.max(1, tiles.length)),
    ),
  );

  function noteLine(): { text: string; tone?: 'right' | 'wrong' } {
    if (lastMiss) {
      return { text: lastMiss.line, tone: 'wrong' };
    }
    if (boardDone) {
      return { text: 'BOARD DONE', tone: 'right' };
    }
    return { text: trays ? 'FULL TRAY = FEW DECKS LEFT' : 'COUNT ÷ DECKS LEFT, ROUNDED DOWN' };
  }
  const note = noteLine();

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={selected !== null ? `Tap a gap for ${formatGridCount(selected)}` : 'Drag a tile into each gap'}
      stageDoneLine={nextLine ? `Star earned. ${nextLine} next.` : 'Star earned'}
      stretchLine={nextLine ? `${nextLine} for the third star.` : undefined}
      failLine="A wrong tile costs a strike."
      controls={
        <View style={styles.tray}>
          {tiles.map((value) => (
            <DragTile
              key={value}
              value={value}
              width={tileWidth}
              selected={selected === value}
              disabled={!playing}
              onPickUp={measure}
              onDrop={onDrop}
              onTap={() => setPicked(selected === value ? null : value)}
            />
          ))}
        </View>
      }
    >
      {board ? (
        <View style={styles.boardWrap}>
          <View style={styles.heads}>
            <Text style={styles.axis}>RUNNING COUNT</Text>
            <Text style={[styles.axis, styles.axisRight]}>
              {board.trayDecks === null
                ? 'DECKS LEFT'
                : board.trayMarks
                  ? `${board.trayDecks}-DECK TRAY`
                  : 'DISCARD TRAYS'}
            </Text>
          </View>
          <View ref={boardRef} onLayout={onBoardLayout} style={styles.board}>
            <View style={[styles.row, { height: headHeight - CELL_GAP }]}>
              <View style={{ width: LABEL_WIDTH }} />
              {board.decks.map((decks) => (
                <View key={decks} style={[styles.head, { width }]}>
                  {board.trayDecks === null ? (
                    <Text style={styles.colLabel}>{formatGridDecks(decks)}</Text>
                  ) : (
                    <DiscardTray trayDecks={board.trayDecks} decksLeft={decks} marks={board.trayMarks} />
                  )}
                </View>
              ))}
            </View>
            {board.counts.map((count, rowIndex) => (
              <BoardRow
                key={count}
                board={board}
                rowIndex={rowIndex}
                width={width}
                height={cellHeight}
                missSerial={lastMiss && lastMiss.row === rowIndex ? lastMiss.serial : 0}
                missCol={lastMiss && lastMiss.row === rowIndex ? lastMiss.col : -1}
                canTap={playing && selected !== null}
                onTapGap={(col) => (selected !== null ? place(rowIndex, col, selected) : undefined)}
              />
            ))}
          </View>
          <SimpleNote tone={note.tone}>{note.text}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

interface DiscardTrayProps {
  readonly trayDecks: number;
  readonly decksLeft: number;
  readonly marks: boolean;
}

/**
 * A discard tray seen from the side: the stack is the cards already dealt.
 * The decks left are the shoe size less the stack, and are never printed.
 */
function DiscardTray({ trayDecks, decksLeft, marks }: DiscardTrayProps) {
  const fill = trayFill(trayDecks, decksLeft);
  const ticks = marks ? Array.from({ length: trayDecks - 1 }, (_, index) => index + 1) : [];
  return (
    <View
      style={styles.trayBox}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Discard tray, ${formatGridDecks(trayDecks - decksLeft)} of ${trayDecks} decks dealt`}
    >
      <View style={[styles.trayStack, { height: `${fill * 100}%` }]} />
      {ticks.map((deck) => (
        <View key={deck} style={[styles.trayTick, { bottom: `${(deck / trayDecks) * 100}%` }]} />
      ))}
    </View>
  );
}

interface BoardRowProps {
  readonly board: CountGridBoard;
  readonly rowIndex: number;
  readonly width: number;
  readonly height: number;
  readonly missSerial: number;
  readonly missCol: number;
  readonly canTap: boolean;
  readonly onTapGap: (col: number) => void;
}

function BoardRow({ board, rowIndex, width, height, missSerial, missCol, canTap, onTapGap }: BoardRowProps) {
  const count = board.counts[rowIndex];
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{formatGridCount(count)}</Text>
      {board.cells[rowIndex].map((cell, col) => {
        if (cell.gap && !cell.filled) {
          const column =
            board.trayDecks === null ? `${formatGridDecks(board.decks[col])} decks left` : `tray ${col + 1}`;
          return (
            <GapCell
              key={col}
              width={width}
              height={height}
              missSerial={col === missCol ? missSerial : 0}
              disabled={!canTap}
              onPress={() => onTapGap(col)}
              label={`Gap, running count ${formatGridCount(count)}, ${column}`}
            />
          );
        }
        return (
          <View key={col} style={[styles.cell, { width, height }, cell.gap && styles.cellFilled]}>
            <Text style={styles.cellText}>{formatGridCount(cell.answer)}</Text>
          </View>
        );
      })}
    </View>
  );
}

interface GapCellProps {
  readonly width: number;
  readonly height: number;
  readonly missSerial: number;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly label: string;
}

function GapCell({ width, height, missSerial, disabled, onPress, label }: GapCellProps) {
  const shake = useSharedValue(0);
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
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  return (
    <Animated.View style={style}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.gap, { width, height }]}
      />
    </Animated.View>
  );
}

interface DragTileProps {
  readonly value: number;
  readonly width: number;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onPickUp: () => void;
  readonly onDrop: (value: number, x: number, y: number) => void;
  readonly onTap: () => void;
}

function DragTile({ value, width, selected, disabled, onPickUp, onDrop, onTap }: DragTileProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);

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
      // The tile is carried by its middle; land it a little above the finger.
      runOnJS(onDrop)(value, event.absoluteX, event.absoluteY - 18);
    })
    .onFinalize(() => {
      // Right or wrong, the tile goes back to the tray: it can be used again.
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
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1 - lifted.value * 0.1 }],
    zIndex: lifted.value > 0 ? 10 : 0,
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        style={[styles.tile, { width }, selected && styles.tileSelected, disabled && styles.tileDisabled, style]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`True count ${formatGridCount(value)} tile`}
        accessibilityState={{ selected, disabled }}
      >
        <Text style={[styles.tileText, width < 56 && styles.tileTextSmall]}>{formatGridCount(value)}</Text>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  boardWrap: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: BOARD_MAX_WIDTH,
    gap: 8,
  },
  heads: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  axis: {
    fontFamily: fonts.display,
    fontSize: 15,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  axisRight: {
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
  head: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  colLabel: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 22,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rowLabel: {
    width: LABEL_WIDTH,
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 30,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  cell: {
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellFilled: {
    backgroundColor: colors.arcadeMint,
  },
  cellText: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 32,
    color: colors.arcadeInkOnLight,
    textAlign: 'center',
    includeFontPadding: false,
  },
  gap: {
    borderRadius: 9,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleSlot,
  },
  trayBox: {
    width: TRAY_WIDTH,
    height: TRAY_HEIGHT,
    borderWidth: 3,
    borderTopWidth: 0,
    borderColor: colors.arcadeInk,
    borderBottomLeftRadius: 9,
    borderBottomRightRadius: 9,
    backgroundColor: colors.simpleSlot,
    overflow: 'hidden',
  },
  trayStack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.arcadeCream,
    borderTopWidth: 2,
    borderTopColor: colors.arcadeGoldDeep,
  },
  trayTick: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    marginBottom: -1,
    backgroundColor: colors.arcadeRed,
  },
  tray: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: TILE_GAP,
    paddingTop: 4,
    zIndex: 5,
  },
  tile: {
    height: TILE_HEIGHT,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 7,
    backgroundColor: colors.arcadeCream,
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
    fontSize: 36,
    lineHeight: 38,
    color: colors.arcadeInkOnLight,
    includeFontPadding: false,
  },
  tileTextSmall: {
    fontSize: 26,
    lineHeight: 28,
  },
});
