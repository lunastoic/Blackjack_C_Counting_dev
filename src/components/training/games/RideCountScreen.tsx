import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  RIDE_LEVER_MAX,
  RIDE_LEVER_STOPS,
  RIDE_MAX_COUNT,
  RIDE_MIN_COUNT,
  RIDE_WALK_LEVER,
  rideCountLabel,
  rideCountLever,
  rideInStepPercent,
  rideLeverLabel,
} from '../../../engine/dojo/rideCount';
import { RIDE_HISTORY, useRideCountStore } from '../../../stores/rideCountStore';
import { colors, fonts } from '../../../theme';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface RideCountScreenProps {
  readonly mapId: number;
  readonly level: number;
}

/** One lever stop: a full touch target. */
const STOP = 44;
const TRACK_HEIGHT = STOP * RIDE_LEVER_STOPS;
const TRACK_WIDTH = 156;
const STOP_LABEL = 50;
const HANDLE_HEIGHT = 38;
const HANDLE_MOVE = { duration: 90 };

const LINE = 4;
const DOT = 14;
const CHART_ROWS = RIDE_MAX_COUNT - RIDE_MIN_COUNT + 1;
const AXIS_COUNTS: readonly number[] = [RIDE_MAX_COUNT, 5, 0, RIDE_MIN_COUNT];
const WALK_DASHES = Array.from({ length: 30 }, (_, i) => i);
const LEVER_STOPS = Array.from({ length: RIDE_LEVER_STOPS }, (_, i) => RIDE_LEVER_MAX - i);

/** How far down the chart a true count sits (the middle of its row). */
function countTop(count: number): `${number}%` {
  return `${((RIDE_MAX_COUNT - count + 0.5) / CHART_ROWS) * 100}%`;
}

function slotLeft(slot: number): `${number}%` {
  return `${(slot / RIDE_HISTORY) * 100}%`;
}

/**
 * Ride the Count: the true count runs across a chart; slide the bet lever (or
 * tap a stop) so the bet always matches it — WALK at the walk count and lower.
 */
export function RideCountScreen({ mapId, level }: RideCountScreenProps) {
  const game = useRideCountStore();
  const { spec, status, stage, trueCount, lever, history, elapsedMs, inStepMs, outRunMs, graceMs, failReason } = game;

  useEffect(() => {
    useRideCountStore.getState().load(mapId, level);
    return () => {
      useRideCountStore.getState().reset();
    };
  }, [mapId, level]);

  const walkAt = spec?.walkAt ?? -2;
  const strikeAfterMs = spec?.strikeAfterMs ?? 3000;
  const live = status === 'playing';
  const matched = lever === rideCountLever(trueCount, walkAt);
  const step: 'in' | 'grace' | 'out' = matched ? 'in' : graceMs > 0 ? 'grace' : 'out';
  const percent = rideInStepPercent(inStepMs, elapsedMs);
  const strikeSeconds = Math.round(strikeAfterMs / 1000);

  function setLever(next: number) {
    useRideCountStore.getState().setLever(next);
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      stageDoneLine={stage === 0 ? 'Ride done. The count moves faster now.' : 'Ride done'}
      stretchLine="One more ride: the fastest count."
      failTitle={failReason ? 'Ride over' : undefined}
      failLine={failReason ?? `Out of step for ${strikeSeconds} seconds is a strike.`}
      controls={
        <View style={styles.controls}>
          <View style={styles.side}>
            <Text style={styles.kicker}>YOUR BET</Text>
            <Text style={[styles.bet, lever === RIDE_WALK_LEVER && styles.walkText]}>{rideLeverLabel(lever)}</Text>
            <View
              style={[styles.pill, step === 'in' ? styles.pillIn : step === 'grace' ? styles.pillGrace : styles.pillOut]}
              accessibilityLiveRegion="polite"
            >
              <Text style={[styles.pillText, step === 'out' && styles.pillTextOut]}>
                {step === 'in' ? 'IN STEP' : step === 'grace' ? 'COUNT MOVED' : 'OUT OF STEP'}
              </Text>
            </View>
            <View
              style={styles.strikeMeter}
              accessible
              accessibilityLabel={`Out of step for ${(outRunMs / 1000).toFixed(1)} of ${strikeSeconds} seconds`}
            >
              <View style={[styles.strikeFill, { width: `${Math.min(100, (outRunMs / strikeAfterMs) * 100)}%` }]} />
            </View>
            <Text style={styles.small}>{`${strikeSeconds} SECONDS OUT OF STEP IS A STRIKE`}</Text>
            <View style={styles.share}>
              <Text style={styles.kicker}>IN STEP</Text>
              <Text style={styles.shareValue}>{percent}%</Text>
            </View>
            <Text style={styles.small}>{`NEED ${Math.round((spec?.inStepShare ?? 0.8) * 100)}% BY THE END`}</Text>
            <Text style={styles.hint}>{`SLIDE OR TAP. ${rideCountLabel(walkAt)} OR LOWER: WALK.`}</Text>
          </View>
          <BetLever lever={lever} enabled={live} onChange={setLever} />
        </View>
      }
    >
      <View style={styles.stage}>
        <View style={styles.readout} accessible accessibilityLabel={`True count ${rideCountLabel(trueCount)}`}>
          <Text style={styles.readoutLabel}>TRUE COUNT</Text>
          <Text style={[styles.readoutValue, trueCount <= walkAt && styles.walkText]}>{rideCountLabel(trueCount)}</Text>
        </View>
        <CountChart history={history} walkAt={walkAt} />
      </View>
    </SimpleLevelShell>
  );
}

