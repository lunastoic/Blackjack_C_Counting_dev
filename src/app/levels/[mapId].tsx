import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appAssets, MAP_ART, MODERN_TABLE_FELTS } from '../../assets/registry';
import {
  ARCADE_SQUARE,
  ArcadeMarquee,
  arcadeShadow,
  ArcadeSquare,
} from '../../components/arcade';
import { PressableScale } from '../../components/common/PressableScale';
import { FEATURES } from '../../constants/features';
import { mapUnlockCost } from '../../constants/mapUnlockCosts';
import { DepthLevelPath, DepthScene, LevelPath } from '../../components/levels/LevelPath';
import { hasPaintedMap, PaintedLevelPath, PaintedScene } from '../../components/levels/PaintedLevelMap';
import { RewardRevealSheet } from '../../components/levels/RewardRevealSheet';
import { CASINO_MAPS, CasinoMap, isAlwaysOpenMap, mapById } from '../../engine/betting/casino';
import {
  FLASH_LEVELS_PER_MAP,
  FlashProgress,
  giftCover,
  isFlashLevelUnlocked,
  nextFlashLevel,
  trainingLevelsForMap,
  rewardKey,
  rewardState,
  RewardSlot,
} from '../../engine/dojo';
import { useModernUi } from '../../hooks/useModernUi';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { playSound } from '../../services/audio';
import { haptics } from '../../services/haptics';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  debugCompleteMap,
  debugCompleteNextLevel,
  debugResetLevelsAndMaps,
  FLASH_DEBUG_AVAILABLE,
  useFlashDebugStore,
} from '../../stores/flashDebugStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { colors, fonts, fontSizes, fontWeights, layout, radii, shadows, spacing } from '../../theme';
import { formatChips } from '../../utils/format';

const AnimatedImage = Animated.createAnimatedComponent(Image);

/** Card takes most of the width; the neighbours peek in from the edges. */
const CARD_WIDTH_RATIO = 0.8;
const CARD_GAP = spacing.md;
/** Card height is capped so it reads as a card, not a full-screen panel. */
const CARD_MAX_HEIGHT = 600;

/**
 * Modern: the card sits centred with its neighbours peeking in at the edges;
 * the foot under it doubles as the home-indicator room.
 */
const MODERN_PAGER_LEFT = 24;
const MODERN_PAGER_RIGHT = 24;
const MODERN_PAGER_TOP = 6;
const MODERN_CARD_FOOT = 34;
const MODERN_CARD_MAX_HEIGHT = 720;
/** The card's ink base shows this far below its face. */
const MODERN_CARD_DROP = 6;
const MODERN_CARD_OUTLINE = 3;

/** Unlock reveal: the screen settles, the new card slides to centre… */
const REVEAL_SCROLL_DELAY_MS = 350;
/** …holds a beat, the lock swings open… */
/** The unlock: one continuous motion — hold, the lock springs open, the pane lifts as the ladder rises. */
const REVEAL_HOLD_MS = 320;
const REVEAL_SWAP_MS = 320;
/** …shows the open lock, then the pane lifts and the ladder fades in. */
/** The pane starts lifting this long after the lock springs — overlapping, not waiting. */
const REVEAL_LIFT_DELAY_MS = 140;
const REVEAL_LIFT_MS = 640;

/** A card's look: locked pane → lock open (pane still up) → ladder showing. */
type RevealStage = 'locked' | 'unlocking' | 'open';

/** One breath of the Play Table glow, in and out. */
const PULSE_MS = 1100;

/**
 * Select Map: one casino card at a time, swipe to slide between them. Each
 * card carries its art, its bet ceiling, and the six-level training ladder;
 * the table opens once the ladder is cleared, and the next casino with it.
 * A locked casino can also be bought for chips, table included.
 */
