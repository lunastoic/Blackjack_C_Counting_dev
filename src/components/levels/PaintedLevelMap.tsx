import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { appAssets, PAINTED_MAP_ART } from '../../assets/registry';
import {
  PAINTED_CANVAS_HEIGHT,
  PAINTED_CANVAS_WIDTH,
  PAINTED_MAPS,
  PaintedMapLayout,
  PaintedFrame,
  paintedFrame,
  PaintedPedestal,
  paintedPedestalShape,
} from '../../constants/paintedMaps';
import { CasinoMap } from '../../engine/betting/casino';
import {
  FLASH_LEVELS_PER_MAP,
  FlashProgress,
  flashStars,
  nextFlashLevel,
  REWARD_LEVEL,
  REWARD_SLOTS,
  rewardState,
  RewardSlot,
  trainingLevelsForMap,
} from '../../engine/dojo';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { fonts } from '../../theme';
import { LevelNodeState, levelNodeState, RewardNode } from './LevelPath';

const GOLD = '#FFC93C';
const STAR_COUNT = 3;
/** One breath of the current level's ring, in and out. */
const RING_MS = 1100;
/** A level's number, as a share of its pedestal's width. */
const NUMBER_RATIO = 0.36;
/** The row of stars, as a share of its pedestal's width. */
const STARS_RATIO = 0.55;
/** Side of a mystery reward, in design pixels. */
const REWARD_SIZE = 70;
const REWARD_LABEL_MAX = 140;
const MIN_TAP = 44;

/** True when this casino's map is a painted picture rather than a card. */
export function hasPaintedMap(map: CasinoMap): boolean {
  return PAINTED_MAPS[map.artKey] !== undefined && PAINTED_MAP_ART[map.artKey] !== undefined;
}

interface PaintedSceneProps {
  readonly map: CasinoMap;
  readonly width: number;
  readonly height: number;
}

/** The painted picture, filling a screen of this size. */
export function PaintedScene({ map, width, height }: PaintedSceneProps) {
  const art = PAINTED_MAP_ART[map.artKey];
  const frame = paintedFrame(width, height, PAINTED_MAPS[map.artKey]?.focusX);
  if (!art) {
    return null;
  }
  return (
    <Image
      source={art.background}
      style={{
        position: 'absolute',
        left: frame.left,
        top: frame.top,
        width: PAINTED_CANVAS_WIDTH * frame.scale,
        height: PAINTED_CANVAS_HEIGHT * frame.scale,
      }}
      contentFit="fill"
      accessibilityIgnoresInvertColors
    />
  );
}

interface PaintedLevelPathProps {
  readonly map: CasinoMap;
  readonly progress: FlashProgress;
  readonly rewardsOpened: ReadonlySet<string>;
  readonly onReward: (slot: RewardSlot) => void;
  readonly width: number;
  readonly height: number;
  /** A tap on an unlocked pedestal: it starts that level. */
  readonly onSelect: (level: number) => void;
  readonly interactive: boolean;
  readonly unlockAll?: boolean;
  readonly tableOpen: boolean;
  /** A tap on the casino doorway — open or locked; the caller decides what happens. */
  readonly onTable: () => void;
}

/**
 * The live layer over a `PaintedScene` of the same size: the glowing path,
 * and on each pedestal its number, stars, lock shade, ring and tap target,
 * all placed with the picture's own scale and offset.
 */