interface CountChartProps {
  /** The last true counts, oldest first. */
  readonly history: readonly number[];
  readonly walkAt: number;
}

/** The count as a stepped line: one bar per step, the newest at the right under a gold dot. */
function CountChart({ history, walkAt }: CountChartProps) {
  const offset = RIDE_HISTORY - history.length;
  const walkTop: `${number}%` = `${((RIDE_MAX_COUNT - walkAt) / CHART_ROWS) * 100}%`;
  const current = history.length > 0 ? history[history.length - 1] : null;

  return (
    <View style={styles.chart} accessible accessibilityRole="image" accessibilityLabel="The true count over the last steps">
      <View style={styles.axis}>
        {AXIS_COUNTS.map((count) => (
          <Text key={count} style={[styles.axisLabel, { top: countTop(count) }]}>
            {rideCountLabel(count)}
          </Text>
        ))}
      </View>
      <View style={styles.plot}>
        <View style={[styles.zeroLine, { top: countTop(0) }]} />
        <View style={[styles.walkLine, { top: walkTop }]}>
          {WALK_DASHES.map((dash) => (
            <View key={dash} style={styles.walkDash} />
          ))}
        </View>
        <Text style={[styles.walkLabel, { top: walkTop }]}>WALK</Text>
        {history.map((count, i) => {
          const previous = i > 0 ? history[i - 1] : count;
          const high = Math.max(count, previous);
          const low = Math.min(count, previous);
          return (
            <React.Fragment key={`${offset + i}`}>
              {i > 0 ? (
                <View
                  style={[
                    styles.riser,
                    {
                      left: slotLeft(offset + i),
                      top: countTop(high),
                      height: `${((high - low) / CHART_ROWS) * 100}%`,
                    },
                  ]}
                />
              ) : null}
              <View style={[styles.bar, { left: slotLeft(offset + i), top: countTop(count) }]} />
            </React.Fragment>
          );
        })}
        {current === null ? null : <View style={[styles.dot, { top: countTop(current) }]} />}
      </View>
    </View>
  );
}

interface BetLeverProps {
  readonly lever: number;
  readonly enabled: boolean;
  readonly onChange: (lever: number) => void;
}

