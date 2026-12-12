import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BET_SPREAD_MAX } from '../../../engine/betting/betRamp';
import { Card, cardLabel, isFaceUp } from '../../../engine/cards/card';
import {
  decksRemainingEstimate,
  nextStarTarget,
  SeatFrame,
  trueCountFromDecks,
} from '../../../engine/dojo';
import { useCardBack } from '../../../hooks/useCardBack';
import { useTrainingStore } from '../../../stores/trainingStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { formatDecks, missesAllowed, stretchLine } from '../copy';
import { SimpleButton, SimpleNote, SimplePrompt } from './SimpleLevelParts';
import { ShellGame, SimpleLevelShell } from './SimpleLevelShell';
import { SlotReel } from './SlotReel';

interface SimpleHighRollerScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const ASK = 'Your bet?';
const DEALER_CARD = 46;
const SEAT_CARD = 42;
/** A split seat's hands are drawn smaller, two to a row. */
const SPLIT_CARD = 32;
/** How far each card of a fan sits from the one before, when there is room. */
const FAN_STEP = 20;
const SEAT_GAP = 8;
const SPLIT_GAP = 4;
const TRAY_WIDTH = 48;
const DEALER_GAP = 22;
/** The reel's height, so the panel keeps its size when the miss review takes its place. */
const CONTROLS_HEIGHT = 196;
const NO_CARDS: readonly Card[] = [];
const NO_SEATS: readonly SeatFrame[] = [];

function noop() {}

function cardHeight(width: number): number {
  return Math.round(width / CARD_ASPECT);
}

function describe(cards: readonly Card[]): string {
  if (cards.length === 0) {
    return 'no cards';
  }
  return cards.map((card) => (isFaceUp(card) ? cardLabel(card) : 'a face-down card')).join(', ');
}

interface FanProps {
  readonly cards: readonly Card[];
  readonly cardWidth: number;
  /** The room the fan has; the cards close up to fit it. */
  readonly maxWidth: number;
  readonly cardBack: number;
}

/** A hand: overlapping cards, the dealer's hole card showing its back, in a slot that keeps its height. */
function Fan({ cards, cardWidth, maxWidth, cardBack }: FanProps) {
  const height = cardHeight(cardWidth);
  const radius = cardCornerRadius(cardWidth);
  const room = maxWidth - cardWidth;
  const step = cards.length > 1 ? Math.max(8, Math.min(FAN_STEP, Math.floor(room / (cards.length - 1)))) : 0;
  return (
    <View style={[styles.fan, { height }]}>
      {cards.length === 0 ? (
        <View style={[styles.emptySlot, { width: cardWidth, height, borderRadius: radius }]} />
      ) : (
        cards.map((card, index) => {
          const offset = index === 0 ? null : { marginLeft: step - cardWidth };
          return isFaceUp(card) ? (
            <CardFace key={card.id} card={card} width={cardWidth} style={offset} />
          ) : (
            <View key={card.id} style={[styles.back, { width: cardWidth, height, borderRadius: radius }, offset]}>
              <Image
                source={cardBack}
                style={[styles.backImage, { borderRadius: radius }]}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
            </View>
          );
        })
      )}
    </View>
  );
}

/**
 * High Roller (Map 4's boss): a six-deck table that plays itself. The player
 * keeps the count and, as each hand is cleared away, sets the next bet on the
 * reel. Drawn from the training store; only this kind of level (a table that
 * asks for the bet before each hand) is supported.
 */
