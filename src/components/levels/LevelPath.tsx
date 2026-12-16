import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  appAssets,
  CHIP_SETS,
  LEVEL_ART,
  MAP_DEPTH_ART,
  MAP_DEPTH_LOCKED_ART,
  REWARD_ART,
} from '../../assets/registry';
import { DEPTH_MAPS, DEPTH_TABLE_DOOR, DEPTH_TABLE_HIT, DEPTH_TABLE_LOCK, depthSceneFrame } from '../../constants/depthMaps';
import { CasinoMap } from '../../engine/betting/casino';
import {
  FLASH_LEVELS_PER_MAP,
  FlashProgress,
  flashLevelKey,
  flashStars,
  isFlashFresh,
  isFlashLevelDone,
  isFlashLevelUnlocked,
  mapRewards,
  nextFlashLevel,
  REWARD_LEVEL,
  REWARD_SLOTS,
  rewardState,
  RewardSlot,
  RewardState,
  trainingLevelsForMap,
} from '../../engine/dojo';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { colors, fonts, fontSizes, fontWeights, radii, shadows, spacing } from '../../theme';
import { ArcadeBadge, ArcadeFlag, arcadeShadow } from '../arcade';
import { PressableScale } from '../common/PressableScale';
import { formatChips } from '../../utils/format';

/**
 * Horizontal centre of each node as a fraction of the path width. The trail
 * wanders: long sweeps out to the card's edges, short hops back in.
 */
const NODE_X: readonly number[] = [0.18, 0.82, 0.58, 0.2, 0.78, 0.42];
const MAX_NODE = 68;
const MIN_NODE = 44;
const DASH = 10;
const DASH_GAP = 7;
const DASH_HEIGHT = 3;
/**
 * Bend of each run between chips, in order down the ladder: 1 drops out of a
 * chip and arches round into the next, 0 is a straight diagonal. Mixed so the
 * trail reads like a road, not a pattern.
 */
const SEGMENT_BEND: readonly number[] = [1, 0, 1, 0, 1];
/** Straight-line samples used to walk the curve's arc length. */
const CURVE_SAMPLES = 48;
/** Titles get up to a bit over half the path, less when the chip sits inboard. */
const LABEL_WIDTH_RATIO = 0.55;
const FLAG_WIDTH = 64;
const FLAG_ROOM = 22;
/** Level art carries clear margins a chip does not, so it draws past the node's box. */
const LEVEL_ART_SCALE = 1.25;

/**
 * Modern: the ladder is a river. The six levels and the two mystery rewards
 * are waypoints the trail winds through in order — each reward sits on the
 * trail between the level that opens it and the next — and every casino
 * cuts its own course from its own seed, so no two ladders bend alike.
 */
/** The river's course down the ladder, as shares of the height. */
const RIVER_Y_TOP = 0.1;
const RIVER_Y_BOTTOM = 0.91;
/** A run that carries a reward falls this much further than a plain one. */
const RIVER_REWARD_RUN = 1.5;
/**
 * Every level sits on a bank, the banks alternating down the card, each a
 * random way out from the centre line (as a share of the width) — further
 * out where a reward rides the run, so the crossing is wide enough for it.
 */
const RIVER_BANK: readonly [number, number] = [0.12, 0.38];
const RIVER_REWARD_BANK: readonly [number, number] = [0.27, 0.38];
/** How far down its run a reward sits: past the middle, clear of the title above. */
const RIVER_REWARD_DOWN: readonly [number, number] = [0.5, 0.56];
const RIVER_ATTEMPTS = 64;
/** Clear water kept between any two pieces of art on the trail. */
const RIVER_CLEARANCE = 6;
/** A reward sits at least this far to the side of the level under it, clear of that level's START flag. */
const RIVER_FLAG_CLEARANCE = 58;
/** Samples per run when laying dashes along the river. */
const RIVER_SAMPLES = 24;
/** Reference ladder the node size scales against. */
const MODERN_MOCK_WIDTH = 323;
const MODERN_MOCK_HEIGHT = 560;
const MODERN_NODE = 64;
const MODERN_MIN_NODE = 48;
const MODERN_LABEL_MAX = 150;
const MODERN_LABEL_GAP = 6;
/** The START flag sits this far above the node's box. */
const MODERN_FLAG_LIFT = 16;
const MODERN_DASH = 9;
const MODERN_DASH_GAP = 7;
const MODERN_DASH_HEIGHT = 2.5;
/** One breath of the START node's glow, in and out. */
const MODERN_BREATH_MS = 1100;
/** The first-visit beacon behind level 1: one ping's sweep, and the halo's flash. */
const BEACON_PING_MS = 1300;
const BEACON_FLASH_MS = 420;
/** A reward's box on the trail; its art draws past the box and its label sits beside it. */
const MODERN_REWARD = 40;
const REWARD_ART_SCALE = 1.2;
/** The gold rim of a silhouette: the wrap drawn again behind itself, a touch larger. */
const REWARD_RIM_SCALE = 1.1;
const REWARD_LABEL_MAX = 140;
const REWARD_LABEL_GAP = 4;

export type LevelNodeState = 'done' | 'current' | 'locked';