/** The bet lever: WALK at the bottom, 1 to 8 units above. Drag the handle or touch a stop. */
function BetLever({ lever, enabled, onChange }: BetLeverProps) {
  /** The stop the handle is on, and where it is drawn (it glides between stops). */
  const stop = useSharedValue(lever);
  const drawn = useSharedValue(lever);

  useEffect(() => {
    stop.set(lever);
    drawn.set(withTiming(lever, HANDLE_MOVE));
  }, [lever, stop, drawn]);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .minDistance(0)
    .onBegin((event) => {
      // A touch on a stop moves the handle there: the tap way to play.
      const next = Math.max(RIDE_WALK_LEVER, Math.min(RIDE_LEVER_MAX, RIDE_LEVER_MAX - Math.floor(event.y / STOP)));
      if (next !== stop.value) {
        stop.set(next);
        drawn.set(withTiming(next, HANDLE_MOVE));
        runOnJS(onChange)(next);
      }
    })
    .onUpdate((event) => {
      const next = Math.max(RIDE_WALK_LEVER, Math.min(RIDE_LEVER_MAX, RIDE_LEVER_MAX - Math.floor(event.y / STOP)));
      if (next !== stop.value) {
        stop.set(next);
        drawn.set(withTiming(next, HANDLE_MOVE));
        runOnJS(onChange)(next);
      }
    });

  const handleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (RIDE_LEVER_MAX - drawn.value) * STOP }],
  }));

  const walking = lever === RIDE_WALK_LEVER;

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[styles.track, !enabled && styles.trackOff]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Bet lever. Slide up for a bigger bet, down to walk away."
        accessibilityValue={{ text: rideLeverLabel(lever) }}
        accessibilityActions={[
          { name: 'increment', label: 'Bet more' },
          { name: 'decrement', label: 'Bet less' },
        ]}
        onAccessibilityAction={(event) => {
          if (enabled) {
            onChange(lever + (event.nativeEvent.actionName === 'increment' ? 1 : -1));
          }
        }}
      >
        <View style={styles.rail} />
        {LEVER_STOPS.map((value) => (
          <View key={value} style={styles.stop}>
            <Text
              style={[
                styles.stopLabel,
                value === RIDE_WALK_LEVER && styles.walkText,
                value === lever && value !== RIDE_WALK_LEVER && styles.stopLabelOn,
              ]}
            >
              {value === RIDE_WALK_LEVER ? 'WALK' : value}
            </Text>
            <View style={styles.stopSlot}>
              <View style={[styles.tick, value === RIDE_WALK_LEVER && styles.tickWalk]} />
            </View>
          </View>
        ))}
        <Animated.View style={[styles.handle, walking && styles.handleWalk, handleStyle]} pointerEvents="none">
          <Text style={[styles.handleText, walking && styles.handleTextWalk]}>{rideLeverLabel(lever)}</Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const text = {
  fontFamily: fonts.display,
  includeFontPadding: false,
  textTransform: 'uppercase',
} as const;

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    alignSelf: 'stretch',
    gap: 6,
  },
  readout: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 10,
  },
  readoutLabel: {
    ...text,
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 3,
    color: colors.arcadeGold,
  },
  readoutValue: {
    ...text,
    fontSize: 44,
    lineHeight: 44,
    minWidth: 62,
    color: colors.arcadeCream,
  },
  walkText: {
    color: colors.arcadeLoss,
  },
  chart: {
    flex: 1,
    minHeight: 96,
    flexDirection: 'row',
    backgroundColor: colors.arcadeStripFace,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderRadius: 14,
    paddingVertical: 6,
    paddingLeft: 4,
    paddingRight: 14,
  },
  axis: {
    width: 34,
  },
  axisLabel: {
    ...text,
    position: 'absolute',
    right: 6,
    marginTop: -8,
    fontSize: 15,
    lineHeight: 16,
    color: colors.simpleDim,
  },
  plot: {
    flex: 1,
  },
  zeroLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.arcadeSlabEdge,
  },
  walkLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    marginTop: -1,
    flexDirection: 'row',
    gap: 5,
    overflow: 'hidden',
  },
  walkDash: {
    width: 7,
    height: 2,
    backgroundColor: colors.arcadeLoss,
  },
  walkLabel: {
    ...text,
    position: 'absolute',
    left: 2,
    marginTop: 2,
    fontSize: 13,
    lineHeight: 14,
    letterSpacing: 2,
    color: colors.arcadeLoss,
  },
  bar: {
    position: 'absolute',
    width: `${100 / RIDE_HISTORY}%`,
    height: LINE,
    marginTop: -LINE / 2,
    borderRadius: LINE / 2,
    backgroundColor: colors.arcadeGold,
  },
  riser: {
    position: 'absolute',
    width: LINE,
    marginLeft: -LINE / 2,
    borderRadius: LINE / 2,
    backgroundColor: colors.arcadeGold,
  },
  dot: {
    position: 'absolute',
    left: '100%',
    width: DOT,
    height: DOT,
    marginLeft: -DOT / 2,
    marginTop: -DOT / 2,
    borderRadius: DOT / 2,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGold,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 14,
  },
  side: {
    flex: 1,
    justifyContent: 'center',
    gap: 6,
  },
  kicker: {
    ...text,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 3,
    color: colors.arcadeGold,
  },
  bet: {
    ...text,
    fontSize: 46,
    lineHeight: 46,
    color: colors.arcadeCream,
  },
  pill: {
    alignSelf: 'flex-start',
    minWidth: 150,
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
  },
  pillIn: {
    backgroundColor: colors.arcadeMint,
  },
  pillGrace: {
    backgroundColor: colors.arcadeGold,
  },
  pillOut: {
    backgroundColor: colors.arcadeRed,
  },
  pillText: {
    ...text,
    fontSize: 22,
    lineHeight: 24,
    letterSpacing: 2,
    color: colors.arcadeInkOnLight,
  },
  pillTextOut: {
    color: colors.arcadeCream,
  },
  strikeMeter: {
    alignSelf: 'stretch',
    height: 10,
    marginTop: 6,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleSlot,
    overflow: 'hidden',
  },
  strikeFill: {
    height: '100%',
    backgroundColor: colors.meterLow,
  },
  small: {
    ...text,
    fontSize: 14,
    lineHeight: 16,
    letterSpacing: 1,
    color: colors.simpleDim,
  },
  share: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 14,
  },
  shareValue: {
    ...text,
    fontSize: 34,
    lineHeight: 34,
    color: colors.arcadeCream,
  },
  hint: {
    ...text,
    marginTop: 14,
    fontSize: 17,
    lineHeight: 20,
    letterSpacing: 1,
    color: colors.arcadeCream,
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    backgroundColor: colors.arcadeStripFace,
    borderRadius: 14,
  },
  trackOff: {
    opacity: 0.6,
  },
  rail: {
    position: 'absolute',
    top: STOP / 2,
    bottom: STOP / 2,
    left: STOP_LABEL + (TRACK_WIDTH - STOP_LABEL) / 2 - 3,
    width: 6,
    borderRadius: 3,
    backgroundColor: colors.simpleSlot,
  },
  stop: {
    height: STOP,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopLabel: {
    ...text,
    width: STOP_LABEL,
    textAlign: 'right',
    fontSize: 20,
    lineHeight: 22,
    color: colors.simpleDim,
  },
  stopLabelOn: {
    fontSize: 26,
    lineHeight: 26,
    color: colors.arcadeGold,
  },
  stopSlot: {
    flex: 1,
    alignItems: 'center',
  },
  tick: {
    width: 22,
    height: 3,
    backgroundColor: colors.simpleDim,
  },
  tickWalk: {
    backgroundColor: colors.arcadeLoss,
  },
  handle: {
    position: 'absolute',
    top: (STOP - HANDLE_HEIGHT) / 2,
    left: STOP_LABEL + 8,
    right: 6,
    height: HANDLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    borderBottomWidth: 6,
    backgroundColor: colors.arcadeGold,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 5 },
  },
  handleWalk: {
    backgroundColor: colors.arcadeRed,
  },
  handleText: {
    ...text,
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: 1,
    color: colors.arcadeInkOnLight,
  },
  handleTextWalk: {
    color: colors.arcadeCream,
  },
});
