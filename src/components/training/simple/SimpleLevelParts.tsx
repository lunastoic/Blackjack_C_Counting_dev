import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import type { GameClock } from '../../../stores/miniGameCore';
import { colors, fonts } from '../../../theme';

/**
 * The pieces of the simple level screen (maps 2–6's games, map 1's levels):
 * a back button and one-line plaque, one progress line, the clock bar, the
 * prompt, and the flat answer buttons. All in the pixel display face.
 */

const INK = colors.arcadeInk;

// ---------------------------------------------------------------------------
// Header: back button + "LEVEL 1 · CHART FILL"
// ---------------------------------------------------------------------------

interface SimpleHeaderProps {
  readonly title: string;
  /** A smaller line under the title — the clipboard's "LEVEL 1 OF 6". */
  readonly sub?: string;
  readonly onBack: () => void;
}

export function SimpleHeader({ title, sub, onBack }: SimpleHeaderProps) {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Leave the level"
        hitSlop={6}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Ionicons name="arrow-back" size={24} color={colors.arcadeGold} />
      </Pressable>
      <View style={[styles.plaque, sub ? styles.plaqueTall : null]}>
        <Text style={styles.plaqueText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {title.toUpperCase()}
        </Text>
        {sub ? <Text style={styles.plaqueSub}>{sub.toUpperCase()}</Text> : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Progress line: "ROWS 1/5 ★" on the left, strike dots on the right
// ---------------------------------------------------------------------------

interface SimpleProgressLineProps {
  readonly label: string;
  readonly value: number;
  readonly target: number;
  /** Stars the run holds. */
  readonly stars: number;
  readonly strikesUsed: number;
  readonly strikes: number;
  /** The dots' label (default STRIKES): MISSES on levels that forgive a wrong count. */
  readonly strikesLabel?: string;
  /** In place of the strike dots: a label and value, e.g. RIGHT 100%. */
  readonly right?: { readonly label: string; readonly value: string };
}

export function SimpleProgressLine({
  label,
  value,
  target,
  stars,
  strikesUsed,
  strikes,
  strikesLabel = 'STRIKES',
  right,
}: SimpleProgressLineProps) {
  return (
    <View style={styles.progress}>
      <View
        style={styles.progressSide}
        accessibilityLabel={`${label} ${value} of ${target}, ${stars} star${stars === 1 ? '' : 's'}`}
      >
        <Text style={styles.kicker}>{label}</Text>
        <Text style={styles.value}>
          {value}
          <Text style={styles.valueDim}>/{target}</Text>
        </Text>
        {stars > 0 ? <Text style={styles.stars}>{'★'.repeat(stars)}</Text> : null}
      </View>
      {right ? (
        <View style={styles.progressSide}>
          <Text style={styles.kicker}>{right.label}</Text>
          <Text style={styles.value}>{right.value}</Text>
        </View>
      ) : (
        <View
          style={styles.progressSide}
          accessibilityRole="image"
          accessibilityLabel={`Strikes ${Math.min(strikesUsed, strikes)} of ${strikes}`}
        >
          <Text style={styles.kicker}>{strikesLabel}</Text>
          {Array.from({ length: strikes }, (_, index) => (
            <View key={index} style={[styles.strike, index < strikesUsed && styles.strikeOn]} />
          ))}
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Clock bar: drains while an answer is open
// ---------------------------------------------------------------------------

const BAR_COLORS = [colors.meterLow, colors.meterMid, colors.meterHigh] as const;

interface SimpleClockBarProps {
  readonly clock: GameClock | null;
  /** Hold the bar where it stands (between answers). */
  readonly paused?: boolean;
}

export function SimpleClockBar({ clock, paused = false }: SimpleClockBarProps) {
  const fill = useSharedValue(1);
  const serial = clock?.serial ?? 0;

  useEffect(() => {
    cancelAnimation(fill);
    if (!clock || paused) {
      if (!clock) {
        fill.value = 1;
      }
      return;
    }
    const elapsed = Date.now() - clock.startedAt;
    const left = Math.max(0, clock.durationMs - elapsed);
    fill.value = clock.durationMs > 0 ? left / clock.durationMs : 0;
    fill.value = withTiming(0, { duration: left, easing: Easing.linear });
    // `serial` restarts the bar; the clock object itself changes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serial, paused]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${Math.round(fill.value * 1000) / 10}%` }));

  return (
    <View style={styles.clockTrack} accessibilityRole="progressbar" accessibilityLabel="Time left">
      <Animated.View style={[styles.clockFill, fillStyle]}>
        <LinearGradient
          colors={BAR_COLORS}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.clockGradient}
        />
        <View style={styles.clockHead} />
      </Animated.View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Prompt and buttons
// ---------------------------------------------------------------------------

export function SimplePrompt({ children, tone }: { children: React.ReactNode; tone?: 'right' | 'wrong' }) {
  return (
    <Text
      style={[styles.prompt, tone === 'right' && styles.promptRight, tone === 'wrong' && styles.promptWrong]}
      accessibilityLiveRegion="polite"
    >
      {children}
    </Text>
  );
}

/** A smaller line on the felt: "ROW 16 IS DONE", "TWO 8s: ALWAYS SPLIT." */
export function SimpleNote({ children, tone }: { children: React.ReactNode; tone?: 'right' | 'wrong' }) {
  return (
    <Text style={[styles.note, tone === 'right' && styles.promptRight, tone === 'wrong' && styles.promptWrong]}>
      {children}
    </Text>
  );
}

interface SimpleButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: 'dark' | 'gold' | 'green' | 'red';
  readonly disabled?: boolean;
  /** Lit as the picked answer. */
  readonly selected?: boolean;
  readonly large?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly accessibilityLabel?: string;
}

const FACES = {
  dark: { face: colors.arcadeNeutral, deep: colors.arcadeNeutralDeep, text: colors.arcadeCream },
  gold: { face: colors.arcadeGold, deep: colors.arcadeGoldDeep, text: colors.arcadeInkOnLight },
  green: { face: colors.arcadeGreen, deep: colors.arcadeGreenDeep, text: colors.arcadeCream },
  red: { face: colors.arcadeRed, deep: colors.arcadeRedDeep, text: colors.arcadeCream },
} as const;

/** The flat bevelled button of the simple screens: dark for answers, gold for the one main action. */
export function SimpleButton({
  label,
  onPress,
  variant = 'dark',
  disabled = false,
  selected = false,
  large = false,
  style,
  accessibilityLabel,
}: SimpleButtonProps) {
  const look = FACES[selected ? 'gold' : variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected }}
      style={({ pressed }) => [
        styles.button,
        large && styles.buttonLarge,
        { backgroundColor: look.face, borderBottomColor: look.deep },
        pressed && styles.pressed,
        disabled && styles.buttonDisabled,
        style,
      ]}
    >
      <Text
        style={[styles.buttonText, large && styles.buttonTextLarge, { color: look.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {label.toUpperCase()}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: INK,
    borderBottomWidth: 6,
    backgroundColor: colors.arcadePlaque,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plaque: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: INK,
    borderBottomWidth: 6,
    backgroundColor: colors.arcadePlaque,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  plaqueTall: {
    height: 54,
  },
  plaqueText: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 1,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  plaqueSub: {
    fontFamily: fonts.display,
    fontSize: 13,
    lineHeight: 14,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  pressed: {
    transform: [{ translateY: 2 }],
    opacity: 0.9,
  },
  progress: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 22,
    marginTop: 14,
    minHeight: 32,
  },
  progressSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  kicker: {
    fontFamily: fonts.display,
    fontSize: 16,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  value: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 32,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  valueDim: {
    fontSize: 20,
    color: colors.simpleDim,
  },
  stars: {
    fontSize: 20,
    color: colors.arcadeGold,
  },
  strike: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: colors.simpleStrikeOff,
  },
  strikeOn: {
    backgroundColor: colors.meterLow,
  },
  clockTrack: {
    height: 14,
    marginHorizontal: 20,
    marginTop: 10,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: colors.simpleStrikeOff,
    overflow: 'hidden',
  },
  clockFill: {
    height: '100%',
    overflow: 'hidden',
    flexDirection: 'row',
  },
  clockGradient: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 360,
  },
  clockHead: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 3,
    backgroundColor: colors.arcadeCream,
  },
  prompt: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: 2,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  promptRight: {
    color: colors.arcadeMint,
  },
  promptWrong: {
    color: colors.meterLow,
  },
  note: {
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 2,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
  button: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: INK,
    borderBottomWidth: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  buttonLarge: {
    minHeight: 60,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 26,
    letterSpacing: 1,
    includeFontPadding: false,
  },
  buttonTextLarge: {
    fontSize: 32,
    lineHeight: 34,
    letterSpacing: 2,
  },
});
