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
import { HEAT_BIN_HINTS, HEAT_BIN_LABELS, HEAT_BINS, HeatVerdict } from '../../../engine/dojo/heatCheck';
import { HEAT_MISS_BEAT_MS, HeatTally, QueuedHeatCard, useHeatCheckStore } from '../../../stores/heatCheckStore';
import { colors, fonts } from '../../../theme';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface HeatCheckScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const TILE_WIDTH = 300;
const TILE_HEIGHT = 110;
/** Cards on the lane at once: the live one and the one waiting. */
const LANE_SLOTS = 2;
const LANE_HEIGHT = 270;
/** Where a tile's middle sits, by slot: front, next, and off the top (a card about to slide in). */
const SLOT_CENTER = [204, 70, -50];
const SLOT_SCALE = [1.04, 0.8, 0.7];
const SLOT_OPACITY = [1, 0.45, 0];
const SLOT_INPUT = [0, 1, 2];
const SLIDE_MS = 240;
const BIN_HEIGHT = 100;
const BIN_GAP = 10;
const LINE_HEIGHT = 44;
/** Tally bars a bin has room for. */
const TALLY_MAX = 7;
/** A card let go a little above the bins still lands in one. */
const DROP_SLOP = 28;
/** A missed card fades just before the next one is live. */
const MISS_FADE_MS = 300;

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
  return Math.min(HEAT_BINS.length - 1, Math.floor((x - frame.x) / (frame.w / HEAT_BINS.length)));
}

/**
 * Heat Check: things a player might do slide down one at a time; drag the
 * front one into LOOKS NORMAL or GETS NOTICED (or tap the bin). The right bin
 * lights gold after every answer, and a miss shows the reason.
 *
 * The lane is drawn with the bins (in the shell's controls) so a dragged card
 * passes over them, not under.
 */
