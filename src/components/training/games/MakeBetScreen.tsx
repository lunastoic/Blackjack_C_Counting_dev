import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  betBankrollLine,
  betStageDoneLine,
  betTrueCountLine,
  chipCounts,
  chipsTotal,
  dollarsLabel,
} from '../../../engine/dojo/makeBet';
import { useMakeBetStore } from '../../../stores/makeBetStore';
import { colors, fonts } from '../../../theme';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface MakeBetScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const CIRCLE = 168;
const TRAY_CHIP = 54;
const TRAY_SLOT_HEIGHT = 80;
const CIRCLE_CHIP = 44;
/** A chip let go a little outside the circle still lands in it. */
const DROP_SLOP = 20;

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const NO_FRAME: Frame = { x: 0, y: 0, w: 0, h: 0 };

/** Whether a point on screen is inside the betting circle. */
function inCircle(frame: Frame, x: number, y: number): boolean {
  'worklet';
  if (frame.w <= 0) {
    return false;
  }
  const dx = x - (frame.x + frame.w / 2);
  const dy = y - (frame.y + frame.h / 2);
  const reach = frame.w / 2 + DROP_SLOP;
  return dx * dx + dy * dy <= reach * reach;
}

interface ChipLook {
  readonly face: string;
  readonly name: string;
}

/** Casino colours: red $5, green $25, black $100. */
function chipLook(value: number): ChipLook {
  switch (value) {
    case 5:
      return { face: colors.arcadeRed, name: 'red' };
    case 25:
      return { face: colors.arcadeGreen, name: 'green' };
    case 100:
      return { face: colors.arcadeNeutralDeep, name: 'black' };
    default:
      return { face: colors.arcadeBlue, name: 'blue' };
  }
}

/**
 * Make the Bet: a bankroll and a true count come up. Push chips into the
 * circle (tap a chip, or drag it in) until the money is the right bet, then
 * BET IT. Tap a chip in the circle to take it back.
 *
 * The circle and the chip tray are both drawn in the shell's controls so a
 * dragged chip passes over the circle, not under it.
 */
