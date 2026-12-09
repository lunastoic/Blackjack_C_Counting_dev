import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { PlayerAction } from '../../../engine/blackjack/rules';
import { cardLabel } from '../../../engine/cards/card';
import { chartHandLabel } from '../../../engine/dojo';
import { SORT_BIN_LABELS, SORT_BINS } from '../../../engine/dojo/sortHands';
import { QueuedSortHand, SortTally, useSortHandsStore } from '../../../stores/sortHandsStore';
import { colors, fonts } from '../../../theme';
import { CardFace } from '../CardFace';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface SortHandsScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const CARD_WIDTH = 52;
const CARD_HEIGHT = 73;
const TILE_WIDTH = 216;
const TILE_HEIGHT = 99;
/** Hands on the lane at once: the live one and the two waiting. */
const LANE_SLOTS = 3;
const LANE_HEIGHT = 305;
/** Where a tile's middle sits, by slot: front, next, last, and off the top (a hand about to slide in). */
const SLOT_CENTER = [251, 135, 40, -36];
const SLOT_SCALE = [1.08, 0.9, 0.8, 0.7];
const SLOT_OPACITY = [1, 0.6, 0.35, 0];
const SLOT_INPUT = [0, 1, 2, 3];
const SLIDE_MS = 240;
const BIN_HEIGHT = 104;
const BIN_GAP = 8;
/** Tally bars a bin has room for. */
const TALLY_MAX = 6;
/** A hand let go a little above the bins still lands in one. */
const DROP_SLOP = 28;

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const NO_FRAME: Frame = { x: 0, y: 0, w: 0, h: 0 };

/** The bin under a point on screen (-1 for none). The four bins share the row evenly. */
function binAt(frame: Frame, x: number, y: number): number {
  'worklet';
  if (frame.w <= 0 || x < frame.x || x > frame.x + frame.w) {
    return -1;
  }
  if (y < frame.y - DROP_SLOP || y > frame.y + frame.h + DROP_SLOP) {
    return -1;
  }
  return Math.min(SORT_BINS.length - 1, Math.floor((x - frame.x) / (frame.w / SORT_BINS.length)));
}

/**
 * Sort the Hands: hands slide down one at a time; drag the front one into
 * HIT, STAND, DOUBLE or SPLIT (or tap the bin). The right bin lights gold
 * after every answer.
 *
 * The lane is drawn with the bins (in the shell's controls) so a dragged hand
 * passes over them, not under.
 */