export function PaintedLevelPath({
  map,
  progress,
  rewardsOpened,
  onReward,
  width,
  height,
  onSelect,
  interactive,
  unlockAll = false,
  tableOpen,
  onTable,
}: PaintedLevelPathProps) {
  const layout = PAINTED_MAPS[map.artKey];
  const art = PAINTED_MAP_ART[map.artKey];
  const frame = paintedFrame(width, height, layout?.focusX);
  if (!layout || !art) {
    return null;
  }
  const levels = trainingLevelsForMap(map.id);
  const current = interactive ? nextFlashLevel(progress, map.id) : null;
  const states = levels.map((spec) => levelNodeState(progress, map.id, spec.level, interactive, unlockAll));
  const at = (x: number, y: number) => ({
    x: frame.left + x * frame.scale,
    y: frame.top + y * frame.scale,
  });

  return (
    <View style={{ width, height }}>
      {/* A segment is lit once the level it leads to is open. */}
      {layout.paths.map((box, index) => {
        const lit = states[index + 1] !== undefined && states[index + 1] !== 'locked';
        const source = art.paths[index];
        if (!source) {
          return null;
        }
        const origin = at(box.x, box.y);
        return (
          <Image
            key={`path-${index}`}
            source={lit ? source.lit : source.dim}
            style={{
              position: 'absolute',
              left: origin.x,
              top: origin.y,
              width: box.width * frame.scale,
              height: box.height * frame.scale,
              opacity: lit ? 1 : 0.25,
            }}
            contentFit="fill"
            accessible={false}
            pointerEvents="none"
          />
        );
      })}

      <PaintedDoor
        sign={{
          ...at(layout.sign.x, layout.sign.y),
          width: layout.sign.width * frame.scale,
          height: layout.sign.height * frame.scale,
        }}
        center={at(layout.door.x, layout.door.y)}
        size={layout.door.size}
        scale={frame.scale}
        map={map}
        open={tableOpen}
        disabled={!interactive}
        onPress={onTable}
      />

      {REWARD_SLOTS.map((slot) => {
        const from = layout.pedestals[REWARD_LEVEL[slot] - 1];
        const to = layout.pedestals[REWARD_LEVEL[slot]];
        if (!from || !to) {
          return null;
        }
        const spot = layout.rewards?.[slot - 1];
        const center = spot ? at(spot.x, spot.y) : at((from.x + to.x) / 2, (from.faceY + to.faceY) / 2);
        const size = Math.round((layout.rewardSize ?? REWARD_SIZE) * frame.scale);
        // The label runs toward the pedestal above, clear of the lower one's number.
        const side = to.x > from.x ? 'right' : 'left';
        const room = side === 'right' ? width - center.x : center.x;
        const state = rewardState(progress, rewardsOpened, map.id, slot);
        return (
          <RewardNode
            key={`reward-${slot}`}
            mapId={map.id}
            slot={slot}
            state={state}
            center={center}
            size={size}
            pathWidth={width}
            labelSide={side}
            pill={state === 'ready'}
            labelWidth={Math.max(0, Math.min(REWARD_LABEL_MAX, Math.floor(room - size / 2 - 4)))}
            onPress={() => onReward(slot)}
          />
        );
      })}

      {levels.map((spec, index) => {
        const pedestal = layout.pedestals[index];
        if (!pedestal) {
          return null;
        }
        return (
          <PaintedPedestalNode
            key={spec.level}
            level={spec.level}
            title={spec.title}
            pedestal={pedestal}
            frame={frame}
            accent={layout.accent}
            layout={layout}
            state={states[index]}
            current={spec.level === current}
            stars={flashStars(progress, map.id, spec.level)}
            onPress={() => onSelect(spec.level)}
          />
        );
      })}
    </View>
  );
}

interface PaintedPedestalNodeProps {
  readonly level: number;
  readonly title: string;
  readonly pedestal: PaintedPedestal;
  readonly frame: PaintedFrame;
  readonly state: LevelNodeState;
  /** The picture's glow colour, for the ring and the crown. */
  readonly accent: string;
  readonly layout: PaintedMapLayout;
  /** The level to play next: its ring pulses under a "Play" tag. */
  readonly current: boolean;
  readonly stars: number;
  readonly onPress: () => void;
}

