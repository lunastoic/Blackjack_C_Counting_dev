import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { cardLabel } from '../../../engine/cards/card';
import { SPEED_DECK_REEL, speedDeckSeconds } from '../../../engine/dojo/speedDeck';
import { useCardBack } from '../../../hooks/useCardBack';
import { haptics } from '../../../services/haptics';
import { SpeedDeckResult, useSpeedDeckStore } from '../../../stores/speedDeckStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';
import { SlotReel } from '../simple/SlotReel';

interface SpeedDeckScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** The card being flipped. */
const CARD_WIDTH = 150;
/** The cards held back, face down. */
const HELD_WIDTH = 58;

function formatAnswer(value: number): string {
  return value === 0 ? '0' : formatCount(value);
}

function resultLine(result: SpeedDeckResult): string {
  if (!result.right) {
    return `WRONG · THE COUNT WAS ${formatAnswer(result.correct)} · NO SCORE`;
  }
  const time = `${speedDeckSeconds(result.elapsedMs)} S`;
  if (result.stars === 0) {
    return `RIGHT · ${time} · TOO SLOW · NO SCORE`;
  }
  return `RIGHT · ${time} · ${result.stars} STAR${result.stars === 1 ? '' : 'S'}`;
}

function CardBack({ source, width }: { source: number; width: number }) {
  const radius = cardCornerRadius(width);
  return (
    <View style={[styles.back, { width, height: Math.round(width / CARD_ASPECT), borderRadius: radius }]}>
      <Image
        source={source}
        style={[styles.backImage, { borderRadius: radius }]}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

/**
 * Speed Deck: tap to flip a deck one card at a time, keep the count, then set
 * it on the reel. The stopwatch runs from the first flip to LOCK IN.
 */
export function SpeedDeckScreen({ mapId, level }: SpeedDeckScreenProps) {
  const game = useSpeedDeckStore();
  const { spec, phase, deck, flipped, round, lastResult, elapsedMs, stars, bestMs } = game;
  const cardBack = useCardBack();
  const [value, setValue] = useState(0);

  useEffect(() => {
    useSpeedDeckStore.getState().load(mapId, level);
    return () => {
      useSpeedDeckStore.getState().reset();
    };
  }, [mapId, level]);

  // Every fresh deck starts the reel back at 0.
  const [seenPhase, setSeenPhase] = useState(phase);
  if (seenPhase !== phase) {
    setSeenPhase(phase);
    if (phase === 'flipping') {
      setValue(0);
    }
  }

  const total = deck?.flipped.length ?? 0;
  const heldCount = deck?.held.length ?? spec?.heldBack ?? 0;
  const rounds = spec?.rounds ?? 0;
  const [oneStar, twoStars, threeStars] = spec?.starSeconds ?? [40, 30, 25];
  const current = deck && flipped > 0 ? deck.flipped[flipped - 1] : null;
  const lastRound = round + 1 >= rounds;

  function flip() {
    void haptics.selection();
    game.flip();
  }

  let failTitle = 'No score';
  let failLine = 'No deck was counted right. The count has to be right to score.';
  if (stars > 0 && bestMs !== null) {
    failTitle = 'Not cleared yet';
    failLine = `Best ${speedDeckSeconds(bestMs)} s · under ${twoStars} clears it`;
  } else if (bestMs !== null) {
    failLine = `Best ${speedDeckSeconds(bestMs)} s · ${oneStar} or less scores`;
  }

  let stage: React.ReactNode;
  if (phase === 'flipping') {
    stage = (
      <Pressable
        style={styles.flipArea}
        onPressIn={flip}
        accessibilityRole="button"
        accessibilityLabel="Flip next card"
        accessibilityHint={
          current ? `Showing ${cardLabel(current)}, card ${flipped} of ${total}` : 'The clock starts on the first card'
        }
      >
        {current ? (
          <CardFace card={current} width={CARD_WIDTH} />
        ) : (
          <CardBack source={cardBack} width={CARD_WIDTH} />
        )}
        <Text style={styles.caption}>
          {current ? `CARD ${flipped} OF ${total}` : `DECK ${round + 1} OF ${rounds} · ${total} CARDS`}
        </Text>
        <Text style={styles.hint}>{current ? 'TAP TO FLIP' : 'TAP TO FLIP · THE CLOCK STARTS'}</Text>
        {current ? null : (
          <Text style={styles.targets}>
            ★ {oneStar} S · ★★ UNDER {twoStars} · ★★★ UNDER {threeStars}
          </Text>
        )}
      </Pressable>
    );
  } else {
    stage = (
      <View style={styles.heldArea}>
        <View
          style={styles.heldRow}
          accessibilityRole="image"
          accessibilityLabel={`${heldCount} cards held back, face down`}
        >
          {Array.from({ length: heldCount }, (_, index) => (
            <CardBack key={index} source={cardBack} width={HELD_WIDTH} />
          ))}
        </View>
        <Text style={styles.caption}>{heldCount} HELD BACK</Text>
        {lastResult ? (
          <SimpleNote tone={lastResult.stars > 0 ? 'right' : 'wrong'}>{resultLine(lastResult)}</SimpleNote>
        ) : (
          <Text style={styles.hint}>THE CLOCK IS STILL RUNNING</Text>
        )}
      </View>
    );
  }

  let controls: React.ReactNode;
  if (phase === 'asking') {
    controls = (
      <SlotReel
        value={value}
        onChange={setValue}
        onLockIn={() => game.answer(value)}
        min={SPEED_DECK_REEL.min}
        max={SPEED_DECK_REEL.max}
        format={formatAnswer}
        accessibilityLabel="Final count"
      />
    );
  } else if (phase === 'result') {
    controls = <SimpleButton label={lastRound ? 'Finish' : 'Next deck'} variant="gold" large onPress={game.next} />;
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      progressRight={{ label: 'TIME', value: speedDeckSeconds(elapsedMs) }}
      prompt={phase === 'asking' ? 'Final count?' : undefined}
      failTitle={failTitle}
      failLine={failLine}
      completeTitle={bestMs === null ? undefined : `Best deck: ${speedDeckSeconds(bestMs)} seconds.`}
      controls={controls}
    >
      {stage}
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  flipArea: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  heldArea: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  heldRow: {
    flexDirection: 'row',
    gap: 8,
  },
  back: {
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
  caption: {
    fontFamily: fonts.display,
    fontSize: 22,
    letterSpacing: 3,
    color: colors.arcadeCream,
    includeFontPadding: false,
    textAlign: 'center',
  },
  hint: {
    fontFamily: fonts.display,
    fontSize: 18,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
    textAlign: 'center',
  },
  targets: {
    fontFamily: fonts.display,
    fontSize: 16,
    letterSpacing: 2,
    color: colors.simpleDim,
    includeFontPadding: false,
    textAlign: 'center',
  },
});