interface LevelPathProps {
  readonly map: CasinoMap;
  readonly progress: FlashProgress;
  /** Rewards already opened, as `rewardKey` — Modern only. */
  readonly rewardsOpened?: ReadonlySet<string>;
  /** Tapping a ready (or opened) reward on the trail. */
  readonly onReward?: (slot: RewardSlot) => void;
  /** Best pace per level (right answers a minute), keyed by `flashLevelKey`. */
  readonly pace?: Readonly<Record<string, number>>;
  readonly width: number;
  /** All six nodes are laid out to fit exactly this height — never scrolls. */
  readonly height: number;
  readonly onSelect: (level: number) => void;
  /** False while the casino itself is locked: every node reads locked, no START flag. */
  readonly interactive?: boolean;
  /** DEV: every level is tappable regardless of progress. */
  readonly unlockAll?: boolean;
  /** The Modern look: the mock's fixed winding layout in the arcade chrome. */
  readonly modern?: boolean;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

export function levelNodeState(
  progress: FlashProgress,
  mapId: number,
  level: number,
  interactive: boolean,
  unlockAll: boolean,
): LevelNodeState {
  if (!interactive) {
    return 'locked';
  }
  if (unlockAll && !isFlashLevelDone(progress, mapId, level)) {
    return 'current';
  }
  return nodeState(progress, mapId, level);
}

/**
 * The level's own art where the casino has it (Luna Luxe: the cards and
 * decks each drill is about); elsewhere chip art climbs the denominations
 * as the ladder climbs.
 */
function artForLevel(map: CasinoMap, level: number): { source: number; scale: number } {
  const art = LEVEL_ART[map.id]?.[level];
  if (art !== undefined) {
    return { source: art, scale: LEVEL_ART_SCALE };
  }
  const set = CHIP_SETS[map.chipSetKey] ?? CHIP_SETS.default;
  const denominations = Object.keys(set)
    .map(Number)
    .sort((a, b) => a - b);
  const denomination = denominations[Math.min(level - 1, denominations.length - 1)];
  return { source: set[denomination], scale: 1 };
}

function nodeState(progress: FlashProgress, mapId: number, level: number): LevelNodeState {
  if (isFlashLevelDone(progress, mapId, level)) {
    return 'done';
  }
  return isFlashLevelUnlocked(progress, mapId, level) ? 'current' : 'locked';
}

/**
 * The winding six-node ladder for one casino, scaled to the space it is
 * given: chip nodes joined by a dashed gold trail, titles beside each chip,
 * a START flag on the level in play, locks on everything ahead.
 */
export function LevelPath({
  map,
  progress,
  rewardsOpened,
  onReward,
  pace = {},
  width,
  height,
  onSelect,
  interactive = true,
  unlockAll = false,
  modern = false,
}: LevelPathProps) {
  const levels = trainingLevelsForMap(map.id);
  const count = levels.length;
  if (modern) {
    return (
      <ModernLevelPath
        map={map}
        progress={progress}
        rewardsOpened={rewardsOpened}
        onReward={onReward}
        width={width}
        height={height}
        onSelect={onSelect}
        interactive={interactive}
        unlockAll={unlockAll}
      />
    );
  }
  const usable = Math.max(1, height - FLAG_ROOM * 2);
  const nodeSize = Math.round(Math.min(MAX_NODE, Math.max(MIN_NODE, (usable / count) * 0.72)));
  const step = (usable - nodeSize) / (count - 1);
  const centers: Point[] = levels.map((_, index) => ({
    x: NODE_X[index % NODE_X.length] * width,
    y: FLAG_ROOM + nodeSize / 2 + index * step,
  }));
  const nextLevel = interactive ? nextFlashLevel(progress, map.id) : null;
  const labelInset = nodeSize / 2 + spacing.sm;

  /** The label runs from the chip toward the card centre and never past the edge. */
  function labelFor(center: Point): { side: 'left' | 'right'; width: number } {
    const side = center.x < width / 2 ? 'right' : 'left';
    const room = side === 'right' ? width - center.x - labelInset : center.x - labelInset;
    return { side, width: Math.min(Math.round(width * LABEL_WIDTH_RATIO), Math.floor(room)) };
  }

  return (
    <View style={{ width, height }}>
      {centers.slice(1).map((to, index) => (
        <TrailSegment
          key={index}
          from={centers[index]}
          to={to}
          bend={SEGMENT_BEND[index % SEGMENT_BEND.length]}
          nodeSize={nodeSize}
        />
      ))}
      {levels.map((spec, index) => (
        <LevelNode
          key={spec.level}
          level={spec.level}
          title={spec.title}
          state={
            !interactive
              ? 'locked'
              : unlockAll && !isFlashLevelDone(progress, map.id, spec.level)
                ? 'current'
                : nodeState(progress, map.id, spec.level)
          }
          isStart={spec.level === nextLevel}
          stars={flashStars(progress, map.id, spec.level)}
          pace={pace[flashLevelKey(map.id, spec.level)]}
          art={artForLevel(map, spec.level).source}
          artScale={artForLevel(map, spec.level).scale}
          center={centers[index]}
          nodeSize={nodeSize}
          labelWidth={labelFor(centers[index]).width}
          labelSide={labelFor(centers[index]).side}
          onPress={() => onSelect(spec.level)}
        />
      ))}
    </View>
  );
}

interface LevelNodeProps {
  readonly level: number;
  readonly title: string;
  readonly state: LevelNodeState;
  readonly isStart: boolean;
  readonly stars: number;
  /** Best pace on this level, once it has been cleared. */
  readonly pace?: number;
  readonly art: number;
  readonly artScale: number;
  readonly center: Point;
  readonly nodeSize: number;
  readonly labelWidth: number;
  readonly labelSide: 'left' | 'right';
  readonly onPress: () => void;
}

function LevelNode({
  level,
  title,
  state,
  isStart,
  stars,
  pace,
  art,
  artScale,
  center,
  nodeSize,
  labelWidth,
  labelSide,
  onPress,
}: LevelNodeProps) {
  const locked = state === 'locked';
  const levelArt = artScale !== 1;
  const badge = Math.round(nodeSize * 0.4);
  return (
    <View
      style={[
        styles.node,
        { left: center.x - nodeSize / 2, top: center.y - nodeSize / 2, width: nodeSize },
      ]}
    >
      {isStart ? (
        <View
          style={[
            styles.startFlag,
            { top: -FLAG_ROOM, width: FLAG_WIDTH, left: (nodeSize - FLAG_WIDTH) / 2 },
          ]}
        >
          <Text style={styles.startText} numberOfLines={1}>
            START
          </Text>
        </View>
      ) : null}
      <PressableScale
        accessibilityLabel={`Level ${level}: ${title}${locked ? ', locked' : ''}`}
        accessibilityState={{ disabled: locked }}
        disabled={locked}
        onPress={onPress}
        style={[
          styles.chipWrap,
          { width: nodeSize, height: nodeSize, borderRadius: nodeSize / 2 },
          state === 'current' && styles.chipWrapCurrent,
        ]}
      >
        {locked && !levelArt ? (
          <View
            style={[
              styles.lockedDisc,
              { width: nodeSize * 0.86, height: nodeSize * 0.86, borderRadius: nodeSize },
            ]}
          />
        ) : null}
        {/* A locked chip dims over its disc; locked level art goes to a gray silhouette. */}
        <Image
          source={art}
          style={[
            { width: nodeSize * artScale, height: nodeSize * artScale },
            locked && (levelArt ? styles.artLocked : styles.chipLocked),
          ]}
          tintColor={locked && levelArt ? colors.textMuted : undefined}
          contentFit="contain"
        />
        {locked ? (
          <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2 }]}>
            <Ionicons name="lock-closed" size={Math.round(badge * 0.55)} color={colors.textPrimary} />
          </View>
        ) : null}
        {state === 'done' ? (
          <View
            style={[
              styles.badge,
              styles.badgeDone,
              { width: badge, height: badge, borderRadius: badge / 2 },
            ]}
          >
            <Ionicons name="checkmark" size={Math.round(badge * 0.6)} color={colors.textOnGold} />
          </View>
        ) : null}
      </PressableScale>

      {/* Title + stars sit beside the chip (toward the card centre) so nothing stacks vertically. */}
      <View
        pointerEvents="none"
        style={[
          styles.label,
          { top: nodeSize / 2 - 18, width: labelWidth },
          labelSide === 'right'
            ? { left: nodeSize + spacing.sm, alignItems: 'flex-start' }
            : { right: nodeSize + spacing.sm, alignItems: 'flex-end' },
        ]}
      >
        <Text
          style={[
            styles.title,
            locked && styles.titleLocked,
            labelSide === 'left' && styles.titleRightAligned,
          ]}
          numberOfLines={2}
        >
          {level}. {title}
        </Text>
        <View
          style={styles.starsRow}
          accessibilityLabel={`${stars} of 3 stars${pace ? `, best pace ${pace} a minute` : ''}`}
        >
          <View style={styles.stars}>
            {[0, 1, 2].map((index) => (
              <Ionicons
                key={index}
                name={index < stars ? 'star' : 'star-outline'}
                size={13}
                color={index < stars ? colors.goldBright : colors.textMuted}
              />
            ))}
          </View>
          {pace ? <Text style={styles.pace}>{pace}/min</Text> : null}
        </View>
      </View>
    </View>
  );
}

