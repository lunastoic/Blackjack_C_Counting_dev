import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TABLE_FELTS } from '../../../assets/registry';
import { mapById } from '../../../engine/betting/casino';
import {
  CLEAR_STARS,
  DOJO_XP,
  FLASH_LEVELS_PER_MAP,
  flashLevelKey,
  isGateLevel,
  levelAfter,
  levelLabel,
  STAR_COUNT,
  trainingLevelSpec,
} from '../../../engine/dojo';
import { playSound } from '../../../services/audio';
import { haptics } from '../../../services/haptics';
import { useDojoStore } from '../../../stores/dojoStore';
import { useProgressionStore } from '../../../stores/progressionStore';
import type { GameCoreState } from '../../../stores/miniGameCore';
import { colors, fonts } from '../../../theme';
import { formatChips } from '../../../utils/format';
import { FlashLevelCompleteOverlay } from '../../flash/FlashLevelCompleteOverlay';
import { StarBankToast } from '../StarBankToast';
import { LevelClipboard } from './LevelClipboard';
import {
  SimpleButton,
  SimpleClockBar,
  SimpleHeader,
  SimpleNote,
  SimpleProgressLine,
  SimplePrompt,
} from './SimpleLevelParts';
import { SlideCountCheck } from './SlideCountCheck';

/** What the shell reads off a level: every game's spec has it, and an older level's adapter supplies it. */
export interface ShellSpec {
  readonly title: string;
  readonly mission?: readonly [string, string, string];
  readonly tag?: string;
  /** The progress line's label: ROWS, HANDS, CHECKS. */
  readonly unit: string;
  /** Misses a run survives; 0 draws no strike dots. */
  readonly strikes: number;
  /** The dots' label when it is not STRIKES. */
  readonly strikesLabel?: string;
}

/**
 * The run state the shell draws. A game store built on the shared core is
 * one; an older level's screen passes an adapter over its own store.
 */
export type ShellGame = Pick<
  GameCoreState,
  | 'status'
  | 'progress'
  | 'target'
  | 'misses'
  | 'missSerial'
  | 'rightSerial'
  | 'stars'
  | 'starBank'
  | 'outcome'
  | 'clock'
  | 'stagesDone'
  | 'begin'
  | 'keepGoing'
  | 'stopRun'
  | 'finishCountCheck'
  | 'reset'
> & { readonly spec: ShellSpec | null };

/**
 * The screen every hands-on game is drawn in: the casino's suede, a back
 * button and a one-line plaque, one progress line, the clock bar when the
 * game has one, the game's own stage, then its prompt and controls. Before a
 * run it shows the level clipboard; after one, the count check and the
 * level-complete overlay. The game supplies only its stage and controls.
 */
interface SimpleLevelShellProps {
  readonly mapId: number;
  readonly level: number;
  /** The game's store state (it carries the shared core), or an adapter shaped like it. */
  readonly game: ShellGame;
  /** Draw the clock bar (games with a per-answer clock). */
  readonly showClock?: boolean;
  /** The game board, drawn in the middle of the felt while a run is on. */
  readonly children: React.ReactNode;
  /** The line above the controls: "DRAG A TILE INTO EACH GAP". */
  readonly prompt?: string;
  /** The game's controls under the prompt (tile tray, buttons, bins). */
  readonly controls?: React.ReactNode;
  /** The line shown between stages: "BOARD 1 DONE. SOFT TOTALS NEXT." */
  readonly stageDoneLine?: string;
  /** What the third star's stage is, for the keep-going pause. */
  readonly stretchLine?: string;
  /** Why a run ends, for the out-of-strikes panel. */
  readonly failLine?: string;
  /** The failed panel's heading (default OUT OF STRIKES). */
  readonly failTitle?: string;
  /** In place of the strike dots on the progress line, e.g. DEALT 45%. */
  readonly progressRight?: { readonly label: string; readonly value: string };
  /** The level-complete card's headline. */
  readonly completeTitle?: string;
}

