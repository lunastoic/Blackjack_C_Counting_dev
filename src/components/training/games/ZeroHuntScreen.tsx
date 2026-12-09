import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { cardLabel } from '../../../engine/cards/card';
import {
  formatZeroHuntCount,
  ZERO_HUNT_REEL_MAX,
  ZERO_HUNT_REEL_MIN,
  ZeroHand,
  zeroHuntSeats,
} from '../../../engine/dojo/zeroHunt';
import { useZeroHuntStore } from '../../../stores/zeroHuntStore';
import { colors, fonts } from '../../../theme';
import { CardFace } from '../CardFace';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';
import { SlotReel } from '../simple/SlotReel';

interface ZeroHuntScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** The shell's stage padding (both sides) and the gap between hands. */
const STAGE_PADDING = 32;
const HAND_GAP = 6;
const MAX_HAND_WIDTH = 112;
const MAX_CARDS = 4;

/** How a hand reads on the felt. */
type HandMark = 'lit' | 'faded' | 'notZero' | 'shownZero' | 'shownCount';

/**
 * Zero Hunt: a full round face up. Tap the hands that add to 0 so they fade,
 * then set the count of what is still lit on the reel.
 */
export function ZeroHuntScreen({ mapId, level }: ZeroHuntScreenProps) {
  const game = useZeroHuntStore();
  const { table, faded, wrongTap, result, status, stage, spec, dealSerial } = game;
  const { width } = useWindowDimensions();
  const [value, setValue] = useState(0);
  const dealt = useSharedValue(1);

  useEffect(() => {
    useZeroHuntStore.getState().load(mapId, level);
    return () => {
      useZeroHuntStore.getState().reset();
    };
  }, [mapId, level]);

  // Every new table starts the reel back at 0.
  const [seenDeal, setSeenDeal] = useState(dealSerial);
  if (seenDeal !== dealSerial) {
    setSeenDeal(dealSerial);
    setValue(0);
  }

  // A new table fades in.
  useEffect(() => {
    dealt.set(0.25);
    dealt.set(withTiming(1, { duration: 180 }));
  }, [dealSerial, dealt]);

  const tableStyle = useAnimatedStyle(() => ({ opacity: dealt.value }));

  const live = status === 'playing' && result === null;
  const hands = table?.hands ?? [];
  // 3 in one row, 5 as 3 + 2, 7 as 4 + 3.
  const perRow = hands.length > 6 ? 4 : 3;
  const rows = [hands.slice(0, perRow), hands.slice(perRow)].filter((row) => row.length > 0);
  const handWidth = Math.min(
    MAX_HAND_WIDTH,
    Math.floor((width - STAGE_PADDING - HAND_GAP * (perRow - 1)) / perRow),
  );
  const cardWidth = perRow > 3 ? 36 : 42;
  // Each card after the first shows this much of itself; four must fit the hand.
  const cardStep = Math.max(
    10,
    Math.min(Math.round(cardWidth * 0.5), Math.floor((handWidth - 10 - cardWidth) / (MAX_CARDS - 1))),
  );

  function markFor(index: number, hand: ZeroHand): HandMark {
    if (result) {
      return hand.count === 0 ? 'shownZero' : 'shownCount';
    }
    if (faded.includes(index)) {
      return 'faded';
    }
    return wrongTap?.index === index ? 'notZero' : 'lit';
  }

  let line = 'THEN SET WHAT’S LEFT ON THE REEL';
  let tone: 'right' | 'wrong' | undefined;
  if (result) {
    line = result.line;
    tone = result.kind === 'right' ? 'right' : 'wrong';
  } else if (faded.length > 0) {
    const left = hands.length - faded.length;
    line = `${faded.length} ${faded.length === 1 ? 'HAND' : 'HANDS'} GONE. ${left} LEFT TO COUNT.`;
    tone = 'right';
  }

  const nextSeats = spec && stage + 1 < spec.seatsByStage.length ? zeroHuntSeats(spec, stage + 1) : null;

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      showClock
      prompt="Tap every hand that is 0"
      stageDoneLine={nextSeats ? `Stage done. ${nextSeats} hands next.` : 'Stage done'}
      stretchLine="A full table for the third star."
      failLine="A wrong tap, a wrong total or a slow table costs a strike."
      controls={
        <SlotReel
          value={value}
          onChange={setValue}
          onLockIn={() => {
            useZeroHuntStore.getState().lockIn(value);
          }}
          min={ZERO_HUNT_REEL_MIN}
          max={ZERO_HUNT_REEL_MAX}
          format={formatZeroHuntCount}
          disabled={!live}
          accessibilityLabel="Count of the hands still lit"
        />
      }
    >
      {table ? (
        <View style={styles.wrap}>
          <Animated.View style={[styles.table, tableStyle]}>
            {rows.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.row}>
                {row.map((hand, column) => {
                  const index = rowIndex * perRow + column;
                  return (
                    <HandCell
                      key={`${dealSerial}:${index}`}
                      hand={hand}
                      mark={markFor(index, hand)}
                      width={handWidth}
                      cardWidth={cardWidth}
                      cardStep={cardStep}
                      shakeSerial={wrongTap?.index === index ? wrongTap.serial : 0}
                      disabled={!live || faded.includes(index)}
                      onPress={() => {
                        useZeroHuntStore.getState().tapHand(index);
                      }}
                    />
                  );
                })}
              </View>
            ))}
          </Animated.View>
          <SimpleNote tone={tone}>{line}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

