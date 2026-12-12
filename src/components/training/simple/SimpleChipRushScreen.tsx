import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { frontCard, useChipRushStore } from '../../../stores/chipRushStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { ChipRushLane, ChipRushTray } from '../ChipRushLane';
import { SimpleNote } from './SimpleLevelParts';
import { ShellGame, SimpleLevelShell } from './SimpleLevelShell';

interface SimpleChipRushScreenProps {
  readonly mapId: number;
  readonly level: number;
}

function noop() {}

function onBet(units: number) {
  useChipRushStore.getState().bet(units);
}

/**
 * Chip Rush in the simple layout: true-count cards slide along the lane
 * toward the red edge, and the player drags (or taps) the right bet stack
 * onto the circle for the front card before it escapes. A star per wave.
 * The chip rush store plays the level; this only draws it.
 */
export function SimpleChipRushScreen({ mapId, level }: SimpleChipRushScreenProps) {
  const state = useChipRushStore();
  const { spec, status, wave, resolved, cards, wavesDone, misses, lastMiss, combo, clearSerial } = state;
  const [laneWidth, setLaneWidth] = useState(0);

  useEffect(() => {
    useChipRushStore.getState().load(mapId, level);
    return () => {
      useChipRushStore.getState().reset();
    };
  }, [mapId, level]);

  function onLaneLayout(event: LayoutChangeEvent) {
    const width = Math.round(event.nativeEvent.layout.width);
    if (width !== laneWidth) {
      setLaneWidth(width);
    }
  }

  const waves = spec?.waves ?? 0;
  const cardsPerWave = spec?.cardsPerWave ?? 0;
  const waveNumber = Math.min(wave + 1, Math.max(1, waves));

  const game: ShellGame = {
    spec: spec ? { ...spec, unit: 'WAVE', strikes: spec.strikes } : null,
    status,
    progress: waveNumber,
    target: waves,
    misses,
    // Both are 0 before a run and go up by one per miss / right bet.
    missSerial: misses,
    rightSerial: clearSerial,
    stars: state.stars,
    starBank: state.starBank,
    outcome: state.outcome,
    clock: null,
    stagesDone: wavesDone,
    begin: state.begin,
    keepGoing: state.keepGoing,
    stopRun: state.stopRun,
    finishCountCheck: noop,
    reset: state.reset,
  };

  const front = frontCard(cards);

  // The last miss stays up until the next right bet (a strike zeroes the combo).
  const miss = lastMiss && combo === 0 ? lastMiss : null;
  let line = `CARD ${Math.min(resolved + 1, cardsPerWave)} OF ${cardsPerWave}`;
  if (miss) {
    const tc = formatCount(miss.trueCount);
    const units = `${miss.correct} UNIT${miss.correct === 1 ? '' : 'S'}`;
    line = miss.reason === 'escape' ? `TOO SLOW. ${tc} NEEDED ${units}.` : `NOT THAT. ${tc} IS ${units}.`;
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt="Drag the right bet onto the circle"
      stageDoneLine={`Wave ${wave + 1} done. The cards speed up.`}
      stretchLine="One more wave, the fastest yet. Strikes carry over."
      failLine="A wrong bet, or a card that reaches the edge, costs a strike."
      completeTitle={`${wavesDone} wave${wavesDone === 1 ? '' : 's'} cleared.`}
      controls={<ChipRushTray disabled={status !== 'playing'} onBet={onBet} />}
    >
      <View style={styles.wrap}>
        <View onLayout={onLaneLayout}>
          <ChipRushLane cards={cards} frontId={front?.id ?? null} laneWidth={laneWidth} />
        </View>
        <View
          style={styles.circle}
          accessibilityLabel={front ? `Bet circle. Bet for true count ${formatCount(front.trueCount)}` : 'Bet circle'}
        >
          <Text style={styles.circleKicker}>BET</Text>
          {front ? <Text style={styles.circleValue}>{formatCount(front.trueCount)}</Text> : null}
        </View>
        <SimpleNote tone={miss ? 'wrong' : undefined}>{line}</SimpleNote>
      </View>
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    gap: 14,
  },
  circle: {
    alignSelf: 'center',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderStyle: 'dashed',
    borderColor: colors.arcadeGold,
    backgroundColor: colors.simpleSlot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleKicker: {
    fontFamily: fonts.display,
    fontSize: 16,
    letterSpacing: 3,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  circleValue: {
    fontFamily: fonts.display,
    fontSize: 40,
    lineHeight: 42,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
});
