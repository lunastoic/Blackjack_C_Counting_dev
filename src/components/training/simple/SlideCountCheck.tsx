import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  COUNT_CHECK_BOUND,
  COUNT_CHECK_PAIRS,
  countCheckShare,
  countCheckValueAt,
  makeCountCheck,
} from '../../../engine/dojo';
import { playSound } from '../../../services/audio';
import { haptics } from '../../../services/haptics';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CardFace } from '../CardFace';
import { SimpleButton, SimpleNote, SimplePrompt } from './SimpleLevelParts';

/**
 * Slide the Count — the check that closes a game level. Cards come two at a
 * time; the running count is a gold marker on a line. Drag it (or tap the
 * line) to where the count is now and let go. Five pairs, no clock, and a
 * miss just shows where the marker should have been.
 */

interface SlideCountCheckProps {
  readonly onDone: () => void;
}

const TICKS = Array.from({ length: COUNT_CHECK_BOUND * 2 + 1 }, (_, index) => index - COUNT_CHECK_BOUND);
const MARKER = 36;
/** How long a pair's result stays up before the next pair (ms). */
const RESULT_MS = 1100;

export function SlideCountCheck({ onDone }: SlideCountCheckProps) {
  const steps = useMemo(() => makeCountCheck(), []);
  const [index, setIndex] = useState(0);
  const [right, setRight] = useState(0);
  /** The count the marker was dropped on, while its result shows. */
  const [picked, setPicked] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const x = useSharedValue(0);

  const done = index >= steps.length;
  const step = steps[Math.min(index, steps.length - 1)];
  const answered = picked !== null;
  const correct = answered && picked === step.count;

  function onTrackLayout(event: LayoutChangeEvent) {
    const width = event.nativeEvent.layout.width;
    setTrackWidth(width);
    // The marker rests on the last count it was right about.
    x.value = countCheckShare(index === 0 ? 0 : steps[index - 1].count) * width;
  }

  function commit(position: number) {
    if (answered || done || trackWidth <= 0) {
      return;
    }
    const value = countCheckValueAt(position / trackWidth);
    const isRight = value === step.count;
    setPicked(value);
    if (isRight) {
      setRight((count) => count + 1);
      playSound('answerRight');
      void haptics.lightTap();
    } else {
      playSound('answerWrong');
      void haptics.warning();
    }
    // Right or wrong, the marker ends on the true count: the next pair adds to it.
    x.value = withTiming(countCheckShare(step.count) * trackWidth, { duration: 220 });
    setTimeout(() => {
      setPicked(null);
      setIndex((current) => current + 1);
    }, RESULT_MS);
  }

  const pan = Gesture.Pan()
    .minDistance(0)
    .enabled(!answered && !done)
    .onBegin((event) => {
      x.value = Math.min(trackWidth, Math.max(0, event.x));
    })
    .onUpdate((event) => {
      x.value = Math.min(trackWidth, Math.max(0, event.x));
    })
    .onEnd(() => {
      runOnJS(commit)(x.value);
    });

  const markerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value - MARKER / 2 }] }));

  if (done) {
    return (
      <View style={styles.root}>
        <View style={styles.stage}>
          <Text style={styles.kicker}>COUNT CHECK</Text>
          <Text style={styles.score}>
            {right}
            <Text style={styles.scoreDim}>/{COUNT_CHECK_PAIRS}</Text>
          </Text>
          <SimpleNote>
            {right === COUNT_CHECK_PAIRS ? 'YOU HELD THE COUNT.' : 'KEEP COUNTING IN PAIRS.'}
          </SimpleNote>
        </View>
        <SimpleButton label="Continue" variant="gold" large onPress={onDone} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.stage}>
        <Text style={styles.kicker}>
          COUNT CHECK · PAIR {index + 1} OF {COUNT_CHECK_PAIRS}
        </Text>
        <View style={styles.cards}>
          {step.cards.map((card) => (
            <CardFace key={card.id} card={card} width={92} />
          ))}
        </View>
        {answered ? (
          <SimpleNote tone={correct ? 'right' : 'wrong'}>
            {correct ? `YES, ${formatCount(step.count)}` : `IT IS ${formatCount(step.count)}`}
          </SimpleNote>
        ) : (
          <SimpleNote> </SimpleNote>
        )}
      </View>

      <SimplePrompt>WHERE IS THE COUNT NOW?</SimplePrompt>
      <GestureDetector gesture={pan}>
        <View
          style={styles.lineArea}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Running count line"
          accessibilityHint="Drag the marker to the running count and let go"
        >
          <View style={styles.track} onLayout={onTrackLayout}>
            <View style={styles.rail} />
            {TICKS.map((tick) => (
              <View
                key={tick}
                style={[styles.tick, { left: `${countCheckShare(tick) * 100}%` }]}
                pointerEvents="none"
              >
                <View style={[styles.tickMark, tick === 0 && styles.tickZero]} />
                <Text style={styles.tickLabel}>{tick === 0 ? '0' : formatCount(tick)}</Text>
              </View>
            ))}
            <Animated.View style={[styles.marker, markerStyle]} pointerEvents="none" />
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 8,
    gap: 14,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  kicker: {
    fontFamily: fonts.display,
    fontSize: 18,
    letterSpacing: 3,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  cards: {
    flexDirection: 'row',
    gap: 14,
  },
  score: {
    fontFamily: fonts.display,
    fontSize: 96,
    lineHeight: 100,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  scoreDim: {
    fontSize: 48,
    color: colors.simpleDim,
  },
  lineArea: {
    height: 104,
    justifyContent: 'center',
    paddingHorizontal: MARKER / 2,
  },
  track: {
    height: 72,
  },
  rail: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 15,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.simpleSlot,
    borderWidth: 1,
    borderColor: colors.arcadeInk,
  },
  tick: {
    position: 'absolute',
    top: 8,
    width: 30,
    marginLeft: -15,
    alignItems: 'center',
    gap: 8,
  },
  tickMark: {
    width: 3,
    height: 20,
    borderRadius: 1.5,
    backgroundColor: colors.arcadeCream,
  },
  tickZero: {
    backgroundColor: colors.arcadeGold,
    height: 24,
    marginTop: -2,
    marginBottom: -2,
  },
  tickLabel: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  marker: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: MARKER,
    height: MARKER,
    borderRadius: MARKER / 2,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGold,
  },
});