function PaintedPedestalNode({
  level,
  title,
  pedestal,
  frame,
  accent,
  layout,
  state,
  current,
  stars,
  onPress,
}: PaintedPedestalNodeProps) {
  const reducedMotion = useReducedMotion();
  const locked = state === 'locked';
  const s = frame.scale;
  const shape = paintedPedestalShape(pedestal, layout.topRatio);
  const rx = shape.rx * s;
  const ry = shape.ry * s;
  const body = (shape.footY - pedestal.y) * s;
  // The node's box is the pedestal's silhouette, with room above for the crown.
  const head = ry * 1.9;
  const boxWidth = Math.max(rx * 2, MIN_TAP);
  const boxHeight = Math.max(head + body + ry, MIN_TAP);
  const left = frame.left + pedestal.x * s - boxWidth / 2;
  const top = frame.top + pedestal.y * s - head;
  const cx = boxWidth / 2;
  const numberSize = pedestal.width * NUMBER_RATIO * (layout.numberScale ?? 1) * s;
  const starsWidth = pedestal.width * STARS_RATIO * (layout.starsScale ?? 1) * s;
  const starSize = starsWidth / STAR_COUNT;
  const tagHeight = Math.max(16, numberSize * 0.5);
  const faceTop = (pedestal.faceY + (layout.starsDrop ?? 0) - pedestal.y) * s + head;

  const pulse = useSharedValue(0);
  useEffect(() => {
    if (current && !reducedMotion) {
      pulse.set(
        withRepeat(
          withSequence(
            withTiming(1, {
              duration: RING_MS,
              easing: Easing.inOut(Easing.sin),
            }),
            withTiming(0, {
              duration: RING_MS,
              easing: Easing.inOut(Easing.sin),
            }),
          ),
          -1,
          true,
        ),
      );
    } else {
      cancelAnimation(pulse);
      pulse.set(current ? 0.7 : 0);
    }
    return () => cancelAnimation(pulse);
  }, [current, reducedMotion, pulse]);
  // The ring is a circle squashed to the top surface's ellipse.
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + pulse.value * 0.45,
    shadowOpacity: 0.5 + pulse.value * 0.5,
    transform: [{ scaleX: 1 + pulse.value * 0.05 }, { scaleY: (ry / rx) * (1 + pulse.value * 0.05) }],
  }));

  const ellipse = (centerY: number) => ({
    position: 'absolute' as const,
    left: cx - rx,
    top: centerY - rx,
    width: rx * 2,
    height: rx * 2,
    borderRadius: rx,
    transform: [{ scaleY: ry / rx }],
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        locked
          ? `Level ${level}, ${title}, locked`
          : `Play level ${level}, ${title}, ${stars} of ${STAR_COUNT} stars${current ? ', up next' : ''}`
      }
      accessibilityState={{ disabled: locked }}
      disabled={locked}
      onPress={onPress}
      style={{
        position: 'absolute',
        left,
        top,
        width: boxWidth,
        height: boxHeight,
      }}
    >
      {locked ? (
        // One group, so the three shapes darken the pedestal evenly where they overlap.
        <View style={[StyleSheet.absoluteFill, styles.shade]} pointerEvents="none">
          <View style={[ellipse(head), styles.ink]} />
          <View
            style={[
              styles.ink,
              {
                position: 'absolute',
                left: cx - rx,
                top: head,
                width: rx * 2,
                height: body,
              },
            ]}
          />
          <View style={[ellipse(head + body), styles.ink]} />
        </View>
      ) : null}

      {current ? (
        <Animated.View
          pointerEvents="none"
          style={[
            ellipse(head),
            styles.ring,
            { borderWidth: Math.max(2, 5 * s), shadowRadius: 14 * s, borderColor: accent, shadowColor: accent },
            ringStyle,
          ]}
        />
      ) : layout.openRing && !locked ? (
        // An unlit pad that is open: a steady rim in the picture's glow.
        <View
          pointerEvents="none"
          style={[
            ellipse(head),
            styles.ring,
            styles.openRing,
            { borderWidth: Math.max(1.5, 3 * s), shadowRadius: 8 * s, borderColor: accent, shadowColor: accent },
          ]}
        />
      ) : null}

      {current ? (
        <View pointerEvents="none" style={[styles.tagRow, { top: head - ry - tagHeight - 3 * s, width: boxWidth }]}>
          <View style={[styles.tag, { height: tagHeight, borderRadius: tagHeight / 2, backgroundColor: accent }]}>
            <Text allowFontScaling={false} style={[styles.tagText, { fontSize: tagHeight * 0.6 }]}>
              PLAY
            </Text>
          </View>
        </View>
      ) : level === FLASH_LEVELS_PER_MAP ? (
        <MaterialCommunityIcons
          name="crown"
          size={numberSize * 0.62}
          color={accent}
          style={[
            styles.crown,
            {
              left: cx - numberSize * 0.31,
              top: head - ry - numberSize * 0.62,
              opacity: locked ? 0.6 : 1,
              textShadowColor: accent,
            },
          ]}
        />
      ) : null}

      <Text
        allowFontScaling={false}
        style={[
          styles.number,
          {
            left: 0,
            width: boxWidth,
            top: head - numberSize * 0.62 - (layout.numberLift ?? 0) * s,
            fontSize: numberSize,
            lineHeight: numberSize * 1.2,
            opacity: locked ? 0.3 : 1,
          },
        ]}
      >
        {level}
      </Text>
      {locked ? (
        <Ionicons
          name="lock-closed"
          size={numberSize * 0.42}
          color="#FFFFFF"
          style={[styles.lock, { left: cx + rx * 0.5, top: head - ry * 0.95 }]}
        />
      ) : null}

      {locked ? null : (
        <View
          style={[
            styles.stars,
            {
              left: cx - starsWidth / 2,
              top: faceTop - starSize / 2,
              width: starsWidth,
            },
          ]}
          pointerEvents="none"
        >
          {Array.from({ length: STAR_COUNT }, (_, index) => (
            <Ionicons
              key={index}
              name={index < stars ? 'star' : 'star-outline'}
              size={starSize * 0.92}
              color={index < stars ? GOLD : '#FFFFFF'}
              style={index < stars ? styles.starOn : styles.starOff}
            />
          ))}
        </View>
      )}
    </Pressable>
  );
}

