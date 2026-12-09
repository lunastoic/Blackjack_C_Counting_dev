import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Card, cardLabel, isFaceUp } from '../../../engine/cards/card';
import { useCardBack } from '../../../hooks/useCardBack';
import { usePitchTableStore } from '../../../stores/pitchTableStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';
import { SlotReel } from '../simple/SlotReel';

interface PitchTableScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const ASK = 'Running count?';
const DEALER_CARD = 46;
const SEAT_CARD = 40;
/** How far each card of a fan sits from the one before, when there is room. */
const FAN_STEP = 20;
const SEAT_GAP = 8;
/** The gold outline round a hand that has just been turned over. */
const RING = 3;
const NO_CARDS: readonly Card[] = [];

function formatAnswer(value: number): string {
  return value === 0 ? '0' : formatCount(value);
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
  readonly lit: boolean;
  readonly cardBack: number;
}

/** A hand: overlapping cards, face up or showing their backs, in a slot that keeps its size. */
function Fan({ cards, cardWidth, maxWidth, lit, cardBack }: FanProps) {
  const height = Math.round(cardWidth / CARD_ASPECT);
  const radius = cardCornerRadius(cardWidth);
  const room = maxWidth - RING * 2 - cardWidth;
  const step = cards.length > 1 ? Math.min(FAN_STEP, Math.floor(room / (cards.length - 1))) : 0;
  return (
    <View style={[styles.fan, { height: height + RING * 2 }, lit ? styles.fanLit : null]}>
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
 * Pitch Table: a hand-dealt table that plays itself. The players' cards stay
 * face down until a hand busts or is settled; the player keeps the count and
 * answers on the reel at each count check.
 */
export function PitchTableScreen({ mapId, level }: PitchTableScreenProps) {
  const game = usePitchTableStore();
  const { spec, plan, beatIndex, phase, checkIndex, lastResult, checksRight, target } = game;
  const { width } = useWindowDimensions();
  const cardBack = useCardBack();
  // The reel keeps the player's last answer: the count carries on from there.
  const [value, setValue] = useState(0);

  useEffect(() => {
    usePitchTableStore.getState().load(mapId, level);
    return () => {
      usePitchTableStore.getState().reset();
    };
  }, [mapId, level]);

  const beat = plan && beatIndex >= 0 ? plan.beats[beatIndex] : null;
  const seatCount = spec?.seats ?? 3;
  const rounds = spec?.rounds ?? 15;
  const round = beat?.round ?? 1;
  // The stage has 16 of padding each side.
  const seatWidth = Math.floor((width - 32 - SEAT_GAP * (seatCount - 1)) / seatCount);
  const shown = beat?.kind === 'bust' || beat?.kind === 'reveal' ? beat.seat : null;
  const bustSeat = beat?.kind === 'bust' ? beat.seat : null;
  const dealer = beat?.dealer ?? NO_CARDS;

  const asking = phase === 'asking';
  let note: React.ReactNode = <SimpleNote>CARDS SHOW ONLY WHEN A HAND ENDS</SimpleNote>;
  if (asking) {
    note = (
      <View style={styles.banner}>
        <Text style={styles.bannerText}>
          COUNT CHECK {checkIndex + 1} OF {target}
        </Text>
      </View>
    );
  } else if (phase === 'result' && lastResult) {
    note = (
      <SimpleNote tone={lastResult.right ? 'right' : 'wrong'}>
        {lastResult.right
          ? `YES, ${formatAnswer(lastResult.correct)}`
          : `IT WAS ${formatAnswer(lastResult.correct)}. CARRY ON FROM THERE.`}
      </SimpleNote>
    );
  } else if (beat?.kind === 'shuffle') {
    note = (
      <View style={[styles.banner, styles.bannerShuffle]}>
        <Text style={styles.bannerText}>SHUFFLE · COUNT BACK TO 0</Text>
      </View>
    );
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      progressRight={{ label: 'ROUND', value: `${round}/${rounds}` }}
      prompt={asking || phase === 'result' ? ASK : undefined}
      failTitle={checksRight > 0 ? 'Not cleared yet' : 'The count slipped'}
      failLine={`${checksRight} of ${target} checks right. You can miss one and still clear it.`}
      completeTitle="You kept the count on a face-down table."
      controls={
        asking || phase === 'result' ? (
          <SlotReel
            value={value}
            onChange={setValue}
            onLockIn={() => game.answer(value)}
            min={-30}
            max={30}
            step={1}
            format={formatAnswer}
            disabled={!asking}
            accessibilityLabel={ASK}
          />
        ) : undefined
      }
    >
      <View style={styles.table}>
        <View style={styles.hand} accessible accessibilityLabel={`Dealer: ${describe(dealer)}`}>
          <Text style={styles.label}>DEALER</Text>
          <Fan cards={dealer} cardWidth={DEALER_CARD} maxWidth={width - 32} lit={false} cardBack={cardBack} />
        </View>

        <View style={styles.seats}>
          {Array.from({ length: seatCount }, (_, seat) => {
            const cards = beat?.seats[seat] ?? NO_CARDS;
            const bust = bustSeat === seat;
            return (
              <View
                key={seat}
                style={[styles.hand, { width: seatWidth }]}
                accessible
                accessibilityLabel={`Seat ${seat + 1}${bust ? ', bust' : ''}: ${describe(cards)}`}
              >
                <Fan
                  cards={cards}
                  cardWidth={SEAT_CARD}
                  maxWidth={seatWidth}
                  lit={shown === seat}
                  cardBack={cardBack}
                />
                {bust ? (
                  <View style={styles.bustTag}>
                    <Text style={styles.bustText}>BUST</Text>
                  </View>
                ) : (
                  <Text style={[styles.label, shown === seat ? styles.labelLit : null]}>SEAT {seat + 1}</Text>
                )}
              </View>
            );
          })}
        </View>

        <View style={styles.noteSlot}>{note}</View>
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
    gap: 10,
  },
  hand: {
    alignItems: 'center',
    gap: 4,
  },
  seats: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SEAT_GAP,
  },
  fan: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    // Room for the ring, so a hand does not shift when it lights up.
    padding: RING,
    borderRadius: 8,
  },
  fanLit: {
    padding: 0,
    borderWidth: RING,
    borderColor: colors.arcadeGold,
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
  labelLit: {
    color: colors.arcadeGold,
  },
  bustTag: {
    height: 18,
    paddingHorizontal: 8,
    borderRadius: 5,
    backgroundColor: colors.arcadeRed,
    justifyContent: 'center',
  },
  bustText: {
    fontFamily: fonts.display,
    fontSize: 14,
    lineHeight: 16,
    letterSpacing: 2,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  noteSlot: {
    minHeight: 34,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGoldDeep,
  },
  bannerShuffle: {
    backgroundColor: colors.arcadeBlueDeep,
  },
  bannerText: {
    fontFamily: fonts.display,
    fontSize: 18,
    letterSpacing: 3,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
});
