import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { isMeteredLevel, nextStarTarget, STAR_COUNT, trainingLevelSpec } from '../../../engine/dojo';
import { TrainingStatus, useTrainingStore } from '../../../stores/trainingStore';
import { colors, fonts } from '../../../theme';
import { CardFace } from '../CardFace';
import { TrainingMeter } from '../TrainingMeter';
import { SimpleNote } from './SimpleLevelParts';
import { ShellGame, SimpleLevelShell } from './SimpleLevelShell';
import { SlotReel } from './SlotReel';

interface SimpleStreakScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** The three answers of Card Values, left to right. */
const CARD_VALUES = [-1, 0, 1] as const;
/** Card Groups: the reel's range (four cards net at most ±4). */
const GROUP_MIN = -4;
const GROUP_MAX = 4;
/** How long a right tap stays green on its button (the next card is already up). */
const RIGHT_FLASH_MS = 220;
const SINGLE_CARD_WIDTH = 150;
/** Card width for a group of 2, 3, 4. */
const GROUP_CARD_WIDTHS: Readonly<Record<number, number>> = { 2: 84, 3: 74, 4: 64 };
const GROUP_GAP = 8;
/** The shell's stage padding, both sides. */
const STAGE_INSET = 32;

/** A count with a real minus sign: −1, 0, +1. */
function formatValue(value: number): string {
  if (value > 0) {
    return `+${value}`;
  }
  return value < 0 ? `−${-value}` : '0';
}

function noop(): void {}

/** The old store's states, as the shell reads them: every per-answer state is just play. */
function shellStatus(status: TrainingStatus): ShellGame['status'] {
  switch (status) {
    case 'idle':
      return 'idle';
    case 'cleared':
      return 'cleared';
    case 'levelComplete':
      return 'levelComplete';
    case 'failed':
      return 'failed';
    default:
      // asking, the miss's correction beat (feedback), running.
      return 'playing';
  }
}

/**
 * Map 1's two streak levels in the simple layout: Card Values (one card, tap
 * −1 / 0 / +1) and Card Groups (a group of cards, set the net value on the
 * reel). The training store runs the level exactly as before; this only draws
 * it. Any other mode draws nothing.
 */
