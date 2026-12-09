import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { haptics } from '../../../services/haptics';
import { colors, fonts } from '../../../theme';
import { SimpleButton } from './SimpleLevelParts';

/**
 * The number entry of the simple screens: a dark vertical reel with the
 * picked number large in gold between two gold rules and its neighbours faint
 * above and below, and a gold LOCK IN button beside it. Drag the reel or tap
 * its top / bottom half to roll one step.
 */
interface SlotReelProps {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly onLockIn: () => void;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly format: (value: number) => string;
  /** A word shown below `min` (the reel rolls down onto it), e.g. WALK. Its value is `min - step`. */
  readonly floorWord?: string;
  readonly disabled?: boolean;
  readonly lockLabel?: string;
  readonly accessibilityLabel?: string;
}

/** Finger travel that rolls the reel one step. */
const STEP_PX = 34;

export function SlotReel({
  value,
  onChange,
  onLockIn,
  min,
  max,
  step = 1,
  format,
  floorWord,
  disabled = false,
  lockLabel = 'Lock in',
  accessibilityLabel = 'Answer',
}: SlotReelProps) {
  const floor = floorWord ? min - step : min;
  /** The value when the drag began. */
  const [dragFrom, setDragFrom] = useState(value);

  const clamp = (next: number) => Math.max(floor, Math.min(max, next));
  const show = (entry: number) => (floorWord && entry < min ? floorWord : format(entry));

  function roll(delta: number) {
    const next = clamp(value + delta * step);
    if (next !== value) {
      void haptics.selection();
      onChange(next);
    }
  }

  function dragStart() {
    setDragFrom(value);
  }

  function dragTo(translationY: number) {
    // Dragging down brings the number above into the window: a lower value.
    const steps = Math.round(translationY / STEP_PX);
    const next = clamp(dragFrom - steps * step);
    if (next !== value) {
      void haptics.selection();
      onChange(next);
    }
  }

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(8)
    .onStart(() => {
      runOnJS(dragStart)();
    })
    .onUpdate((event) => {
      runOnJS(dragTo)(event.translationY);
    });

  const above = value - step;
  const below = value + step;

  return (
    <View style={styles.row}>
      <GestureDetector gesture={pan}>
        <View
          style={[styles.reel, disabled && styles.disabled]}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={accessibilityLabel}
          accessibilityValue={{ text: show(value) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => roll(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <Pressable
            style={styles.half}
            onPress={() => roll(-1)}
            disabled={disabled || value <= floor}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <Ionicons name="chevron-up" size={26} color={colors.arcadeGold} />
            <Text style={styles.near}>{above >= floor ? show(above) : ' '}</Text>
          </Pressable>
          <View style={styles.window}>
            <Text style={styles.picked} numberOfLines={1}>
              {show(value)}
            </Text>
          </View>
          <Pressable
            style={styles.half}
            onPress={() => roll(1)}
            disabled={disabled || value >= max}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <Text style={styles.near}>{below <= max ? show(below) : ' '}</Text>
            <Ionicons name="chevron-down" size={26} color={colors.arcadeGold} />
          </Pressable>
        </View>
      </GestureDetector>
      <SimpleButton
        label={lockLabel}
        variant="gold"
        large
        disabled={disabled}
        onPress={onLockIn}
        style={styles.lock}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  reel: {
    flex: 1.7,
    height: 196,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 8,
    backgroundColor: colors.arcadeNeutralDeep,
    overflow: 'hidden',
  },
  disabled: {
    opacity: 0.5,
  },
  half: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  near: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 36,
    color: colors.simpleDim,
    opacity: 0.6,
    includeFontPadding: false,
  },
  window: {
    height: 74,
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeNeutral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  picked: {
    fontFamily: fonts.display,
    fontSize: 70,
    lineHeight: 72,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  lock: {
    flex: 1,
    minHeight: 92,
  },
});