type ModernLevelPathProps = Omit<LevelPathProps, 'pace' | 'modern' | 'interactive' | 'unlockAll'> & {
  readonly interactive: boolean;
  readonly unlockAll: boolean;
};

/** A stop on the river: a level, or the reward it opens. */
type Stop =
  | { readonly kind: 'level'; readonly level: number }
  | { readonly kind: 'reward'; readonly slot: RewardSlot };

type Waypoint = Stop & Point;

/** Small, deterministic PRNG: a casino's river never moves between visits. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function between(rng: () => number, range: readonly [number, number]): number {
  return range[0] + (range[1] - range[0]) * rng();
}

interface RiverSpec {
  readonly seed: number;
  readonly width: number;
  readonly height: number;
  readonly levels: number;
  readonly nodeSize: number;
  readonly rewardSize: number;
}

interface River {
  readonly course: Waypoint[];
  /** The trail itself, sampled top to bottom. */
  readonly line: Point[];
}

/**
 * Cuts the casino's river: the levels sit on alternating banks, each a
 * random way out, and the trail crosses between them as an S that leaves
 * and arrives straight down — a meander. Each reward rides the crossing it
 * opens, that run falling further to give it room. Draws from the seed
 * until a course runs clear (no two pieces of art touching, every reward
 * off to the side of the START flag below it), keeping the roomiest otherwise.
 */
function riverLayout({ seed, width, height, levels, nodeSize, rewardSize }: RiverSpec): River {
  const radius = (stop: Stop) => (stop.kind === 'level' ? nodeSize : rewardSize * REWARD_ART_SCALE) / 2;
  const top = RIVER_Y_TOP * height;
  const span = (RIVER_Y_BOTTOM - RIVER_Y_TOP) * height;
  /** The reward on the run down from a level, if it opens one (the last level's waits off the trail). */
  const rewardAfter = (level: number): RewardSlot | undefined =>
    level < levels ? REWARD_SLOTS.find((slot) => REWARD_LEVEL[slot] === level) : undefined;
  // Each run's share of the fall: one that carries a reward runs longer.
  const falls = Array.from({ length: Math.max(0, levels - 1) }, (_, run) =>
    rewardAfter(run + 1) !== undefined ? RIVER_REWARD_RUN : 1,
  );
  const unit = span / Math.max(1, falls.reduce((sum, fall) => sum + fall, 0));
  /** The river between two levels at a depth: an S that leaves and arrives straight down. */
  const across = (from: Point, to: Point, depth: number) => {
    const t = to.y === from.y ? 1 : (depth - from.y) / (to.y - from.y);
    return from.x + ((to.x - from.x) * (1 - Math.cos(Math.PI * t))) / 2;
  };

  let best: River = { course: [], line: [] };
  let bestGap = -Infinity;
  for (let attempt = 0; attempt < RIVER_ATTEMPTS; attempt += 1) {
    const rng = mulberry32(seed * 7919 + attempt * 104729 + 17);
    // The banks: alternating, a random way out, wider where a reward rides the run.
    let side: 1 | -1 = rng() < 0.5 ? 1 : -1;
    const banks: number[] = [];
    for (let level = 1; level <= levels; level += 1) {
      const carries = rewardAfter(level) !== undefined || (level > 1 && rewardAfter(level - 1) !== undefined);
      banks.push((0.5 + side * between(rng, carries ? RIVER_REWARD_BANK : RIVER_BANK)) * width);
      side = side === 1 ? -1 : 1;
    }

    let fell = 0;
    const course: Waypoint[] = [{ kind: 'level', level: 1, x: banks[0], y: top }];
    const line: Point[] = [];
    for (let run = 0; run < falls.length; run += 1) {
      const from = course[course.length - 1];
      fell += falls[run];
      const last = run === falls.length - 1;
      const to = { x: banks[run + 1], y: top + fell * unit + (last ? 0 : (rng() - 0.5) * 0.1 * unit) };
      const slot = rewardAfter(run + 1);
      if (slot !== undefined) {
        const depth = from.y + (to.y - from.y) * between(rng, RIVER_REWARD_DOWN);
        course.push({ kind: 'reward', slot, x: across(from, to, depth), y: depth });
      }
      for (let sample = run === 0 ? 0 : 1; sample <= RIVER_SAMPLES; sample += 1) {
        const depth = from.y + ((to.y - from.y) * sample) / RIVER_SAMPLES;
        line.push({ x: across(from, to, depth), y: depth });
      }
      course.push({ kind: 'level', level: run + 2, ...to });
    }

    // The tightest spot decides: art must never touch, and a reward stays
    // off to the side of the level under it.
    let gap = Infinity;
    for (let a = 0; a < course.length; a += 1) {
      for (let b = a + 1; b < course.length; b += 1) {
        const distance = Math.hypot(course[a].x - course[b].x, course[a].y - course[b].y);
        gap = Math.min(gap, distance - radius(course[a]) - radius(course[b]));
      }
      if (course[a].kind === 'reward' && a + 1 < course.length) {
        const aside = Math.abs(course[a].x - course[a + 1].x);
        gap = Math.min(gap, aside - RIVER_FLAG_CLEARANCE + RIVER_CLEARANCE);
      }
    }
    const river: River = { course, line };
    if (gap >= RIVER_CLEARANCE) {
      return river;
    }
    if (gap > bestGap) {
      bestGap = gap;
      best = river;
    }
  }
  return best;
}

/**
 * The Modern ladder: the casino's river through its levels and rewards,
 * the level art drawn plain, a gold dashed trail running under the nodes,
 * pixel-face titles with gold stars, and the arcade flag and badges.
 */
function ModernLevelPath({
  map,
  progress,
  rewardsOpened,
  onReward,
  width,
  height,
  onSelect,
  interactive,
  unlockAll,
}: ModernLevelPathProps) {
  const levels = trainingLevelsForMap(map.id);
  const scale = Math.min(width / MODERN_MOCK_WIDTH, height / MODERN_MOCK_HEIGHT);
  const nodeSize = Math.round(Math.min(MODERN_NODE, Math.max(MODERN_MIN_NODE, MODERN_NODE * scale)));
  const rewardSize = Math.round(MODERN_REWARD * (nodeSize / MODERN_NODE));
  const river = useMemo(
    () => riverLayout({ seed: map.id, width, height, levels: levels.length, nodeSize, rewardSize }),
    [map.id, width, height, levels.length, nodeSize, rewardSize],
  );
  const nextLevel = interactive ? nextFlashLevel(progress, map.id) : null;

  /** Titles and reward labels run from their art toward the card centre, never past the edge. */
  function labelFor(center: Point, inset: number, max: number): { side: 'left' | 'right'; width: number } {
    const side = center.x < width / 2 ? 'right' : 'left';
    const room = side === 'right' ? width - center.x - inset : center.x - inset;
    return { side, width: Math.max(0, Math.min(max, Math.floor(room))) };
  }

  return (
    <View style={{ width, height }}>
      <RiverTrail line={river.line} />
      {rewardsOpened && onReward
        ? river.course.map((stop) =>
            stop.kind === 'reward' ? (
              <RewardNode
                key={`reward-${stop.slot}`}
                mapId={map.id}
                slot={stop.slot}
                state={rewardState(progress, rewardsOpened, map.id, stop.slot)}
                center={stop}
                size={rewardSize}
                pathWidth={width}
                labelSide={labelFor(stop, rewardSize / 2 + REWARD_LABEL_GAP, REWARD_LABEL_MAX).side}
                labelWidth={labelFor(stop, rewardSize / 2 + REWARD_LABEL_GAP, REWARD_LABEL_MAX).width}
                onPress={() => onReward(stop.slot)}
              />
            ) : null,
          )
        : null}
      {river.course.map((stop) => {
        const spec = stop.kind === 'level' ? levels.find((level) => level.level === stop.level) : undefined;
        if (!spec) {
          return null;
        }
        const label = labelFor(stop, nodeSize / 2 + MODERN_LABEL_GAP, MODERN_LABEL_MAX);
        return (
          <ModernLevelNode
            key={spec.level}
            level={spec.level}
            title={spec.title}
            state={levelNodeState(progress, map.id, spec.level, interactive, unlockAll)}
            isStart={spec.level === nextLevel}
            stars={flashStars(progress, map.id, spec.level)}
            art={artForLevel(map, spec.level).source}
            center={stop}
            nodeSize={nodeSize}
            labelWidth={label.width}
            labelSide={label.side}
            onPress={() => onSelect(spec.level)}
          />
        );
      })}
    </View>
  );
}

