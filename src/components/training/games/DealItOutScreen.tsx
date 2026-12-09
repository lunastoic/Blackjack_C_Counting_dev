import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  boxesAreEqual,
  canDealRound,
  dealCountLabel,
  dealHeaderLine,
  dealHintLine,
  dealStageDoneLine,
} from '../../../engine/dojo/dealItOut';
import { useDealItOutStore } from '../../../stores/dealItOutStore';
import { colors, fonts } from '../../../theme';
import { SimpleButton, SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';

interface DealItOutScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const PILE_CHIP = 42;
const BOX_CHIP = 36;
const BOX_WIDTH = 72;
const BOX_HEIGHT = 92;
const BOX_GAP = 12;
/** Chips drawn in the pile and in a box; the number beside them says the rest. */
const PILE_CHIPS_SHOWN = 6;
const BOX_CHIPS_SHOWN = 5;
/** A chip let go a little outside the boxes still lands in one. */
const DROP_SLOP = 24;

interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const NO_FRAME: Frame = { x: 0, y: 0, w: 0, h: 0 };

/** The box under a point on screen (-1 for none). The boxes sit in one row, evenly spaced. */
function boxAt(frame: Frame, count: number, x: number, y: number): number {
  'worklet';
  if (frame.w <= 0 || count <= 0) {
    return -1;
  }
  if (x < frame.x - DROP_SLOP || x > frame.x + frame.w + DROP_SLOP) {
    return -1;
  }
  if (y < frame.y - DROP_SLOP || y > frame.y + frame.h + DROP_SLOP) {
    return -1;
  }
  const index = Math.floor((x - frame.x + BOX_GAP / 2) / (BOX_WIDTH + BOX_GAP));
  return Math.max(0, Math.min(count - 1, index));
}

/**
 * Deal It Out: the running count is a pile of chips, each deck left a box.
 * Drag a chip onto a box (or tap the box) until every box holds the same,
 * then lock in. What one box holds is the true count.
 *
 * The pile is drawn with the boxes (in the shell's controls) so a dragged
 * chip passes over them, not under.
 */
export function DealItOutScreen({ mapId, level }: DealItOutScreenProps) {
  const game = useDealItOutStore();
  const { status, spec, stage, puzzle, pile, boxes, result, judging } = game;
  const boxesRef = useRef<View>(null);
  /** The row of boxes on screen, for landing a dragged chip. */
  const boxesFrame = useSharedValue<Frame>(NO_FRAME);
  /** The box a dragged chip is over (-1 for none). */
  const hover = useSharedValue(-1);

  useEffect(() => {
    useDealItOutStore.getState().load(mapId, level);
    return () => {
      useDealItOutStore.getState().reset();
    };
  }, [mapId, level]);

  function measure() {
    boxesRef.current?.measureInWindow((x, y, w, h) => {
      boxesFrame.value = { x, y, w, h };
    });
  }

  function deal(box: number) {
    useDealItOutStore.getState().deal(box);
  }

  const playing = status === 'playing';
  const live = playing && !judging;
  const dealt = boxes.some((held) => held > 0);
  const even = dealt && boxesAreEqual(boxes);
  const shown = Math.min(pile, PILE_CHIPS_SHOWN);

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      stageDoneLine={spec ? dealStageDoneLine(spec.decksByStage, stage) : undefined}
      stretchLine={`One more round, ${spec?.decksByStage[stage + 1] ?? 'more'} decks, for the third star.`}
      failLine="Lock in only when every box is equal and the pile can't go round again."
      controls={
        puzzle ? (
          <View style={styles.wrap}>
            <Text style={styles.header} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {dealHeaderLine(puzzle)}
            </Text>

            <View style={styles.pile}>
              <View style={styles.pileChips}>
                {Array.from({ length: Math.max(0, shown - 1) }, (_, index) => (
                  <Chip key={index} size={PILE_CHIP} style={index > 0 ? styles.pileOverlap : undefined} />
                ))}
                {pile > 0 ? (
                  <DragChip
                    overlap={shown > 1}
                    enabled={live}
                    pile={pile}
                    boxCount={boxes.length}
                    boxesFrame={boxesFrame}
                    hover={hover}
                    onPickUp={measure}
                    onDrop={deal}
                  />
                ) : null}
              </View>
              <Text style={styles.pileText}>{pile === 0 ? 'PILE EMPTY' : `${pile} LEFT`}</Text>
            </View>

            <View style={styles.arrow}>
              <Ionicons name="arrow-down" size={24} color={colors.arcadeGold} />
            </View>

            <View ref={boxesRef} onLayout={measure} style={styles.boxes}>
              {boxes.map((held, index) => (
                <DeckBox
                  key={index}
                  index={index}
                  held={held}
                  canDeal={live && pile > 0}
                  canTake={live && held > 0}
                  solved={judging && result?.right === true}
                  hover={hover}
                  onDeal={() => deal(index)}
                  onTake={() => useDealItOutStore.getState().takeBack(index)}
                />
              ))}
            </View>

            <Text
              style={[styles.line, result ? (result.right ? styles.lineRight : styles.lineWrong) : null]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              accessibilityLiveRegion="polite"
            >
              {result ? result.line : dealHintLine(puzzle, pile, boxes)}
            </Text>

            <View style={styles.buttons}>
              <SimpleButton
                label="Deal a round"
                onPress={() => useDealItOutStore.getState().dealRound()}
                disabled={!live || !canDealRound(pile, boxes)}
                style={styles.button}
                accessibilityLabel="Deal a round: one chip into every box"
              />
              <SimpleButton
                label={even ? `Lock in ${dealCountLabel(boxes[0])}` : 'Lock in'}
                variant="gold"
                onPress={() => useDealItOutStore.getState().lockIn()}
                disabled={!live || !dealt}
                style={styles.button}
                accessibilityLabel={
                  even ? `Lock in a true count of ${dealCountLabel(boxes[0])}` : 'Lock in the true count'
                }
              />
            </View>
          </View>
        ) : null
      }
    >
      {playing || !puzzle ? null : (
        <View style={styles.summary}>
          <SimpleNote>{dealHeaderLine(puzzle)}</SimpleNote>
          {result ? <SimpleNote tone={result.right ? 'right' : 'wrong'}>{result.line}</SimpleNote> : null}
        </View>
      )}
    </SimpleLevelShell>
  );
}

/** A chip: gold with a dark ring. */
function Chip({ size, style }: { size: number; style?: React.ComponentProps<typeof View>['style'] }) {
  return (
    <View style={[styles.chip, { width: size, height: size, borderRadius: size / 2 }, style]}>
      <View style={[styles.chipRing, { borderRadius: size / 2 }]} />
    </View>
  );
}

interface DragChipProps {
  /** It sits over the chip before it in the pile. */
  readonly overlap: boolean;
  readonly enabled: boolean;
  readonly pile: number;
  readonly boxCount: number;
  readonly boxesFrame: SharedValue<Frame>;
  readonly hover: SharedValue<number>;
  readonly onPickUp: () => void;
  readonly onDrop: (box: number) => void;
}

/** The top chip of the pile: drag it onto a box. Let go anywhere else and it springs back. */
function DragChip({ overlap, enabled, pile, boxCount, boxesFrame, hover, onPickUp, onDrop }: DragChipProps) {
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const lifted = useSharedValue(0);

  const pan = Gesture.Pan()
    .enabled(enabled)
    .minDistance(2)
    .onStart(() => {
      lifted.set(withTiming(1, { duration: 100 }));
      runOnJS(onPickUp)();
    })
    .onUpdate((event) => {
      dx.set(event.translationX);
      dy.set(event.translationY);
      hover.set(boxAt(boxesFrame.value, boxCount, event.absoluteX, event.absoluteY));
    })
    .onEnd((event) => {
      const index = boxAt(boxesFrame.value, boxCount, event.absoluteX, event.absoluteY);
      if (index >= 0) {
        // The chip is in the box now; the next one is already on top of the pile.
        dx.set(0);
        dy.set(0);
        runOnJS(onDrop)(index);
      }
    })
    .onFinalize(() => {
      hover.set(-1);
      lifted.set(withTiming(0, { duration: 120 }));
      if (dx.value !== 0 || dy.value !== 0) {
        dx.set(withSpring(0, { damping: 18, stiffness: 220 }));
        dy.set(withSpring(0, { damping: 18, stiffness: 220 }));
      }
    });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: 1 + lifted.value * 0.15 }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[styles.dragChip, overlap && styles.pileOverlap, style]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Chip pile, ${pile} left`}
        accessibilityHint="Drag a chip onto a deck box, or tap a box"
      >
        <Chip size={PILE_CHIP} style={styles.chipLifted} />
      </Animated.View>
    </GestureDetector>
  );
}

interface DeckBoxProps {
  readonly index: number;
  /** Chips in the box. */
  readonly held: number;
  readonly canDeal: boolean;
  readonly canTake: boolean;
  /** Lit after a right lock-in. */
  readonly solved: boolean;
  readonly hover: SharedValue<number>;
  readonly onDeal: () => void;
  readonly onTake: () => void;
}

function DeckBox({ index, held, canDeal, canTake, solved, hover, onDeal, onTake }: DeckBoxProps) {
  const ring = useAnimatedStyle(() => ({ opacity: hover.value === index ? 1 : 0 }));
  const name = `Deck ${index + 1}`;
  return (
    <View style={styles.column}>
      <Pressable
        onPress={onDeal}
        disabled={!canDeal}
        accessibilityRole="button"
        accessibilityLabel={`${name} box, holds ${held} ${held === 1 ? 'chip' : 'chips'}`}
        accessibilityHint="Puts one chip from the pile in this box"
        accessibilityState={{ disabled: !canDeal }}
        style={({ pressed }) => [styles.box, solved && styles.boxSolved, pressed && styles.boxPressed]}
      >
        <Animated.View style={[styles.boxRing, ring]} pointerEvents="none" />
        {Array.from({ length: Math.min(held, BOX_CHIPS_SHOWN) }, (_, chip) => (
          <Chip key={chip} size={BOX_CHIP} style={[styles.boxChip, { bottom: 6 + chip * 8 }]} />
        ))}
      </Pressable>
      <Text style={styles.boxLabel}>{name.toUpperCase()}</Text>
      <Text style={[styles.boxCount, solved && styles.lineRight]}>{dealCountLabel(held)}</Text>
      <Pressable
        onPress={onTake}
        disabled={!canTake}
        accessibilityRole="button"
        accessibilityLabel={`Take one chip back from ${name}`}
        accessibilityState={{ disabled: !canTake }}
        style={({ pressed }) => [styles.minus, pressed && styles.boxPressed, !canTake && styles.minusOff]}
      >
        <Ionicons name="remove" size={24} color={colors.arcadeCream} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
  },
  header: {
    alignSelf: 'stretch',
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 26,
    letterSpacing: 2,
    color: colors.arcadeGold,
    textAlign: 'center',
    includeFontPadding: false,
    textShadowColor: colors.overlayLight,
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 0,
  },
  pile: {
    minWidth: 220,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 3,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    // The dragged chip passes over everything below the pile.
    zIndex: 5,
  },
  pileChips: {
    flexDirection: 'row',
    alignItems: 'center',
    height: PILE_CHIP,
  },
  pileOverlap: {
    marginLeft: -26,
  },
  pileText: {
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 24,
    letterSpacing: 1,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  dragChip: {
    // A touch target of 44 around a 42 chip.
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  chip: {
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGold,
    padding: 4,
  },
  chipRing: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.arcadeGoldDeep,
  },
  chipLifted: {
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  arrow: {
    alignItems: 'center',
    height: 24,
  },
  boxes: {
    flexDirection: 'row',
    gap: BOX_GAP,
  },
  column: {
    width: BOX_WIDTH,
    alignItems: 'center',
    gap: 3,
  },
  box: {
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
    borderWidth: 3,
    borderTopWidth: 0,
    borderBottomWidth: 7,
    borderColor: colors.arcadeInk,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    backgroundColor: colors.simpleSlot,
    marginBottom: 3,
  },
  boxSolved: {
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGoldEdge,
  },
  boxPressed: {
    backgroundColor: colors.arcadeGoldTint,
  },
  boxRing: {
    position: 'absolute',
    top: 0,
    left: -3,
    right: -3,
    bottom: -7,
    borderWidth: 3,
    borderTopWidth: 0,
    borderColor: colors.arcadeGold,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    backgroundColor: colors.arcadeGoldTint,
  },
  boxChip: {
    position: 'absolute',
    left: (BOX_WIDTH - 6 - BOX_CHIP) / 2,
  },
  boxLabel: {
    fontFamily: fonts.display,
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: 2,
    color: colors.simpleDim,
    includeFontPadding: false,
  },
  boxCount: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 26,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  minus: {
    width: BOX_WIDTH,
    height: 44,
    borderRadius: 12,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minusOff: {
    opacity: 0.4,
  },
  line: {
    alignSelf: 'stretch',
    height: 24,
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 24,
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
  buttons: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 6,
  },
  button: {
    flex: 1,
  },
  summary: {
    alignSelf: 'stretch',
    gap: 10,
  },
});
