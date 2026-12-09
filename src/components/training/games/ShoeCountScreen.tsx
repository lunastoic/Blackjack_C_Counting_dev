import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { mapById } from '../../../engine/betting/casino';
import { QuestionKind, speedProfile, TableFrame } from '../../../engine/dojo';
import { useShoeCountStore } from '../../../stores/shoeCountStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { TableStage } from '../TableStage';
import { SimpleNote } from '../simple/SimpleLevelParts';
import { SimpleLevelShell } from '../simple/SimpleLevelShell';
import { SlotReel } from '../simple/SlotReel';

interface ShoeCountScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const EMPTY_TABLE: TableFrame = { seats: [], dealer: null };

const ASK: Readonly<Record<QuestionKind, string>> = {
  runningCount: 'Running count?',
  decksRemaining: 'Decks left?',
  trueCount: 'True count?',
  betUnits: 'Your bet, in units?',
  insurance: 'Insurance?',
};

/** The reel's range for each kind of answer. */
function reelRange(kind: QuestionKind, walk: boolean): { min: number; max: number; step: number } {
  switch (kind) {
    case 'decksRemaining':
      return { min: 0.5, max: 8, step: 0.5 };
    case 'betUnits':
      return { min: walk ? 0 : 1, max: 8, step: 1 };
    default:
      return { min: -30, max: 30, step: 1 };
  }
}

function formatAnswer(kind: QuestionKind, value: number): string {
  if (kind === 'betUnits' && value === 0) {
    return 'WALK';
  }
  if (kind === 'decksRemaining' || kind === 'betUnits') {
    return String(value);
  }
  return value === 0 ? '0' : formatCount(value);
}

/**
 * Shoe Run: a table that deals and plays itself. The player only counts, and
 * answers on the reel when the shoe stops.
 */
export function ShoeCountScreen({ mapId, level }: ShoeCountScreenProps) {
  const game = useShoeCountStore();
  const { spec, plan, frameIndex, phase, stopIndex, askIndex, lastResult, progress, finalRight, checksRight } = game;
  const { width } = useWindowDimensions();
  const map = mapById(mapId)!;
  const [value, setValue] = useState(0);

  useEffect(() => {
    useShoeCountStore.getState().load(mapId, level);
    return () => {
      useShoeCountStore.getState().reset();
    };
  }, [mapId, level]);

  const stop = plan?.stops[stopIndex] ?? null;
  const ask = stop?.asks[askIndex] ?? null;
  const askKind = ask?.kind ?? 'runningCount';

  // A new kind of question starts the reel at that kind's resting value.
  const askKey = `${stopIndex}:${askIndex}`;
  const [seenAsk, setSeenAsk] = useState(askKey);
  if (seenAsk !== askKey) {
    setSeenAsk(askKey);
    if (askKind !== 'runningCount') {
      setValue(askKind === 'trueCount' ? 0 : 1);
    }
  }

  const frame = plan && frameIndex >= 0 ? plan.frames[frameIndex] : null;
  const totalCards = plan?.totalCards ?? 52;
  const dealt = frame ? Math.round((frame.cardsDrawn / totalCards) * 100) : 0;
  const seats = spec?.seats ?? 3;
  const cardWidth = Math.min(44, Math.floor((width - 48) / (seats * 2.1)));
  const range = reelRange(askKind, spec?.walk === true);

  let note: React.ReactNode = <SimpleNote> </SimpleNote>;
  if (phase === 'asking' && stop) {
    note = (
      <View style={[styles.banner, stop.final ? styles.bannerFinal : null]}>
        <Text style={styles.bannerText}>
          {stop.final ? 'SHOE STOPPED · RANDOM CARD' : `CHECK STOP ${progress + 1} OF ${spec?.checks ?? 0}`}
        </Text>
      </View>
    );
  } else if (phase === 'result' && lastResult) {
    note = (
      <SimpleNote tone={lastResult.right ? 'right' : 'wrong'}>
        {lastResult.right
          ? `YES, ${formatAnswer(lastResult.kind, lastResult.correct)}`
          : `IT WAS ${formatAnswer(lastResult.kind, lastResult.correct)}. CARRY ON FROM THERE.`}
      </SimpleNote>
    );
  } else if (phase === 'dealing') {
    note = <SimpleNote>KEEP THE COUNT. IT WILL STOP WITHOUT WARNING.</SimpleNote>;
  }

  const asking = phase === 'asking';
  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      progressRight={{ label: 'DEALT', value: `${dealt}%` }}
      prompt={asking || phase === 'result' ? ASK[askKind] : undefined}
      failTitle={finalRight ? 'Not cleared yet' : 'The count slipped'}
      failLine={
        finalRight
          ? `The final count was right, but only ${checksRight} check stop was. Two stars clear it.`
          : 'The final count has to be right. Run the shoe again.'
      }
      completeTitle="You held the count to the end."
      controls={
        asking || phase === 'result' ? (
          <SlotReel
            value={value}
            onChange={setValue}
            onLockIn={() => game.answer(value)}
            min={range.min}
            max={range.max}
            step={range.step}
            format={(entry) => formatAnswer(askKind, entry)}
            disabled={!asking}
            accessibilityLabel={ASK[askKind]}
          />
        ) : undefined
      }
    >
      <View style={styles.table}>
        <TableStage
          table={frame?.table ?? EMPTY_TABLE}
          seatCount={seats}
          cardWidth={cardWidth}
          speed={spec ? speedProfile(spec.speed).animation : 1}
          distractions={false}
          chipSetKey={map.chipSetKey}
          stake={map.chipDenominations[0]}
          piles={null}
        />
        <View style={styles.trayWrap} pointerEvents="none">
          <View
            style={styles.tray}
            accessibilityRole="image"
            accessibilityLabel={`Discard tray, ${dealt} percent of the shoe dealt`}
          >
            <View
              style={[
                styles.zone,
                {
                  bottom: `${Math.round((spec?.finalZone.min ?? 0.85) * 100)}%`,
                  height: `${Math.round(((spec?.finalZone.max ?? 0.9) - (spec?.finalZone.min ?? 0.85)) * 100)}%`,
                },
              ]}
            />
            <View style={[styles.stack, { height: `${dealt}%` }]} />
          </View>
          <Text style={styles.trayLabel}>{spec?.deckCount ?? 2}-DECK SHOE</Text>
          <Text style={[styles.trayLabel, styles.trayZone]}>RED = STOP ZONE</Text>
        </View>
        {note}
      </View>
    </SimpleLevelShell>
  );
}

const styles = StyleSheet.create({
  table: {
    flex: 1,
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 10,
  },
  trayWrap: {
    position: 'absolute',
    top: 8,
    right: 0,
    alignItems: 'center',
    gap: 2,
  },
  tray: {
    width: 54,
    height: 96,
    borderWidth: 3,
    borderTopWidth: 0,
    borderColor: colors.arcadeInk,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    backgroundColor: colors.simpleSlot,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  stack: {
    backgroundColor: colors.arcadeCream,
    borderTopWidth: 2,
    borderTopColor: colors.arcadeGoldDeep,
  },
  zone: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: colors.arcadeRed,
    zIndex: 1,
    opacity: 0.85,
  },
  trayLabel: {
    fontFamily: fonts.display,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  trayZone: {
    color: colors.meterLow,
  },
  banner: {
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeGoldDeep,
  },
  bannerFinal: {
    backgroundColor: colors.arcadeRedDeep,
  },
  bannerText: {
    fontFamily: fonts.display,
    fontSize: 18,
    letterSpacing: 3,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
});
