import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import {
  BetterShoe,
  betterShoeSum,
  formatShoeCount,
  formatShoeDecks,
  shoeDecksLeftLabel,
} from '../../../engine/dojo/betterShoe';
import { useBetterShoeStore } from '../../../stores/betterShoeStore';
import { colors, fonts } from '../../../theme';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface BetterShoeScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const TRAY_HEIGHT = 140;
const TICK_WIDTH = 7;

/** How a shoe card reads once the round is answered. */
type ShoeMark = 'open' | 'best' | 'wrongPick' | 'other';

/**
 * Better Shoe: two (later three) shoes side by side, each with a running
 * count and a discard tray. Tap the one with the higher true count; the sums
 * show after every tap.
 */
export function BetterShoeScreen({ mapId, level }: BetterShoeScreenProps) {
  const game = useBetterShoeStore();
  const { round, result, status, stage, spec, dealSerial } = game;
  const dealt = useSharedValue(1);

  useEffect(() => {
    useBetterShoeStore.getState().load(mapId, level);
    return () => {
      useBetterShoeStore.getState().reset();
    };
  }, [mapId, level]);

  // A new round fades in.
  useEffect(() => {
    dealt.set(0.25);
    dealt.set(withTiming(1, { duration: 180 }));
  }, [dealSerial, dealt]);

  const rowStyle = useAnimatedStyle(() => ({ opacity: dealt.value }));

  const stageSpec = spec ? spec.stages[Math.min(stage, spec.stages.length - 1)] : null;
  const showDecks = stageSpec?.showDecks ?? true;
  const shoeDecks = spec?.shoeDecks ?? 6;
  const live = status === 'playing' && result === null;
  const compact = (round?.shoes.length ?? 2) > 2;

  function markFor(index: number): ShoeMark {
    if (!round || !result) {
      return 'open';
    }
    if (index === round.best) {
      return 'best';
    }
    return index === result.picked ? 'wrongPick' : 'other';
  }

  let line = ' ';
  if (result) {
    line = result.right ? 'YES. THE HIGHER TRUE COUNT.' : 'NO. THE GREEN ONE IS BETTER.';
  }

  const nextStage = spec?.stages[stage + 1];
  let stageDoneLine = 'Stage done';
  if (nextStage) {
    stageDoneLine = nextStage.shoes > 2 ? 'Stage done. Three shoes next.' : 'Stage done. Now read the tray.';
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt="Tap the better shoe"
      stageDoneLine={stageDoneLine}
      stretchLine="Three shoes for the third star."
      failLine="A wrong shoe costs a strike."
      controls={
        <SimpleNote>
          {showDecks ? 'THE BIGGER NUMBER ISN’T ALWAYS BETTER' : 'FULLER TRAY, FEWER DECKS LEFT'}
        </SimpleNote>
      }
    >
      {round ? (
        <View style={styles.wrap}>
          <Animated.View style={[styles.row, compact && styles.rowCompact, rowStyle]}>
            {round.shoes.map((shoe, index) => (
              <ShoeCard
                key={index}
                shoe={shoe}
                index={index}
                shoeDecks={shoeDecks}
                showDecks={showDecks}
                compact={compact}
                mark={markFor(index)}
                disabled={!live}
                onPress={() => {
                  useBetterShoeStore.getState().pick(index);
                }}
              />
            ))}
          </Animated.View>
          <SimpleNote tone={result ? (result.right ? 'right' : 'wrong') : undefined}>{line}</SimpleNote>
        </View>
      ) : null}
    </SimpleLevelShell>
  );
}