export function HeatCheckScreen({ mapId, level }: HeatCheckScreenProps) {
  const game = useHeatCheckStore();
  const { status, queue, tally, result, judging } = game;
  const binsRef = useRef<View>(null);
  /** The bin row on screen, for landing a dragged card. */
  const binsFrame = useSharedValue<Frame>(NO_FRAME);
  /** The bin a dragged card is over (-1 for none). */
  const hover = useSharedValue(-1);
  /** The bin row inside the lane's own column, for flying a sorted card into its bin. */
  const [binsLayout, setBinsLayout] = useState({ y: LANE_HEIGHT + 98, width: 0, height: BIN_HEIGHT });

  useEffect(() => {
    useHeatCheckStore.getState().load(mapId, level);
    return () => {
      useHeatCheckStore.getState().reset();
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

  function sort(bin: HeatVerdict) {
    useHeatCheckStore.getState().sort(bin);
  }

  function onDropBin(index: number) {
    const bin = HEAT_BINS[index];
    if (bin) {
      sort(bin);
    }
  }

  const playing = status === 'playing';
  const live = playing && !judging;
  const lane = queue.slice(0, LANE_SLOTS);
  const flyDy = binsLayout.y + binsLayout.height / 2 - SLOT_CENTER[0];
  const perStage = game.spec?.perStage ?? game.target;

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      stageDoneLine={`NEXT: ${perStage} MORE THINGS TO SORT.`}
      stretchLine={`One more stage: ${perStage} more things to sort.`}
      failLine="A thing in the wrong bin costs a strike."
      controls={
        <View style={styles.wrap}>
          <View style={styles.lane}>
            {lane.map((card, slot) => {
              const judged = result && judging && result.cardKey === card.key ? result : null;
              const binIndex = judged ? HEAT_BINS.indexOf(judged.correct) : 0;
              return (
                <ThingTile
                  key={card.key}
                  card={card}
                  slot={slot}
                  live={live && slot === 0}
                  outcome={judged ? (judged.right ? 'right' : 'miss') : null}
                  flyDx={(binsLayout.width * (binIndex - (HEAT_BINS.length - 1) / 2)) / HEAT_BINS.length}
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
            <Ionicons name="arrow-down" size={26} color={colors.arcadeGold} />
          </View>
          <View style={styles.lineBox}>
            <Text
              style={[styles.line, judging && result ? (result.right ? styles.lineRight : styles.lineWrong) : null]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              accessibilityLiveRegion="polite"
            >
              {judging && result ? result.line : 'WOULD THE CASINO NOTICE?'}
            </Text>
          </View>
          <View ref={binsRef} onLayout={onBinsLayout} style={styles.bins}>
            {HEAT_BINS.map((bin, index) => (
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

interface ThingTileProps {
  readonly card: QueuedHeatCard;
  /** 0 is the front (live) card. */
  readonly slot: number;
  readonly live: boolean;
  /** How this card was just judged: it flies into its bin, or shakes and fades. */
  readonly outcome: 'right' | 'miss' | null;
  readonly flyDx: number;
  readonly flyDy: number;
  readonly binsFrame: SharedValue<Frame>;
  readonly hover: SharedValue<number>;
  readonly onPickUp: () => void;
  readonly onDropBin: (index: number) => void;
}

function ThingTile({
  card,
  slot,
  live,
  outcome,
  flyDx,
  flyDy,
  binsFrame,
  hover,
  onPickUp,
  onDropBin,
}: ThingTileProps) {
  // A new card starts one slot up and slides down into its own.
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
      dx.set(withTiming(flyDx, { duration: 280 }));
      dy.set(withTiming(flyDy, { duration: 280 }));
      gone.set(withDelay(100, withTiming(1, { duration: 200 })));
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
      // It stays up while the reason is read, then fades.
      gone.set(withDelay(HEAT_MISS_BEAT_MS - MISS_FADE_MS - 100, withTiming(1, { duration: MISS_FADE_MS })));
    }
    // Only a new verdict moves the card; the bin it flies to is fixed by then.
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
    const tilt = interpolate(pos.value, [0, 1], [-3, 0], Extrapolation.CLAMP);
    return {
      opacity: opacity * (1 - gone.value),
      transform: [
        { translateX: dx.value + shake.value },
        { translateY: center - TILE_HEIGHT / 2 + dy.value },
        { rotate: `${tilt * (1 - lifted.value)}deg` },
        { scale: scale * (1 - lifted.value * 0.3) * (1 - gone.value * 0.6) },
      ],
    };
  });

  const front = slot === 0;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[
          styles.tile,
          front && styles.tileFront,
          outcome === 'miss' && styles.tileMiss,
          { zIndex: LANE_SLOTS - slot },
          style,
        ]}
        accessible
        accessibilityRole={front ? 'adjustable' : 'text'}
        accessibilityLabel={`${front ? 'Sort this' : 'Up next'}: ${card.text}`}
        accessibilityHint={front ? 'Drag it into a bin, or tap a bin' : undefined}
      >
        <Text style={styles.tileText} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.6}>
          {card.text}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
}

interface BinProps {
  readonly bin: HeatVerdict;
  readonly index: number;
  /** Cards sorted into it this stage. */
  readonly count: number;
  /** The right bin, lit gold after an answer. */
  readonly lit: boolean;
  /** The bin a card was wrongly put in. */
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
      accessibilityLabel={`${HEAT_BIN_LABELS[bin]} bin, ${HEAT_BIN_HINTS[bin].toLowerCase()}, ${count} sorted`}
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
        {HEAT_BIN_LABELS[bin]}
      </Text>
      <Text style={styles.binHint} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {HEAT_BIN_HINTS[bin]}
      </Text>
    </Pressable>
  );
}

/** Between stages and after a run: what went into each bin, and the reason for the last miss. */
function StageSummary({ tally, line }: { tally: HeatTally; line: string | null }) {
  return (
    <View style={styles.summary}>
      {line ? <SimpleNote tone="wrong">{line}</SimpleNote> : null}
      <View style={styles.summaryRow}>
        {HEAT_BINS.map((bin) => (
          <View key={bin} style={styles.summaryBin}>
            <Text style={styles.summaryCount}>{tally[bin]}</Text>
            <Text style={styles.summaryLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {HEAT_BIN_LABELS[bin]}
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
    gap: 6,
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
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeCream,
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
  tileMiss: {
    borderColor: colors.arcadeRed,
  },
  tileText: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 26,
    letterSpacing: 1,
    color: colors.arcadeInkOnLight,
    textAlign: 'center',
    textTransform: 'uppercase',
    includeFontPadding: false,
  },
  arrow: {
    alignItems: 'center',
    height: 26,
  },
  hidden: {
    opacity: 0,
  },
  lineBox: {
    height: LINE_HEIGHT,
    justifyContent: 'center',
  },
  line: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 22,
    letterSpacing: 1,
    color: colors.arcadeCream,
    textAlign: 'center',
    textTransform: 'uppercase',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  lineRight: {
    color: colors.arcadeMint,
  },
  lineWrong: {
    color: colors.arcadeLoss,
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
