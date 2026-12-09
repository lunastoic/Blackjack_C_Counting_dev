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
import { CHART_UP_LABELS, FILL_COLUMNS, FillBoard, FillTile, fillTilesLeft, isFillRowDone } from '../../../engine/dojo';
import { playSound } from '../../../services/audio';
import { haptics } from '../../../services/haptics';
import { useChartFillStore } from '../../../stores/chartFillStore';
import { colors, fonts } from '../../../theme';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface ChartFillScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const LABEL_WIDTH = 30;
const CELL_GAP = 3;
const HEAD_HEIGHT = 22;
const TILE = 88;

const TILE_FACE: Readonly<Record<FillTile, { face: string; deep: string }>> = {
  S: { face: colors.arcadeGreen, deep: colors.arcadeGreenDeep },
  H: { face: colors.arcadeRed, deep: colors.arcadeRedDeep },
};

/** Cell size that fits ten columns and the label into `width`. */
function cellSize(width: number): number {
  return Math.max(18, Math.floor((width - LABEL_WIDTH - CELL_GAP * FILL_COLUMNS) / FILL_COLUMNS));
}

/**
 * Chart Fill: a piece of the strategy chart with gaps; drag an S or H tile
 * into each gap (or tap a tile, then a gap). A finished row lights up green.
 */