/** A chip's top face in the scene, before perspective scale: half-width and half-height. */
const DEPTH_CHIP_RX = 38;
const DEPTH_CHIP_RY = 16.5;
/** The chip's side shows this far under its top face. */
const DEPTH_CHIP_SIDE = 8;
/** The level name starts this far under the chip's centre. */
const DEPTH_LABEL_DROP = 26;
const DEPTH_LABEL_WIDTH = 130;
const DEPTH_LABEL_SIZE = 10.5;
const DEPTH_REWARD = 30;

interface DepthSceneProps {
  readonly map: CasinoMap;
  readonly width: number;
  readonly height: number;
  /** Height of whatever covers the foot of the face (the play button): the levels stay above it. */
  readonly footInset?: number;
  /** Depth of the frame laid over the face's edges: the scene fits inside it. */
  readonly inset?: number;
  /** False shows the casino with its table closed: dimmed, sign unlit, a lock over the doors. */
  readonly tableOpen?: boolean;
}

/**
 * The painted scene of a casino's level map, fitted across a card face of this
 * size. Where the face is taller than the scene, the sky carries on above it
 * (the scene again, flipped, so the join has no seam).
 */
export function DepthScene({ map, width, height, footInset = 0, inset = 0, tableOpen = true }: DepthSceneProps) {
  const frame = depthSceneFrame(width, height, footInset, inset);
  const source = (tableOpen ? MAP_DEPTH_ART : MAP_DEPTH_LOCKED_ART)[map.artKey];
  const box = { position: 'absolute', left: frame.left, width: frame.width, height: frame.height } as const;
  return (
    <>
      {frame.top > 0 ? (
        <Image
          source={source}
          style={[box, { top: frame.top - frame.height + 1, transform: [{ scaleY: -1 }] }]}
          contentFit="fill"
          accessible={false}
        />
      ) : null}
      <Image source={source} style={[box, { top: frame.top }]} contentFit="fill" accessibilityIgnoresInvertColors />
    </>
  );
}

type DepthLevelPathProps = Omit<ModernLevelPathProps, 'unlockAll'> & {
  readonly unlockAll?: boolean;
  /** The same inset its `DepthScene` was given. */
  readonly footInset?: number;
  /** The same inset its `DepthScene` was given. */
  readonly inset?: number;
  /** The casino building is the way into the table: lit and pulsing when open. */
  readonly tableOpen?: boolean;
  /** A tap on the casino's sign and doors — open or locked; the caller decides what happens. */
  readonly onTable?: () => void;
};

/**
 * The live layer over a `DepthScene`: each baked chip gets its level name,
 * stars, tap target, lock shade and START marker, and the two mystery
 * rewards sit on the trail. Lay it over a scene of the same width and height.
 */
export function DepthLevelPath({
  map,
  progress,
  rewardsOpened,
  onReward,
  width,
  height,
  onSelect,
  interactive,
  unlockAll = false,
  footInset = 0,
  inset = 0,
  tableOpen = false,
  onTable,
}: DepthLevelPathProps) {
  const layout = DEPTH_MAPS[map.artKey];
  const levels = trainingLevelsForMap(map.id);
  const frame = depthSceneFrame(width, height, footInset, inset);
  const nextLevel = interactive ? nextFlashLevel(progress, map.id) : null;
  // A player who has never earned a star gets a beacon on the first casino's level 1.
  const fresh = map.id === 1 && isFlashFresh(progress);
  if (!layout) {
    return null;
  }
  const rewardSize = Math.round(DEPTH_REWARD * frame.scale);

  return (
    <View style={{ width, height }}>
      {onTable ? (
        <DepthTableDoor map={map} frame={frame} open={tableOpen} disabled={!interactive} onPress={onTable} />
      ) : null}
      {rewardsOpened && onReward
        ? REWARD_SLOTS.map((slot, index) => {
            const at = layout.rewards[index];
            if (!at) {
              return null;
            }
            const center = { x: frame.left + at.x * frame.scale, y: frame.top + at.y * frame.scale };
            // The pill runs away from the chip above it, whose name and stars hang down beside the reward.
            const above = layout.chips[REWARD_LEVEL[slot]];
            const side = above ? (above.x < at.x ? 'right' : 'left') : center.x < width / 2 ? 'right' : 'left';
            const room = side === 'right' ? width - center.x : center.x;
            const state = rewardState(progress, rewardsOpened, map.id, slot);
            return (
              <RewardNode
                key={`reward-${slot}`}
                mapId={map.id}
                slot={slot}
                state={state}
                center={center}
                size={rewardSize}
                pathWidth={width}
                labelSide={side}
                pill={state === 'ready'}
                labelWidth={Math.max(0, Math.min(REWARD_LABEL_MAX, Math.floor(room - rewardSize / 2 - REWARD_LABEL_GAP)))}
                onPress={() => onReward(slot)}
              />
            );
          })
        : null}
      {levels.map((spec) => {
        const chip = layout.chips[spec.level - 1];
        if (!chip) {
          return null;
        }
        return (
          <DepthLevelNode
            key={spec.level}
            level={spec.level}
            title={spec.title}
            state={levelNodeState(progress, map.id, spec.level, interactive, unlockAll)}
            isStart={spec.level === nextLevel}
            beacon={fresh && spec.level === 1 && nextLevel === 1}
            stars={flashStars(progress, map.id, spec.level)}
            center={{ x: frame.left + chip.x * frame.scale, y: frame.top + chip.y * frame.scale }}
            unit={chip.scale * frame.scale}
            onPress={() => onSelect(spec.level)}
          />
        );
      })}
    </View>
  );
}