export function SortHandsScreen({ mapId, level }: SortHandsScreenProps) {
  const game = useSortHandsStore();
  const { status, queue, tally, result, judging } = game;
  const binsRef = useRef<View>(null);
  /** The bin row on screen, for landing a dragged hand. */
  const binsFrame = useSharedValue<Frame>(NO_FRAME);
  /** The bin a dragged hand is over (-1 for none). */
  const hover = useSharedValue(-1);
  /** The bin row inside the lane's own column, for flying a sorted hand into its bin. */
  const [binsLayout, setBinsLayout] = useState({ y: LANE_HEIGHT + 90, width: 0, height: BIN_HEIGHT });

  useEffect(() => {
    useSortHandsStore.getState().load(mapId, level);
    return () => {
      useSortHandsStore.getState().reset();
    };
  }, [mapId, level]);

  function measure() {
    binsRef.current?.measureInWindow((x, y, w, h) => {
      binsFrame.value = { x, y, w, h };
    });
  }

  function onBinsLayout(event: LayoutChangeEvent) {
    const { y, width, height } = event.nativeEvent.layout;
    setBinsLayout({ y, width, height });
    measure();
  }

  function sort(bin: PlayerAction) {
    useSortHandsStore.getState().sort(bin);
  }

  function onDropBin(index: number) {
    const bin = SORT_BINS[index];
    if (bin) {
      sort(bin);
    }
  }

  const playing = status === 'playing';
  const live = playing && !judging;
  const lane = queue.slice(0, LANE_SLOTS);
  const flyDy = binsLayout.y + binsLayout.height / 2 - SLOT_CENTER[0];

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      showClock
      stageDoneLine="WAVE DONE. THE NEXT ONE IS FASTER."
      stretchLine="One more wave, the fastest, for the third star."
      failLine="A hand in the wrong bin costs a strike."
      controls={
        <View style={styles.wrap}>
          <View style={styles.lane}>
            {lane.map((hand, slot) => {
              const judged = result && judging && result.handId === hand.id ? result : null;
              const binIndex = judged ? SORT_BINS.indexOf(judged.correct) : 0;
              return (
                <HandTile
                  key={hand.id}
                  hand={hand}
                  slot={slot}
                  live={live && slot === 0}
                  outcome={judged ? (judged.right ? 'right' : 'miss') : null}
                  flyDx={(binsLayout.width * (binIndex - (SORT_BINS.length - 1) / 2)) / SORT_BINS.length}
                  flyDy={flyDy}
                  binsFrame={binsFrame}
                  hover={hover}
                  onPickUp={measure}
                  onDropBin={onDropBin}
                />
              );
            })}
          </View>
          <View style={[styles.arrow, !live && styles.hidden]}>
            <Ionicons name="arrow-down" size={30} color={colors.arcadeGold} />
          </View>
          <Text
            style={[
              styles.line,
              judging && result ? (result.right ? styles.lineRight : styles.lineWrong) : null,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            accessibilityLiveRegion="polite"
          >
            {judging && result ? result.line : 'DRAG THE HAND, OR TAP A BIN'}
          </Text>
          <View ref={binsRef} onLayout={onBinsLayout} style={styles.bins}>
            {SORT_BINS.map((bin, index) => (
              <Bin
                key={bin}
                bin={bin}
                index={index}
                count={tally[bin]}
                lit={judging && result?.correct === bin}
                wrong={judging && result !== null && !result.right && result.picked === bin}
                disabled={!live}
                hover={hover}
                onPress={() => sort(bin)}
              />
            ))}
          </View>
        </View>
      }
    >
      {playing ? null : <WaveSummary tally={tally} line={status === 'failed' && result ? result.line : null} />}
    </SimpleLevelShell>
  );
}

interface HandTileProps {
  readonly hand: QueuedSortHand;
  /** 0 is the front (live) hand. */
  readonly slot: number;
  readonly live: boolean;
  /** How this hand was just judged: it flies into its bin, or shakes and fades. */
  readonly outcome: 'right' | 'miss' | null;
  readonly flyDx: number;
  readonly flyDy: number;
  readonly binsFrame: SharedValue<Frame>;
  readonly hover: SharedValue<number>;
  readonly onPickUp: () => void;
  readonly onDropBin: (index: number) => void;
}

function HandTile({ hand, slot, live, outcome, flyDx, flyDy, binsFrame, hover, onPickUp, onDropBin }: HandTileProps) {
  // A new hand starts one slot up and slides down into its own.
  const pos = useSharedValue(slot + 1);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const shake = useSharedValue(0);
  const lifted = useSharedValue(0);
  /** Let go over a bin: stay put until the answer is judged. */
  const dropped = useSharedValue(false);
  const gone = useSharedValue(0);

  useEffect(() => {
    pos.set(withTiming(slot, { duration: SLIDE_MS }));
  }, [slot, pos]);

  useEffect(() => {
    if (outcome === 'right') {
      dx.set(withTiming(flyDx, { duration: 300 }));
      dy.set(withTiming(flyDy, { duration: 300 }));
      gone.set(withDelay(120, withTiming(1, { duration: 220 })));
    } else if (outcome === 'miss') {
      dropped.set(false);
      dx.set(withSpring(0, { damping: 18, stiffness: 220 }));
      dy.set(withSpring(0, { damping: 18, stiffness: 220 }));
      shake.set(
        withSequence(
          withTiming(-8, { duration: 50 }),
          withTiming(8, { duration: 70 }),
          withTiming(-6, { duration: 60 }),
          withTiming(0, { duration: 50 }),
        ),
      );
      gone.set(withDelay(500, withTiming(1, { duration: 300 })));
    }
    // Only a new verdict moves the hand; the bin it flies to is fixed by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome]);

  const pan = Gesture.Pan()
    .enabled(live)
    .minDistance(4)
    .onStart(() => {
      lifted.set(withTiming(1, { duration: 100 }));
      runOnJS(onPickUp)();
    })
    .onUpdate((event) => {
      dx.set(event.translationX);
      dy.set(event.translationY);
      hover.set(binAt(binsFrame.value, event.absoluteX, event.absoluteY));
    })
    .onEnd((event) => {
      const index = binAt(binsFrame.value, event.absoluteX, event.absoluteY);
      if (index >= 0) {
        dropped.set(true);
        runOnJS(onDropBin)(index);
      }
    })
    .onFinalize(() => {
      hover.set(-1);
      lifted.set(withTiming(0, { duration: 120 }));
      if (!dropped.value) {
        // Outside every bin: back to the lane.
        dx.set(withSpring(0, { damping: 18, stiffness: 220 }));
        dy.set(withSpring(0, { damping: 18, stiffness: 220 }));
      }
    });

  const style = useAnimatedStyle(() => {
    const center = interpolate(pos.value, SLOT_INPUT, SLOT_CENTER, Extrapolation.CLAMP);
    const scale = interpolate(pos.value, SLOT_INPUT, SLOT_SCALE, Extrapolation.CLAMP);
    const opacity = interpolate(pos.value, SLOT_INPUT, SLOT_OPACITY, Extrapolation.CLAMP);
    const tilt = interpolate(pos.value, [0, 1], [-5, 0], Extrapolation.CLAMP);
    return {
      opacity: opacity * (1 - gone.value),
      transform: [
        { translateX: dx.value + shake.value },
        { translateY: center - TILE_HEIGHT / 2 + dy.value },
        { rotate: `${tilt * (1 - lifted.value)}deg` },
        { scale: scale * (1 - lifted.value * 0.22) * (1 - gone.value * 0.6) },
      ],
    };
  });

  const front = slot === 0;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.tile, front && styles.tileFront, { zIndex: LANE_SLOTS - slot }, style]}
        accessible
        accessibilityRole={front ? 'adjustable' : 'image'}
        accessibilityLabel={`${front ? 'Your hand' : 'Waiting hand'}: ${cardLabel(hand.cards[0])} and ${cardLabel(
          hand.cards[1],
        )}, ${chartHandLabel(hand.hand)}, against the dealer's ${cardLabel(hand.upCard)}`}
        accessibilityHint={front ? 'Drag it into a bin, or tap a bin' : undefined}
      >
        <View style={styles.pair}>
          <CardFace card={hand.cards[0]} width={CARD_WIDTH} />
          <CardFace card={hand.cards[1]} width={CARD_WIDTH} style={styles.second} />
        </View>
        <Text style={styles.versus}>VS</Text>
        <CardFace card={hand.upCard} width={CARD_WIDTH} />
      </Animated.View>
    </GestureDetector>
  );
}

