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
import { cardLabel } from '../../../engine/cards/card';
import {
  CHANGE_BIN_HINTS,
  CHANGE_BIN_LABELS,
  CHANGE_BINS,
  ChangeBin,
  changeCountLabel,
  changeDecksLabel,
  changeHandLabel,
  ChangeShoe,
} from '../../../engine/dojo/chartOrChange';
import { ChangeTally, QueuedChangeHand, useChartOrChangeStore } from '../../../stores/chartOrChangeStore';
import { colors, fonts } from '../../../theme';
import { CardFace } from '../CardFace';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface ChartOrChangeScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const CARD_WIDTH = 48;
const CARD_HEIGHT = 67;
const PLATE_HEIGHT = 22;
const TILE_WIDTH = 216;
/** With the discard tray beside the cards. */
const TILE_WIDTH_TRAY = 258;
const TILE_HEIGHT = 118;
const TRAY_WIDTH = 24;
const TRAY_HEIGHT = CARD_HEIGHT + 4 + PLATE_HEIGHT;
/** Hands on the lane at once: the live one and the one waiting. */
const LANE_SLOTS = 2;
const LANE_HEIGHT = 286;
/** Where a tile's middle sits, by slot: front, next, and off the top (a hand about to slide in). */
const SLOT_CENTER = [220, 84, -40];
const SLOT_SCALE = [1.06, 0.82, 0.7];
const SLOT_OPACITY = [1, 0.45, 0];
const SLOT_INPUT = [0, 1, 2];
const SLIDE_MS = 240;
const BIN_HEIGHT = 112;
const BIN_GAP = 10;
/** Tally bars a bin has room for. */
const TALLY_MAX = 8;
/** A hand let go a little above the bins still lands in one. */
const DROP_SLOP = 28;

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const NO_FRAME: Frame = { x: 0, y: 0, w: 0, h: 0 };

/** The bin under a point on screen (-1 for none). The two bins share the row evenly. */
function binAt(frame: Frame, x: number, y: number): number {
  'worklet';
  if (frame.w <= 0 || x < frame.x || x > frame.x + frame.w) {
    return -1;
  }
  if (y < frame.y - DROP_SLOP || y > frame.y + frame.h + DROP_SLOP) {
    return -1;
  }
  return Math.min(CHANGE_BINS.length - 1, Math.floor((x - frame.x) / (frame.w / CHANGE_BINS.length)));
}

/**
 * Chart or Change: hands slide down one at a time, each with a count; drag
 * the front one into CHART PLAY or CHANGE IT (or tap the bin). The right bin
 * lights gold after every answer.
 *
 * The lane is drawn with the bins (in the shell's controls) so a dragged hand
 * passes over them, not under.
 */