export function MakeBetScreen({ mapId, level }: MakeBetScreenProps) {
  const game = useMakeBetStore();
  const { status, spec, stage, ask, chips, result, judging } = game;
  const circleRef = useRef<View>(null);
  /** The circle on screen, for landing a dragged chip. */
  const circleFrame = useSharedValue<Frame>(NO_FRAME);
  /** 1 while a dragged chip is over the circle. */
  const hover = useSharedValue(0);

  useEffect(() => {
    useMakeBetStore.getState().load(mapId, level);
    return () => {
      useMakeBetStore.getState().reset();
    };
  }, [mapId, level]);

  function measure() {
    circleRef.current?.measureInWindow((x, y, w, h) => {
      circleFrame.value = { x, y, w, h };
    });
  }

  function add(value: number) {
    useMakeBetStore.getState().addChip(value);
  }

  const playing = status === 'playing';
  const live = playing && !judging;
  const total = chipsTotal(chips);
  const empty = chips.length === 0;
  const stacks = chipCounts(chips, spec?.chips ?? []).filter((stack) => stack.count > 0);
  const ring = useAnimatedStyle(() => ({ opacity: hover.value }));
  const tone = result ? (result.right ? styles.right : styles.wrong) : null;

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      stageDoneLine={spec ? betStageDoneLine(spec.stages, stage, spec.perStage) : undefined}
      stretchLine="One more round, bigger bankrolls, for the third star."
      failLine="One unit is the bankroll ÷ 1,000. Take one off the true count for the units."
      controls={
        ask && spec ? (
          <View style={styles.wrap}>
            <View
              ref={circleRef}
              onLayout={measure}
              style={[styles.circle, result ? (result.right ? styles.circleRight : styles.circleWrong) : null]}
              accessibilityLabel={`Betting circle, ${dollarsLabel(total)}`}
            >
              <Animated.View style={[styles.circleRing, ring]} pointerEvents="none" />
              {empty ? (
                <Text style={styles.circleEmpty}>YOUR BET</Text>
              ) : (
                <View style={styles.stacks}>
                  {stacks.map((stack) => (
                    <Pressable
                      key={stack.value}
                      onPress={() => useMakeBetStore.getState().removeChip(stack.value)}
                      disabled={!live}
                      accessibilityRole="button"
                      accessibilityLabel={`${stack.count} ${chipLook(stack.value).name} ${dollarsLabel(stack.value)} ${
                        stack.count === 1 ? 'chip' : 'chips'
                      } in the circle`}
                      accessibilityHint="Takes one back"
                      style={({ pressed }) => [styles.stack, pressed && styles.pressed]}
                    >
                      <Chip value={stack.value} size={CIRCLE_CHIP} />
                      <Text style={styles.stackCount}>×{stack.count}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            <Text style={[styles.total, tone]} numberOfLines={1}>
              {dollarsLabel(total)}
            </Text>

            <Text
              style={[styles.line, tone]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              accessibilityLiveRegion="polite"
            >
              {result
                ? result.line
                : empty
                  ? 'TAP OR DRAG CHIPS TO MAKE THE BET'
                  : 'TAP A CHIP IN THE CIRCLE TO TAKE IT BACK'}
            </Text>

            <View style={styles.tray}>
              {spec.chips.map((value) => (
                <TrayChip
                  key={value}
                  value={value}
                  enabled={live}
                  circleFrame={circleFrame}
                  hover={hover}
                  onPickUp={measure}
                  onAdd={add}
                />
              ))}
            </View>

            <View style={styles.buttons}>
              <SimpleButton
                label="Clear"
                onPress={() => useMakeBetStore.getState().clearChips()}
                disabled={!live || empty}
                style={styles.clear}
                accessibilityLabel="Clear: take every chip back"
              />
              <SimpleButton
                label="Bet it"
                variant="gold"
                onPress={() => useMakeBetStore.getState().betIt()}
                disabled={!live || empty}
                style={styles.bet}
                accessibilityLabel={`Bet it: ${dollarsLabel(total)}`}
              />
            </View>
          </View>
        ) : null
      }
    >
      {ask ? (
        <View style={styles.ask}>
          <Text style={styles.bankroll} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {betBankrollLine(ask)}
          </Text>
          <View style={styles.pill}>
            <Text style={styles.pillText} numberOfLines={1}>
              {betTrueCountLine(ask)}
            </Text>
          </View>
          {!playing && result ? <SimpleNote tone={result.right ? 'right' : 'wrong'}>{result.line}</SimpleNote> : null}
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

/** A casino chip: its colour, a cream dashed ring, the value on its face. */
function Chip({ value, size }: { value: number; size: number }) {
  const look = chipLook(value);
  return (
    <View style={[styles.chip, { width: size, height: size, borderRadius: size / 2 }]}>
      <View
        style={[
          styles.chipFace,
          { borderRadius: size / 2, borderWidth: size >= 50 ? 5 : 4, backgroundColor: look.face },
        ]}
      >
        <Text
          style={[styles.chipText, { fontSize: size >= 50 ? 19 : 16, lineHeight: size >= 50 ? 21 : 18 }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {dollarsLabel(value)}
        </Text>
      </View>
    </View>
  );
}

interface TrayChipProps {
  readonly value: number;
  readonly enabled: boolean;
  readonly circleFrame: SharedValue<Frame>;
  readonly hover: SharedValue<number>;
  readonly onPickUp: () => void;
  readonly onAdd: (value: number) => void;
}

/** A tray of one chip colour: tap it, or drag a chip from it into the circle. Let go anywhere else and it springs back. */
function TrayChip({ value, enabled, circleFrame, hover, onPickUp, onAdd }: TrayChipProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .minDistance(6)
    .onStart(() => {
      lifted.set(withTiming(1, { duration: 100 }));
      runOnJS(onPickUp)();
    })
    .onUpdate((event) => {
      dx.set(event.translationX);
      dy.set(event.translationY);
      hover.set(inCircle(circleFrame.value, event.absoluteX, event.absoluteY) ? 1 : 0);
    })
    .onEnd((event) => {
      if (inCircle(circleFrame.value, event.absoluteX, event.absoluteY)) {
        // The chip is in the circle now; the next one is already in the tray.
        dx.set(0);
        dy.set(0);
        runOnJS(onAdd)(value);
      }
    })
    .onFinalize(() => {
      hover.set(0);
      lifted.set(withTiming(0, { duration: 120 }));
      if (dx.value !== 0 || dy.value !== 0) {
        dx.set(withSpring(0, { damping: 18, stiffness: 220 }));
        dy.set(withSpring(0, { damping: 18, stiffness: 220 }));
      }
    });

  const tap = Gesture.Tap()
    .enabled(enabled)
    .onEnd(() => {
      runOnJS(onAdd)(value);
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1 + lifted.value * 0.15 }],
  }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <View
        style={[styles.slot, !enabled && styles.slotOff]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${chipLook(value).name} ${dollarsLabel(value)} chip`}
        accessibilityHint="Tap to add one to the bet, or drag it into the circle"
        accessibilityState={{ disabled: !enabled }}
        onAccessibilityTap={() => onAdd(value)}
      >
        <Animated.View style={[styles.lifted, style]}>
          <Chip value={value} size={TRAY_CHIP} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  ask: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 10,
  },
  bankroll: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 32,
    letterSpacing: 2,
    color: colors.arcadeCream,
    textAlign: 'center',
    textTransform: 'uppercase',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  pill: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 5,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleStrikeOff,
  },
  pillText: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 36,
    letterSpacing: 2,
    color: colors.arcadeGold,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  wrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleSlot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleRight: {
    borderStyle: 'solid',
    borderColor: colors.arcadeMint,
  },
  circleWrong: {
    borderStyle: 'solid',
    borderColor: colors.meterLow,
  },
  circleRing: {
    position: 'absolute',
    top: -3,
    left: -3,
    right: -3,
    bottom: -3,
    borderRadius: CIRCLE / 2,
    borderWidth: 3,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGoldTint,
  },
  circleEmpty: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: 3,
    color: colors.simpleDim,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  stacks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  stack: {
    width: 48,
    minHeight: 66,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 10,
  },
  stackCount: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 18,
    letterSpacing: 1,
    color: colors.arcadeCream,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  pressed: {
    backgroundColor: colors.arcadeGoldTint,
  },
  total: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 30,
    letterSpacing: 2,
    color: colors.arcadeCream,
    textAlign: 'center',
    textTransform: 'uppercase',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  line: {
    alignSelf: 'stretch',
    height: 24,
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 24,
    letterSpacing: 1,
    color: colors.simpleDim,
    textAlign: 'center',
    textTransform: 'uppercase',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  right: {
    color: colors.arcadeMint,
  },
  wrong: {
    color: colors.meterLow,
  },
  tray: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    // A dragged chip passes over the circle above and the buttons below.
    zIndex: 5,
  },
  slot: {
    flex: 1,
    height: TRAY_SLOT_HEIGHT,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotOff: {
    opacity: 0.5,
  },
  lifted: {
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  chip: {
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeInk,
  },
  chipFace: {
    flex: 1,
    borderStyle: 'dashed',
    borderColor: colors.arcadeCream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontFamily: fonts.display,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
  buttons: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 6,
  },
  clear: {
    flex: 1,
  },
  bet: {
    flex: 2,
  },
});