export function SimpleHighRollerScreen({ mapId, level }: SimpleHighRollerScreenProps) {
  const store = useTrainingStore();
  const {
    spec,
    status,
    frame,
    question,
    tally,
    mainAsked,
    targets,
    stars,
    starBank,
    outcome,
    countTipPending,
    speed,
    begin,
    keepGoing,
    stopRun,
    reset,
    answer,
    continueAfterMiss,
    acknowledgeCountTip,
  } = store;
  const { width } = useWindowDimensions();
  const cardBack = useCardBack();
  // The reel keeps the last bet: the next one is usually a step away.
  const [value, setValue] = useState(1);

  useEffect(() => {
    useTrainingStore.getState().load(mapId, level);
    return () => {
      useTrainingStore.getState().reset();
    };
  }, [mapId, level]);

  // The one-time "count carries on" tip has no panel here: let the right
  // answer show for its usual beat, then carry on.
  const feedbackMs = speed.feedbackMs;
  useEffect(() => {
    if (!countTipPending) {
      return;
    }
    const timer = setTimeout(acknowledgeCountTip, feedbackMs);
    return () => clearTimeout(timer);
  }, [countTipPending, feedbackMs, acknowledgeCountTip]);

  const table = spec.mode === 'tableCount' && spec.perHand === true && spec.questions.includes('betUnits') ? spec : null;
  const loaded = store.mapId === mapId && store.level === level;
  const allowed = table ? missesAllowed(table) : 0;
  const misses = tally.asked - tally.correct;
  const progress = mainAsked;
  const target = nextStarTarget(targets, stars);

  const game: ShellGame = useMemo(
    () => ({
      spec: table ? { title: table.title, mission: table.mission, tag: table.tag, unit: 'BETS',
      strikesLabel: 'MISSES', strikes: allowed } : null,
      status:
        status === 'running' || status === 'asking' || status === 'feedback' ? ('playing' as const) : status,
      progress,
      target,
      misses,
      missSerial: misses,
      rightSerial: tally.correct,
      stars,
      starBank,
      outcome,
      clock: null,
      stagesDone: stars,
      begin,
      keepGoing,
      stopRun,
      finishCountCheck: noop,
      reset,
    }),
    [table, allowed, status, progress, target, misses, tally.correct, stars, starBank, outcome, begin, keepGoing, stopRun, reset],
  );

  if (!table || !loaded) {
    return null;
  }

  const seatCount = table.seats;
  const totalCards = table.deckCount * 52;
  const drawn = frame?.cardsDrawn ?? 0;
  const dealtShare = Math.max(0, Math.min(1, drawn / totalCards));
  const dealer = frame?.table.dealer?.cards ?? NO_CARDS;
  const seats = frame?.table.seats ?? NO_SEATS;
  // The stage has 16 of padding each side.
  const seatWidth = Math.floor((width - 32 - SEAT_GAP * (seatCount - 1)) / seatCount);
  const dealerRoom = Math.max(DEALER_CARD, width - 32 - TRAY_WIDTH - DEALER_GAP - 40);

  const asking = status === 'asking';
  const missed = question?.wasCorrect === false;
  const right = question?.wasCorrect === true;

  // The arithmetic behind a missed bet, from the frame the check was asked on.
  let working: string | null = null;
  if (missed && question && frame) {
    const decks = decksRemainingEstimate(frame.cardsRemaining);
    const trueCount = trueCountFromDecks(frame.runningCount, decks);
    working = `${formatCount(frame.runningCount)} ÷ ${formatDecks(decks)} ${decks === 1 ? 'DECK' : 'DECKS'} = ${formatCount(trueCount)} → BET ${question.correct}`;
  }

  let controls: React.ReactNode;
  if (status === 'feedback' && missed && question) {
    controls = (
      <>
        <SimplePrompt tone="wrong">THE BET WAS {question.correct}</SimplePrompt>
        <View style={styles.review}>
          {working ? <SimpleNote tone="wrong">{working}</SimpleNote> : null}
          <SimpleNote>CARRY THE COUNT ON FROM THERE</SimpleNote>
          <SimpleButton label="Continue" variant="gold" large onPress={continueAfterMiss} style={styles.continue} />
        </View>
      </>
    );
  } else {
    controls = (
      <>
        {status === 'feedback' && right && question ? (
          <SimplePrompt tone="right">YES, BET {question.correct}</SimplePrompt>
        ) : (
          <SimplePrompt>{asking ? ASK.toUpperCase() : 'KEEP THE COUNT'}</SimplePrompt>
        )}
        <SlotReel
          value={value}
          onChange={setValue}
          onLockIn={() => {
            answer(value);
          }}
          min={1}
          max={BET_SPREAD_MAX}
          step={1}
          format={String}
          disabled={!asking}
          lockLabel="Bet"
          accessibilityLabel={ASK}
        />
      </>
    );
  }

  // A run that ends (or clears) on a miss still shows what the bet should have been.
  const ended = status === 'cleared' || status === 'failed';
  const need = table.pass.minCorrect;

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      controls={controls}
      stretchLine={stretchLine(table, targets)}
      failTitle="Too many misses"
      failLine={`${need} of ${table.checkpoints} bets have to be right. ${tally.correct} of ${tally.asked} were.`}
      completeTitle={`${tally.correct} of ${tally.asked} bets right.`}
    >
      <View style={styles.table}>
        <View style={styles.dealerRow}>
          <View style={styles.hand} accessible accessibilityLabel={`Dealer: ${describe(dealer)}`}>
            <Text style={styles.label}>DEALER</Text>
            <Fan cards={dealer} cardWidth={DEALER_CARD} maxWidth={dealerRoom} cardBack={cardBack} />
          </View>
          <View style={styles.trayWrap}>
            <View
              style={styles.tray}
              accessibilityRole="image"
              accessibilityLabel={`Discard tray, ${Math.round(dealtShare * 100)} percent of the ${table.deckCount}-deck shoe dealt`}
            >
              <View style={[styles.stack, { height: `${dealtShare * 100}%` }]} />
              {Array.from({ length: table.deckCount - 1 }, (_, index) => (
                <View key={index} style={[styles.tick, { bottom: `${((index + 1) / table.deckCount) * 100}%` }]} />
              ))}
            </View>
            <Text style={styles.trayLabel}>DISCARDS</Text>
            <Text style={styles.trayLabel}>{table.deckCount}-DECK SHOE</Text>
          </View>
        </View>

        <View style={styles.seats}>
          {Array.from({ length: seatCount }, (_, seat) => {
            const hands = seats[seat]?.hands ?? [];
            const split = hands.length > 1;
            const spoken = hands.length === 0 ? 'no cards' : hands.map((hand) => describe(hand.cards)).join('; ');
            return (
              <View
                key={seat}
                style={[styles.hand, { width: seatWidth }]}
                accessible
                accessibilityLabel={`Seat ${seat + 1}: ${spoken}`}
              >
                <View style={styles.seatHands}>
                  {hands.length === 0 ? (
                    <Fan cards={NO_CARDS} cardWidth={SEAT_CARD} maxWidth={seatWidth} cardBack={cardBack} />
                  ) : (
                    hands.map((hand) => (
                      <Fan
                        key={hand.id}
                        cards={hand.cards}
                        cardWidth={split ? SPLIT_CARD : SEAT_CARD}
                        maxWidth={split ? Math.floor((seatWidth - SPLIT_GAP) / 2) : seatWidth}
                        cardBack={cardBack}
                      />
                    ))
                  )}
                </View>
                <Text style={styles.label}>SEAT {seat + 1}</Text>
              </View>
            );
          })}
        </View>

        <View style={styles.noteSlot}>
          {ended && working ? <SimpleNote tone="wrong">{working}</SimpleNote> : null}
        </View>
      </View>
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  table: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  dealerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: DEALER_GAP,
  },
  hand: {
    alignItems: 'center',
    gap: 4,
  },
  seats: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SEAT_GAP,
    // Room for a split seat's second row, so the table does not jump when one lands.
    minHeight: cardHeight(SPLIT_CARD) * 2 + SPLIT_GAP + 22,
  },
  seatHands: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: SPLIT_GAP,
  },
  fan: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySlot: {
    backgroundColor: colors.simpleSlot,
    opacity: 0.45,
  },
  back: {
    overflow: 'hidden',
    backgroundColor: colors.arcadeCream,
  },
  backImage: {
    width: '100%',
    height: '100%',
  },
  label: {
    fontFamily: fonts.display,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 2,
    color: colors.arcadeCream,
    includeFontPadding: false,
    textTransform: 'uppercase',
  },
  trayWrap: {
    alignItems: 'center',
    gap: 2,
  },
  tray: {
    width: TRAY_WIDTH,
    height: 84,
    marginBottom: 2,
    borderWidth: 3,
    borderTopWidth: 0,
    borderColor: colors.arcadeInk,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    backgroundColor: colors.simpleSlot,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  stack: {
    backgroundColor: colors.arcadeCream,
    borderTopWidth: 2,
    borderTopColor: colors.arcadeRedDeep,
  },
  /** One mark per deck up the tray's side. */
  tick: {
    position: 'absolute',
    right: 0,
    width: 12,
    height: 2,
    backgroundColor: colors.arcadeGold,
  },
  trayLabel: {
    fontFamily: fonts.display,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 1,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  noteSlot: {
    minHeight: 22,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  review: {
    height: CONTROLS_HEIGHT,
    justifyContent: 'center',
    gap: 10,
  },
  continue: {
    marginTop: 6,
  },
});
