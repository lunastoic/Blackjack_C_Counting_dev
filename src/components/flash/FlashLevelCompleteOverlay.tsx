import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { FLASH_LEVELS_PER_MAP } from '../../engine/dojo';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { colors, fontSizes, fontWeights, radii, shadows, spacing } from '../../theme';
import { formatChips } from '../../utils/format';
import { PrimaryButton } from '../common/PrimaryButton';
import { SecondaryButton } from '../common/SecondaryButton';
import { AccuracyRow, AccuracyRows } from '../training/AccuracyRows';

interface FlashLevelCompleteOverlayProps {
  readonly mapName: string;
  readonly level: number;
  /** Stars this run earned. */
  readonly stars: number;
  readonly xpAwarded: number;
  /** Chips the run's new stars paid. */
  readonly chipsAwarded: number;
  /** Right answers a minute on this run (only when it cleared the level). */
  readonly pace?: number | null;
  /** The run's pace beat the level's previous best. */
  readonly paceIsBest?: boolean;
  /** Bests and combo bonus from the run, one line ("New best run · +138 combo chips"). */
  readonly runSummary?: string;
  /** Headline for the clear — "21 in a row." / "10 of 10 checks." */
  readonly title: string;
  /** What comes next — "Next up: Card Groups." */
  readonly body: string;
  /** Exam scorecard (per-kind accuracies), when the level keeps one. */
  readonly scorecard?: readonly AccuracyRow[];
  /** This clear finished the ladder and opened the next casino (`nextMapName`). */
  readonly tableUnlocked: boolean;
  readonly nextMapName?: string;
  /** The whole ladder is done (now or earlier) — the table is open. */
  readonly tableOpen: boolean;
  readonly onNextLevel: () => void;
  readonly onSitAtTable: () => void;
  readonly onQuiz: () => void;
  readonly onLevelMap: () => void;
  readonly onReplay: () => void;
}

/** Results card after a training level is cleared. */
export function FlashLevelCompleteOverlay({
  mapName,
  level,
  stars,
  xpAwarded,
  chipsAwarded,
  pace = null,
  paceIsBest = false,
  runSummary,
  title,
  body,
  scorecard,
  tableUnlocked,
  nextMapName,
  tableOpen,
  onNextLevel,
  onSitAtTable,
  onQuiz,
  onLevelMap,
  onReplay,
}: FlashLevelCompleteOverlayProps) {
  const reducedMotion = useReducedMotion();
  const hasNext = level < FLASH_LEVELS_PER_MAP;

  return (
    <Animated.View
      style={styles.overlay}
      entering={reducedMotion ? undefined : FadeIn.duration(180)}
    >
      <Animated.View
        style={styles.card}
        entering={reducedMotion ? undefined : FadeInDown.duration(240)}
      >
        <Text style={styles.kicker}>LEVEL {level} CLEARED</Text>
        <View style={styles.stars} accessibilityLabel={`${stars} of 3 stars`}>
          {[0, 1, 2].map((index) => (
            <Ionicons
              key={index}
              name={index < stars ? 'star' : 'star-outline'}
              size={34}
              color={index < stars ? colors.goldBright : colors.textMuted}
            />
          ))}
        </View>

        {scorecard && scorecard.length > 0 ? <AccuracyRows rows={scorecard} /> : null}
        {tableUnlocked ? (
          <>
            <Text style={styles.title}>{mapName} table is open</Text>
            <View style={styles.unlockList}>
              {nextMapName ? (
                <UnlockRow icon="lock-open-outline" text={`${nextMapName} unlocked — six new levels to clear.`} />
              ) : null}
              <UnlockRow icon="cash-outline" text="Table — real hands, your chips on the line." />
              <UnlockRow
                icon="options-outline"
                text="≡ menu — switch card glow and strategy hints on or off."
              />
              <UnlockRow icon="flash-outline" text="Quiz — random cards, call the count, beat your best." />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
          </>
        )}
        {xpAwarded > 0 || chipsAwarded > 0 ? (
          <View style={styles.rewards}>
            {chipsAwarded > 0 ? (
              <Text style={styles.chips}>+{formatChips(chipsAwarded)} chips</Text>
            ) : null}
            {xpAwarded > 0 ? <Text style={styles.xp}>+{xpAwarded} XP</Text> : null}
          </View>
        ) : null}
        {pace !== null && pace > 0 ? (
          <View style={styles.paceRow} accessibilityLabel={`Pace ${pace} a minute${paceIsBest ? ', new best' : ''}`}>
            <Ionicons name="speedometer-outline" size={14} color={paceIsBest ? colors.goldBright : colors.textMuted} />
            <Text style={[styles.pace, paceIsBest && styles.paceBest]}>
              {pace}/min{paceIsBest ? ' · new best pace' : ''}
            </Text>
          </View>
        ) : null}

        {runSummary ? (
          <View style={styles.paceRow} accessibilityLabel={runSummary}>
            <Ionicons name="flame" size={14} color={colors.goldBright} />
            <Text style={[styles.pace, styles.paceBest]}>{runSummary}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          {tableOpen ? <PrimaryButton label="Sit at the table" onPress={onSitAtTable} /> : null}
          {tableOpen ? <SecondaryButton label="Quiz mode" onPress={onQuiz} /> : null}
          {hasNext ? (
            tableOpen ? (
              <SecondaryButton label={`Level ${level + 1}`} onPress={onNextLevel} />
            ) : (
              <PrimaryButton label={`Level ${level + 1}`} onPress={onNextLevel} />
            )
          ) : null}
          <SecondaryButton label="Level map" onPress={onLevelMap} />
          <Text style={styles.replay} onPress={onReplay} accessibilityRole="button">
            Replay this level
          </Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

function UnlockRow({
  icon,
  text,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  text: string;
}) {
  return (
    <View style={styles.unlockRow}>
      <Ionicons name={icon} size={18} color={colors.goldBright} />
      <Text style={styles.unlockText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
    zIndex: 40,
  },
  card: {
    width: '88%',
    maxWidth: 380,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderGold,
    backgroundColor: colors.backgroundElevated,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
    ...shadows.overlay,
  },
  kicker: {
    color: colors.goldBright,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.heavy,
    letterSpacing: 2,
  },
  stars: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSizes.title,
    fontWeight: fontWeights.heavy,
    textAlign: 'center',
  },
  body: {
    color: colors.textSecondary,
    fontSize: fontSizes.body,
    textAlign: 'center',
    lineHeight: 22,
  },
  unlockList: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  unlockRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  unlockText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: fontSizes.small,
    lineHeight: 20,
  },
  rewards: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  chips: {
    color: colors.goldBright,
    fontSize: fontSizes.subtitle,
    fontWeight: fontWeights.bold,
  },
  xp: {
    color: colors.success,
    fontSize: fontSizes.subtitle,
    fontWeight: fontWeights.bold,
  },
  paceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  pace: {
    color: colors.textMuted,
    fontSize: fontSizes.small,
    fontWeight: fontWeights.semibold,
    fontVariant: ['tabular-nums'],
  },
  paceBest: {
    color: colors.goldBright,
  },
  actions: {
    alignSelf: 'stretch',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  replay: {
    color: colors.gold,
    fontSize: fontSizes.small,
    fontWeight: fontWeights.semibold,
    textDecorationLine: 'underline',
    textAlign: 'center',
    paddingVertical: spacing.xs,
  },
});