export default function LevelMapScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height: screenHeight } = useWindowDimensions();
  const { mapId } = useLocalSearchParams<{ mapId: string }>();
  const parsed = Number(mapId);
  const initialIndex = Math.max(
    0,
    CASINO_MAPS.findIndex((map) => map.id === parsed),
  );
  const modern = useModernUi();
  const cardWidth = modern
    ? width - MODERN_PAGER_LEFT - MODERN_PAGER_RIGHT
    : Math.round(width * CARD_WIDTH_RATIO);
  // Modern: each page is the whole screen, so a painted map can fill it; the card sits in the slot under the header.
  const snap = modern ? width : cardWidth + CARD_GAP;
  const sidePadding = (width - cardWidth) / 2;

  const [active, setActive] = useState(initialIndex);
  const [pagedTo, setPagedTo] = useState(initialIndex);
  // Cards fill the pager's height exactly — measured, since a horizontal list
  // gives its rows no height of their own.
  const [pagerHeight, setPagerHeight] = useState(0);
  /** Modern: where the card slot starts, from the top of the screen. */
  const [slotTop, setSlotTop] = useState(0);
  const cardHeight = modern
    ? Math.min(Math.max(0, pagerHeight - MODERN_CARD_FOOT), MODERN_CARD_MAX_HEIGHT)
    : Math.min(Math.max(0, pagerHeight - spacing.md), CARD_MAX_HEIGHT);
  const listRef = useRef<FlatList<CasinoMap>>(null);

  // Re-page when the route param changes while the screen stays mounted.
  if (pagedTo !== initialIndex) {
    setPagedTo(initialIndex);
    setActive(initialIndex);
  }
  useEffect(() => {
    listRef.current?.scrollToIndex({ index: initialIndex, animated: false });
  }, [initialIndex]);

  const progress = useDojoStore((state) => state.flashLevels);
  const pace = useDojoStore((state) => state.flashPace);
  const unlockedMapIds = useProgressionStore((state) => state.unlockedMapIds);
  const canUnlockMap = useProgressionStore((state) => state.canUnlockMap);
  const licenses = useProgressionStore((state) => state.licenses);
  const buyMap = useProgressionStore((state) => state.buyMap);
  const chips = useEconomyStore((state) => state.chips);
  const debugUnlockAll = useFlashDebugStore((state) => FLASH_DEBUG_AVAILABLE && state.unlockAll);

  // A casino that unlocked since the last visit keeps its locked look until
  // this screen is in front, then slides to centre and plays its unlock.
  const isFocused = useIsFocused();
  const pendingReveal = useProgressionStore((state) => state.pendingRevealMapId);
  const clearMapReveal = useProgressionStore((state) => state.clearMapReveal);
  const [revealing, setRevealing] = useState<number | null>(null);
  const finishReveal = useCallback(() => setRevealing(null), []);

  useEffect(() => {
    if (!isFocused || pendingReveal === null) {
      return;
    }
    const index = CASINO_MAPS.findIndex((map) => map.id === pendingReveal);
    const timer = setTimeout(() => {
      // Hand the card over from the store's flag to this screen's own state.
      setRevealing(index < 0 ? null : pendingReveal);
      clearMapReveal();
      if (index >= 0) {
        listRef.current?.scrollToIndex({ index, animated: true });
        setActive(index);
      }
    }, REVEAL_SCROLL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isFocused, pendingReveal, clearMapReveal]);

  if (!Number.isInteger(parsed) || !mapById(parsed)) {
    return <Redirect href={{ pathname: '/levels/[mapId]', params: { mapId: '1' } }} />;
  }

  function onScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const index = Math.round(event.nativeEvent.contentOffset.x / snap);
    setActive(Math.min(Math.max(index, 0), CASINO_MAPS.length - 1));
  }

  function openLevel(map: CasinoMap, level: number) {
    router.push({
      pathname: '/flash/[mapId]/[level]',
      params: { mapId: String(map.id), level: String(level) },
    });
  }

  // A table under this map is popped back to (switching its map) rather than
  // stacked on again — every screen left in the stack keeps its felt and
  // posters in memory. From the launch map there is none, and dismissTo
  // swaps this screen for it.
  function openTable(map: CasinoMap) {
    router.dismissTo({ pathname: '/game/[mapId]', params: { mapId: String(map.id) } });
  }

  // Buying the next casino: confirm the price, then the store debits once and
  // opens the casino and its table. The unlock reveal plays through
  // pendingRevealMapId like an earned unlock. Returns false when the tap
  // should rattle the lock instead (not next in line, or short on chips).
  function offerUnlock(map: CasinoMap): boolean {
    const cost = mapUnlockCost(map.id);
    if (cost === null || !canUnlockMap(map.id)) {
      return false;
    }
    if (chips < cost) {
      Alert.alert(
        'Not enough chips',
        `${map.name} opens for ${formatChips(cost)} chips. You have ${formatChips(chips)}.`,
      );
      return false;
    }
    Alert.alert(
      `Unlock ${map.name}?`,
      `${formatChips(cost)} chips opens the casino, its training levels and its table now. Your progress at ${mapById(map.id - 1)?.name ?? 'the previous casino'} stays as it is.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlock',
          onPress: () => {
            if (buyMap(map.id)) {
              playSound('achievementUnlock');
              void haptics.success();
            }
          },
        },
      ],
    );
    return true;
  }

  const pager = (
    <FlatList
      ref={listRef}
      style={modern ? StyleSheet.absoluteFill : styles.pager}
      onLayout={
        modern
          ? undefined
          : (event: LayoutChangeEvent) => setPagerHeight(Math.floor(event.nativeEvent.layout.height))
      }
      data={CASINO_MAPS}
      horizontal
      snapToInterval={snap}
      snapToAlignment="start"
      decelerationRate="fast"
      bounces={false}
      showsHorizontalScrollIndicator={false}
      initialScrollIndex={initialIndex}
      contentContainerStyle={modern ? undefined : { paddingHorizontal: sidePadding, alignItems: 'center' }}
      getItemLayout={(_, index) => ({ length: snap, offset: snap * index, index })}
      onMomentumScrollEnd={onScrollEnd}
      keyExtractor={(map) => String(map.id)}
      renderItem={({ item, index }) => (
        <MapCard
          map={item}
          width={cardWidth}
          height={cardHeight}
          modern={modern}
          page={{
            width,
            height: screenHeight,
            top: slotTop,
            bottom: Math.max(0, screenHeight - slotTop - pagerHeight),
          }}
          isActive={index === active}
          isLast={index === CASINO_MAPS.length - 1}
          progress={progress}
          pace={pace}
          unlocked={isAlwaysOpenMap(item.id) || unlockedMapIds.includes(item.id) || debugUnlockAll}
          unlockAll={debugUnlockAll}
          tableOpen={licenses[item.id] !== undefined || debugUnlockAll}
          price={canUnlockMap(item.id) ? mapUnlockCost(item.id) : null}
          onUnlock={() => offerUnlock(item)}
          reveal={item.id === revealing || item.id === pendingReveal}
          onRevealed={finishReveal}
          onSelectLevel={(level) => openLevel(item, level)}
          onTable={() => openTable(item)}
          onQuiz={() =>
            router.push({ pathname: '/quiz/[mapId]', params: { mapId: String(item.id) } })
          }
        />
      )}
    />
  );

  return (
    <View
      style={[
        styles.root,
        modern && styles.rootModern,
        {
          paddingTop: insets.top,
          // Modern: the card's foot is the home-indicator room; the DEV row needs its own.
          paddingBottom: modern && !FLASH_DEBUG_AVAILABLE ? 0 : insets.bottom,
        },
      ]}
    >
      {modern ? (
        <Image
          source={MODERN_TABLE_FELTS['gray-suede']}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          accessible={false}
        />
      ) : null}
      {modern ? pager : null}
      {modern ? (
        <View style={styles.hudModern} pointerEvents="box-none">
          {/* Select Map is home: no button on the left, just the room to keep the title centred. */}
          <View style={styles.hudSpacer} />
          <ArcadeMarquee
            title="Select Map"
            subtitle={`${active + 1} of ${CASINO_MAPS.length} maps`}
            style={styles.hudMarquee}
          />
          <ArcadeSquare
            tone="plaque"
            accessibilityLabel="Settings, stats and achievements"
            onPress={() => router.push('/settings')}
          >
            <Ionicons name="settings-outline" size={22} color={colors.arcadeGold} />
          </ArcadeSquare>
        </View>
      ) : (
        <View style={styles.header}>
          <View style={styles.headerSpacer} />
          <Text style={styles.title}>Select Map</Text>
          <PressableScale
            accessibilityLabel="Settings, stats and achievements"
            onPress={() => router.push('/settings')}
            style={styles.headerButton}
          >
            <Ionicons name="settings-outline" size={24} color={colors.textSecondary} />
          </PressableScale>
        </View>
      )}

      {modern ? (
        <View
          style={[styles.pager, styles.pagerModern]}
          pointerEvents="none"
          onLayout={(event: LayoutChangeEvent) => {
            setSlotTop(Math.floor(event.nativeEvent.layout.y));
            setPagerHeight(Math.floor(event.nativeEvent.layout.height));
          }}
        />
      ) : (
        pager
      )}

      {FLASH_DEBUG_AVAILABLE ? (
        <View style={styles.devRow}>
          <Text style={styles.devLabel}>DEV</Text>
          <Text
            style={styles.devLink}
            onPress={() => debugCompleteNextLevel(CASINO_MAPS[active].id)}
            accessibilityRole="button"
          >
            +1 level
          </Text>
          <Text
            style={styles.devLink}
            onPress={() => debugCompleteMap(CASINO_MAPS[active].id)}
            accessibilityRole="button"
          >
            Clear map
          </Text>
          <Text
            style={styles.devLink}
            onPress={debugResetLevelsAndMaps}
            accessibilityRole="button"
          >
            Reset all
          </Text>
        </View>
      ) : null}

      {/* Modern: the marquee's "N of 6" and the peeking neighbour carry the paging. */}
      {modern ? null : (
        <View style={styles.dots} accessibilityLabel={`Casino ${active + 1} of ${CASINO_MAPS.length}`}>
          {CASINO_MAPS.map((map, index) => (
            <PressableScale
              key={map.id}
              accessibilityLabel={map.name}
              onPress={() => listRef.current?.scrollToIndex({ index, animated: true })}
              style={[styles.dot, index === active && styles.dotActive]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

interface MapCardProps {
  readonly map: CasinoMap;
  readonly width: number;
  readonly height: number;
  readonly modern: boolean;
  /** Modern: the whole page this card sits in, and the slot inside it left clear by the header and the foot. */
  readonly page: { readonly width: number; readonly height: number; readonly top: number; readonly bottom: number };
  readonly isActive: boolean;
  readonly isLast: boolean;
  readonly progress: FlashProgress;
  readonly pace: Readonly<Record<string, number>>;
  readonly unlocked: boolean;
  readonly unlockAll: boolean;
  /** The table can be played: all six levels cleared, or the casino was bought. */
  readonly tableOpen: boolean;
  /** Chip price when this is the next casino and can be bought early; null otherwise. */
  readonly price: number | null;
  /** Tap on a buyable lock. Returns false when the lock should just rattle. */
  readonly onUnlock: () => boolean;
  /** Just unlocked: keep the locked look and play the reveal once centred. */
  readonly reveal: boolean;
  readonly onRevealed: () => void;
  readonly onSelectLevel: (level: number) => void;
  readonly onTable: () => void;
  readonly onQuiz: () => void;
}

function MapCard({
  map,
  width,
  height,
  modern,
  page,
  isActive,
  isLast,
  progress,
  pace,
  unlocked,
  unlockAll,
  tableOpen,
  price,
  onUnlock,
  reveal,
  onRevealed,
  onSelectLevel,
  onTable,
  onQuiz,
}: MapCardProps) {
  const reducedMotion = useReducedMotion();
  const rewardsOpened = useDojoStore((state) => state.rewardsOpened);
  const openReward = useDojoStore((state) => state.openReward);
  const deckCover = useSettingsStore((state) => state.deckCover);
  const setDeckCover = useSettingsStore((state) => state.setDeckCover);
  /** The reward pop-up over this card, by slot. */
  const [reward, setReward] = useState<{ slot: RewardSlot } | null>(null);
  /** A painted map: the level tapped for the Play button; null follows the next level to play. */
  const [pickedLevel, setPickedLevel] = useState<number | null>(null);
  const next = nextFlashLevel(progress, map.id);
  // The table opens once the ladder is cleared (or with a casino bought for chips).
  const cleared = next === null;
  const remaining = next === null ? 0 : FLASH_LEVELS_PER_MAP - next + 1;
  const previous = mapById(map.id - 1);
  // Modern: the ladder spans the card face inside its outline.
  const pathWidth = modern ? width - MODERN_CARD_OUTLINE * 2 : width - spacing.md * 2;
  // The ladder is laid out to whatever height is left under the banner — no scrolling.
  const [pathHeight, setPathHeight] = useState(0);

  function onPathLayout(event: LayoutChangeEvent) {
    setPathHeight(Math.floor(event.nativeEvent.layout.height));
  }

  /** A reward on the trail: ready or claimed, it opens its pop-up. Claiming happens there. */
  function onReward(slot: RewardSlot) {
    const state = rewardState(progress, rewardsOpened, map.id, slot);
    if (state === 'locked') {
      return;
    }
    if (state === 'ready') {
      playSound('buttonTap');
      void haptics.lightTap();
    }
    setReward({ slot });
  }

  /** The gift's OK or the bag's Claim: mark it claimed (the bag pays its chips). */
  function claimReward(slot: RewardSlot) {
    const claimed = openReward(map.id, slot);
    if (claimed) {
      playSound(slot === 2 ? 'chipTap' : 'achievementUnlock');
      void haptics.success();
    }
    setReward(null);
  }

  /** The gift's Equip: claim it if it is still waiting, then deal its card back everywhere. */
  function equipReward(slot: RewardSlot) {
    const cover = giftCover(map.id);
    if (rewardState(progress, rewardsOpened, map.id, slot) === 'ready') {
      openReward(map.id, slot);
      playSound('achievementUnlock');
      void haptics.success();
    }
    if (cover) {
      setDeckCover(cover);
    }
    setReward(null);
  }

  // Unlock reveal. The pane and closed lock sit over the whole card; once the
  // card is centred the lock crossfades to the open one with a little pop,
  // then the pane lifts while the ladder and table button fade in beneath.
  const revealing = unlocked && reveal;
  const [revealStage, setRevealStage] = useState<RevealStage>('locked');
  const stage: RevealStage = !unlocked ? 'locked' : !reveal ? 'open' : revealStage;
  const paneOpacity = useSharedValue(unlocked && !reveal ? 0 : 1);
  const lockOpacity = useSharedValue(1);
  const unlockOpacity = useSharedValue(0);
  const lockScale = useSharedValue(1);
  const contentOpacity = useSharedValue(unlocked && !reveal ? 1 : 0);
  const contentScale = useSharedValue(1);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (revealing) {
      return; // the reveal sequence below owns the values
    }
    // Settle instantly: closed pane when locked (or re-locked by a dev reset),
    // ladder showing when already open.
    clearTimers();
    paneOpacity.set(unlocked ? 0 : 1);
    lockOpacity.set(1);
    unlockOpacity.set(0);
    lockScale.set(1);
    contentOpacity.set(unlocked ? 1 : 0);
    contentScale.set(1);
  }, [revealing, unlocked, clearTimers, paneOpacity, lockOpacity, unlockOpacity, lockScale, contentOpacity, contentScale]);

  // Once the revealing card is centred the sequence runs to the end, even if
  // the player swipes on; a second arming while it runs is ignored.
  const armed = revealing && isActive;
  useEffect(() => {
    if (!armed || timersRef.current.length > 0) {
      return;
    }
    const timers = timersRef.current;
    timers.push(
      setTimeout(() => {
        setRevealStage('unlocking');
        playSound('achievementUnlock');
        void haptics.success();
        if (reducedMotion) {
          lockOpacity.set(0);
          unlockOpacity.set(1);
          paneOpacity.set(0);
          contentOpacity.set(1);
          return;
        }
        // The lock springs open and swells; while it is still settling the
        // pane lifts away and the ladder rises into place under it — every
        // part overlaps the next, so the whole thing reads as one motion.
        lockOpacity.set(withTiming(0, { duration: REVEAL_SWAP_MS, easing: Easing.out(Easing.cubic) }));
        unlockOpacity.set(withTiming(1, { duration: REVEAL_SWAP_MS, easing: Easing.out(Easing.cubic) }));
        lockScale.set(
          withSequence(
            withTiming(1.22, { duration: 200, easing: Easing.out(Easing.quad) }),
            withTiming(1.08, { duration: 420, easing: Easing.out(Easing.cubic) }),
          ),
        );
        paneOpacity.set(
          withDelay(REVEAL_LIFT_DELAY_MS, withTiming(0, { duration: REVEAL_LIFT_MS, easing: Easing.inOut(Easing.cubic) })),
        );
        contentScale.set(0.965);
        contentOpacity.set(
          withDelay(REVEAL_LIFT_DELAY_MS, withTiming(1, { duration: REVEAL_LIFT_MS, easing: Easing.out(Easing.cubic) })),
        );
        contentScale.set(
          withDelay(REVEAL_LIFT_DELAY_MS, withTiming(1, { duration: REVEAL_LIFT_MS + 120, easing: Easing.out(Easing.back(1.2)) })),
        );
      }, REVEAL_HOLD_MS),
    );
    timers.push(
      setTimeout(() => {
        timersRef.current = [];
        // Reset for any later reveal; the card reads 'open' from `reveal` dropping.
        setRevealStage('locked');
        onRevealed();
      }, REVEAL_HOLD_MS + REVEAL_LIFT_DELAY_MS + REVEAL_LIFT_MS + 120),
    );
  }, [armed, reducedMotion, onRevealed, paneOpacity, lockOpacity, unlockOpacity, lockScale, contentOpacity, contentScale]);

  const paneStyle = useAnimatedStyle(() => ({ opacity: paneOpacity.value }));
  const lockStyle = useAnimatedStyle(() => ({
    opacity: lockOpacity.value,
    transform: [{ scale: lockScale.value }],
  }));
  const unlockStyle = useAnimatedStyle(() => ({
    opacity: unlockOpacity.value,
    transform: [{ scale: lockScale.value }],
  }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ scale: contentScale.value }],
  }));

  const locked = stage === 'locked';
  const lockLabel =
    `${map.name} locked — finish level ${FLASH_LEVELS_PER_MAP} at ${previous?.name ?? 'the previous casino'}` +
    (price !== null ? ` or unlock for ${formatChips(price)} chips` : '');

  // The open table breathes a soft gold glow so it's the obvious next tap.
  const pulse = useSharedValue(0);
  const playable = stage === 'open' && tableOpen;
  const toGo = `${remaining} more level${remaining === 1 ? '' : 's'}`;

  /** A tap on the closed table says what opens it. */
  function explainTable() {
    void haptics.warning();
    Alert.alert(
      'Table locked',
      `Clear all ${FLASH_LEVELS_PER_MAP} levels at ${map.name} to open its table. ${toGo[0].toUpperCase()}${toGo.slice(1)} to go.`,
    );
  }
  useEffect(() => {
    if (playable && !reducedMotion) {
      pulse.set(
        withRepeat(
          withSequence(
            withTiming(1, { duration: PULSE_MS, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: PULSE_MS, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          true,
        ),
      );
    } else {
      cancelAnimation(pulse);
      pulse.set(playable ? 0.6 : 0);
    }
    return () => cancelAnimation(pulse);
  }, [playable, reducedMotion, pulse]);
  const pulseStyle = useAnimatedStyle(() => ({
    shadowOpacity: 0.25 + pulse.value * 0.6,
    shadowRadius: 8 + pulse.value * 10,
    transform: [{ scale: 1 + pulse.value * 0.015 }],
  }));

  // Tapping a lock that can't open yet rattles it side to side. The next
  // casino in line offers its chip price first.
  const shakeX = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));

  function rattleLock() {
    if (price !== null && onUnlock()) {
      return;
    }
    void haptics.warning();
    if (reducedMotion) {
      return;
    }
    shakeX.set(
      withSequence(
        withTiming(-10, { duration: 55 }),
        withTiming(10, { duration: 70 }),
        withTiming(-7, { duration: 70 }),
        withTiming(7, { duration: 70 }),
        withTiming(-3, { duration: 60 }),
        withTiming(0, { duration: 60 }),
      ),
    );
  }

  if (modern) {
    const faceWidth = width - MODERN_CARD_OUTLINE * 2;
    const faceHeight = height - MODERN_CARD_OUTLINE * 2;
    const levelsLabel = `${remaining} level${remaining === 1 ? '' : 's'}`;
    const status = locked
      ? `Locked · finish ${previous?.name ?? 'the previous casino'}`
      : cleared
        ? `All ${FLASH_LEVELS_PER_MAP} levels cleared · max bet ${formatChips(map.maxBet)}`
        : tableOpen
          ? `${levelsLabel} to clear · max bet ${formatChips(map.maxBet)}`
          : `Clear ${toGo} to open the table`;
    const lockPaneNode =
      stage !== 'open' ? (
        <Animated.View style={[styles.lockPane, styles.lockPaneModern, paneStyle]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lockLabel}
            disabled={!locked}
            hitSlop={spacing.md}
            onPress={rattleLock}
          >
            <Animated.View style={[styles.lockBody, shakeStyle]}>
              <View style={styles.lockBadge}>
                <AnimatedImage
                  source={appAssets.icons.lock}
                  style={[styles.lockIcon, lockStyle]}
                  contentFit="contain"
                />
                <AnimatedImage
                  source={appAssets.icons.unlock}
                  style={[styles.lockIcon, styles.lockIconOver, unlockStyle]}
                  contentFit="contain"
                />
              </View>
              {!locked ? (
                <Text style={styles.lockTextModern}>UNLOCKED</Text>
              ) : (
                <>
                  {/* The honest way in first; the chips are the shortcut. */}
                  {price !== null ? <Text style={styles.lockOrModern}>Two ways in</Text> : null}
                  <Text style={styles.lockHintModern}>
                    {price !== null ? '1 · ' : ''}Clear all {FLASH_LEVELS_PER_MAP} levels at{' '}
                    {previous?.name ?? 'the previous casino'} · free
                  </Text>
                  {price !== null ? (
                    <>
                      <Text style={styles.lockOrModern}>or</Text>
                      <Text style={styles.lockHintModern}>2 · Pay chips you win at the tables</Text>
                      <View style={styles.lockPriceModern}>
                        <Text style={styles.lockTextModern}>PAY {formatChips(price)} CHIPS</Text>
                      </View>
                    </>
                  ) : null}
                </>
              )}
            </Animated.View>
          </Pressable>
        </Animated.View>
      ) : null;
    const rewardSheet = reward ? (
      <RewardRevealSheet
        visible
        map={map}
        slot={reward.slot}
        claimed={rewardsOpened.has(rewardKey(map.id, reward.slot))}
        equipped={reward.slot === 1 && giftCover(map.id) === deckCover && rewardsOpened.has(rewardKey(map.id, 1))}
        onClaim={() => claimReward(reward.slot)}
        onEquip={() => equipReward(reward.slot)}
        onClose={() => setReward(null)}
      />
    ) : null;

    if (hasPaintedMap(map)) {
      // A painted map fills the page; the header and the Play button are pinned over it.
      const picked = pickedLevel !== null && isFlashLevelUnlocked(progress, map.id, pickedLevel) ? pickedLevel : null;
      const selected = unlockAll && pickedLevel !== null ? pickedLevel : (picked ?? next ?? FLASH_LEVELS_PER_MAP);
      const selectedTitle = trainingLevelsForMap(map.id).find((spec) => spec.level === selected)?.title ?? '';
      return (
        <View style={[styles.paintedPage, { width: page.width, height: page.height }]}>
          <PaintedScene map={map} width={page.width} height={page.height} />
          {!locked ? (
            <Animated.View style={[StyleSheet.absoluteFill, contentStyle]} pointerEvents="box-none">
              <PaintedLevelPath
                map={map}
                progress={progress}
                rewardsOpened={rewardsOpened}
                onReward={onReward}
                width={page.width}
                height={page.height}
                selected={selected}
                onSelect={(level) => {
                  void haptics.lightTap();
                  setPickedLevel(level);
                }}
                interactive={stage === 'open'}
                unlockAll={unlockAll}
                tableOpen={tableOpen}
                onTable={tableOpen ? onTable : explainTable}
              />
            </Animated.View>
          ) : null}
          {lockPaneNode}

          <LinearGradient
            colors={['#7B1E2B', '#3F0D16']}
            style={[styles.paintedPlate, { top: page.top }]}
            pointerEvents="none"
          >
            <Text style={styles.paintedTitle} numberOfLines={1} adjustsFontSizeToFit>
              {map.name.toUpperCase()}
            </Text>
            <Text style={styles.paintedSub} numberOfLines={1} adjustsFontSizeToFit>
              {status.toUpperCase()}
            </Text>
          </LinearGradient>

          {stage === 'open' ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`Play level ${selected}, ${selectedTitle}`}
              onPress={() => onSelectLevel(selected)}
              style={[styles.paintedPlay, { bottom: page.bottom + spacing.md }]}
            >
              <Text style={styles.paintedPlayTitle}>PLAY LEVEL {selected}</Text>
              <Text style={styles.paintedPlaySub} numberOfLines={1}>
                {selectedTitle}
              </Text>
            </PressableScale>
          ) : null}

          {rewardSheet}
        </View>
      );
    }

    // The card sits in its slot on the page. The ink base shows under the face; the wrapper stays unclipped for its shadow.
    return (
      <View style={{ width: page.width, height: page.height }}>
      <View style={{ position: 'absolute', left: MODERN_PAGER_LEFT, top: page.top, width, height: height + MODERN_CARD_DROP }}>
        <View style={styles.cardModernBase} />
        <View style={[styles.cardModernFace, { height }]}>
          {/* The painted scene fills the face; its chips are the levels, laid live on top. */}
          <DepthScene
            map={map}
            width={faceWidth}
            height={faceHeight}
            inset={SHADOW_BOX_WALL}
            tableOpen={tableOpen && !locked}
          />
          {!locked ? (
            <Animated.View style={[StyleSheet.absoluteFill, contentStyle]} pointerEvents="box-none">
              <DepthLevelPath
                map={map}
                progress={progress}
                rewardsOpened={rewardsOpened}
                onReward={onReward}
                width={faceWidth}
                height={faceHeight}
                inset={SHADOW_BOX_WALL}
                onSelect={onSelectLevel}
                interactive={stage === 'open'}
                unlockAll={unlockAll}
                tableOpen={tableOpen}
                onTable={tableOpen ? onTable : explainTable}
              />
            </Animated.View>
          ) : null}
          <ShadowBoxFrame />

          {lockPaneNode}

          <View style={styles.headModern} pointerEvents="box-none">
            <ArcadeMarquee title={map.name} subtitle={status} subtitleSpacing={1} />
          </View>

          {/* The scene shows through between the marquee and the button. */}
          <View style={styles.pathWrapModern} pointerEvents="none" />

        </View>

        {rewardSheet}
      </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        { width, height, marginRight: isLast ? 0 : CARD_GAP },
        !isActive && styles.cardInactive,
      ]}
    >
      {/* Square art box as tall as the card, centred: the whole skyline shows, sides crop. */}
      <Image
        source={MAP_ART[map.artKey]}
        style={[styles.art, { width: height, height, left: (width - height) / 2 }]}
        contentFit="cover"
      />
      {/* Locked casino: a dark pane and the lock cover the whole card; the
          ladder stays hidden until the previous casino is cleared. The banner
          stays readable above it. */}
      {stage !== 'open' ? (
        <Animated.View style={[styles.lockPane, paneStyle]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lockLabel}
            disabled={!locked}
            hitSlop={spacing.md}
            onPress={rattleLock}
          >
            <Animated.View style={[styles.lockBody, shakeStyle]}>
              <View style={styles.lockBadge}>
                <AnimatedImage
                  source={appAssets.icons.lock}
                  style={[styles.lockIcon, lockStyle]}
                  contentFit="contain"
                />
                <AnimatedImage
                  source={appAssets.icons.unlock}
                  style={[styles.lockIcon, styles.lockIconOver, unlockStyle]}
                  contentFit="contain"
                />
              </View>
              <Text style={styles.lockText}>
                {!locked ? 'Unlocked' : price !== null ? `Unlock · ${formatChips(price)}` : 'Table locked'}
              </Text>
            </Animated.View>
          </Pressable>
        </Animated.View>
      ) : null}

      <View style={styles.banner}>
        <View style={styles.nameRow}>
          {locked ? <Ionicons name="lock-closed" size={16} color={colors.textSecondary} /> : null}
          <Text style={styles.mapName} numberOfLines={1}>
            {map.name}
          </Text>
        </View>

        {cleared && !locked && FEATURES.mapCardQuiz ? (
          <View style={styles.modeRow}>
            <PressableScale
              accessibilityLabel={`Quiz mode at ${map.name}`}
              onPress={onQuiz}
              style={[styles.modeButton, styles.modeButtonQuiz]}
            >
              <Ionicons name="flash" size={16} color={colors.goldBright} />
              <Text style={[styles.modeButtonText, styles.modeButtonQuizText]}>Quiz</Text>
            </PressableScale>
          </View>
        ) : (
          <Text style={styles.meta} numberOfLines={1}>
            {locked
              ? `Finish level ${FLASH_LEVELS_PER_MAP} at ${previous?.name ?? 'the previous casino'}`
              : cleared
                ? `All ${FLASH_LEVELS_PER_MAP} levels cleared · max bet ${formatChips(map.maxBet)}`
                : tableOpen
                  ? `${remaining} level${remaining === 1 ? '' : 's'} to clear · max bet ${formatChips(map.maxBet)}`
                  : `Clear ${toGo} to open the table`}
          </Text>
        )}
      </View>

      <View style={styles.pathWrap} onLayout={onPathLayout}>
        {!locked && pathHeight > 0 ? (
          <Animated.View style={[styles.pathFill, contentStyle]}>
            <LevelPath
              map={map}
              progress={progress}
              pace={pace}
              width={pathWidth}
              height={pathHeight}
              onSelect={onSelectLevel}
              interactive={stage === 'open'}
            />
          </Animated.View>
        ) : null}
      </View>

      {/* The table button runs edge to edge along the foot of the card: a
          glowing gold hero once the ladder is cleared, a closed lock before. */}
      {!locked ? (
        <Animated.View style={[contentStyle, styles.tableGlow, pulseStyle]}>
          <PressableScale
            accessibilityLabel={
              tableOpen
                ? `Play blackjack at ${map.name}, max bet ${formatChips(map.maxBet)}`
                : `${map.name} table locked. Clear ${toGo} to open it.`
            }
            onPress={tableOpen ? onTable : explainTable}
            disabled={stage !== 'open'}
            style={[styles.tableButton, !tableOpen && styles.tableLockedModern]}
          >
            <Ionicons name={tableOpen ? 'play' : 'lock-closed'} size={22} color={colors.textOnGold} />
            <View style={styles.tableButtonCopy}>
              <Text style={styles.tableButtonText}>{tableOpen ? 'PLAY TABLE' : 'TABLE LOCKED'}</Text>
              <Text style={styles.tableButtonSub}>
                {tableOpen ? `max bet ${formatChips(map.maxBet)}` : `clear ${toGo} to open`}
              </Text>
            </View>
          </PressableScale>
        </Animated.View>
      ) : null}

      {reward ? (
        <RewardRevealSheet
          visible
          map={map}
          slot={reward.slot}
          claimed={rewardsOpened.has(rewardKey(map.id, reward.slot))}
          equipped={reward.slot === 1 && giftCover(map.id) === deckCover && rewardsOpened.has(rewardKey(map.id, 1))}
          onClaim={() => claimReward(reward.slot)}
          onEquip={() => equipReward(reward.slot)}
          onClose={() => setReward(null)}
        />
      ) : null}
    </View>
  );
}

/** Depth of the shadow-box walls round a map card's scene. */
const SHADOW_BOX_WALL = 11;
const SHADOW_BOX_INNER_RADIUS = 16;

/**
 * The recessed frame over a map's scene: four bevelled walls (dark at the
 * top, lit at the bottom), a gold hairline round the opening, and the walls'
 * shadows falling onto the scene so it reads as set back behind glass.
 */
function ShadowBoxFrame() {
  return (
    <View style={styles.shadowBox} pointerEvents="none">
      <View style={styles.shadowBoxOpening}>
        <LinearGradient colors={['rgba(0,0,0,0.7)', 'rgba(0,0,0,0)']} style={styles.shadowBoxTop} />
        <LinearGradient
          colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.shadowBoxLeft}
        />
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.32)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.shadowBoxRight}
        />
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']} style={styles.shadowBoxBottom} />
      </View>
      <View style={styles.shadowBoxRim} />
    </View>
  );
}

const styles = StyleSheet.create({
  shadowBox: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    borderRadius: radii.xl - MODERN_CARD_OUTLINE,
    borderWidth: SHADOW_BOX_WALL,
    // One colour all round: the frame reads as an even border.
    borderColor: '#2B0D12',
  },
  shadowBoxOpening: {
    flex: 1,
    borderRadius: SHADOW_BOX_INNER_RADIUS,
    borderWidth: 1.5,
    borderColor: 'rgba(242, 196, 69, 0.55)',
    overflow: 'hidden',
  },
  shadowBoxTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 26 },
  shadowBoxLeft: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 18 },
  shadowBoxRight: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 12 },
  shadowBoxBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 22 },
  /** The gold line just inside the card's ink outline. */
  shadowBoxRim: {
    position: 'absolute',
    left: -SHADOW_BOX_WALL,
    top: -SHADOW_BOX_WALL,
    right: -SHADOW_BOX_WALL,
    bottom: -SHADOW_BOX_WALL,
    borderRadius: radii.xl - MODERN_CARD_OUTLINE,
    borderWidth: 2,
    borderColor: colors.arcadeGoldDeep,
  },
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingH,
    paddingVertical: spacing.sm,
  },
  headerSpacer: {
    width: layout.touchTarget,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSizes.title,
    fontWeight: fontWeights.heavy,
  },
  headerButton: {
    width: layout.touchTarget,
    height: layout.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pager: {
    flex: 1,
  },
  card: {
    borderRadius: radii.lg,
    borderWidth: 2,
    borderColor: colors.gold,
    backgroundColor: colors.background,
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    gap: spacing.xs,
    ...shadows.raised,
  },
  cardInactive: {
    opacity: 0.55,
  },
  /** Name + status line: painted above the lock pane so they stay readable. */
  banner: {
    gap: spacing.xs,
    zIndex: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  mapName: {
    color: colors.textPrimary,
    fontSize: fontSizes.subtitle,
    fontWeight: fontWeights.heavy,
    textAlign: 'center',
  },
  /** Casino art fills the card behind the ladder, dimmed to keep the chips legible. */
  art: {
    position: 'absolute',
    top: 0,
    opacity: 0.5,
  },
  meta: {
    color: colors.textSecondary,
    fontSize: fontSizes.caption,
    textAlign: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.goldBright,
    borderWidth: 1.5,
    borderColor: colors.gold,
  },
  modeButtonText: {
    color: colors.textOnGold,
    fontSize: fontSizes.small,
    fontWeight: fontWeights.heavy,
  },
  modeButtonQuiz: {
    backgroundColor: colors.overlayLight,
  },
  modeButtonQuizText: {
    color: colors.goldBright,
  },
  pathWrap: {
    flex: 1,
    minHeight: 0,
  },
  pathFill: {
    flex: 1,
  },
  lockPane: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    zIndex: 2,
  },
  lockBody: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  /** Closed and open locks stack in one slot so they can crossfade. */
  lockBadge: {
    width: 64,
    height: 64,
  },
  lockIcon: {
    width: 64,
    height: 64,
  },
  lockIconOver: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  lockText: {
    color: colors.goldBright,
    fontSize: fontSizes.small,
    fontWeight: fontWeights.heavy,
    letterSpacing: 1,
  },
  tableGlow: {
    shadowColor: colors.goldBright,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  tableButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 58,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.goldBright,
    borderWidth: 2,
    borderColor: colors.gold,
    overflow: 'hidden',
  },
  tableButtonCopy: {
    alignItems: 'center',
  },
  tableButtonText: {
    color: colors.textOnGold,
    fontSize: fontSizes.subtitle,
    fontWeight: fontWeights.heavy,
    letterSpacing: 1.5,
  },
  tableButtonSub: {
    color: colors.textOnGold,
    opacity: 0.75,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.bold,
    letterSpacing: 0.5,
  },
  devRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.lg,
    paddingTop: spacing.sm,
  },
  devLabel: {
    color: colors.textMuted,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.heavy,
    letterSpacing: 1.5,
  },
  devLink: {
    color: colors.warning,
    fontSize: fontSizes.small,
    fontWeight: fontWeights.semibold,
    textDecorationLine: 'underline',
    paddingVertical: spacing.xs,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  dot: {
    width: 22,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderSubtle,
  },
  dotActive: {
    backgroundColor: colors.textPrimary,
  },

  // Modern
  rootModern: {
    backgroundColor: colors.arcadeNight,
  },
  /** Ghost square · marquee · settings square, like the table's HUD. */
  hudModern: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: layout.screenPaddingH,
    paddingVertical: spacing.sm,
  },
  hudMarquee: {
    flex: 1,
  },
  paintedPage: {
    overflow: 'hidden',
    backgroundColor: colors.arcadeNight,
  },
  /** The casino's name on a painted map: a dark-red plate with a thin lighter edge. */
  paintedPlate: {
    position: 'absolute',
    left: MODERN_PAGER_LEFT,
    right: MODERN_PAGER_RIGHT,
    zIndex: 3,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#C2606C',
    paddingVertical: 9,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    overflow: 'hidden',
  },
  paintedTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 1,
  },
  paintedSub: {
    marginTop: 2,
    color: '#FFC93C',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  paintedPlay: {
    position: 'absolute',
    left: MODERN_PAGER_LEFT,
    right: MODERN_PAGER_RIGHT,
    zIndex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#6B4A00',
    borderBottomWidth: 6,
    backgroundColor: '#FFC928',
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  paintedPlayTitle: {
    color: '#2A1B00',
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 1,
  },
  paintedPlaySub: {
    color: '#5A3E00',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  hudSpacer: {
    width: ARCADE_SQUARE,
  },
  pagerModern: {
    marginTop: MODERN_PAGER_TOP,
  },
  cardModernBase: {
    position: 'absolute',
    top: MODERN_CARD_DROP,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radii.xl,
    backgroundColor: colors.arcadeInk,
    shadowColor: colors.overlay,
    shadowOpacity: 0.9,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  cardModernFace: {
    borderRadius: radii.xl,
    borderWidth: MODERN_CARD_OUTLINE,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeNight,
    overflow: 'hidden',
  },
  /** The casino's marquee, painted above the lock pane so it stays readable. */
  headModern: {
    // Inside the frame's opening, the same distance from its top and sides.
    marginTop: SHADOW_BOX_WALL + 8,
    marginHorizontal: SHADOW_BOX_WALL + 8,
    zIndex: 3,
  },
  pathWrapModern: {
    flex: 1,
    minHeight: 0,
    marginTop: 14,
  },
  lockPaneModern: {
    backgroundColor: colors.overlay,
  },
  lockTextModern: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 24,
    letterSpacing: 1,
    color: colors.arcadeGold,
    includeFontPadding: false,
    ...arcadeShadow.deep,
  },
  /** "Unlock by completing all of Luna Luxe Casino's levels" — the way in. */
  lockHintModern: {
    backgroundColor: 'rgba(8, 6, 10, 0.72)',
    borderRadius: radii.sm,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    fontFamily: fonts.mono,
    fontSize: fontSizes.small,
    lineHeight: 19,
    color: colors.arcadeCream,
    textAlign: 'center',
    maxWidth: 240,
    textShadowColor: colors.chipShadow,
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 0,
  },
  /** The closed table: the gold button, dulled. */
  tableLockedModern: {
    opacity: 0.72,
  },
  lockOrModern: {
    fontFamily: fonts.display,
    fontSize: 16,
    letterSpacing: 2,
    color: colors.arcadeMuted,
    includeFontPadding: false,
    textTransform: 'uppercase',
  },
  /** The chip price on its own plaque, so it reads as the tappable shortcut. */
  lockPriceModern: {
    backgroundColor: colors.arcadePlaque,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xxs,
    paddingBottom: spacing.xs,
    shadowColor: colors.arcadeInk,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
});