interface DepthTableDoorProps {
  readonly map: CasinoMap;
  readonly frame: { readonly scale: number; readonly left: number; readonly top: number };
  readonly open: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

/**
 * The tap target over the casino's sign and doors. The sign and glow are
 * painted into the scene; this adds the touch, two gold rings that breathe
 * round the doors while the table is open, and the lock icon while it is closed.
 */
function DepthTableDoor({ map, frame, open, disabled, onPress }: DepthTableDoorProps) {
  const reducedMotion = useReducedMotion();
  const breath = useSharedValue(0);
  useEffect(() => {
    if (open && !reducedMotion) {
      breath.set(
        withRepeat(withTiming(1, { duration: MODERN_BREATH_MS, easing: Easing.inOut(Easing.sin) }), -1, true),
      );
    } else {
      cancelAnimation(breath);
      breath.set(open ? 0.6 : 0);
    }
    return () => cancelAnimation(breath);
  }, [open, reducedMotion, breath]);
  const squash = DEPTH_TABLE_DOOR.ry / DEPTH_TABLE_DOOR.rx;
  const innerStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + breath.value * 0.45,
    transform: [{ scaleX: 1 + breath.value * 0.1 }, { scaleY: (1 + breath.value * 0.1) * squash }],
  }));
  const outerStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + breath.value * 0.35,
    transform: [{ scaleX: 1.38 + breath.value * 0.14 }, { scaleY: (1.38 + breath.value * 0.14) * squash }],
  }));
  const hit = {
    left: frame.left + DEPTH_TABLE_HIT.x * frame.scale,
    top: frame.top + DEPTH_TABLE_HIT.y * frame.scale,
    width: DEPTH_TABLE_HIT.width * frame.scale,
    height: DEPTH_TABLE_HIT.height * frame.scale,
  };
  const ringSize = DEPTH_TABLE_DOOR.rx * 2 * frame.scale;
  const ring = {
    position: 'absolute' as const,
    left: (DEPTH_TABLE_DOOR.x - DEPTH_TABLE_HIT.x) * frame.scale - ringSize / 2,
    top: (DEPTH_TABLE_DOOR.y - DEPTH_TABLE_HIT.y) * frame.scale - ringSize / 2,
    width: ringSize,
    height: ringSize,
    borderRadius: ringSize / 2,
  };
  return (
    <PressableScale
      accessibilityLabel={
        open
          ? `Play blackjack at ${map.name}, max bet ${formatChips(map.maxBet)}`
          : `${map.name} blackjack table, locked. Opens after level ${FLASH_LEVELS_PER_MAP}.`
      }
      disabled={disabled}
      onPress={onPress}
      style={[styles.depthTable, hit]}
    >
      {open ? (
        <>
          <Animated.View pointerEvents="none" style={[ring, styles.depthTableRingOuter, outerStyle]} />
          <Animated.View pointerEvents="none" style={[ring, styles.depthTableRing, innerStyle]} />
        </>
      ) : (
        <Image
          source={appAssets.icons.lock}
          style={{
            position: 'absolute',
            left: (DEPTH_TABLE_LOCK.x - DEPTH_TABLE_HIT.x - DEPTH_TABLE_LOCK.size / 2) * frame.scale,
            top: (DEPTH_TABLE_LOCK.y - DEPTH_TABLE_HIT.y - DEPTH_TABLE_LOCK.size / 2) * frame.scale,
            width: DEPTH_TABLE_LOCK.size * frame.scale,
            height: DEPTH_TABLE_LOCK.size * frame.scale,
          }}
          contentFit="contain"
        />
      )}
    </PressableScale>
  );
}

interface DepthLevelNodeProps {
  readonly level: number;
  readonly title: string;
  readonly state: LevelNodeState;
  readonly isStart: boolean;
  /** First visit: bright rings flash out from behind the chip until a star is earned. */
  readonly beacon?: boolean;
  readonly stars: number;
  /** Centre of the chip's top face, in the card's points. */
  readonly center: Point;
  /** Points per chip unit: the scene's scale times the chip's perspective scale. */
  readonly unit: number;
  readonly onPress: () => void;
}

function DepthLevelNode({
  level,
  title,
  state,
  isStart,
  beacon = false,
  stars,
  center,
  unit,
  onPress,
}: DepthLevelNodeProps) {
  const locked = state === 'locked';
  const reducedMotion = useReducedMotion();
  const faceWidth = DEPTH_CHIP_RX * 2 * unit;
  const faceHeight = DEPTH_CHIP_RY * 2 * unit;
  const hitWidth = faceWidth + 8;
  const hitHeight = faceHeight + DEPTH_CHIP_SIDE * unit + 8;
  const fontSize = Math.max(10, Math.round(DEPTH_LABEL_SIZE * unit * 10) / 10);

  // The level to play next: a gold ring breathes round its chip.
  const breath = useSharedValue(0);
  useEffect(() => {
    if (isStart && !reducedMotion) {
      breath.set(
        withRepeat(
          withSequence(
            withTiming(1, { duration: MODERN_BREATH_MS, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: MODERN_BREATH_MS, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        ),
      );
    } else {
      cancelAnimation(breath);
      breath.set(isStart ? 0.6 : 0);
    }
    return () => cancelAnimation(breath);
  }, [isStart, reducedMotion, breath]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + breath.value * 0.45,
    transform: [{ scaleX: 1.08 + breath.value * 0.1 }, { scaleY: (1.08 + breath.value * 0.1) * (faceHeight / faceWidth) }],
  }));

  // An ellipse is a circle squashed to the chip's perspective.
  const ellipse = {
    position: 'absolute' as const,
    left: (hitWidth - faceWidth) / 2,
    top: 4 + faceHeight / 2 - faceWidth / 2,
    width: faceWidth,
    height: faceWidth,
    borderRadius: faceWidth / 2,
  };

  return (
    <>
      <PressableScale
        accessibilityLabel={`Level ${level}: ${title}${locked ? ', locked' : ''}, ${stars} of 3 stars`}
        accessibilityState={{ disabled: locked }}
        disabled={locked}
        onPress={onPress}
        style={{
          position: 'absolute',
          left: center.x - hitWidth / 2,
          top: center.y - faceHeight / 2 - 4,
          width: hitWidth,
          height: hitHeight,
        }}
      >
        {beacon ? <DepthBeacon ellipse={ellipse} squash={faceHeight / faceWidth} still={reducedMotion} /> : null}
        {isStart ? <Animated.View pointerEvents="none" style={[ellipse, styles.depthRing, ringStyle]} /> : null}
        {locked ? (
          <>
            <View
              pointerEvents="none"
              style={[
                ellipse,
                styles.depthShade,
                { top: ellipse.top + (DEPTH_CHIP_SIDE * unit) / 2, transform: [{ scaleX: 1.04 }, { scaleY: (faceHeight + DEPTH_CHIP_SIDE * unit) / faceWidth }] },
              ]}
            />
            <ArcadeBadge kind="lock" style={[styles.depthLock, { left: hitWidth / 2 + faceWidth * 0.26 }]} />
          </>
        ) : null}
      </PressableScale>
      {isStart ? (
        <View
          pointerEvents="none"
          style={[styles.depthFlag, { left: center.x - FLAG_WIDTH / 2, top: center.y - faceHeight / 2 - 26 }]}
        >
          <ArcadeFlag label="Start" />
        </View>
      ) : null}
      <View
        pointerEvents="none"
        style={[
          styles.depthLabel,
          { left: center.x - DEPTH_LABEL_WIDTH / 2, top: center.y + DEPTH_LABEL_DROP * unit },
        ]}
      >
        <Text
          style={[styles.depthTitle, { fontSize, lineHeight: fontSize + 2 }, locked && styles.depthTitleLocked]}
          numberOfLines={1}
        >
          {title.toUpperCase()}
        </Text>
        <View style={styles.stars}>
          {[0, 1, 2].map((index) => (
            <Ionicons
              key={index}
              name="star"
              size={11}
              color={index < stars ? colors.arcadeGold : colors.arcadeMuted}
              style={arcadeShadow.soft}
            />
          ))}
        </View>
      </View>
    </>
  );
}

interface DepthBeaconProps {
  readonly ellipse: { position: 'absolute'; left: number; top: number; width: number; height: number; borderRadius: number };
  /** The chip face's height over its width — the perspective squash. */
  readonly squash: number;
  readonly still: boolean;
}

/**
 * The first-visit attention-getter: a halo that flashes round the chip and
 * two rings that sweep out from behind it, one after the other.
 */
function DepthBeacon({ ellipse, squash, still }: DepthBeaconProps) {
  const flash = useSharedValue(still ? 1 : 0);
  const pingA = useSharedValue(0);
  const pingB = useSharedValue(0);
  useEffect(() => {
    if (still) {
      flash.set(1);
      pingA.set(0);
      pingB.set(0);
      return undefined;
    }
    flash.set(withRepeat(withTiming(1, { duration: BEACON_FLASH_MS, easing: Easing.inOut(Easing.quad) }), -1, true));
    const sweep = () => withRepeat(withTiming(1, { duration: BEACON_PING_MS, easing: Easing.out(Easing.quad) }), -1, false);
    pingA.set(sweep());
    pingB.set(withDelay(BEACON_PING_MS / 2, sweep()));
    return () => {
      cancelAnimation(flash);
      cancelAnimation(pingA);
      cancelAnimation(pingB);
    };
  }, [still, flash, pingA, pingB]);
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + flash.value * 0.65,
    transform: [{ scaleX: 1.2 + flash.value * 0.08 }, { scaleY: (1.2 + flash.value * 0.08) * squash }],
  }));
  const pingAStyle = useAnimatedStyle(() => ({
    opacity: (1 - pingA.value) * 0.95,
    transform: [{ scaleX: 1.1 + pingA.value * 1.0 }, { scaleY: (1.1 + pingA.value * 1.0) * squash }],
  }));
  const pingBStyle = useAnimatedStyle(() => ({
    opacity: (1 - pingB.value) * 0.95,
    transform: [{ scaleX: 1.1 + pingB.value * 1.0 }, { scaleY: (1.1 + pingB.value * 1.0) * squash }],
  }));
  return (
    <>
      {still ? null : (
        <>
          <Animated.View pointerEvents="none" style={[ellipse, styles.depthPing, pingAStyle]} />
          <Animated.View pointerEvents="none" style={[ellipse, styles.depthPing, pingBStyle]} />
        </>
      )}
      <Animated.View pointerEvents="none" style={[ellipse, styles.depthHalo, haloStyle]} />
    </>
  );
}