interface BinProps {
  readonly bin: PlayerAction;
  readonly index: number;
  /** Hands sorted into it this wave. */
  readonly count: number;
  /** The right bin, lit gold after an answer. */
  readonly lit: boolean;
  /** The bin a hand was wrongly put in. */
  readonly wrong: boolean;
  readonly disabled: boolean;
  readonly hover: SharedValue<number>;
  readonly onPress: () => void;
}

function Bin({ bin, index, count, lit, wrong, disabled, hover, onPress }: BinProps) {
  const ring = useAnimatedStyle(() => ({ opacity: hover.value === index ? 1 : 0 }));
  const bars = Math.min(count, TALLY_MAX);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${SORT_BIN_LABELS[bin]} bin, ${count} sorted`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.bin,
        lit && styles.binLit,
        wrong && styles.binWrong,
        pressed && styles.binPressed,
      ]}
    >
      <Animated.View style={[styles.binRing, ring]} pointerEvents="none" />
      <View style={styles.tally}>
        {Array.from({ length: bars }, (_, bar) => (
          <View key={bar} style={styles.bar} />
        ))}
      </View>
      <Text
        style={[styles.binLabel, lit && styles.binLabelLit]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {SORT_BIN_LABELS[bin]}
      </Text>
    </Pressable>
  );
}

/** Between waves and after a run: what went into each bin. */
function WaveSummary({ tally, line }: { tally: SortTally; line: string | null }) {
  return (
    <View style={styles.summary}>
      {line ? <SimpleNote tone="wrong">{line}</SimpleNote> : null}
      <View style={styles.summaryRow}>
        {SORT_BINS.map((bin) => (
          <View key={bin} style={styles.summaryBin}>
            <Text style={styles.summaryCount}>{tally[bin]}</Text>
            <Text style={styles.summaryLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {SORT_BIN_LABELS[bin]}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    gap: 8,
  },
  lane: {
    height: LANE_HEIGHT,
    alignItems: 'center',
    zIndex: 5,
  },
  tile: {
    position: 'absolute',
    top: 0,
    width: TILE_WIDTH,
    height: TILE_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingTop: 8,
    paddingBottom: 8,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeCream,
  },
  tileFront: {
    paddingBottom: 12,
    borderBottomWidth: 3,
    borderColor: colors.arcadeGold,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  pair: {
    flexDirection: 'row',
    height: CARD_HEIGHT,
  },
  second: {
    marginLeft: -14,
  },
  versus: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    letterSpacing: 2,
    color: colors.arcadeInkOnLight,
    includeFontPadding: false,
  },
  arrow: {
    alignItems: 'center',
    height: 30,
  },
  hidden: {
    opacity: 0,
  },
  line: {
    height: 28,
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: 2,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  lineRight: {
    color: colors.arcadeMint,
  },
  lineWrong: {
    color: colors.meterLow,
  },
  bins: {
    flexDirection: 'row',
    gap: BIN_GAP,
    marginBottom: 6,
  },
  bin: {
    flex: 1,
    minWidth: 0,
    height: BIN_HEIGHT,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
    paddingBottom: 4,
    paddingHorizontal: 2,
  },
  binLit: {
    borderColor: colors.arcadeGold,
    borderBottomColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGoldEdge,
  },
  binWrong: {
    borderColor: colors.arcadeRed,
    borderBottomColor: colors.arcadeRedDeep,
  },
  binPressed: {
    backgroundColor: colors.arcadeGoldTint,
  },
  binRing: {
    position: 'absolute',
    top: -3,
    left: -3,
    right: -3,
    bottom: -7,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGoldTint,
  },
  tally: {
    flex: 1,
    flexDirection: 'column-reverse',
    justifyContent: 'flex-start',
    gap: 3,
    paddingBottom: 4,
  },
  bar: {
    width: 22,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.arcadeCream,
    opacity: 0.8,
  },
  binLabel: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 24,
    letterSpacing: 1,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
  binLabelLit: {
    color: colors.arcadeGold,
  },
  summary: {
    alignSelf: 'stretch',
    gap: 14,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: BIN_GAP,
  },
  summaryBin: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    alignItems: 'center',
  },
  summaryCount: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 36,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  summaryLabel: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    letterSpacing: 1,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
