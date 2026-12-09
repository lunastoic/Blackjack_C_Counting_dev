import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { cardLabel } from '../../../engine/cards/card';
import {
  ADD_ON_REEL_MAX,
  ADD_ON_REEL_MIN,
  addOnStage,
  formatAddOnCount,
} from '../../../engine/dojo/addOn';
import { useCardBack } from '../../../hooks/useCardBack';
import { useAddOnStore } from '../../../stores/addOnStore';
import { colors, fonts } from '../../../theme';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';
import { SlotReel } from '../simple/SlotReel';

interface AddOnScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const CARD_WIDTH = 56;
const CARD_HEIGHT = Math.round(CARD_WIDTH / CARD_ASPECT);
/** Room between two new cards when the row has space to spare. */
const CARD_GAP = 6;
/** The old pile: a few backs, each a little off the one under it. */
const PILE_LAYERS = 3;
const PILE_STEP = 3;
const PILE_WIDTH = CARD_WIDTH + PILE_STEP * (PILE_LAYERS - 1);
const PILE_COLUMN = PILE_WIDTH + 8;
const ROW_GAP = 16;
/** The shell's stage padding, both sides. */
const STAGE_PADDING = 32;

/**
 * Add On: the count so far is given, the old cards lie face down, and a few
 * new cards land face up. Add only those and set the new total on the reel.
 */
