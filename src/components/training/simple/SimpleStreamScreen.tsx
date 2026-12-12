import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Card } from '../../../engine/cards/card';
import { CARDS_PER_DECK } from '../../../engine/cards/deck';
import { isMeteredLevel, isRoundsLevel, trainingLevelSpec } from '../../../engine/dojo';
import { useCardBack } from '../../../hooks/useCardBack';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { playSound } from '../../../services/audio';
import { useTrainingStore } from '../../../stores/trainingStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { stretchLine, stretchRulesLine } from '../copy';
import { TrainingMeter } from '../TrainingMeter';
import { SimpleButton, SimpleNote, SimplePrompt } from './SimpleLevelParts';
import { ShellGame, SimpleLevelShell } from './SimpleLevelShell';
import { SlotReel } from './SlotReel';

interface SimpleStreamScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** Cards that stay on the rain's pile under the falling one. */
const RAIN_PILE = 4;
/** How far above its spot a card starts its fall. */
const DROP_FROM = 220;
/** Cards the miss review shows, newest last. */
const REVIEW_CARDS = 10;
const REVIEW_CARD_WIDTH = 30;
const PILE_CARD_WIDTH = 52;
/** The reel's height: the controls keep it while cards deal, so the stage never jumps. */
const CONTROLS_HEIGHT = 196;

function showCount(value: number): string {
  return value === 0 ? '0' : formatCount(value);
}

/** A small, steady tilt per card so the pile looks dropped, not stacked. */
function tiltFor(card: Card): number {
  let hash = 0;
  for (const char of `${card.rank}${card.suit}${card.id}`) {
    hash = (hash * 31 + char.charCodeAt(0)) % 997;
  }
  return (hash % 17) - 8;
}

function shiftFor(card: Card): number {
  return ((tiltFor(card) * 7) % 23) - 11;
}

function FallingCard({ card, width, dropMs }: { card: Card; width: number; dropMs: number }) {
  const reducedMotion = useReducedMotion();
  const fall = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    playSound('cardDeal');
    if (reducedMotion) {
      fall.set(1);
      return;
    }
    fall.set(
      withSequence(
        withTiming(1, { duration: dropMs, easing: Easing.in(Easing.quad) }),
        withTiming(0.97, { duration: 70 }),
        withTiming(1, { duration: 90 }),
      ),
    );
  }, [fall, dropMs, reducedMotion]);

  const tilt = tiltFor(card);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, fall.get() * 3),
    transform: [
      { translateY: (1 - fall.get()) * -DROP_FROM },
      { rotate: `${tilt * fall.get() + (1 - fall.get()) * tilt * 3}deg` },
    ],
  }));

  return (
    <Animated.View style={[styles.rainLayer, { marginLeft: shiftFor(card) }, style]}>
      <CardFace card={card} width={width} />
    </Animated.View>
  );
}

/** Card Rain: each card falls onto a loose pile that clears at every check. */
function Rain({
  cards,
  dealt,
  cardWidth,
  cardMs,
}: {
  cards: readonly Card[];
  dealt: number;
  cardWidth: number;
  cardMs: number;
}) {
  const height = Math.round(cardWidth / CARD_ASPECT);
  const pile = cards.slice(-RAIN_PILE);
  const falling = pile.length > 0 ? pile[pile.length - 1] : null;
  const resting = pile.slice(0, -1);
  const dropMs = Math.max(220, Math.round(cardMs * 0.45));

  return (
    <View style={styles.rain} pointerEvents="none">
      <View style={[styles.rainPile, { width: cardWidth + 60, height: height + 16 }]}>
        {resting.map((card, index) => (
          <View
            key={`${card.id}-${index}`}
            style={[
              styles.rainLayer,
              {
                marginLeft: shiftFor(card),
                opacity: 0.45 + (index / RAIN_PILE) * 0.4,
                transform: [{ rotate: `${tiltFor(card)}deg` }],
              },
            ]}
          >
            <CardFace card={card} width={cardWidth} />
          </View>
        ))}
        {falling ? (
          <FallingCard key={`${falling.id}-${dealt}`} card={falling} width={cardWidth} dropMs={dropMs} />
        ) : null}
      </View>
      <Text style={styles.caption}>{dealt > 0 ? `CARD ${dealt}` : ' '}</Text>
    </View>
  );
}