export function ChartOrChangeScreen({ mapId, level }: ChartOrChangeScreenProps) {
  const game = useChartOrChangeStore();
  const { status, queue, tally, result, judging, showTrue } = game;
  const binsRef = useRef<View>(null);
  /** The bin row on screen, for landing a dragged hand. */
  const binsFrame = useSharedValue<Frame>(NO_FRAME);
  /** The bin a dragged hand is over (-1 for none). */
  const hover = useSharedValue(-1);
  /** The bin row inside the lane's own column, for flying a sorted hand into its bin. */
  const [binsLayout, setBinsLayout] = useState({ y: LANE_HEIGHT + 82, width: 0, height: BIN_HEIGHT });

  useEffect(() => {
    useChartOrChangeStore.getState().load(mapId, level);
    return () => {
      useChartOrChangeStore.getState().reset();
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

  function sort(bin: ChangeBin) {
    useChartOrChangeStore.getState().sort(bin);
  }

  function onDropBin(index: number) {
    const bin = CHANGE_BINS[index];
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
      stageDoneLine="NEXT: NO TRUE COUNT. USE THE TRAY."
      stretchLine="One more stage: faster, with hands that never change mixed in."
      failLine="A hand in the wrong bin costs a strike."
      controls={
        <View style={styles.wrap}>
          <View style={styles.lane}>
            {lane.map((hand, slot) => {
              const judged = result && judging && result.handId === hand.id ? result : null;
              const binIndex = judged ? CHANGE_BINS.indexOf(judged.correct) : 0;
              return (
                <HandTile
                  key={hand.id}
                  hand={hand}
                  slot={slot}
                  showTrue={showTrue}
                  live={live && slot === 0}
                  outcome={judged ? (judged.right ? 'right' : 'miss') : null}
                  flyDx={(binsLayout.width * (binIndex - (CHANGE_BINS.length - 1) / 2)) / CHANGE_BINS.length}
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
            minimumFontScale={0.5}
            accessibilityLiveRegion="polite"
          >
            {judging && result ? result.line : 'DRAG THE HAND, OR TAP A BIN'}
          </Text>
          <View ref={binsRef} onLayout={onBinsLayout} style={styles.bins}>
            {CHANGE_BINS.map((bin, index) => (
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
      {playing ? null : <StageSummary tally={tally} line={status === 'failed' && result ? result.line : null} />}
    </SimpleLevelShell>
  );
}

interface HandTileProps {
  readonly hand: QueuedChangeHand;
  /** 0 is the front (live) hand. */
  readonly slot: number;
  /** The true count is printed on the hand (else the running count and a tray). */
  readonly showTrue: boolean;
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

function HandTile({
  hand,
  slot,
  showTrue,
  live,
  outcome,
  flyDx,
  flyDy,
  binsFrame,
  hover,
  onPickUp,
  onDropBin,
}: HandTileProps) {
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
      // It stays up while the correction is read, then fades.
      gone.set(withDelay(1400, withTiming(1, { duration: 300 })));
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
  const { shoe } = hand;
  // Once a running-count hand is judged, it shows the true count it came to.
  const plate =
    showTrue || outcome
      ? `TRUE COUNT ${changeCountLabel(hand.trueCount)}`
      : `RUNNING ${changeCountLabel(shoe.runningCount)}`;
  const countWords = showTrue
    ? `true count ${changeCountLabel(hand.trueCount)}`
    : `running count ${changeCountLabel(shoe.runningCount)}, ${changeDecksLabel(shoe.decksLeft).toLowerCase()}`;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          styles.tile,
          !showTrue && styles.tileTray,
          front && styles.tileFront,
          { zIndex: LANE_SLOTS - slot },
          style,
        ]}
        accessible
        accessibilityRole={front ? 'adjustable' : 'image'}
        accessibilityLabel={`${front ? 'Your hand' : 'Waiting hand'}: ${cardLabel(hand.cards[0])} and ${cardLabel(
          hand.cards[1],
        )}, ${changeHandLabel(hand).replace(' V ', ' against ').toLowerCase()}, dealer shows ${cardLabel(
          hand.upCard,
        )}, ${countWords}`}
        accessibilityHint={front ? 'Drag it into a bin, or tap a bin' : undefined}
      >
        <View style={styles.tileMain}>
          <View style={styles.cards}>
            <View style={styles.pair}>
              <CardFace card={hand.cards[0]} width={CARD_WIDTH} />
              <CardFace card={hand.cards[1]} width={CARD_WIDTH} style={styles.second} />
            </View>
            <Text style={styles.versus}>VS</Text>
            <CardFace card={hand.upCard} width={CARD_WIDTH} />
          </View>
          <View style={styles.plate}>
            <Text style={styles.plateText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {plate}
            </Text>
          </View>
        </View>
        {showTrue ? null : <DiscardTray shoe={shoe} />}
      </Animated.View>
    </GestureDetector>
  );
}

/** The discard tray: it fills from the bottom as cards are dealt, with a tick at every deck. */
function DiscardTray({ shoe }: { shoe: ChangeShoe }) {
  const total = shoe.cardsDealt + shoe.cardsRemaining;
  const filled = total > 0 ? shoe.cardsDealt / total : 0;
  const inner = TRAY_HEIGHT - 6;
  return (
    <View style={styles.trayWrap} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={styles.ticks}>
        {Array.from({ length: shoe.deckCount + 1 }, (_, deck) => (
          <View
            key={deck}
            style={[
              styles.tick,
              (deck === 0 || deck === shoe.deckCount) && styles.tickEnd,
              { bottom: 3 + (inner * deck) / shoe.deckCount - 1 },
            ]}
          />
        ))}
      </View>
      <View style={styles.tray}>
        <View style={[styles.trayFill, { height: Math.round(inner * filled) }]} />
      </View>
    </View>
  );
}

interface BinProps {
  readonly bin: ChangeBin;
  readonly index: number;
  /** Hands sorted into it this stage. */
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
      accessibilityLabel={`${CHANGE_BIN_LABELS[bin]} bin, ${CHANGE_BIN_HINTS[bin].toLowerCase()}, ${count} sorted`}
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
        {CHANGE_BIN_LABELS[bin]}
      </Text>
      <Text style={styles.binHint} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {CHANGE_BIN_HINTS[bin]}
      </Text>
    </Pressable>
  );
}

/** Between stages and after a run: what went into each bin. */
function StageSummary({ tally, line }: { tally: ChangeTally; line: string | null }) {
  return (
    <View style={styles.summary}>
      {line ? <SimpleNote tone="wrong">{line}</SimpleNote> : null}
      <View style={styles.summaryRow}>
        {CHANGE_BINS.map((bin) => (
          <View key={bin} style={styles.summaryBin}>
            <Text style={styles.summaryCount}>{tally[bin]}</Text>
            <Text style={styles.summaryLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {CHANGE_BIN_LABELS[bin]}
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
    gap: 8,
    paddingTop: 6,
    paddingBottom: 6,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeCream,
  },
  tileTray: {
    width: TILE_WIDTH_TRAY,
  },
  tileFront: {
    paddingBottom: 10,
    borderBottomWidth: 3,
    borderColor: colors.arcadeGold,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  tileMain: {
    alignItems: 'center',
    gap: 4,
  },
  cards: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  plate: {
    height: PLATE_HEIGHT,
    minWidth: 150,
    maxWidth: 184,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.arcadePlaque,
  },
  plateText: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    letterSpacing: 2,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  trayWrap: {
    flexDirection: 'row',
    height: TRAY_HEIGHT,
  },
  ticks: {
    width: 7,
    height: TRAY_HEIGHT,
  },
  tick: {
    position: 'absolute',
    right: 0,
    width: 5,
    height: 2,
    backgroundColor: colors.arcadeInk,
  },
  tickEnd: {
    width: 7,
  },
  tray: {
    width: TRAY_WIDTH,
    height: TRAY_HEIGHT,
    justifyContent: 'flex-end',
    borderRadius: 5,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeNeutral,
    overflow: 'hidden',
  },
  trayFill: {
    alignSelf: 'stretch',
    borderTopWidth: 2,
    borderTopColor: colors.arcadeRed,
    backgroundColor: colors.arcadeCream,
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
    letterSpacing: 1,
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
    minWidth: 150,
    height: BIN_HEIGHT,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 4,
    paddingHorizontal: 4,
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
    gap: 2,
    paddingBottom: 4,
  },
  bar: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.arcadeCream,
    opacity: 0.8,
  },
  binLabel: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 28,
    letterSpacing: 1,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
  binLabelLit: {
    color: colors.arcadeGold,
  },
  binHint: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 14,
    lineHeight: 16,
    letterSpacing: 1,
    color: colors.simpleDim,
    textAlign: 'center',
    includeFontPadding: false,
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
