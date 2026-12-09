import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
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
  RAMP_MAX_CHIPS,
  rampCanAdd,
  rampCanCheck,
  rampCanRemove,
  rampCountLabel,
  rampHintLine,
  rampStageDoneLine,
  RampStep,
  rampUnitsLabel,
} from '../../../engine/dojo/buildRamp';
import { useBuildRampStore } from '../../../stores/buildRampStore';
import { colors, fonts } from '../../../theme';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface BuildRampScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const STEP_WIDTH = 52;
const STEP_GAP = 6;
/** A chip on a step is a short disc; each one sits this far above the last. */
const DISC_WIDTH = 40;
const DISC_HEIGHT = 14;
const DISC_RISE = 11;
const DISC_FLOOR = 5;
const STEP_HEIGHT = DISC_FLOOR * 2 + DISC_HEIGHT + (RAMP_MAX_CHIPS - 1) * DISC_RISE + 6;
const TRAY_CHIP = 40;
/** A chip let go a little outside the steps still lands on one. */
const DROP_SLOP = 20;

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const NO_FRAME: Frame = { x: 0, y: 0, w: 0, h: 0 };

/** The step under a point on screen (-1 for none). The steps sit in one row, evenly spaced. */
function stepAt(frame: Frame, count: number, x: number, y: number): number {
  'worklet';
  if (frame.w <= 0 || count <= 0) {
    return -1;
  }
  if (x < frame.x - DROP_SLOP || x > frame.x + frame.w + DROP_SLOP) {
    return -1;
  }
  if (y < frame.y - DROP_SLOP || y > frame.y + frame.h + DROP_SLOP) {
    return -1;
  }
  const index = Math.floor((x - frame.x + STEP_GAP / 2) / (STEP_WIDTH + STEP_GAP));
  return Math.max(0, Math.min(count - 1, index));
}

/**
 * Build the Ramp: one step for each true count. Drag a chip onto a step (or
 * tap the step) until every step holds its bet, then tap DONE. Right steps
 * lock; built right, the stacks make a staircase.
 *
 * The tray is drawn with the steps (in the shell's controls) so a dragged
 * chip passes over them, not under.
 */