export function ChartFillScreen({ mapId, level }: ChartFillScreenProps) {
  const game = useChartFillStore();
  const { board, status, stage, lastRowDone, lastMiss } = game;
  const [selected, setSelected] = useState<FillTile | null>(null);
  const [boardWidth, setBoardWidth] = useState(0);
  const boardRef = useRef<View>(null);
  /** The board's top-left corner on screen, for landing a dragged tile. */
  const origin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    useChartFillStore.getState().load(mapId, level);
    return () => {
      useChartFillStore.getState().reset();
    };
  }, [mapId, level]);

  const size = cellSize(boardWidth);

  function measure() {
    boardRef.current?.measureInWindow((x, y) => {
      origin.current = { x, y };
    });
  }

  function onBoardLayout(event: LayoutChangeEvent) {
    setBoardWidth(event.nativeEvent.layout.width);
    measure();
  }

  function place(row: number, col: number, tile: FillTile) {
    if (useChartFillStore.getState().place(row, col, tile)) {
      // A row finishing is rung by the shell; a single tile gets a tap.
      void haptics.lightTap();
      playSound('chipTap');
    }
    setSelected(null);
  }

  /** A tile let go at a point on screen: find the gap under it. */
  function onDrop(tile: FillTile, x: number, y: number) {
    if (!board || size <= 0) {
      return;
    }
    const col = Math.floor((x - origin.current.x - LABEL_WIDTH) / (size + CELL_GAP));
    const row = Math.floor((y - origin.current.y - HEAD_HEIGHT) / (size + CELL_GAP));
    const cell = board.rows[row]?.cells[col];
    if (cell && cell.gap && !cell.filled) {
      place(row, col, tile);
    }
  }

  const left = board ? fillTilesLeft(board) : { S: 0, H: 0 };
  const playing = status === 'playing';

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={selected ? `Tap a gap for ${selected}` : 'Drag a tile into each gap'}
      stageDoneLine={stage === 0 ? 'Board done. Soft totals next.' : 'Board done'}
      failLine="A wrong tile costs a strike."
      controls={
        <View style={styles.tray}>
          {(['S', 'H'] as const).map((tile) => (
            <DragTile
              key={tile}
              tile={tile}
              count={left[tile]}
              selected={selected === tile}
              disabled={!playing || left[tile] === 0}
              onPickUp={measure}
              onDrop={onDrop}
              onTap={() => setSelected(selected === tile ? null : tile)}
            />
          ))}
        </View>
      }
    >
      {board ? (
        <View style={styles.boardWrap}>
          <View style={styles.heads}>
            <Text style={styles.axis}>YOUR {board.kind === 'soft' ? 'HAND' : 'TOTAL'}</Text>
            <Text style={styles.axis}>DEALER SHOWS</Text>
          </View>
          <View ref={boardRef} onLayout={onBoardLayout} style={styles.board}>
            <View style={[styles.row, { height: HEAD_HEIGHT - CELL_GAP }]}>
              <View style={{ width: LABEL_WIDTH }} />
              {CHART_UP_LABELS.map((label) => (
                <Text key={label} style={[styles.colLabel, { width: size }]}>
                  {label}
                </Text>
              ))}
            </View>
            {board.rows.map((row, rowIndex) => (
              <BoardRow
                key={row.label}
                board={board}
                rowIndex={rowIndex}
                size={size}
                missSerial={lastMiss && lastMiss.row === rowIndex ? lastMiss.serial : 0}
                missCol={lastMiss && lastMiss.row === rowIndex ? lastMiss.col : -1}
                canTap={playing && selected !== null}
                onTapGap={(col) => (selected ? place(rowIndex, col, selected) : undefined)}
              />
            ))}
          </View>
          <SimpleNote>{lastRowDone ? `ROW ${lastRowDone} IS DONE` : ' '}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

interface BoardRowProps {
  readonly board: FillBoard;
  readonly rowIndex: number;
  readonly size: number;
  readonly missSerial: number;
  readonly missCol: number;
  readonly canTap: boolean;
  readonly onTapGap: (col: number) => void;
}

function BoardRow({ board, rowIndex, size, missSerial, missCol, canTap, onTapGap }: BoardRowProps) {
  const row = board.rows[rowIndex];
  const done = isFillRowDone(row);
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, done && styles.rowLabelDone]}>{row.label}</Text>
      {row.cells.map((cell, col) => {
        const open = cell.gap && !cell.filled;
        if (open) {
          return (
            <GapCell
              key={col}
              size={size}
              missSerial={col === missCol ? missSerial : 0}
              disabled={!canTap}
              onPress={() => onTapGap(col)}
              label={`Gap, ${row.label} against ${CHART_UP_LABELS[col]}`}
            />
          );
        }
        const look = TILE_FACE[cell.answer];
        return (
          <View
            key={col}
            style={[
              styles.cell,
              { width: size, height: size, backgroundColor: look.face, borderBottomColor: look.deep },
              done && styles.cellDone,
            ]}
          >
            <Text style={[styles.cellText, { fontSize: Math.round(size * 0.72), lineHeight: size - 4 }]}>
              {cell.answer}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

interface GapCellProps {
  readonly size: number;
  readonly missSerial: number;
  readonly disabled: boolean;
  readonly onPress: () => void;
  readonly label: string;
}

function GapCell({ size, missSerial, disabled, onPress, label }: GapCellProps) {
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
        style={[styles.gap, { width: size, height: size }]}
      />
    </Animated.View>
  );
}

interface DragTileProps {
  readonly tile: FillTile;
  readonly count: number;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onPickUp: () => void;
  readonly onDrop: (tile: FillTile, x: number, y: number) => void;
  readonly onTap: () => void;
}

function DragTile({ tile, count, selected, disabled, onPickUp, onDrop, onTap }: DragTileProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);
  const look = TILE_FACE[tile];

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
      runOnJS(onDrop)(tile, event.absoluteX, event.absoluteY - 18);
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
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1 - lifted.value * 0.45 }],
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
        accessibilityLabel={`${tile === 'S' ? 'Stand' : 'Hit'} tile, ${count} left`}
        accessibilityState={{ selected, disabled }}
      >
        <Text style={styles.tileText}>{tile}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>×{count}</Text>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  boardWrap: {
    alignSelf: 'stretch',
    gap: 8,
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
    fontSize: 15,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rowLabel: {
    width: LABEL_WIDTH,
    fontFamily: fonts.display,
    fontSize: 20,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rowLabelDone: {
    color: colors.arcadeMint,
  },
  cell: {
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellDone: {
    borderColor: colors.arcadeMint,
  },
  cellText: {
    fontFamily: fonts.display,
    color: colors.arcadeCream,
    includeFontPadding: false,
    textAlign: 'center',
  },
  gap: {
    borderRadius: 6,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleSlot,
  },
  tray: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 36,
    paddingTop: 4,
    zIndex: 5,
  },
  tile: {
    width: TILE,
    height: TILE,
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
    fontSize: 56,
    lineHeight: 60,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  badge: {
    position: 'absolute',
    top: -10,
    right: -12,
    minWidth: 34,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGold,
    alignItems: 'center',
  },
  badgeText: {
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 20,
    color: colors.arcadeInkOnLight,
    includeFontPadding: false,
  },
});
