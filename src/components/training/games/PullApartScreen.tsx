import { Ionicons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Card, cardLabel } from '../../../engine/cards/card';
import type { PullMove } from '../../../engine/dojo/pullApart';
import { usePullApartStore } from '../../../stores/pullApartStore';
import { colors, fonts } from '../../../theme';
import { CardFace } from '../CardFace';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface PullApartScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const DEALER_WIDTH = 64;
const CARD_WIDTH = 104;
const ARROW = 34;
const ROW_GAP = 8;
/** The dashed line between the two cards. */
const LINK_WIDTH = 34;
/** How far a card must be dragged outward to split, or inward to keep. */
const SPLIT_PULL = 40;
const KEEP_PUSH = 24;
/** Where each card rests once the hand is split or kept (px from its seat; outward is positive). */
const SPLIT_REST = 44;
const KEEP_REST = -(LINK_WIDTH / 2 + ROW_GAP + 20);
const TILT = 6;
const SPRING = { damping: 18, stiffness: 220 };

/**
 * Pull Apart: a pair against the dealer's card. Drag the two cards apart to
 * split, push them together to keep — or tap SPLIT / KEEP underneath.
 */
export function PullApartScreen({ mapId, level }: PullApartScreenProps) {
  const game = usePullApartStore();
  const { pair, result, status, stage, dealSerial } = game;
  /** How far each card sits from its seat: positive apart, negative together. */
  const spread = useSharedValue(0);
  const dealt = useSharedValue(1);

  useEffect(() => {
    usePullApartStore.getState().load(mapId, level);
    return () => {
      usePullApartStore.getState().reset();
    };
  }, [mapId, level]);

  // A new pair lands back on its seats.
  useEffect(() => {
    spread.set(0);
    dealt.set(0);
    dealt.set(withTiming(1, { duration: 160 }));
  }, [dealSerial, spread, dealt]);

  // The answer shows on the cards: apart, together, or (out of time) where they were.
  const move = result ? result.move : undefined;
  useEffect(() => {
    if (move === 'split') {
      spread.set(withSpring(SPLIT_REST, SPRING));
    } else if (move === 'keep') {
      spread.set(withSpring(KEEP_REST, SPRING));
    } else if (move === null) {
      spread.set(withSpring(0, SPRING));
    }
  }, [move, spread]);

  const live = status === 'playing' && result === null;

  function answer(next: PullMove) {
    usePullApartStore.getState().answer(next);
  }

  const hintStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - Math.abs(spread.value) / KEEP_PUSH),
  }));
  const dealStyle = useAnimatedStyle(() => ({
    opacity: dealt.value,
    transform: [{ scale: 0.94 + dealt.value * 0.06 }],
  }));

  const edge = result ? (result.right ? colors.arcadeMint : colors.meterLow) : colors.arcadeGold;

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      showClock
      prompt="Pull apart, or tap"
      stageDoneLine={stage === 0 ? 'Now the pairs that depend on the dealer.' : 'Stage done'}
      stretchLine="One more: every pair, mixed."
      failLine="A wrong move costs a strike."
      controls={
        <View style={styles.buttons}>
          <SimpleButton
            label="Split"
            onPress={() => answer('split')}
            disabled={!live}
            style={styles.button}
            accessibilityLabel="Split the pair"
          />
          <SimpleButton
            label="Keep"
            onPress={() => answer('keep')}
            disabled={!live}
            style={styles.button}
            accessibilityLabel="Keep the hand together"
          />
        </View>
      }
    >
      {pair ? (
        <View style={styles.stage}>
          <Text style={styles.kicker}>THE DEALER SHOWS</Text>
          <Animated.View style={dealStyle} accessible accessibilityLabel={`Dealer shows ${cardLabel(pair.dealer)}`}>
            <CardFace card={pair.dealer} width={DEALER_WIDTH} />
          </Animated.View>
          <Animated.View style={[styles.row, dealStyle]}>
            <Animated.View style={hintStyle}>
              <Ionicons name="arrow-back" size={ARROW} color={colors.arcadeGold} />
            </Animated.View>
            <PairCard card={pair.cards[0]} side={-1} spread={spread} enabled={live} edge={edge} onMove={answer} />
            <Animated.View style={[styles.link, hintStyle]}>
              <View style={styles.dash} />
              <View style={styles.dash} />
              <View style={styles.dash} />
            </Animated.View>
            <PairCard card={pair.cards[1]} side={1} spread={spread} enabled={live} edge={edge} onMove={answer} />
            <Animated.View style={hintStyle}>
              <Ionicons name="arrow-forward" size={ARROW} color={colors.arcadeGold} />
            </Animated.View>
          </Animated.View>
          <View style={styles.reason} accessibilityLiveRegion="polite">
            <SimpleNote tone={result ? (result.right ? 'right' : 'wrong') : undefined}>
              {result ? result.reason : ' '}
            </SimpleNote>
          </View>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

interface PairCardProps {
  readonly card: Card;
  /** -1 the left card, 1 the right. */
  readonly side: -1 | 1;
  readonly spread: SharedValue<number>;
  readonly enabled: boolean;
  /** The outline: gold while live, green or red once answered. */
  readonly edge: string;
  readonly onMove: (move: PullMove) => void;
}

function PairCard({ card, side, spread, enabled, edge, onMove }: PairCardProps) {
  const pan = Gesture.Pan()
    .enabled(enabled)
    .minDistance(4)
    .onUpdate((event) => {
      // Outward for this card is its own side; both cards move as one.
      spread.set(Math.max(KEEP_REST, Math.min(SPLIT_REST + 8, event.translationX * side)));
    })
    .onEnd(() => {
      if (spread.value >= SPLIT_PULL) {
        spread.set(withSpring(SPLIT_REST, SPRING));
        runOnJS(onMove)('split');
      } else if (spread.value <= -KEEP_PUSH) {
        spread.set(withSpring(KEEP_REST, SPRING));
        runOnJS(onMove)('keep');
      } else {
        spread.set(withSpring(0, SPRING));
      }
    })
    .onFinalize((_event, success) => {
      if (!success) {
        spread.set(withSpring(0, SPRING));
      }
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: spread.value * side }, { rotate: `${side * TILT}deg` }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.card, { borderColor: edge, zIndex: side > 0 ? 2 : 1 }, style]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${cardLabel(card)}. Drag ${side < 0 ? 'left' : 'right'} to split, ${
          side < 0 ? 'right' : 'left'
        } to keep, or use the buttons below.`}
        accessibilityActions={[
          { name: 'increment', label: 'Split' },
          { name: 'decrement', label: 'Keep' },
        ]}
        onAccessibilityAction={(event) => {
          if (enabled) {
            onMove(event.nativeEvent.actionName === 'increment' ? 'split' : 'keep');
          }
        }}
      >
        <CardFace card={card} width={CARD_WIDTH} />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 12,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ROW_GAP,
    marginTop: 14,
    marginBottom: 8,
  },
  link: {
    width: LINK_WIDTH,
    flexDirection: 'row',
    justifyContent: 'space-between',
    opacity: 0.6,
  },
  dash: {
    width: 8,
    height: 3,
    backgroundColor: colors.arcadeCream,
  },
  card: {
    padding: 2,
    borderWidth: 3,
    borderRadius: 13,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 10 },
  },
  reason: {
    alignSelf: 'stretch',
    minHeight: 40,
    paddingHorizontal: 8,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
  },
});