interface PaintedDoorProps {
  /** The sign over the doors, in screen points. */
  readonly sign: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** The middle of the doors, in screen points. */
  readonly center: { readonly x: number; readonly y: number };
  /** Side of the lock on the doors, in design pixels. */
  readonly size: number;
  readonly scale: number;
  readonly map: CasinoMap;
  readonly open: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

/**
 * The casino's sign and doors are the way into the table: the sign reads
 * "Blackjack Table" (lit once open), with a lock on the doors while the
 * table is closed and a breathing ring once it is open.
 */
function PaintedDoor({ sign, center, size, scale, map, open, disabled, onPress }: PaintedDoorProps) {
  const reducedMotion = useReducedMotion();
  const breath = useSharedValue(0);
  useEffect(() => {
    if (open && !reducedMotion) {
      breath.set(
        withRepeat(
          withSequence(
            withTiming(1, {
              duration: RING_MS,
              easing: Easing.inOut(Easing.sin),
            }),
            withTiming(0, {
              duration: RING_MS,
              easing: Easing.inOut(Easing.sin),
            }),
          ),
          -1,
          true,
        ),
      );
    } else {
      cancelAnimation(breath);
      breath.set(open ? 0.6 : 0);
    }
    return () => cancelAnimation(breath);
  }, [open, reducedMotion, breath]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + breath.value * 0.65,
    transform: [{ scale: 0.9 + breath.value * 0.16 }],
  }));

  const lock = size * scale;
  // One tap target: the sign and the doors under it.
  const width = Math.max(sign.width, MIN_TAP);
  const height = Math.max(center.y + lock / 2 - sign.y, MIN_TAP);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        open
          ? `Play the ${map.name} blackjack table`
          : `${map.name} blackjack table, opens after level ${FLASH_LEVELS_PER_MAP}`
      }
      disabled={disabled}
      onPress={onPress}
      style={[styles.door, { left: sign.x + sign.width / 2 - width / 2, top: sign.y, width, height }]}
    >
      <View style={[styles.sign, { width: sign.width, height: sign.height }]}>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.signText, { fontSize: sign.height * 0.62 }, !open && styles.signTextOff]}
        >
          BLACKJACK TABLE
        </Text>
      </View>
      <View style={[styles.doorMark, { top: center.y - sign.y - lock / 2, width: lock, height: lock }]}>
        {open ? (
          <Animated.View style={[styles.doorRing, { width: lock, height: lock, borderRadius: lock / 2 }, ringStyle]} />
        ) : (
          <Image source={appAssets.icons.lock} style={{ width: lock, height: lock }} contentFit="contain" />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /** A locked level: its pedestal is blacked out, so the open ones stand out. */
  shade: {
    opacity: 0.72,
  },
  ink: {
    backgroundColor: '#000000',
  },
  ring: {
    shadowOffset: { width: 0, height: 0 },
  },
  openRing: {
    opacity: 0.8,
    shadowOpacity: 0.7,
  },
  tagRow: {
    position: 'absolute',
    left: 0,
    alignItems: 'center',
  },
  tag: {
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderWidth: 1.5,
    borderColor: '#2A1B00',
    shadowColor: '#000000',
    shadowOpacity: 0.6,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  tagText: {
    color: '#2A1B00',
    fontWeight: '900',
    letterSpacing: 1,
    includeFontPadding: false,
  },
  crown: {
    position: 'absolute',
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 0 },
  },
  number: {
    position: 'absolute',
    textAlign: 'center',
    color: '#FFFFFF',
    fontFamily: 'ui-rounded',
    fontWeight: '900',
    includeFontPadding: false,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 2 },
  },
  lock: {
    position: 'absolute',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
  },
  stars: {
    position: 'absolute',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  starOn: {
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  starOff: {
    opacity: 0.85,
  },
  door: {
    position: 'absolute',
    alignItems: 'center',
  },
  sign: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  signText: {
    fontFamily: fonts.display,
    color: '#FFE9A8',
    letterSpacing: 1,
    includeFontPadding: false,
    textShadowColor: '#FFC93C',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 0 },
  },
  /** Table closed: the sign is unlit. */
  signTextOff: {
    color: '#8FA6C8',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowRadius: 2,
  },
  doorMark: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doorRing: {
    borderWidth: 3,
    borderColor: GOLD,
    shadowColor: GOLD,
    shadowOpacity: 0.9,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
});