export function SimpleStreakScreen({ mapId, level }: SimpleStreakScreenProps) {
  const store = useTrainingStore();
  const { width } = useWindowDimensions();
  const levelSpec = trainingLevelSpec(mapId, level);

  useEffect(() => {
    useTrainingStore.getState().load(mapId, level);
    return () => {
      useTrainingStore.getState().reset();
    };
  }, [mapId, level]);

  // Until the store points at this level, the screen reads as idle.
  const synced = store.mapId === mapId && store.level === level && !store.practice;
  const status: TrainingStatus = synced ? store.status : 'idle';
  const { item, itemSerial, question, streak, misses, stars, targets, timedOut } = store;

  // The one-time count tip has no panel here: wave it through.
  const countTipPending = synced && store.countTipPending;
  useEffect(() => {
    if (countTipPending) {
      useTrainingStore.getState().acknowledgeCountTip();
    }
  }, [countTipPending]);

  // Card Groups: the reel starts at 0 for every group.
  const [reelValue, setReelValue] = useState(0);
  const [seenSerial, setSeenSerial] = useState(itemSerial);
  if (seenSerial !== itemSerial) {
    setSeenSerial(itemSerial);
    setReelValue(0);
  }

  // Card Values: a right tap deals the next card at once, so its green is held here.
  const [rightFlash, setRightFlash] = useState<number | null>(null);
  useEffect(() => {
    if (rightFlash === null) {
      return;
    }
    const timer = setTimeout(() => setRightFlash(null), RIGHT_FLASH_MS);
    return () => clearTimeout(timer);
  }, [rightFlash, itemSerial]);

  // A new card or group fades in.
  const dealt = useSharedValue(1);
  useEffect(() => {
    dealt.set(0.25);
    dealt.set(withTiming(1, { duration: 160 }));
  }, [itemSerial, dealt]);
  const dealtStyle = useAnimatedStyle(() => ({ opacity: dealt.value }));

  const target = nextStarTarget(targets, stars);
  const game = useMemo<ShellGame>(
    () => ({
      spec: { ...levelSpec, unit: 'RIGHT', strikes: 'strikes' in levelSpec ? levelSpec.strikes : 0 },
      status: shellStatus(status),
      progress: synced ? streak : 0,
      target,
      misses: synced ? misses : 0,
      // A run that dies on the meter is heard like a last strike.
      missSerial: synced ? misses + (timedOut ? 1 : 0) : 0,
      rightSerial: synced ? store.rightAnswers : 0,
      stars: synced ? stars : 0,
      starBank: synced ? store.starBank : null,
      outcome: synced ? store.outcome : null,
      clock: null,
      stagesDone: synced ? stars : 0,
      begin: store.begin,
      keepGoing: store.keepGoing,
      stopRun: store.stopRun,
      finishCountCheck: noop,
      reset: store.reset,
    }),
    [
      levelSpec,
      status,
      synced,
      streak,
      target,
      misses,
      timedOut,
      stars,
      store.rightAnswers,
      store.starBank,
      store.outcome,
      store.begin,
      store.keepGoing,
      store.stopRun,
      store.reset,
    ],
  );

  if (levelSpec.mode !== 'cardValue' && levelSpec.mode !== 'cardGroup') {
    return null;
  }

  const groups = levelSpec.mode === 'cardGroup';
  const cards = synced && item?.kind === 'cards' ? item.cards : [];
  const asking = status === 'asking';
  /** The answer on show was wrong: the correction beat, or the run's last miss. */
  const missed = question?.wasCorrect === false && (status === 'feedback' || status === 'failed');

  const count = Math.max(1, cards.length);
  const cardWidth = groups
    ? Math.min(
        GROUP_CARD_WIDTHS[count] ?? 64,
        Math.floor((width - STAGE_INSET - GROUP_GAP * (count - 1)) / count),
      )
    : Math.min(SINGLE_CARD_WIDTH, Math.floor((width - STAGE_INSET) * 0.5));

  // "3 CARDS", or the step up called out on the first group of a new stage.
  let caption: string | null = null;
  if (groups && cards.length > 0) {
    const stageLength = levelSpec.stageLength;
    const stepUp = stageLength !== undefined && streak > 0 && streak % stageLength === 0;
    caption = stepUp ? `NICE! NOW ${cards.length} CARDS` : `${cards.length} CARDS`;
  }

  function tapValue(value: number) {
    if (useTrainingStore.getState().answer(value)) {
      setRightFlash(value);
    }
  }

  function keyMark(value: number): KeyMark {
    if (missed && question) {
      if (question.selected === value) {
        return 'wrong';
      }
      return question.correct === value ? 'answer' : 'open';
    }
    return rightFlash === value ? 'right' : 'open';
  }

  const controls = groups ? (
    <SlotReel
      value={reelValue}
      onChange={setReelValue}
      onLockIn={() => {
        useTrainingStore.getState().answer(reelValue);
      }}
      min={GROUP_MIN}
      max={GROUP_MAX}
      format={formatValue}
      disabled={!asking}
      accessibilityLabel="Net value of the group"
    />
  ) : (
    <View style={styles.keys}>
      {CARD_VALUES.map((value) => (
        <ValueKey
          key={value}
          value={value}
          mark={keyMark(value)}
          disabled={!asking}
          onPress={() => tapValue(value)}
        />
      ))}
    </View>
  );

  let stretchLine = `${targets[STAR_COUNT - 1]} right for the third star.`;
  if (groups) {
    const sizes = levelSpec.groupSizes;
    stretchLine = `Groups of ${sizes[sizes.length - 1]} for the third star.`;
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      prompt={groups ? 'Net value of the group?' : 'Card value?'}
      controls={controls}
      stretchLine={stretchLine}
      failTitle={timedOut ? 'Out of time' : undefined}
      failLine={timedOut ? 'The meter ran dry. Every right answer tops it up.' : 'A wrong answer costs a strike.'}
      completeTitle={stars >= STAR_COUNT ? undefined : `${streak} right answers.`}
    >
      <View style={styles.stage}>
        {isMeteredLevel(levelSpec) ? <TrainingMeter meter={store.meter} drainMs={store.meterDrainMs} /> : null}
        <View style={styles.felt}>
          <Animated.View
            style={[styles.cards, dealtStyle]}
            accessible
            accessibilityRole="image"
            accessibilityLabel={cards.map((card) => `${card.rank} of ${card.suit}`).join(', ')}
          >
            {cards.map((card) => (
              <CardFace key={card.id} card={card} width={cardWidth} />
            ))}
          </Animated.View>
          {groups ? <Text style={styles.caption}>{caption ?? ' '}</Text> : null}
          <SimpleNote tone={missed ? 'wrong' : undefined}>
            {missed && question ? `IT WAS ${formatValue(question.correct)}` : ' '}
          </SimpleNote>
        </View>
      </View>
    </SimpleLevelShell>
  );
}

/** How an answer key reads: untouched, tapped right, tapped wrong, or the answer after a miss. */
type KeyMark = 'open' | 'right' | 'wrong' | 'answer';

interface ValueKeyProps {
  readonly value: number;
  readonly mark: KeyMark;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

const VALUE_NAMES: Readonly<Record<number, string>> = { [-1]: 'Minus one', 0: 'Zero', 1: 'Plus one' };

function ValueKey({ value, mark, disabled, onPress }: ValueKeyProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={VALUE_NAMES[value] ?? String(value)}
      accessibilityState={{ disabled, selected: mark === 'right' || mark === 'wrong' }}
      style={({ pressed }) => [
        styles.key,
        mark === 'right' && styles.keyRight,
        mark === 'wrong' && styles.keyWrong,
        mark === 'answer' && styles.keyAnswer,
        pressed && styles.keyPressed,
        disabled && mark === 'open' && styles.keyDim,
      ]}
    >
      <Text style={styles.keyText}>{formatValue(value)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    alignSelf: 'stretch',
  },
  felt: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  cards: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: GROUP_GAP,
  },
  caption: {
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 18,
    letterSpacing: 2,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
  },
  keys: {
    flexDirection: 'row',
    gap: 10,
  },
  key: {
    flex: 1,
    minWidth: 96,
    minHeight: 76,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 8,
    borderBottomColor: colors.arcadeNeutralDeep,
    backgroundColor: colors.arcadeNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyRight: {
    backgroundColor: colors.arcadeGreen,
    borderBottomColor: colors.arcadeGreenDeep,
  },
  keyWrong: {
    backgroundColor: colors.arcadeRed,
    borderBottomColor: colors.arcadeRedDeep,
  },
  keyAnswer: {
    borderColor: colors.arcadeMint,
    borderBottomColor: colors.arcadeMint,
  },
  keyPressed: {
    transform: [{ translateY: 3 }],
  },
  keyDim: {
    opacity: 0.45,
  },
  keyText: {
    fontFamily: fonts.display,
    fontSize: 40,
    lineHeight: 42,
    letterSpacing: 1,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
});
