import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { cardLabel } from '../../../engine/cards/card';
import { insureCountLine, InsureMove } from '../../../engine/dojo/insureOrPass';
import { useCardBack } from '../../../hooks/useCardBack';
import { useInsureOrPassStore } from '../../../stores/insureOrPassStore';
import { colors, fonts } from '../../../theme';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface InsureOrPassScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const CARD_WIDTH = 64;
const CARD_HEIGHT = Math.round(CARD_WIDTH / CARD_ASPECT);
const LINE_WIDTH = 300;
const LINE_HEIGHT = 46;
const ARROW = 28;
const CHIP = 62;
const GAP = 8;
/** From the chip's seat up to the middle of the insurance line. */
const LINE_REACH = CHIP / 2 + GAP + ARROW + GAP + LINE_HEIGHT / 2;
/** How far up the chip must be let go to insure, and how far down or sideways to pass. */
const INSURE_PULL = LINE_REACH - LINE_HEIGHT / 2 - CHIP / 4;
const PASS_PULL = 36;
const SIDE_PULL = 80;
/** A quick flick counts from much closer in. */
const FLICK_SPEED = 650;
const FLICK_MIN = 10;
/** The furthest the chip follows a finger down, and how far it slides off when passed. */
const MAX_DOWN = 70;
const PASS_DRIFT = 50;
const SPRING = { damping: 18, stiffness: 220 };

/**
 * Insure or Pass: the dealer shows an Ace and the count is on the felt. Drag
 * the chip up onto the insurance line to take it, flick it away to pass — or
 * tap INSURE / PASS underneath. Chip and line share the stage, so the chip
 * always travels over the line.
 */
