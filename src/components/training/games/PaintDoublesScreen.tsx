import React, { useEffect } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { CHART_UP_LABELS } from '../../../engine/dojo';
import { PAINT_COLUMNS, PaintRow, PaintStageKind } from '../../../engine/dojo/paintDoubles';
import { haptics } from '../../../services/haptics';
import { usePaintDoublesStore } from '../../../stores/paintDoublesStore';
import { colors, fonts } from '../../../theme';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface PaintDoublesScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const LABEL_WIDTH = 36;
const CELL_GAP = 4;
const CELL_HEIGHT = 44;

const STAGE_NAMES: Readonly<Record<PaintStageKind, string>> = {
  hard: 'Hard totals',
  soft: 'Soft hands',
  mixed: 'Mixed rows',
};

/**
 * Paint the Doubles: an empty piece of the chart. Swipe along the gold row to
 * paint the boxes where the book doubles (or tap a box to flip it), then tap
 * ROW DONE. A row with no doubles is left empty.
 */
export function PaintDoublesScreen({ mapId, level }: PaintDoublesScreenProps) {
  const game = usePaintDoublesStore();
  const { spec, rows, activeRow, painted, showingMiss, lastRowDone, lastMiss, status, stage } = game;

  useEffect(() => {
    usePaintDoublesStore.getState().load(mapId, level);
    return () => {
      usePaintDoublesStore.getState().reset();
    };
  }, [mapId, level]);

  const playing = status === 'playing';
  const kind = spec?.stages[stage] ?? 'hard';
  const nextKind = spec?.stages[stage + 1];
  const active = rows[activeRow];
  const missHere = lastMiss !== null && lastMiss.row === activeRow;

  let note = ' ';
  let noteTone: 'wrong' | undefined;
  if (active && showingMiss) {
    note = `NOT QUITE · PAINT ROW ${active.label} AGAIN`;
    noteTone = 'wrong';
  } else if (!active && lastRowDone) {
    note = `ROW ${lastRowDone} IS DONE`;
  } else if (active && missHere) {
    note = `PAINT ROW ${active.label} AGAIN`;
  } else if (active && lastRowDone) {
    note = `ROW ${lastRowDone} IS DONE · KEEP GOING ON ${active.label}`;
  } else if (active) {
    note = `START ON ROW ${active.label}`;
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt="Swipe where you double. Some rows have none."
      stageDoneLine={
        nextKind ? `${STAGE_NAMES[kind]} done. ${STAGE_NAMES[nextKind]} next.` : `${STAGE_NAMES[kind]} done.`
      }
      stretchLine="A mix of both for the third star."
      failLine="A row with a wrong box costs a strike."
      controls={
        <SimpleButton
          label="Row done"
          variant="gold"
          large
          disabled={!playing || showingMiss || !active}
          onPress={() => {
            usePaintDoublesStore.getState().checkRow();
          }}
          accessibilityLabel={active ? `Row done: check row ${active.label}` : 'Row done'}
        />
      }
    >
      {rows.length > 0 ? (
        <View style={styles.boardWrap}>
          <View style={styles.heads}>
            <Text style={styles.axis}>YOUR {kind === 'hard' ? 'TOTAL' : 'HAND'}</Text>
            <Text style={[styles.axis, styles.axisDealer]}>DEALER SHOWS</Text>
          </View>
          <View style={styles.board}>
            <View style={styles.row}>
              <View style={styles.labelBox} />
              <View style={styles.cells}>
                {CHART_UP_LABELS.map((label) => (
                  <Text key={label} style={styles.colLabel}>
                    {label}
                  </Text>
                ))}
              </View>
            </View>
            {rows.map((row, index) =>
              index === activeRow ? (
                <ActiveRow
                  key={row.label}
                  row={row}
                  painted={painted}
                  enabled={playing && !showingMiss}
                  missCols={showingMiss && missHere ? lastMiss.cols : NO_COLS}
                  missSerial={missHere ? lastMiss.serial : 0}
                />
              ) : (
                <StillRow key={row.label} row={row} done={index < activeRow} />
              ),
            )}
          </View>
          <SimpleNote tone={noteTone}>{note}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

const NO_COLS: readonly number[] = [];

/** A finished row (its doubles in blue, a green outline) or one not reached yet (dimmed). */
function StillRow({ row, done }: { row: PaintRow; done: boolean }) {
  return (
    <View
      style={[styles.row, !done && styles.rowWaiting]}
      accessible
      accessibilityLabel={
        done
          ? `Row ${row.label}, done. Double against ${
              row.answers
                .map((answer, col) => (answer ? CHART_UP_LABELS[col] : null))
                .filter(Boolean)
                .join(', ') || 'nothing'
            }`
          : `Row ${row.label}, not reached yet`
      }
    >
      <View style={styles.labelBox}>
        <Text style={[styles.rowLabel, done && styles.rowLabelDone]} numberOfLines={1} adjustsFontSizeToFit>
          {row.label}
        </Text>
      </View>
      <View style={styles.cells}>
        {row.answers.map((answer, col) => {
          const blue = done && answer;
          return (
            <View key={col} style={[styles.cell, blue && styles.cellPainted, done && styles.cellDone]}>
              {blue ? <Text style={styles.cellText}>D</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

interface ActiveRowProps {
  readonly row: PaintRow;
  readonly painted: readonly boolean[];
  readonly enabled: boolean;
  /** Wrong boxes on show after a failed check. */
  readonly missCols: readonly number[];
  readonly missSerial: number;
}

/**
 * The stroke in hand: whether it paints or wipes, and the box it is on. Only
 * one row is ever live, so one stroke is enough.
 */
let stroke: { readonly on: boolean; readonly col: number } = { on: true, col: -1 };

function apply(from: number, to: number) {
  const store = usePaintDoublesStore.getState();
  const { on } = stroke;
  let changed = false;
  for (let col = Math.min(from, to); col <= Math.max(from, to); col++) {
    if (store.painted[col] !== on) {
      store.paint(col, on);
      changed = true;
    }
  }
  if (changed) {
    void haptics.lightTap();
  }
}

/** The first box touched decides: a bare box starts a painting stroke, a painted one a wiping stroke. */
function strokeStart(col: number) {
  stroke = { on: !usePaintDoublesStore.getState().painted[col], col };
  apply(col, col);
}

function strokeTo(col: number) {
  const from = stroke.col;
  if (from < 0) {
    strokeStart(col);
    return;
  }
  stroke = { ...stroke, col };
  // A fast swipe can jump boxes: fill in the ones between.
  apply(from, col);
}

/** The row being painted: one pan along it paints (or wipes) every box the finger crosses. */
function ActiveRow({ row, painted, enabled, missCols, missSerial }: ActiveRowProps) {
  const width = useSharedValue(0);
  const lastCol = useSharedValue(-1);
  function onCellsLayout(event: LayoutChangeEvent) {
    width.value = event.nativeEvent.layout.width;
  }

  function toggle(col: number) {
    usePaintDoublesStore.getState().toggle(col);
  }

  // A touch that never moves is the tap: it flips the one box under it.
  const pan = Gesture.Pan()
    .enabled(enabled)
    .minDistance(0)
    .hitSlop({ top: 6, bottom: 6 })
    .onBegin((event) => {
      if (width.value <= 0) {
        lastCol.value = -1;
        return;
      }
      const pitch = (width.value + CELL_GAP) / PAINT_COLUMNS;
      const col = Math.max(0, Math.min(PAINT_COLUMNS - 1, Math.floor(event.x / pitch)));
      lastCol.value = col;
      runOnJS(strokeStart)(col);
    })
    .onUpdate((event) => {
      if (width.value <= 0 || lastCol.value < 0) {
        return;
      }
      const pitch = (width.value + CELL_GAP) / PAINT_COLUMNS;
      const col = Math.max(0, Math.min(PAINT_COLUMNS - 1, Math.floor(event.x / pitch)));
      if (col !== lastCol.value) {
        lastCol.value = col;
        runOnJS(strokeTo)(col);
      }
    });

  return (
    <View style={styles.row}>
      <View style={styles.labelBox}>
        <Text style={styles.rowLabel} numberOfLines={1} adjustsFontSizeToFit>
          {row.label}
        </Text>
      </View>
      <GestureDetector gesture={pan}>
        <View style={styles.cells} onLayout={onCellsLayout}>
          {painted.map((on, col) => (
            <ActiveCell
              key={col}
              on={on}
              miss={missCols.includes(col)}
              missSerial={missCols.includes(col) ? missSerial : 0}
              label={`${row.label} against ${CHART_UP_LABELS[col]}, ${on ? 'painted double' : 'empty'}`}
              disabled={!enabled}
              onToggle={() => toggle(col)}
            />
          ))}
        </View>
      </GestureDetector>
    </View>
  );
}

interface ActiveCellProps {
  readonly on: boolean;
  readonly miss: boolean;
  readonly missSerial: number;
  readonly label: string;
  readonly disabled: boolean;
  readonly onToggle: () => void;
}

const ACTIVATE = [{ name: 'activate' as const }];

function ActiveCell({ on, miss, missSerial, label, disabled, onToggle }: ActiveCellProps) {
  const shake = useSharedValue(0);
  useEffect(() => {
    if (missSerial > 0) {
      shake.value = withSequence(
        withTiming(-4, { duration: 50 }),
        withTiming(4, { duration: 70 }),
        withTiming(-3, { duration: 60 }),
        withTiming(3, { duration: 60 }),
        withTiming(0, { duration: 50 }),
      );
    }
  }, [missSerial, shake]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  return (
    <Animated.View
      style={[
        styles.cell,
        styles.cellActive,
        on && styles.cellPainted,
        miss && styles.cellMiss,
        miss && on && styles.cellMissPainted,
        style,
      ]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Double tap to paint or clear this box"
      accessibilityState={{ selected: on, disabled }}
      accessibilityActions={ACTIVATE}
      onAccessibilityAction={() => {
        if (!disabled) {
          onToggle();
        }
      }}
    >
      {on ? <Text style={styles.cellText}>D</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  boardWrap: {
    alignSelf: 'stretch',
    paddingHorizontal: 4,
    gap: 12,
  },
  heads: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: -8,
  },
  axis: {
    fontFamily: fonts.display,
    fontSize: 15,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  axisDealer: {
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
  rowWaiting: {
    opacity: 0.55,
  },
  labelBox: {
    width: LABEL_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cells: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: CELL_GAP,
  },
  colLabel: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 16,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rowLabel: {
    fontFamily: fonts.display,
    fontSize: 22,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rowLabelDone: {
    color: colors.arcadeMint,
  },
  cell: {
    flex: 1,
    height: CELL_HEIGHT,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleSlot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellActive: {
    borderWidth: 3,
    borderColor: colors.arcadeGold,
  },
  cellPainted: {
    backgroundColor: colors.arcadeBlueDeep,
  },
  cellDone: {
    borderColor: colors.arcadeMint,
  },
  cellMiss: {
    borderColor: colors.meterLow,
  },
  cellMissPainted: {
    backgroundColor: colors.arcadeRed,
  },
  cellText: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 26,
    color: colors.arcadeCream,
    includeFontPadding: false,
    textAlign: 'center',
  },
});