export function SimpleLevelShell({
  mapId,
  level,
  game,
  showClock = false,
  children,
  prompt,
  controls,
  stageDoneLine,
  stretchLine,
  failLine,
  failTitle,
  progressRight,
  completeTitle,
}: SimpleLevelShellProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const map = mapById(mapId)!;
  const nextMap = mapById(mapId + 1);
  const { spec, status, progress, target, misses, stars, starBank, outcome, clock, stagesDone } = game;
  const nextLevel = levelAfter(mapId, level);
  const nextSpec = nextLevel === null ? null : trainingLevelSpec(mapId, nextLevel);
  // A table before the boss is part of level 6: its clipboard is the boss's.
  const gate = isGateLevel(mapId, level);
  const ladderLevel = gate ? FLASH_LEVELS_PER_MAP : level;
  const intro = gate ? trainingLevelSpec(mapId, FLASH_LEVELS_PER_MAP) : spec;
  const label = levelLabel(mapId, level);
  const tableOpen = useProgressionStore((progression) => progression.isTableOpen(mapId));
  const starsEarned = useDojoStore((dojo) => dojo.flashLevels[flashLevelKey(mapId, level)] ?? 0);

  // Every miss is heard: the last one differently.
  const missSerial = game.missSerial;
  useEffect(() => {
    if (missSerial === 0 || status === 'idle') {
      return;
    }
    if (status === 'failed') {
      playSound('strikeOut');
      void haptics.error();
    } else {
      playSound('answerWrong');
      void haptics.warning();
    }
    // Only a new miss should sound, not the status changes after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missSerial]);

  const rightSerial = game.rightSerial;
  useEffect(() => {
    if (rightSerial > 0 && status !== 'idle') {
      playSound('answerRight');
      void haptics.lightTap();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightSerial]);

  const bankSerial = starBank?.serial ?? 0;
  useEffect(() => {
    if (bankSerial > 0) {
      playSound('achievementUnlock');
    }
  }, [bankSerial]);

  if (!spec || !intro) {
    return null;
  }

  function openLevelMap() {
    router.dismissTo({ pathname: '/levels/[mapId]', params: { mapId: String(mapId) } });
  }

  const felt = (
    <Image
      source={TABLE_FELTS[map.feltKey] ?? TABLE_FELTS['gray-suede']}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
    />
  );

  if (status === 'idle') {
    return (
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + 12 }]}>
        {felt}
        <View style={styles.shade} pointerEvents="none" />
        <SimpleHeader
          title={map.name}
          sub={`Level ${ladderLevel} of ${FLASH_LEVELS_PER_MAP}`}
          onBack={openLevelMap}
        />
        <LevelClipboard
          level={ladderLevel}
          boss={ladderLevel === FLASH_LEVELS_PER_MAP}
          title={intro.title}
          mission={intro.mission ?? spec.mission ?? []}
          tag={intro.tag ?? spec.tag}
          starsEarned={starsEarned}
          onStart={game.begin}
        />
      </View>
    );
  }

  function renderFoot() {
    if (status === 'cleared') {
      const chips = starBank?.chips ?? 0;
      return (
        <View style={styles.panel}>
          <SimplePrompt tone="right">LEVEL CLEARED {'★'.repeat(CLEAR_STARS)}</SimplePrompt>
          <SimpleNote>
            {chips > 0 ? `+${formatChips(chips)} CHIPS. ` : ''}
            {(stretchLine ?? 'ONE MORE STAGE FOR THE THIRD STAR.').toUpperCase()}
          </SimpleNote>
          <View style={styles.pair}>
            <SimpleButton label="Stop here" onPress={game.stopRun} style={styles.pairButton} />
            <SimpleButton label="Keep going" variant="gold" onPress={game.keepGoing} style={styles.pairButton} />
          </View>
        </View>
      );
    }
    if (status === 'failed') {
      return (
        <View style={styles.panel}>
          <SimplePrompt tone="wrong">{(failTitle ?? 'OUT OF STRIKES').toUpperCase()}</SimplePrompt>
          <SimpleNote>
            {(failLine ?? 'A WRONG MOVE COSTS A STRIKE.').toUpperCase()}
            {stars > 0 ? `  ${'★'.repeat(stars)} BANKED.` : ''}
          </SimpleNote>
          <View style={styles.pair}>
            <SimpleButton label="Level map" onPress={openLevelMap} style={styles.pairButton} />
            <SimpleButton label="Try again" variant="gold" onPress={game.begin} style={styles.pairButton} />
          </View>
        </View>
      );
    }
    if (status === 'feedback') {
      return (
        <View style={styles.panel}>
          <SimplePrompt tone="right">{(stageDoneLine ?? 'STAGE DONE').toUpperCase()}</SimplePrompt>
        </View>
      );
    }
    return (
      <View style={styles.panel}>
        {prompt ? <SimplePrompt>{prompt.toUpperCase()}</SimplePrompt> : null}
        {controls}
      </View>
    );
  }

  const checking = status === 'countCheck' || status === 'levelComplete';

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + PLAY_FOOT_LIFT }]}>
      {felt}
      {BRIGHT_FELTS.has(map.feltKey) ? <View style={styles.shade} pointerEvents="none" /> : null}
      <SimpleHeader title={`Level ${label} · ${spec.title}`} onBack={openLevelMap} />
      {checking ? null : (
        <SimpleProgressLine
          label={spec.unit}
          value={progress}
          target={target}
          stars={stars}
          strikesUsed={misses}
          strikes={spec.strikes}
          strikesLabel={spec.strikesLabel}
          right={progressRight}
        />
      )}
      {showClock && !checking ? <SimpleClockBar clock={clock} paused={status !== 'playing'} /> : null}

      {checking ? (
        <SlideCountCheck onDone={game.finishCountCheck} />
      ) : (
        <>
          <View style={styles.stage}>{children}</View>
          <StarBankToast bank={stars < CLEAR_STARS ? starBank : null} />
          {renderFoot()}
        </>
      )}

      {status === 'levelComplete' ? (
        <FlashLevelCompleteOverlay
          mapName={map.name}
          level={ladderLevel}
          stars={stars}
          xpAwarded={outcome?.firstClear ? DOJO_XP.flashLevel : 0}
          chipsAwarded={outcome?.chipsAwarded ?? 0}
          title={
            completeTitle ??
            (stars >= STAR_COUNT ? 'Every star on this one.' : `${stagesDone} stage${stagesDone === 1 ? '' : 's'} cleared.`)
          }
          body={nextSpec ? `Next up: ${nextSpec.title}.` : 'The table is already open.'}
          tableUnlocked={(outcome?.tableUnlocked ?? false) && nextMap !== undefined}
          nextMapName={nextMap?.name}
          tableOpen={tableOpen}
          onNextLevel={() =>
            router.replace({
              pathname: '/flash/[mapId]/[level]',
              params: { mapId: String(mapId), level: String(nextLevel ?? level) },
            })
          }
          onSitAtTable={() => router.dismissTo({ pathname: '/game/[mapId]', params: { mapId: String(mapId) } })}
          onQuiz={() => router.replace({ pathname: '/quiz/[mapId]', params: { mapId: String(mapId) } })}
          onLevelMap={openLevelMap}
          onReplay={game.reset}
        />
      ) : null}
    </View>
  );
}

/** During play the answer buttons sit this far above the home indicator: in thumb reach, clear of the edge. */
const PLAY_FOOT_LIFT = 44;

/** A stub stage for a game whose board is not built yet. */
export function GamePlaceholder({ name }: { name: string }) {
  return <Text style={styles.placeholder}>{name.toUpperCase()}</Text>;
}

/** Felts too bright for the cream and gold labels: they get the brief's shade during play too. */
const BRIGHT_FELTS: ReadonlySet<string> = new Set(['yellow-suede']);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  shade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlayLight,
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  panel: {
    paddingHorizontal: 20,
    gap: 12,
    minHeight: 96,
    justifyContent: 'flex-end',
  },
  pair: {
    flexDirection: 'row',
    gap: 10,
  },
  pairButton: {
    flex: 1,
  },
  placeholder: {
    fontFamily: fonts.display,
    fontSize: 28,
    color: colors.arcadeCream,
  },
});