export function BuildRampScreen({ mapId, level }: BuildRampScreenProps) {
  const game = useBuildRampStore();
  const { status, spec, stage, steps, result } = game;
  const stepsRef = useRef<View>(null);
  /** The row of steps on screen, for landing a dragged chip. */
  const stepsFrame = useSharedValue<Frame>(NO_FRAME);
  /** The step a dragged chip is over (-1 for none). */
  const hover = useSharedValue(-1);

  useEffect(() => {
    useBuildRampStore.getState().load(mapId, level);
    return () => {
      useBuildRampStore.getState().reset();
    };
  }, [mapId, level]);

  function measure() {
    stepsRef.current?.measureInWindow((x, y, w, h) => {
      stepsFrame.value = { x, y, w, h };
    });
  }

  function add(step: number) {
    useBuildRampStore.getState().addChip(step);
  }

  const playing = status === 'playing';
  const missed = result !== null && !result.right;

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      stageDoneLine={spec ? rampStageDoneLine(spec.stages, stage) : undefined}
      stretchLine="One more ramp, up to +9, for the third star."
      failLine="Bet the true count take one off: at least 1 unit, at most 8."
      controls={
        steps.length > 0 ? (
          <View style={styles.wrap}>
            <View ref={stepsRef} onLayout={measure} style={styles.steps}>
              {steps.map((step, index) => (
                <StepColumn
                  key={`${stage}-${step.trueCount}`}
                  index={index}
                  step={step}
                  live={playing}
                  shakeSerial={step.wrong && result ? result.serial : 0}
                  hover={hover}
                  onAdd={() => add(index)}
                  onRemove={() => useBuildRampStore.getState().removeChip(index)}
                />
              ))}
            </View>

            <Text
              style={[styles.line, missed && styles.lineWrong]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              accessibilityLiveRegion="polite"
            >
              {missed ? result.line : rampHintLine(steps)}
            </Text>

            <View style={styles.buttons}>
              <ChipTray
                enabled={playing}
                stepCount={steps.length}
                stepsFrame={stepsFrame}
                hover={hover}
                onPickUp={measure}
                onDrop={add}
              />
              <SimpleButton
                label="Done"
                variant="gold"
                large
                onPress={() => useBuildRampStore.getState().done()}
                disabled={!playing || !rampCanCheck(steps)}
                style={styles.done}
                accessibilityLabel="Done: check every step"
              />
            </View>
          </View>
        ) : null
      }
    >
      {playing ? (
        <View style={styles.summary}>
          <Text style={styles.title}>YOUR BET AT EACH TRUE COUNT</Text>
          <SimpleNote>STACK CHIPS ON EACH STEP</SimpleNote>
        </View>
      ) : steps.length > 0 ? (
        <View style={styles.summary}>
          <Text style={styles.title}>YOUR BET AT EACH TRUE COUNT</Text>
          <View style={styles.steps}>
            {steps.map((step, index) => (
              <StepColumn key={`${stage}-${step.trueCount}`} index={index} step={step} live={false} shakeSerial={0} />
            ))}
          </View>
          <SimpleNote tone={status === 'failed' ? 'wrong' : 'right'}>TRUE COUNT, TAKE ONE OFF.</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

/** A round chip in the tray: gold with a dark ring. */
function TrayChip({ style }: { style?: React.ComponentProps<typeof View>['style'] }) {
  return (
    <View style={[styles.trayChip, style]}>
      <View style={styles.trayChipRing} />
    </View>
  );
}

interface ChipTrayProps {
  readonly enabled: boolean;
  readonly stepCount: number;
  readonly stepsFrame: SharedValue<Frame>;
  readonly hover: SharedValue<number>;
  readonly onPickUp: () => void;
  readonly onDrop: (step: number) => void;
}

/** The chip tray: drag from it onto a step. Let go anywhere else and the chip springs back. */
function ChipTray({ enabled, stepCount, stepsFrame, hover, onPickUp, onDrop }: ChipTrayProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .minDistance(2)
    .onStart(() => {
      lifted.set(withTiming(1, { duration: 100 }));
      runOnJS(onPickUp)();
    })
    .onUpdate((event) => {
      dx.set(event.translationX);
      dy.set(event.translationY);
      hover.set(stepAt(stepsFrame.value, stepCount, event.absoluteX, event.absoluteY));
    })
    .onEnd((event) => {
      const index = stepAt(stepsFrame.value, stepCount, event.absoluteX, event.absoluteY);
      if (index >= 0) {
        // The chip is on the step now; the tray never runs out.
        dx.set(0);
        dy.set(0);
        runOnJS(onDrop)(index);
      }
    })
    .onFinalize(() => {
      hover.set(-1);
      lifted.set(withTiming(0, { duration: 120 }));
      if (dx.value !== 0 || dy.value !== 0) {
        dx.set(withSpring(0, { damping: 18, stiffness: 220 }));
        dy.set(withSpring(0, { damping: 18, stiffness: 220 }));
      }
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1 + lifted.value * 0.15 }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.tray, !enabled && styles.off]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Chip tray"
        accessibilityHint="Drag a chip onto a step, or tap a step"
      >
        <TrayChip />
        <TrayChip style={styles.trayOverlap} />
        <Animated.View style={[styles.trayOverlap, styles.trayTop, style]}>
          <TrayChip style={styles.chipLifted} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

interface StepColumnProps {
  readonly index: number;
  readonly step: RampStep;
  /** Chips can go on and come off. */
  readonly live: boolean;
  /** Changes (to a non-zero value) each time the step is found wrong. */
  readonly shakeSerial: number;
  readonly hover?: SharedValue<number>;
  /** With both handlers the step is a button with a minus under it; without, a picture. */
  readonly onAdd?: () => void;
  readonly onRemove?: () => void;
}

function StepColumn({ index, step, live, shakeSerial, hover, onAdd, onRemove }: StepColumnProps) {
  const shake = useSharedValue(0);

  useEffect(() => {
    if (shakeSerial > 0) {
      shake.set(
        withSequence(
          withTiming(-5, { duration: 50 }),
          withTiming(5, { duration: 70 }),
          withTiming(-4, { duration: 70 }),
          withTiming(3, { duration: 60 }),
          withTiming(0, { duration: 50 }),
        ),
      );
    }
  }, [shakeSerial, shake]);

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const ring = useAnimatedStyle(() => ({ opacity: hover && hover.value === index ? 1 : 0 }));

  const count = rampCountLabel(step.trueCount);
  const canAdd = live && rampCanAdd(step);
  const canRemove = live && rampCanRemove(step);
  const top = step.locked ? rampUnitsLabel(step.chips) : step.chips > 0 ? String(step.chips) : '?';
  const state = step.locked ? ', right' : step.wrong ? ', wrong' : '';
  const label = `True count ${count} step, holds ${step.chips} ${step.chips === 1 ? 'chip' : 'chips'}${state}`;

  const stack = (
    <>
      <Animated.View style={[styles.stepRing, ring]} pointerEvents="none" />
      {Array.from({ length: step.chips }, (_, chip) => (
        <View
          key={chip}
          style={[styles.disc, step.locked && styles.discLocked, { bottom: DISC_FLOOR + chip * DISC_RISE }]}
        >
          <View style={styles.discShine} />
        </View>
      ))}
    </>
  );
  const boxStyle = [styles.step, step.locked && styles.stepLocked, step.wrong && styles.stepWrong];

  return (
    <Animated.View style={[styles.column, shakeStyle]}>
      <Text
        style={[styles.top, step.locked && styles.right, step.wrong && styles.wrong]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {top}
      </Text>
      {onAdd ? (
        <Pressable
          onPress={onAdd}
          disabled={!canAdd}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint="Puts one chip on this step"
          accessibilityState={{ disabled: !canAdd }}
          style={({ pressed }) => [...boxStyle, pressed && styles.stepPressed]}
        >
          {stack}
        </Pressable>
      ) : (
        <View style={boxStyle} accessible accessibilityRole="image" accessibilityLabel={label}>
          {stack}
        </View>
      )}
      <Text style={styles.count}>{count}</Text>
      {onRemove ? (
        <Pressable
          onPress={onRemove}
          disabled={!canRemove}
          accessibilityRole="button"
          accessibilityLabel={`Take one chip off the ${count} step`}
          accessibilityState={{ disabled: !canRemove }}
          style={({ pressed }) => [styles.minus, pressed && styles.stepPressed, !canRemove && styles.off]}
        >
          <Ionicons
            name={step.locked ? 'checkmark' : 'remove'}
            size={22}
            color={step.locked ? colors.arcadeMint : colors.arcadeCream}
          />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: 3,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  steps: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: STEP_GAP,
  },
  column: {
    width: STEP_WIDTH,
    alignItems: 'center',
    gap: 4,
  },
  top: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: 0.5,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  right: {
    color: colors.arcadeMint,
  },
  wrong: {
    color: colors.meterLow,
  },
  step: {
    width: STEP_WIDTH,
    height: STEP_HEIGHT,
    borderRadius: 10,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.arcadeMuted,
    backgroundColor: colors.simpleSlot,
  },
  stepLocked: {
    borderStyle: 'solid',
    borderColor: colors.arcadeMint,
  },
  stepWrong: {
    borderStyle: 'solid',
    borderColor: colors.meterLow,
  },
  stepPressed: {
    backgroundColor: colors.arcadeGoldTint,
  },
  stepRing: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGoldTint,
  },
  disc: {
    position: 'absolute',
    left: (STEP_WIDTH - 4 - DISC_WIDTH) / 2,
    width: DISC_WIDTH,
    height: DISC_HEIGHT,
    borderRadius: DISC_HEIGHT / 2,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discLocked: {
    backgroundColor: colors.arcadeMint,
  },
  discShine: {
    width: DISC_WIDTH - 16,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.arcadeHighlight,
  },
  count: {
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 28,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  minus: {
    width: STEP_WIDTH,
    height: 44,
    borderRadius: 12,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: {
    opacity: 0.4,
  },
  line: {
    alignSelf: 'stretch',
    height: 24,
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 24,
    letterSpacing: 1,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  lineWrong: {
    color: colors.meterLow,
  },
  buttons: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 6,
  },
  done: {
    flex: 1,
  },
  tray: {
    width: 120,
    height: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    // The dragged chip passes over the steps and the button.
    zIndex: 5,
  },
  trayOverlap: {
    marginLeft: -14,
  },
  trayTop: {
    zIndex: 6,
  },
  trayChip: {
    width: TRAY_CHIP,
    height: TRAY_CHIP,
    borderRadius: TRAY_CHIP / 2,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGold,
    padding: 4,
  },
  trayChipRing: {
    flex: 1,
    borderRadius: TRAY_CHIP / 2,
    borderWidth: 2,
    borderColor: colors.arcadeGoldDeep,
  },
  chipLifted: {
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  summary: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 10,
  },
});