interface ShoeCardProps {
  readonly shoe: BetterShoe;
  readonly index: number;
  readonly shoeDecks: number;
  readonly showDecks: boolean;
  readonly compact: boolean;
  readonly mark: ShoeMark;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

function ShoeCard({ shoe, index, shoeDecks, showDecks, compact, mark, disabled, onPress }: ShoeCardProps) {
  const shake = useSharedValue(0);
  const wrong = mark === 'wrongPick';
  useEffect(() => {
    if (wrong) {
      shake.set(
        withSequence(
          withTiming(-5, { duration: 50 }),
          withTiming(5, { duration: 70 }),
          withTiming(-3, { duration: 60 }),
          withTiming(0, { duration: 50 }),
        ),
      );
    }
  }, [wrong, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const answered = mark !== 'open';
  const trayLabel = `discard tray holding ${formatShoeDecks(shoe.decksDealt)} of ${shoeDecks} decks`;
  const label =
    `Shoe ${index + 1}, running count ${formatShoeCount(shoe.runningCount)}, ${trayLabel}` +
    (showDecks || answered ? `, ${shoeDecksLeftLabel(shoe.decksLeft).toLowerCase()}` : '') +
    (answered ? `, true count ${formatShoeCount(shoe.trueCount)}` : '');

  return (
    <Animated.View style={[styles.cardSlot, shakeStyle]}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, selected: mark === 'best' }}
        style={({ pressed }) => [
          styles.card,
          compact && styles.cardCompact,
          mark === 'best' && styles.cardBest,
          wrong && styles.cardWrong,
          mark === 'other' && styles.cardOther,
          pressed && styles.cardPressed,
        ]}
      >
        <DiscardTray decksDealt={shoe.decksDealt} shoeDecks={shoeDecks} width={compact ? 46 : 60} />
        <Text style={styles.caption} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          RUNNING COUNT
        </Text>
        <Text style={[styles.count, compact && styles.countCompact]} numberOfLines={1}>
          {formatShoeCount(shoe.runningCount)}
        </Text>
        {showDecks ? (
          <Text style={styles.decks} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {shoeDecksLeftLabel(shoe.decksLeft)}
          </Text>
        ) : null}
        <Text
          style={[styles.sum, mark === 'best' && styles.sumBest, wrong && styles.sumWrong]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {answered ? betterShoeSum(shoe) : ' '}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

interface DiscardTrayProps {
  readonly decksDealt: number;
  readonly shoeDecks: number;
  readonly width: number;
}

/** A clear tray that fills from the bottom as cards are dealt; one tick per deck up each side. */
function DiscardTray({ decksDealt, shoeDecks, width }: DiscardTrayProps) {
  const ticks = Array.from({ length: Math.max(0, shoeDecks - 1) }, (_, i) => ((i + 1) / shoeDecks) * TRAY_HEIGHT);
  const fill = Math.max(0, Math.min(1, decksDealt / shoeDecks)) * TRAY_HEIGHT;
  const rail = (
    <View style={styles.rail}>
      {ticks.map((bottom) => (
        <View key={bottom} style={[styles.tick, { bottom: bottom - 1 }]} />
      ))}
    </View>
  );
  return (
    <View style={styles.trayRow} accessible={false} importantForAccessibility="no-hide-descendants">
      {rail}
      <View style={[styles.tray, { width }]}>
        <View style={[styles.trayFill, { height: fill }]} />
      </View>
      {rail}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 12,
  },
  row: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  rowCompact: {
    gap: 8,
  },
  cardSlot: {
    flex: 1,
    maxWidth: 160,
  },
  card: {
    minHeight: 44,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 8,
    backgroundColor: colors.arcadeTileFill,
    paddingTop: 12,
    paddingBottom: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 6,
  },
  cardCompact: {
    paddingHorizontal: 5,
  },
  cardBest: {
    borderColor: colors.arcadeMint,
    backgroundColor: colors.arcadeGoldTint,
  },
  cardWrong: {
    borderColor: colors.arcadeLoss,
  },
  cardOther: {
    opacity: 0.6,
  },
  cardPressed: {
    transform: [{ translateY: 3 }],
    borderColor: colors.arcadeGold,
  },
  trayRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    marginBottom: 2,
  },
  rail: {
    width: TICK_WIDTH,
    height: TRAY_HEIGHT,
  },
  tick: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.simpleDim,
  },
  tray: {
    height: TRAY_HEIGHT,
    borderWidth: 3,
    borderTopWidth: 0,
    borderColor: colors.arcadeInk,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: colors.arcadeHighlight,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  trayFill: {
    alignSelf: 'stretch',
    backgroundColor: colors.arcadeCream,
    borderTopWidth: 3,
    borderTopColor: colors.arcadeRedDeep,
  },
  caption: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 16,
    letterSpacing: 1.5,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  count: {
    fontFamily: fonts.display,
    fontSize: 46,
    lineHeight: 42,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  countCompact: {
    fontSize: 42,
    lineHeight: 40,
  },
  decks: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    letterSpacing: 1,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  sum: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 19,
    lineHeight: 22,
    letterSpacing: 1,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  sumBest: {
    color: colors.arcadeMint,
  },
  sumWrong: {
    color: colors.arcadeLoss,
  },
});