export function InsureOrPassScreen({ mapId, level }: InsureOrPassScreenProps) {
  const game = useInsureOrPassStore();
  const { call, result, status, stage, spec, dealSerial } = game;
  const cardBack = useCardBack();
  /** Where the chip is, from its seat. */
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  /** 0 on the felt, 1 once passed (slid off and faded). */
  const gone = useSharedValue(0);
  const dealt = useSharedValue(1);

  useEffect(() => {
    useInsureOrPassStore.getState().load(mapId, level);
    return () => {
      useInsureOrPassStore.getState().reset();
    };
  }, [mapId, level]);

  // A new call: the chip is back on its seat.
  useEffect(() => {
    x.set(0);
    y.set(0);
    gone.set(0);
    dealt.set(0);
    dealt.set(withTiming(1, { duration: 160 }));
  }, [dealSerial, x, y, gone, dealt]);

  // The answer shows on the chip: on the line, off the felt, or (out of time) where it sat.
  const move = result ? result.move : undefined;
  useEffect(() => {
    if (move === 'insure') {
      x.set(withSpring(0, SPRING));
      y.set(withSpring(-LINE_REACH, SPRING));
    } else if (move === 'pass') {
      gone.set(withTiming(1, { duration: 220 }));
    } else if (move === null) {
      x.set(withSpring(0, SPRING));
      y.set(withSpring(0, SPRING));
    }
  }, [move, x, y, gone]);

  const live = status === 'playing' && result === null;

  function answer(next: InsureMove) {
    useInsureOrPassStore.getState().answer(next);
  }

  const pan = Gesture.Pan()
    .enabled(live)
    .minDistance(4)
    .onUpdate((event) => {
      x.set(event.translationX);
      y.set(Math.max(-LINE_REACH - 10, Math.min(MAX_DOWN, event.translationY)));
    })
    .onEnd((event) => {
      const overLine = Math.abs(x.value) <= LINE_WIDTH / 2;
      const flickedUp = event.velocityY < -FLICK_SPEED && y.value < -FLICK_MIN;
      const flickedAway =
        (event.velocityY > FLICK_SPEED && y.value > FLICK_MIN) ||
        (Math.abs(event.velocityX) > FLICK_SPEED && Math.abs(x.value) > FLICK_MIN * 2);
      if (overLine && (y.value <= -INSURE_PULL || (flickedUp && !flickedAway))) {
        runOnJS(answer)('insure');
      } else if (y.value >= PASS_PULL || Math.abs(x.value) >= SIDE_PULL || flickedAway) {
        // It keeps going the way it was thrown.
        x.set(withTiming(x.value * 1.6, { duration: 220 }));
        runOnJS(answer)('pass');
      } else {
        x.set(withSpring(0, SPRING));
        y.set(withSpring(0, SPRING));
      }
    })
    .onFinalize((_event, success) => {
      if (!success) {
        x.set(withSpring(0, SPRING));
        y.set(withSpring(0, SPRING));
      }
    });

  const chipStyle = useAnimatedStyle(() => ({
    opacity: 1 - gone.value,
    transform: [
      { translateX: x.value },
      { translateY: y.value + gone.value * PASS_DRIFT },
      { rotate: '-8deg' },
      { scale: 1 - gone.value * 0.2 },
    ],
  }));
  /** The line lights up while the chip is close enough to land on it. */
  const glowStyle = useAnimatedStyle(() => ({
    opacity: y.value <= -INSURE_PULL && Math.abs(x.value) <= LINE_WIDTH / 2 ? 1 : 0,
  }));
  const hintStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - (Math.abs(x.value) + Math.abs(y.value)) / PASS_PULL) * (1 - gone.value),
  }));
  const dealStyle = useAnimatedStyle(() => ({
    opacity: dealt.value,
    transform: [{ scale: 0.94 + dealt.value * 0.06 }],
  }));

  const edge = result ? (result.right ? colors.arcadeMint : colors.meterLow) : colors.arcadeGold;
  const radius = cardCornerRadius(CARD_WIDTH);
  const nextStage = spec?.stages[stage + 1];
  const countLine = call ? insureCountLine(call) : '';

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      showClock={spec?.stages[stage]?.answerMs !== undefined}
      prompt="Drag the chip up to insure"
      stageDoneLine={
        nextStage && !nextStage.showTrue ? 'Next: you get the running count and decks left.' : 'Stage done'
      }
      stretchLine={nextStage?.answerMs ? 'One more: every call on a short clock.' : 'One more stage for the third star.'}
      failLine="Insure at +3 or higher, never below."
      controls={
        <View style={styles.buttons}>
          <SimpleButton
            label="Insure"
            onPress={() => answer('insure')}
            disabled={!live}
            style={styles.button}
            accessibilityLabel="Take insurance"
          />
          <SimpleButton
            label="Pass"
            onPress={() => answer('pass')}
            disabled={!live}
            style={styles.button}
            accessibilityLabel="Pass on insurance"
          />
        </View>
      }
    >
      {call ? (
        <View style={styles.stage}>
          <Animated.View
            style={[styles.cards, dealStyle]}
            accessible
            accessibilityLabel={`Dealer shows ${cardLabel(call.dealer)} and a face-down card`}
          >
            <CardFace card={call.dealer} width={CARD_WIDTH} />
            <View style={[styles.back, { borderRadius: radius }]}>
              <Image
                source={cardBack}
                style={[styles.backImage, { borderRadius: radius }]}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            </View>
          </Animated.View>
          <Text style={styles.kicker}>DEALER SHOWS AN ACE</Text>

          <View style={[styles.line, { borderColor: move === 'insure' ? edge : colors.arcadeGold }]}>
            <Animated.View style={[styles.lineGlow, glowStyle]} pointerEvents="none" />
            <Text style={styles.lineText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              INSURANCE PAYS 2 TO 1
            </Text>
          </View>
          <Animated.View style={hintStyle}>
            <Ionicons name="arrow-up" size={ARROW} color={colors.arcadeGold} />
          </Animated.View>
          <GestureDetector gesture={pan}>
            <Animated.View
              style={[styles.chip, chipStyle]}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel="Your chip. Drag up onto the insurance line to insure, flick it away to pass, or use the buttons below."
              accessibilityActions={[
                { name: 'increment', label: 'Insure' },
                { name: 'decrement', label: 'Pass' },
              ]}
              onAccessibilityAction={(event) => {
                if (live) {
                  answer(event.nativeEvent.actionName === 'increment' ? 'insure' : 'pass');
                }
              }}
            >
              <View style={[styles.chipFace, { borderColor: result ? edge : colors.arcadeCream }]}>
                <View style={styles.chipHub} />
              </View>
            </Animated.View>
          </GestureDetector>

          <Animated.View style={[styles.count, { borderColor: edge }, dealStyle]} accessible accessibilityLabel={countLine}>
            <Text style={styles.countText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {countLine}
            </Text>
          </Animated.View>
          <View style={styles.reason} accessibilityLiveRegion="polite">
            {result ? (
              <SimpleNote tone={result.right ? 'right' : 'wrong'}>{result.reason}</SimpleNote>
            ) : (
              <Text style={styles.hint}>FLICK IT AWAY TO PASS</Text>
            )}
          </View>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: GAP,
  },
  cards: {
    flexDirection: 'row',
    gap: 8,
  },
  back: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    backgroundColor: colors.arcadeCream,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  backImage: {
    width: '100%',
    height: '100%',
  },
  kicker: {
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 3,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  line: {
    width: LINE_WIDTH,
    maxWidth: '100%',
    height: LINE_HEIGHT,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderRadius: LINE_HEIGHT / 2,
    backgroundColor: colors.arcadeGoldTint,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
  lineGlow: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.arcadeGoldEdge,
  },
  lineText: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 3,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  chip: {
    width: CHIP,
    height: CHIP,
    borderRadius: CHIP / 2,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeInk,
    zIndex: 5,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  chipFace: {
    flex: 1,
    borderRadius: CHIP / 2,
    borderWidth: 6,
    borderStyle: 'dashed',
    backgroundColor: colors.arcadeRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipHub: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.arcadeHighlight,
    backgroundColor: colors.arcadeRedDeep,
  },
  count: {
    maxWidth: '100%',
    backgroundColor: colors.simpleSlot,
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 4,
  },
  countText: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: 2,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  reason: {
    alignSelf: 'stretch',
    minHeight: 22,
    paddingHorizontal: 8,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
  },
  hint: {
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 2,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