/** A few stacked card-backs: deeper while the pile holds more cards. Never prints a number. */
function BackPile({ label, count, total }: { label: string; count: number; total: number }) {
  const cardBack = useCardBack();
  const height = Math.round(PILE_CARD_WIDTH / CARD_ASPECT);
  const radius = cardCornerRadius(PILE_CARD_WIDTH);
  const layers = count > 0 ? Math.max(1, Math.min(4, Math.ceil((count / total) * 4))) : 0;

  return (
    <View
      style={styles.pileColumn}
      accessibilityRole="image"
      accessibilityLabel={`${label}, ${count > 0 ? 'cards in the pile' : 'empty'}`}
    >
      <View style={{ width: PILE_CARD_WIDTH + 9, height: height + 9 }}>
        {layers === 0 ? (
          <View style={[styles.pileSpot, { width: PILE_CARD_WIDTH, height, borderRadius: radius }]} />
        ) : (
          Array.from({ length: layers }, (_, index) => (
            <Image
              key={index}
              source={cardBack}
              style={[
                styles.pileCard,
                { width: PILE_CARD_WIDTH, height, borderRadius: radius, left: index * 3, bottom: index * 3 },
              ]}
              contentFit="cover"
              accessibilityIgnoresInvertColors
            />
          ))
        )}
      </View>
      <Text style={styles.pileLabel}>{label}</Text>
    </View>
  );
}

/** The card just dealt: it slides in from the shoe's side. */
function DealtCard({ card, width }: { card: Card; width: number }) {
  const reducedMotion = useReducedMotion();
  const seat = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    playSound('cardDeal');
    seat.set(reducedMotion ? 1 : withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) }));
  }, [seat, reducedMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.3 + seat.get() * 0.7,
    transform: [{ translateX: (1 - seat.get()) * 36 }],
  }));

  return (
    <Animated.View style={style}>
      <CardFace card={card} width={width} />
    </Animated.View>
  );
}

/**
 * Map 1's two count streams on the simple shell: Card Rain (cards fall, the
 * rain stops for a count check) and Zero Hero (a deck dealt card by card to a
 * secret stop, three rounds). The run itself is the training store's; this
 * only draws it.
 */