export function AddOnScreen({ mapId, level }: AddOnScreenProps) {
  const game = useAddOnStore();
  const { round, result, status, stage, spec, countSoFar, countShown, peeking, pileCount, dealSerial, stageSerial } =
    game;
  const { width } = useWindowDimensions();
  const [value, setValue] = useState(0);
  const dealt = useSharedValue(1);
  const pilePop = useSharedValue(1);

  useEffect(() => {
    useAddOnStore.getState().load(mapId, level);
    return () => {
      useAddOnStore.getState().reset();
    };
  }, [mapId, level]);

  // A new stage starts the reel at 0; between rounds it stays where the player left it.
  const [seenStage, setSeenStage] = useState(stageSerial);
  if (seenStage !== stageSerial) {
    setSeenStage(stageSerial);
    setValue(0);
  }

  // New cards slide in.
  useEffect(() => {
    dealt.set(0);
    dealt.set(withTiming(1, { duration: 200 }));
  }, [dealSerial, peeking, dealt]);

  // The pile takes the last round's cards.
  useEffect(() => {
    pilePop.set(withSequence(withTiming(1.08, { duration: 90 }), withTiming(1, { duration: 140 })));
  }, [pileCount, pilePop]);

  const rowStyle = useAnimatedStyle(() => ({
    opacity: dealt.value,
    transform: [{ translateY: (1 - dealt.value) * -14 }],
  }));
  const pileStyle = useAnimatedStyle(() => ({ transform: [{ scale: pilePop.value }] }));

  const live = status === 'playing' && result === null && !peeking;
  const cards = round && !peeking ? round.cards : [];
  const maxCards = spec ? addOnStage(spec, stage).maxCards : 3;

  // Up to five cards share the row; they overlap when it gets tight.
  const rowWidth = Math.max(CARD_WIDTH, Math.min(width, 430) - STAGE_PADDING - PILE_COLUMN - ROW_GAP);
  const step =
    cards.length > 1
      ? Math.min(CARD_WIDTH + CARD_GAP, Math.floor((rowWidth - CARD_WIDTH) / (cards.length - 1)))
      : CARD_WIDTH;
  const fanWidth = cards.length > 0 ? CARD_WIDTH + step * (cards.length - 1) : 0;

  const banner = countShown ? `COUNT SO FAR ${formatAddOnCount(countSoFar)}` : 'COUNT SO FAR · IN YOUR HEAD';

  let line = 'ADD ONLY THE NEW CARDS';
  let tone: 'right' | 'wrong' | undefined;
  if (result) {
    tone = result.right ? 'right' : 'wrong';
    line = result.right
      ? `YES, ${formatAddOnCount(result.correct)}`
      : `IT WAS ${formatAddOnCount(result.correct)}. CARRY ON FROM THERE.`;
  } else if (peeking) {
    line = 'REMEMBER IT. IT WILL HIDE.';
  }

  const nextStage = spec?.stages[stage + 1];
  let stageDoneLine = 'Stage done';
  if (nextStage) {
    stageDoneLine = nextStage.peekMs
      ? 'Stage done. Now the count hides.'
      : `Stage done. Up to ${nextStage.maxCards} new cards next.`;
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={peeking ? 'Remember the count' : 'Set the new count on the reel'}
      stageDoneLine={stageDoneLine}
      stretchLine={`Up to ${spec?.stages[spec.stages.length - 1]?.maxCards ?? 5} new cards for the third star.`}
      failLine="A wrong count costs a strike."
      completeTitle="You add each card as it lands."
      controls={
        round ? (
          <SlotReel
            value={value}
            onChange={setValue}
            onLockIn={() => {
              useAddOnStore.getState().answer(value);
            }}
            min={ADD_ON_REEL_MIN}
            max={ADD_ON_REEL_MAX}
            format={formatAddOnCount}
            disabled={!live}
            accessibilityLabel="New count"
          />
        ) : undefined
      }
    >
      {round ? (
        <View style={styles.wrap}>
          <View style={[styles.banner, !countShown && styles.bannerHidden]} accessibilityLiveRegion="polite">
            <Text style={[styles.bannerText, !countShown && styles.bannerTextHidden]} numberOfLines={1}>
              {banner}
            </Text>
          </View>

          <View style={styles.row}>
            <View style={styles.column}>
              <Animated.View
                style={[styles.pile, pileStyle]}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`Old cards, ${pileCount} face down`}
              >
                <OldPile />
              </Animated.View>
              <Text style={styles.label}>OLD CARDS</Text>
            </View>

            <View style={styles.column}>
              <View
                style={[styles.fanSlot, { width: rowWidth }]}
                accessible
                accessibilityRole="image"
                accessibilityLabel={
                  cards.length > 0 ? `New cards: ${cards.map((card) => cardLabel(card)).join(', ')}` : 'No new cards yet'
                }
              >
                {cards.length > 0 ? (
                  <Animated.View style={[{ width: fanWidth, height: CARD_HEIGHT }, rowStyle]}>
                    {cards.map((card, index) => (
                      <CardFace
                        key={`${dealSerial}:${index}`}
                        card={card}
                        width={CARD_WIDTH}
                        style={[styles.newCard, { left: index * step }]}
                      />
                    ))}
                  </Animated.View>
                ) : (
                  <View style={styles.emptySpots}>
                    {Array.from({ length: Math.min(maxCards, 3) }, (_, index) => (
                      <View key={index} style={styles.spot} />
                    ))}
                  </View>
                )}
              </View>
              <Text style={[styles.label, styles.labelNew]}>NEW CARDS</Text>
            </View>
          </View>

          <SimpleNote tone={tone}>{line}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

/** A small stack of face-down cards. */
function OldPile() {
  const cardBack = useCardBack();
  const radius = cardCornerRadius(CARD_WIDTH);
  return (
    <>
      {Array.from({ length: PILE_LAYERS }, (_, index) => (
        <Image
          key={index}
          source={cardBack}
          style={[
            styles.back,
            {
              borderRadius: radius,
              left: index * PILE_STEP,
              top: (PILE_LAYERS - 1 - index) * PILE_STEP,
            },
          ]}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 14,
  },
  banner: {
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleSlot,
    paddingHorizontal: 14,
    paddingBottom: 2,
  },
  bannerHidden: {
    borderColor: colors.simpleDim,
    borderStyle: 'dashed',
  },
  bannerText: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 2,
    color: colors.arcadeGold,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  bannerTextHidden: {
    fontSize: 22,
    color: colors.simpleDim,
  },
  row: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: ROW_GAP,
  },
  column: {
    alignItems: 'center',
    gap: 8,
  },
  pile: {
    width: PILE_COLUMN,
    height: CARD_HEIGHT + PILE_STEP * (PILE_LAYERS - 1),
    paddingHorizontal: 4,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
  },
  back: {
    position: 'absolute',
    marginLeft: 4,
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.arcadeInk,
  },
  fanSlot: {
    height: CARD_HEIGHT + PILE_STEP * (PILE_LAYERS - 1),
    alignItems: 'center',
    justifyContent: 'center',
  },
  newCard: {
    position: 'absolute',
    top: 0,
  },
  emptySpots: {
    flexDirection: 'row',
    gap: CARD_GAP,
  },
  spot: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: cardCornerRadius(CARD_WIDTH),
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.simpleStrikeOff,
  },
  label: {
    fontFamily: fonts.display,
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: 2,
    color: colors.simpleDim,
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  labelNew: {
    color: colors.arcadeGold,
  },
});