interface HandCellProps {
  readonly hand: ZeroHand;
  readonly mark: HandMark;
  readonly width: number;
  readonly cardWidth: number;
  readonly cardStep: number;
  /** Bumps when this hand is tapped and is not 0. */
  readonly shakeSerial: number;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

function HandCell({ hand, mark, width, cardWidth, cardStep, shakeSerial, disabled, onPress }: HandCellProps) {
  const shake = useSharedValue(0);
  useEffect(() => {
    if (shakeSerial > 0) {
      shake.set(
        withSequence(
          withTiming(-5, { duration: 50 }),
          withTiming(5, { duration: 70 }),
          withTiming(-3, { duration: 60 }),
          withTiming(0, { duration: 50 }),
        ),
      );
    }
  }, [shakeSerial, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const gone = mark === 'faded' || mark === 'shownZero';
  const cards = hand.cards.map((card) => cardLabel(card)).join(', ');
  let state = '';
  if (gone) {
    state = ', adds to 0';
  } else if (mark === 'shownCount') {
    state = `, adds to ${formatZeroHuntCount(hand.count)}`;
  } else if (mark === 'notZero') {
    state = ', not 0';
  }

  let tag: React.ReactNode;
  if (gone) {
    tag = (
      <View style={[styles.chip, styles.chipZero]}>
        <Text style={styles.chipText}>0</Text>
      </View>
    );
  } else if (mark === 'shownCount') {
    tag = (
      <View style={[styles.chip, styles.chipCount]}>
        <Text style={styles.chipText}>{formatZeroHuntCount(hand.count)}</Text>
      </View>
    );
  } else {
    tag = (
      <Text style={[styles.label, mark === 'notZero' && styles.labelWrong]} numberOfLines={1}>
        {mark === 'notZero' ? 'NOT 0' : hand.label}
      </Text>
    );
  }

  return (
    <Animated.View style={shakeStyle}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${hand.label.toLowerCase()}: ${cards}${state}`}
        accessibilityHint={disabled ? undefined : 'Tap if this hand adds to 0'}
        accessibilityState={{ disabled, selected: mark === 'faded' }}
        style={({ pressed }) => [styles.hand, { width }, pressed && styles.handPressed]}
      >
        <View style={[styles.fan, gone && styles.fanGone]}>
          {hand.cards.map((card, index) => (
            <CardFace
              key={card.id}
              card={card}
              width={cardWidth}
              style={index > 0 ? { marginLeft: cardStep - cardWidth } : undefined}
            />
          ))}
        </View>
        <View style={styles.tagSlot}>{tag}</View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 12,
  },
  table: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: HAND_GAP,
  },
  hand: {
    minHeight: 88,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.arcadeInfoEdge,
    backgroundColor: colors.simpleSlot,
    paddingTop: 8,
    paddingBottom: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  handPressed: {
    borderColor: colors.arcadeGold,
  },
  fan: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  fanGone: {
    opacity: 0.3,
  },
  tagSlot: {
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.display,
    fontSize: 14,
    lineHeight: 16,
    letterSpacing: 2,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  labelWrong: {
    color: colors.arcadeLoss,
  },
  chip: {
    minWidth: 30,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  chipZero: {
    backgroundColor: colors.arcadeMint,
  },
  chipCount: {
    backgroundColor: colors.arcadeGold,
  },
  chipText: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    color: colors.arcadeInkOnLight,
    includeFontPadding: false,
  },
});