interface RewardNodeProps {
  readonly mapId: number;
  readonly slot: RewardSlot;
  readonly state: RewardState;
  readonly center: Point;
  readonly size: number;
  readonly pathWidth: number;
  /** The side its label runs along — toward the card centre — and the room it has. */
  readonly labelSide: 'left' | 'right';
  readonly labelWidth: number;
  /** False hides the label pill — the depth map only names a reward that is ready to claim. */
  readonly pill?: boolean;
  readonly onPress: () => void;
}

/**
 * A mystery reward on the trail, always drawn as its wrap — the gift or the
 * money bag — as an ink silhouette with a rim:
 *   locked  — dim gold rim and a "?", with the lock badge
 *   ready   — a gold flare behind it that breathes, bright rim, "Tap to claim"
 *   opened  — claimed: a grey rim and a ✓, so it reads as used
 * Its label sits beside it, so the river keeps its spacing.
 */
export function RewardNode({
  mapId,
  slot,
  state,
  center,
  size,
  pathWidth,
  labelSide,
  labelWidth,
  pill = true,
  onPress,
}: RewardNodeProps) {
  const rewards = mapRewards(mapId);
  const ready = state === 'ready';
  const opened = state === 'opened';

  if (!rewards) {
    return null;
  }
  const art = slot === 1 ? REWARD_ART.gift[mapId] : REWARD_ART.bag[mapId];
  const what = slot === 1 ? 'Gift' : 'Money bag';
  const label = opened ? 'Claimed' : ready ? 'Tap to claim' : 'Mystery reward';
  const artSize = Math.round(size * REWARD_ART_SCALE);
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.rewardSlot,
        { top: center.y - size / 2, height: size },
        labelSide === 'right'
          ? { left: center.x - size / 2, flexDirection: 'row' }
          : { right: pathWidth - center.x - size / 2, flexDirection: 'row-reverse' },
      ]}
    >
      {/* A plain press: the reward holds still when tapped — no shrink, no bounce. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          opened
            ? `${what}, claimed`
            : ready
              ? `${what}, ready to claim`
              : `Mystery reward, locked until level ${REWARD_LEVEL[slot]}`
        }
        accessibilityState={{ disabled: state === 'locked' }}
        disabled={state === 'locked'}
        onPress={onPress}
        style={[styles.rewardTap, { width: size, height: size }]}
      >
        {ready ? (
          // The gold flare: a soft disc of light behind the wrap, so a reward
          // waiting to be claimed reads as something to tap.
          <View
            pointerEvents="none"
            style={[
              styles.rewardFlare,
              { width: artSize * 1.3, height: artSize * 1.3, borderRadius: artSize },
            ]}
          >
            <View style={[styles.rewardFlareCore, { borderRadius: artSize }]} />
          </View>
        ) : null}
        <View style={[styles.rewardGlow, ready && styles.rewardGlowReady, { width: size, height: size }]}>
          {/* The wrap as an ink silhouette with a rim: gold until it is claimed, grey after. */}
          <View style={[{ width: artSize, height: artSize }, opened && styles.rewardClaimed]}>
            <Image
              source={art}
              style={[
                StyleSheet.absoluteFill,
                { transform: [{ scale: REWARD_RIM_SCALE }] },
                state === 'locked' && styles.rewardRimLocked,
              ]}
              tintColor={opened ? colors.arcadeMuted : colors.arcadeGold}
              contentFit="contain"
            />
            <Image
              source={art}
              style={StyleSheet.absoluteFill}
              tintColor={colors.arcadeInk}
              contentFit="contain"
            />
            <View style={[StyleSheet.absoluteFill, styles.rewardQueryWrap]} pointerEvents="none">
              <Text
                style={[
                  styles.rewardQuery,
                  state === 'locked' && styles.rewardQueryLocked,
                  opened && styles.rewardQueryClaimed,
                ]}
              >
                {opened ? '✓' : '?'}
              </Text>
            </View>
          </View>
        </View>
        {state === 'locked' ? (
          <ArcadeBadge kind="lock" style={styles.rewardBadge} />
        ) : null}
      </Pressable>
      {pill ? (
        <View
          style={[
            styles.rewardPill,
            { maxWidth: labelWidth },
            ready && styles.rewardPillReady,
            opened && styles.rewardPillOpened,
          ]}
          pointerEvents="none"
        >
          <Text style={[styles.rewardPillText, ready && styles.rewardPillTextReady]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

type ModernLevelNodeProps = Omit<LevelNodeProps, 'pace' | 'artScale'>;

function ModernLevelNode({
  level,
  title,
  state,
  isStart,
  stars,
  art,
  center,
  nodeSize,
  labelWidth,
  labelSide,
  onPress,
}: ModernLevelNodeProps) {
  const locked = state === 'locked';
  const reducedMotion = useReducedMotion();

  // The START node breathes: its gold halo swells and its art lifts a touch,
  // so the level to play next is the obvious first tap on a fresh map.
  const breath = useSharedValue(0);
  useEffect(() => {
    if (isStart && !reducedMotion) {
      breath.set(
        withRepeat(
          withSequence(
            withTiming(1, { duration: MODERN_BREATH_MS, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: MODERN_BREATH_MS, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        ),
      );
    } else {
      cancelAnimation(breath);
      breath.set(isStart ? 0.6 : 0);
    }
    return () => cancelAnimation(breath);
  }, [isStart, reducedMotion, breath]);
  const breathStyle = useAnimatedStyle(() => ({
    shadowOpacity: 0.6 + breath.value * 0.4,
    shadowRadius: 6 + breath.value * 10,
    transform: [{ scale: 1 + breath.value * 0.04 }],
  }));

  return (
    <View
      style={[
        styles.node,
        { left: center.x - nodeSize / 2, top: center.y - nodeSize / 2, width: nodeSize },
      ]}
    >
      {isStart ? (
        <View style={[styles.modernFlag, { top: -MODERN_FLAG_LIFT }]} pointerEvents="none">
          <ArcadeFlag label="Start" />
        </View>
      ) : null}
      <PressableScale
        accessibilityLabel={`Level ${level}: ${title}${locked ? ', locked' : ''}`}
        accessibilityState={{ disabled: locked }}
        disabled={locked}
        onPress={onPress}
        style={[
          styles.chipWrap,
          { width: nodeSize, height: nodeSize },
          // The START node carries its own breathing halo below.
          isStart
            ? undefined
            : state === 'current'
              ? styles.modernArtCurrent
              : !locked && styles.modernArtShadow,
        ]}
      >
        {/* Locked art dims, with a muted silhouette laid over it to wash the colour out
            (no grayscale filter without a native image library); the badge sits on the corner. */}
        <Animated.View style={isStart ? [styles.modernArtCurrent, breathStyle] : undefined}>
          <Image
            source={art}
            style={[{ width: nodeSize, height: nodeSize }, locked && styles.modernArtLocked]}
            contentFit="contain"
          />
          {locked ? (
            <Image
              source={art}
              style={[StyleSheet.absoluteFill, styles.modernArtWash]}
              tintColor={colors.arcadeMuted}
              contentFit="contain"
            />
          ) : null}
        </Animated.View>
        {locked ? <ArcadeBadge kind="lock" style={styles.modernBadge} /> : null}
        {state === 'done' ? <ArcadeBadge kind="check" style={styles.modernBadge} /> : null}
      </PressableScale>

      <View
        pointerEvents="none"
        style={[
          styles.modernLabel,
          { height: nodeSize, width: labelWidth },
          labelSide === 'right'
            ? { left: nodeSize + MODERN_LABEL_GAP, alignItems: 'flex-start' }
            : { right: nodeSize + MODERN_LABEL_GAP, alignItems: 'flex-end' },
        ]}
      >
        <Text
          style={[
            styles.modernTitle,
            locked && styles.modernTitleLocked,
            labelSide === 'left' && styles.titleRightAligned,
          ]}
          numberOfLines={2}
        >
          {`${level}. ${title}`.toUpperCase()}
        </Text>
        <View style={styles.stars} accessibilityLabel={`${stars} of 3 stars`}>
          {[0, 1, 2].map((index) => (
            <Ionicons
              key={index}
              name={index < stars ? 'star' : 'star-outline'}
              size={14}
              color={index < stars ? colors.arcadeGold : colors.arcadeMuted}
              style={arcadeShadow.soft}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

/** Point on the cubic from `a` to `d`, pulled by the control points `b` and `c`. */
function cubicPoint(a: Point, b: Point, c: Point, d: Point, t: number): Point {
  const u = 1 - t;
  const wa = u * u * u;
  const wb = 3 * u * u * t;
  const wc = 3 * u * t * t;
  const wd = t * t * t;
  return {
    x: wa * a.x + wb * b.x + wc * c.x + wd * d.x,
    y: wa * a.y + wb * b.y + wc * c.y + wd * d.y,
  };
}

/** Point on the run from `from` to `to`: straight at bend 0, a full S at bend 1. */
function curvePoint(from: Point, to: Point, bendRatio: number, t: number): Point {
  const bend = (to.y - from.y) * bendRatio;
  return cubicPoint(from, { x: from.x, y: from.y + bend }, { x: to.x, y: to.y - bend }, to, t);
}

interface Dash {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

/** Dashes spaced evenly along a sampled line's arc, trimmed clear of both ends. */
function dashesOnLine(points: readonly Point[], dash: number, gap: number, trim: number): Dash[] {
  const lengths = [0];
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1];
    const next = points[index];
    lengths.push(lengths[index - 1] + Math.hypot(next.x - prev.x, next.y - prev.y));
  }
  const total = lengths[lengths.length - 1];
  const inner = Math.max(0, total - trim * 2);
  const count = Math.max(0, Math.floor((inner + gap) / (dash + gap)));
  const used = count * dash + Math.max(0, count - 1) * gap;
  const start = trim + (inner - used) / 2 + dash / 2;

  const dashes: Dash[] = [];
  let cursor = 1;
  for (let index = 0; index < count; index += 1) {
    const distance = start + index * (dash + gap);
    while (cursor < lengths.length - 1 && lengths[cursor] < distance) {
      cursor += 1;
    }
    const prev = points[cursor - 1];
    const next = points[cursor];
    const span = lengths[cursor] - lengths[cursor - 1];
    const t = span > 0 ? (distance - lengths[cursor - 1]) / span : 0;
    dashes.push({
      x: prev.x + (next.x - prev.x) * t,
      y: prev.y + (next.y - prev.y) * t,
      angle: Math.atan2(next.y - prev.y, next.x - prev.x),
    });
  }
  return dashes;
}

/** Dashes along one run between chips, trimmed clear of both. */
function dashesAlong(from: Point, to: Point, bend: number, nodeSize: number): Dash[] {
  const points = Array.from({ length: CURVE_SAMPLES + 1 }, (_, index) =>
    curvePoint(from, to, bend, index / CURVE_SAMPLES),
  );
  return dashesOnLine(points, DASH, DASH_GAP, nodeSize / 2 + 6);
}

interface TrailSegmentProps {
  readonly from: Point;
  readonly to: Point;
  readonly bend: number;
  readonly nodeSize: number;
}

/** Run of gold dashes from one chip to the next — straight or winding. */
function TrailSegment({ from, to, bend, nodeSize }: TrailSegmentProps) {
  const dashes = useMemo(() => dashesAlong(from, to, bend, nodeSize), [from, to, bend, nodeSize]);
  return (
    <>
      {dashes.map((dash, index) => (
        <View
          key={index}
          pointerEvents="none"
          style={[
            styles.dash,
            {
              left: dash.x - DASH / 2,
              top: dash.y - DASH_HEIGHT / 2,
              transform: [{ rotate: `${dash.angle}rad` }],
            },
          ]}
        />
      ))}
    </>
  );
}

/** The Modern trail: fine gold dashes along the whole river, under the nodes. */
function RiverTrail({ line }: { readonly line: readonly Point[] }) {
  const dashes = useMemo(() => dashesOnLine(line, MODERN_DASH, MODERN_DASH_GAP, 0), [line]);
  return (
    <>
      {dashes.map((dash, index) => (
        <View
          key={index}
          pointerEvents="none"
          style={[
            styles.modernDash,
            {
              left: dash.x - MODERN_DASH / 2,
              top: dash.y - MODERN_DASH_HEIGHT / 2,
              transform: [{ rotate: `${dash.angle}rad` }],
            },
          ]}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  node: {
    position: 'absolute',
    alignItems: 'center',
  },
  startFlag: {
    position: 'absolute',
    zIndex: 2,
    alignItems: 'center',
    backgroundColor: colors.textPrimary,
    borderRadius: radii.pill,
    paddingVertical: 2,
    ...shadows.raised,
  },
  startText: {
    color: colors.textOnGold,
    fontSize: 10,
    fontWeight: fontWeights.heavy,
    letterSpacing: 1.2,
  },
  chipWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipWrapCurrent: {
    shadowColor: colors.goldBright,
    shadowOpacity: 0.85,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  chipLocked: {
    opacity: 0.35,
  },
  artLocked: {
    opacity: 0.8,
  },
  lockedDisc: {
    position: 'absolute',
    backgroundColor: colors.disabled,
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.disabled,
    borderWidth: 2,
    borderColor: colors.background,
  },
  badgeDone: {
    backgroundColor: colors.goldBright,
  },
  label: {
    position: 'absolute',
    gap: 2,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSizes.small,
    fontWeight: fontWeights.bold,
    lineHeight: 17,
  },
  titleRightAligned: {
    textAlign: 'right',
  },
  titleLocked: {
    color: colors.textSecondary,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stars: {
    flexDirection: 'row',
    gap: 1,
  },
  pace: {
    color: colors.textMuted,
    fontSize: fontSizes.caption - 1,
    fontWeight: fontWeights.semibold,
    fontVariant: ['tabular-nums'],
  },
  dash: {
    position: 'absolute',
    width: DASH,
    height: DASH_HEIGHT,
    borderRadius: 2,
    backgroundColor: colors.goldDim,
  },

  // Modern
  rewardSlot: {
    position: 'absolute',
    alignItems: 'center',
    gap: REWARD_LABEL_GAP,
    zIndex: 3,
  },
  rewardTap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewardGlow: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.arcadeGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  /** A steady gold glow on a reward that is ready to claim. */
  rewardGlowReady: {
    shadowOpacity: 0.7,
    shadowRadius: 10,
  },
  rewardRimLocked: {
    opacity: 0.55,
  },
  /** Ready to claim: the flare behind the wrap. */
  rewardFlare: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(242, 196, 69, 0.22)',
    shadowColor: colors.arcadeGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 14,
  },
  rewardFlareCore: {
    width: '62%',
    height: '62%',
    backgroundColor: 'rgba(255, 220, 120, 0.35)',
  },
  /** Claimed: the wrap goes grey and quiet. */
  rewardClaimed: {
    opacity: 0.8,
  },
  rewardQueryClaimed: {
    color: colors.arcadeMuted,
  },
  rewardQueryWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: '14%',
  },
  rewardQuery: {
    fontFamily: fonts.display,
    fontSize: 22,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  rewardQueryLocked: {
    opacity: 0.7,
  },
  rewardBadge: {
    position: 'absolute',
    right: -4,
    bottom: -2,
  },
  rewardPill: {
    borderRadius: radii.sm,
    alignSelf: 'center',
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadePlaque,
    paddingHorizontal: spacing.xs + 2,
    paddingTop: 1,
    paddingBottom: 2,
  },
  rewardPillReady: {
    backgroundColor: colors.arcadeGreen,
  },
  rewardPillOpened: {
    backgroundColor: colors.arcadePlaqueDeep,
  },
  rewardPillText: {
    fontFamily: fonts.display,
    fontSize: 13,
    letterSpacing: 1,
    color: colors.arcadeGold,
    textTransform: 'uppercase',
    includeFontPadding: false,
    ...arcadeShadow.soft,
  },
  rewardPillTextReady: {
    color: colors.arcadeCream,
  },
  modernFlag: {
    position: 'absolute',
    left: -MODERN_FLAG_LIFT,
    right: -MODERN_FLAG_LIFT,
    alignItems: 'center',
    zIndex: 2,
  },
  /** The level in play glows gold; cleared art casts a plain drop shadow. */
  modernArtCurrent: {
    shadowColor: colors.arcadeGlow,
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  modernArtShadow: {
    shadowColor: colors.arcadeInk,
    shadowOpacity: 0.6,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  modernArtLocked: {
    opacity: 0.5,
  },
  modernArtWash: {
    opacity: 0.45,
  },
  modernBadge: {
    position: 'absolute',
    right: 2,
    bottom: 0,
  },
  modernLabel: {
    position: 'absolute',
    top: 0,
    justifyContent: 'center',
    gap: 2,
  },
  modernTitle: {
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 18,
    letterSpacing: 0.5,
    color: colors.arcadeCream,
    includeFontPadding: false,
    ...arcadeShadow.deep,
  },
  depthRing: {
    borderWidth: 3,
    borderColor: colors.arcadeGold,
    shadowColor: colors.arcadeGlow,
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  depthTable: {
    position: 'absolute',
  },
  depthTableRing: {
    borderWidth: 2,
    borderColor: '#FFE27A',
    shadowColor: colors.arcadeGlow,
    shadowOpacity: 1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  depthTableRingOuter: {
    borderWidth: 1.5,
    borderColor: '#FFE27A',
  },
  depthHalo: {
    borderWidth: 5,
    borderColor: '#FFF6C8',
    shadowColor: '#FFE27A',
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  depthPing: {
    borderWidth: 4,
    borderColor: '#FFEFA0',
    shadowColor: '#FFE27A',
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  depthShade: {
    backgroundColor: 'rgba(6, 4, 10, 0.58)',
  },
  depthLock: {
    position: 'absolute',
    top: -4,
  },
  depthFlag: {
    position: 'absolute',
    width: FLAG_WIDTH,
    alignItems: 'center',
    zIndex: 2,
  },
  depthLabel: {
    position: 'absolute',
    width: DEPTH_LABEL_WIDTH,
    alignItems: 'center',
  },
  depthTitle: {
    fontFamily: fonts.display,
    letterSpacing: 0.6,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
    textShadowColor: 'rgba(10, 8, 6, 0.95)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  depthTitleLocked: {
    opacity: 0.8,
  },
  modernTitleLocked: {
    color: colors.arcadeMuted,
  },
  modernDash: {
    position: 'absolute',
    width: MODERN_DASH,
    height: MODERN_DASH_HEIGHT,
    borderRadius: MODERN_DASH_HEIGHT / 2,
    backgroundColor: colors.arcadeGold,
    opacity: 0.75,
  },
});