export function SimpleStreamScreen({ mapId, level }: SimpleStreamScreenProps) {
  const store = useTrainingStore();
  const { height: windowHeight } = useWindowDimensions();
  const [value, setValue] = useState(0);

  useEffect(() => {
    useTrainingStore.getState().load(mapId, level);
    return () => {
      useTrainingStore.getState().reset();
    };
  }, [mapId, level]);

  // The one-time "count keeps going" tip has no panel here: carry straight on.
  const { countTipPending } = store;
  useEffect(() => {
    if (countTipPending) {
      useTrainingStore.getState().acknowledgeCountTip();
    }
  }, [countTipPending]);

  const levelSpec = trainingLevelSpec(mapId, level);
  const spec = levelSpec.mode === 'countStream' ? levelSpec : null;
  const rounds = spec && isRoundsLevel(spec) ? spec.rounds : null;

  // Until the store points at this level, the felt reads as idle.
  const synced = store.mapId === mapId && store.level === level;
  const status = synced ? store.status : 'idle';
  const { frame, question, tally, stars, targets, script, stretch, timedOut, cardsSinceCheck } = store;
  const round = frame?.round ?? 1;

  // A new deal (a run, the stretch's fresh shoe, a Zero Hero round) counts from 0 again.
  const dealKey = rounds ? round : 0;
  const [seenScript, setSeenScript] = useState(script);
  const [seenDeal, setSeenDeal] = useState(dealKey);
  if (seenScript !== script || seenDeal !== dealKey) {
    setSeenScript(script);
    setSeenDeal(dealKey);
    setValue(0);
  }

  if (!spec) {
    return null;
  }

  const strikes = spec.pass.maxRunningCountMisses;
  const missed = synced ? tally.asked - tally.correct : 0;
  const right = synced ? tally.correct : 0;

  const game: ShellGame = {
    spec: { ...spec, unit: rounds ? 'ROUND' : 'CHECKS', strikes, strikesLabel: 'MISSES' },
    status:
      status === 'running' || status === 'asking' || status === 'feedback' ? 'playing' : status,
    progress: rounds ? round : store.mainAsked,
    target: rounds ? rounds.count : targets[Math.min(stars, targets.length - 1)],
    misses: missed,
    // A run the meter ended sounds as a miss too.
    missSerial: missed + (synced && timedOut ? 1 : 0),
    rightSerial: right,
    stars: synced ? stars : 0,
    starBank: synced ? store.starBank : null,
    outcome: synced ? store.outcome : null,
    clock: null,
    stagesDone: stars,
    begin: store.begin,
    keepGoing: store.keepGoing,
    stopRun: store.stopRun,
    finishCountCheck: () => {},
    reset: store.reset,
  };

  const asking = status === 'asking';
  const answered = question !== null && question.wasCorrect !== null ? question : null;
  const ask = rounds ? 'FINAL COUNT?' : 'WHAT’S THE RUNNING COUNT?';
  const dealt = frame?.cardsDrawn ?? 0;
  const totalCards = spec.deckCount * CARDS_PER_DECK;

  let prompt: string | undefined;
  let controls: React.ReactNode;
  if (asking || (status === 'feedback' && !rounds && answered?.wasCorrect === true)) {
    prompt = ask;
    controls = (
      <SlotReel
        value={value}
        onChange={setValue}
        onLockIn={() => store.answer(value)}
        min={rounds ? -12 : -20}
        max={rounds ? 12 : 20}
        format={showCount}
        disabled={!asking}
        accessibilityLabel={rounds ? 'Final count' : 'Running count'}
      />
    );
  } else if (status === 'feedback' && rounds && answered) {
    const left = CARDS_PER_DECK - dealt;
    controls = (
      <View style={styles.controls}>
        <SimplePrompt tone={answered.wasCorrect ? 'right' : 'wrong'}>
          {answered.wasCorrect
            ? `CORRECT! THE COUNT WAS ${showCount(answered.correct)}`
            : `NOT QUITE. IT WAS ${showCount(answered.correct)}`}
        </SimplePrompt>
        <SimpleNote>
          THE {left} CARDS LEFT WOULD ADD UP TO {showCount(-answered.correct)}, BRINGING THE DECK BACK TO 0.
        </SimpleNote>
        <SimpleButton label="Next round" variant="gold" large onPress={store.continueAfterMiss} />
      </View>
    );
  } else if (status === 'feedback' && answered) {
    const review = cardsSinceCheck.slice(-REVIEW_CARDS);
    const whole = review.length === cardsSinceCheck.length;
    const startCount = store.countAtLastCheck;
    controls = (
      <View style={styles.controls}>
        <SimpleNote tone="wrong">IT WAS {showCount(answered.correct)}</SimpleNote>
        {review.length > 0 ? (
          <View
            style={styles.review}
            accessibilityLabel={`The last ${review.length} cards before the check`}
          >
            {whole ? <Text style={styles.reviewFrom}>FROM {showCount(startCount)}</Text> : null}
            <View style={styles.reviewCards}>
              {review.map((card, index) => (
                <CardFace
                  key={`${card.id}-${index}`}
                  card={card}
                  width={REVIEW_CARD_WIDTH}
                  style={index > 0 ? styles.reviewOverlap : undefined}
                />
              ))}
            </View>
          </View>
        ) : null}
        <SimpleButton label="Continue" variant="gold" large onPress={store.continueAfterMiss} />
      </View>
    );
  } else {
    // Cards are dealing: no reel, only the reminder, in the reel's space.
    controls = (
      <View style={[styles.controls, styles.controlsIdle]}>
        <SimplePrompt>
          {stretch && frame === null ? 'NEW SHOE. THE COUNT STARTS AT 0' : 'KEEP THE COUNT'}
        </SimplePrompt>
      </View>
    );
  }

  // The last answer stays on the felt through the right-answer beat and the end panels.
  let result: React.ReactNode = <SimpleNote> </SimpleNote>;
  if (answered && !timedOut && status !== 'asking' && status !== 'running') {
    const shownBelow = status === 'feedback' && (rounds !== null || answered.wasCorrect === false);
    if (!shownBelow) {
      result = (
        <SimpleNote tone={answered.wasCorrect ? 'right' : 'wrong'}>
          {answered.wasCorrect
            ? `YES, ${showCount(answered.correct)}`
            : `IT WAS ${showCount(answered.correct)}`}
        </SimpleNote>
      );
    }
  }

  const small = windowHeight < 720;
  const metered = isMeteredLevel(spec);

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={prompt}
      controls={controls}
      stretchLine={`${stretchLine(spec, targets)} ${stretchRulesLine(spec)}`}
      failTitle={timedOut ? 'Out of time' : rounds ? 'The count slipped' : 'Out of misses'}
      failLine={
        timedOut
          ? 'The meter ran dry. It drains while a question is open; every right answer tops it up.'
          : rounds
            ? `Two rounds right clear it. Only ${strikes} miss allowed.`
            : `Only ${strikes} misses allowed. Run the rain again.`
      }
      completeTitle={
        rounds
          ? `${tally.correct} of ${tally.asked} rounds right.`
          : `${tally.correct} of ${tally.asked} checks.`
      }
    >
      <View style={styles.stage}>
        {metered ? (
          <View style={styles.meter}>
            <TrainingMeter meter={store.meter} drainMs={store.meterDrainMs} />
          </View>
        ) : null}
        {rounds ? (
          <View style={styles.deal}>
            <View style={styles.dealRow}>
              <BackPile label="DISCARDS" count={dealt} total={totalCards} />
              <View
                style={[
                  styles.dealSlot,
                  { width: small ? 104 : 130, height: Math.round((small ? 104 : 130) / CARD_ASPECT) },
                ]}
              >
                {frame?.card ? (
                  <DealtCard key={frame.card.id} card={frame.card} width={small ? 104 : 130} />
                ) : null}
              </View>
              <BackPile label="SHOE" count={frame?.cardsRemaining ?? totalCards} total={totalCards} />
            </View>
          </View>
        ) : (
          <Rain
            cards={cardsSinceCheck}
            dealt={dealt}
            cardWidth={small ? 88 : 112}
            cardMs={store.speed.cardMs}
          />
        )}
        {result}
      </View>
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    alignSelf: 'stretch',
    gap: 6,
  },
  meter: {
    alignSelf: 'stretch',
  },
  controls: {
    minHeight: CONTROLS_HEIGHT,
    justifyContent: 'flex-end',
    gap: 10,
  },
  controlsIdle: {
    justifyContent: 'center',
  },
  rain: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  rainPile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rainLayer: {
    position: 'absolute',
    top: 8,
  },
  caption: {
    fontFamily: fonts.display,
    fontSize: 14,
    letterSpacing: 2,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  deal: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 16,
  },
  dealSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  pileColumn: {
    alignItems: 'center',
    gap: 6,
  },
  pileCard: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: colors.arcadeInk,
  },
  pileSpot: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.arcadeGoldEdge,
  },
  pileLabel: {
    fontFamily: fonts.display,
    fontSize: 13,
    lineHeight: 16,
    letterSpacing: 2,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  review: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  reviewFrom: {
    fontFamily: fonts.display,
    fontSize: 14,
    letterSpacing: 1,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  reviewCards: {
    flexDirection: 'row',
  },
  reviewOverlap: {
    marginLeft: -8,
  },
});
