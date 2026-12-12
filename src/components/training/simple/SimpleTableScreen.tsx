import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BET_SPREAD_MAX } from '../../../engine/betting/betRamp';
import { activeHand, RoundState } from '../../../engine/blackjack/round';
import { PlayerAction } from '../../../engine/blackjack/rules';
import { Card } from '../../../engine/cards/card';
import { CLEAR_STARS, DECISION, HEAT_LIMIT, QuestionKind, ShoeRunLevel, ShoeRunScore, STAR_COUNT } from '../../../engine/dojo';
import { evaluateCards } from '../../../engine/hand/evaluate';
import { indexPlayFor } from '../../../engine/strategy/indexPlays';
import { recommendForHand } from '../../../engine/strategy/recommend';
import { useCardBack } from '../../../hooks/useCardBack';
import { playSound } from '../../../services/audio';
import type { GameStatus } from '../../../stores/miniGameCore';
import { ShoeRunQuestion, ShoeRunVerdict, useShoeRunStore } from '../../../stores/shoeRunStore';
import { colors, fonts } from '../../../theme';
import { formatCount } from '../../../utils/countCoach';
import { CARD_ASPECT, cardCornerRadius } from '../../game/PlayingCard';
import { CardFace } from '../CardFace';
import { TrainingMeter } from '../TrainingMeter';
import { SimpleButton, SimpleNote } from './SimpleLevelParts';
import { ShellGame, SimpleLevelShell } from './SimpleLevelShell';
import { SlotReel } from './SlotReel';

interface SimpleTableScreenProps {
  readonly mapId: number;
  readonly level: number;
}

const ACTION_ROWS: readonly (readonly PlayerAction[])[] = [
  ['hit', 'stand'],
  ['double', 'split'],
];

const ACTION_LABEL: Readonly<Record<PlayerAction, string>> = {
  hit: 'Hit',
  stand: 'Stand',
  double: 'Double',
  split: 'Split',
};

const KIND_LABEL = { count: 'COUNTS', bet: 'BETS', insurance: 'INSURANCE', play: 'PLAYS' } as const;

const ASK: Readonly<Record<QuestionKind, string>> = {
  runningCount: 'Running count?',
  decksRemaining: 'Decks left?',
  trueCount: 'True count?',
  betUnits: 'Your bet, in units?',
  insurance: 'Insurance?',
};

const CARD_WIDTH = 64;
const SPLIT_CARD_WIDTH = 54;
/** The widest a fan of cards may spread. */
const FAN_WIDTH = 300;
const SPLIT_FAN_WIDTH = 140;

const noop = () => {};

function units(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded}U`;
}

function percent(share: number): number {
  return Math.round(share * 100);
}

/** The reel's range and resting value for each kind of count check. */
function reelRange(kind: QuestionKind, deckCount: number): { min: number; max: number; step: number; rest: number } {
  switch (kind) {
    case 'decksRemaining':
      return { min: 0.5, max: deckCount, step: 0.5, rest: deckCount / 2 };
    case 'betUnits':
      return { min: 1, max: BET_SPREAD_MAX, step: 1, rest: 1 };
    case 'trueCount':
      return { min: -20, max: 20, step: 1, rest: 0 };
    default:
      return { min: -40, max: 40, step: 1, rest: 0 };
  }
}

function formatCheck(kind: QuestionKind, value: number): string {
  if (kind === 'decksRemaining' || kind === 'betUnits') {
    return String(value);
  }
  return value === 0 ? '0' : formatCount(value);
}

/**
 * The played table of every map (each level 5, and the bosses that are a
 * shoe run), drawn in the simple shell over the shoe-run store: the dealer's
 * cards and yours on the felt, one verdict line, and one control at a time:
 * the count check, the bet, insurance, the plays, the next hand.
 */
export function SimpleTableScreen({ mapId, level }: SimpleTableScreenProps) {
  const state = useShoeRunStore();
  const { spec, status, round, question, verdict, heat, hands, score, stars, calls, backedOff, checksAsked, questionAt } =
    state;

  /** The running count reel keeps its number from check to check; the others start at rest. */
  const [countValue, setCountValue] = useState(0);
  const [otherValue, setOtherValue] = useState(0);
  const [betUnits, setBetUnits] = useState(1);

  useEffect(() => {
    useShoeRunStore.getState().load(mapId, level);
    return () => {
      useShoeRunStore.getState().reset();
    };
  }, [mapId, level]);

  // A new check rests the reel (except the running count's); a new run rests everything.
  const [seenCheck, setSeenCheck] = useState(checksAsked);
  if (seenCheck !== checksAsked) {
    setSeenCheck(checksAsked);
    if (checksAsked < seenCheck) {
      setCountValue(0);
      setBetUnits(1);
    }
    if (question && question.kind !== 'runningCount' && spec) {
      setOtherValue(reelRange(question.kind, spec.deckCount).rest);
    }
  }

  // The open check's clock, stable across re-renders so the bar never restarts.
  const checkMeter = useMemo(
    () => (questionAt !== null ? { fill: 1, at: questionAt, draining: true } : null),
    [questionAt],
  );

  if (!spec) {
    return null;
  }

  const rightCalls = calls.filter((call) => call.right).length;
  const wrongCalls = calls.length - rightCalls;
  const accuracy = calls.length ? percent(rightCalls / calls.length) : null;
  const finalAccuracy = percent(score?.accuracy ?? 0);
  const over = status === 'done';

  let shellStatus: GameStatus = 'playing';
  if (status === 'idle') {
    shellStatus = 'idle';
  } else if (over) {
    shellStatus = stars >= CLEAR_STARS ? 'levelComplete' : 'failed';
  }

  const game: ShellGame = {
    spec: { ...spec, unit: 'HAND', strikes: 0 },
    status: shellStatus,
    progress: Math.min(hands, spec.hands),
    target: spec.hands,
    misses: 0,
    missSerial: wrongCalls,
    rightSerial: rightCalls,
    stars: over ? stars : 0,
    starBank: null,
    outcome: state.outcome,
    clock: null,
    stagesDone: 0,
    begin: () => {
      playSound('shuffle');
      state.begin();
    },
    keepGoing: noop,
    stopRun: noop,
    finishCountCheck: noop,
    reset: state.reset,
  };

  const hand = round ? activeHand(round) : null;
  const dealerUp = round?.dealerHand.cards[1];
  const indexSpot =
    spec.indexPlays && hand && dealerUp && round?.playerHands.length === 1
      ? indexPlayFor(hand.cards, dealerUp.rank)
      : null;
  // The book play lights up, except on a graded table (the book play is the test) and on an index spot.
  const hintsOn = spec.hints ?? !spec.gradeMoves;
  const hint =
    hintsOn && status === 'play' && hand && dealerUp && !indexSpot
      ? recommendForHand(
          hand,
          dealerUp.rank,
          { canDouble: state.canAct('double'), canSplit: state.canAct('split') },
          spec.deckCount,
        ).preferredAction
      : null;

  function act(action: PlayerAction) {
    // A graded play is heard as right or wrong by the shell; an ungraded one just clicks.
    if (!spec?.gradeMoves) {
      playSound('buttonTap');
    }
    state.act(action);
  }

  let prompt: string | undefined;
  let controls: React.ReactNode;
  switch (status) {
    case 'question':
      if (question) {
        const reelValue = question.kind === 'runningCount' ? countValue : otherValue;
        prompt = ASK[question.kind];
        controls = (
          <CheckControls
            question={question}
            spec={spec}
            value={reelValue}
            onChange={question.kind === 'runningCount' ? setCountValue : setOtherValue}
            onAnswer={state.answer}
          />
        );
      }
      break;
    case 'bet':
      if (spec.betting) {
        prompt = 'Your bet?';
        controls = (
          <View style={styles.controls}>
            <SimpleNote>
              TRUE COUNT, ROUNDED DOWN, MINUS ONE · 1 TO {BET_SPREAD_MAX} UNITS
              {spec.walk ? ' · WALK AT −2 OR LOWER' : ''}
            </SimpleNote>
            <SlotReel
              value={betUnits}
              onChange={setBetUnits}
              onLockIn={() => state.placeBet(betUnits)}
              min={1}
              max={BET_SPREAD_MAX}
              format={String}
              lockLabel="Bet"
              accessibilityLabel="Your bet, in units"
            />
            {spec.walk ? (
              <SimpleButton
                label="Walk away"
                onPress={() => state.placeBet(0)}
                accessibilityLabel="Walk away from this shoe"
              />
            ) : null}
          </View>
        );
      } else {
        prompt = 'Stay or leave?';
        controls = (
          <View style={styles.controls}>
            <SimpleNote>LEAVE THE TABLE AT A TRUE COUNT OF −2 OR LOWER</SimpleNote>
            <View style={styles.pair}>
              <SimpleButton label="Deal me in" variant="green" large onPress={() => state.placeBet(1)} style={styles.grow} />
              <SimpleButton label="Leave table" large onPress={() => state.placeBet(0)} style={styles.grow} />
            </View>
          </View>
        );
      }
      break;
    case 'insurance':
      prompt = 'Insurance?';
      controls = (
        <View style={styles.pair}>
          <SimpleButton label="Insure" variant="green" large onPress={() => state.decideInsurance(true)} style={styles.grow} />
          <SimpleButton label="Pass" large onPress={() => state.decideInsurance(false)} style={styles.grow} />
        </View>
      );
      break;
    case 'play':
      prompt = indexSpot ? 'Count decides this one' : 'Your play';
      controls = (
        <View style={styles.controls}>
          {ACTION_ROWS.map((row) => (
            <View key={row[0]} style={styles.pair}>
              {row.map((action) => (
                <SimpleButton
                  key={action}
                  label={ACTION_LABEL[action]}
                  variant={hint === action ? 'gold' : 'dark'}
                  disabled={!state.canAct(action)}
                  onPress={() => act(action)}
                  style={styles.grow}
                  accessibilityLabel={hint === action ? `${ACTION_LABEL[action]}, the book play` : undefined}
                />
              ))}
            </View>
          ))}
        </View>
      );
      break;
    case 'result': {
      // Hands are drawn right to left (the first hand sits on the right), so read them that way too.
      const results = state.resolution ? [...state.resolution.hands].reverse().map((entry) => entry.result) : [];
      prompt = results.join(' · ');
      controls = (
        <View style={styles.controls}>
          {state.lastHand ? (
            <SimpleNote>
              THIS HAND {units(state.lastHand.you)}
              {spec.betting ? ` · FLAT BETTOR ${units(state.lastHand.flat)}` : ''}
            </SimpleNote>
          ) : null}
          <SimpleButton label="Next hand" variant="gold" large onPress={state.nextHand} />
        </View>
      );
      break;
    }
    default:
      break;
  }

  const missed = (kind: 'count' | 'play') => calls.filter((call) => call.kind === kind && !call.right).length;
  let failLine = `${finalAccuracy}% RIGHT · ${percent(spec.clearAccuracy)}% CLEARS IT`;
  if (backedOff) {
    failLine = 'THE PIT BOSS SAW THE BET LEAP. CLIMB THE RAMP A STEP OR TWO A HAND.';
  } else if (spec.maxMoveMisses !== undefined && missed('play') > spec.maxMoveMisses) {
    failLine = `TOO MANY BAD MOVES · ${failLine}`;
  } else if (spec.maxCountMisses !== undefined && missed('count') > spec.maxCountMisses) {
    failLine = `TOO MANY WRONG COUNTS · ${failLine}`;
  }

  return (
    <SimpleLevelShell
      mapId={mapId}
      level={level}
      game={game}
      progressRight={{ label: 'RIGHT', value: accuracy === null ? '—' : `${accuracy}%` }}
      prompt={prompt}
      controls={controls}
      failTitle={backedOff ? 'Backed off' : 'Not cleared'}
      failLine={failLine}
      completeTitle={`${finalAccuracy}% right${stars >= STAR_COUNT ? ' — flawless.' : '.'}`}
    >
      <View style={styles.stage}>
        {/* The check's clock, draining from full the moment the count is asked. */}
        {status === 'question' && spec.checkTimeMs && checkMeter ? (
          <TrainingMeter key={checkMeter.at} meter={checkMeter} drainMs={spec.checkTimeMs} />
        ) : null}
        {spec.heat ? <HeatBar heat={heat} /> : null}
        <View style={styles.felt}>
          {over ? (
            <ResultRows score={score} spec={spec} you={state.you} flat={state.flat} />
          ) : (
            <>
              {round ? <TableRows round={round} playing={status === 'play'} /> : null}
              {/* Before any call the line is the seat's news ("you sit down at…"), not a verdict. */}
              {verdict ? <VerdictLine verdict={verdict} plain={calls.length === 0} /> : null}
            </>
          )}
        </View>
      </View>
    </SimpleLevelShell>
  );
}

// ---------------------------------------------------------------------------
// The count check: the level's choices, or the reel
// ---------------------------------------------------------------------------

interface CheckControlsProps {
  readonly question: ShoeRunQuestion;
  readonly spec: ShoeRunLevel;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly onAnswer: (value: number) => void;
}

function CheckControls({ question, spec, value, onChange, onAnswer }: CheckControlsProps) {
  const { kind } = question;
  if (kind === 'insurance') {
    return (
      <View style={styles.pair}>
        <SimpleButton label="Insure" variant="green" large onPress={() => onAnswer(DECISION.insure)} style={styles.grow} />
        <SimpleButton label="Pass" large onPress={() => onAnswer(DECISION.noInsurance)} style={styles.grow} />
      </View>
    );
  }
  if (spec.answerInput !== 'entry' && question.choices.length > 0) {
    return (
      <View style={styles.choices}>
        {question.choices.map((choice) => (
          <SimpleButton
            key={choice}
            label={formatCheck(kind, choice)}
            large
            onPress={() => onAnswer(choice)}
            style={styles.grow}
          />
        ))}
      </View>
    );
  }
  const range = reelRange(kind, spec.deckCount);
  return (
    <SlotReel
      value={Math.max(range.min, Math.min(range.max, value))}
      onChange={onChange}
      onLockIn={() => onAnswer(Math.max(range.min, Math.min(range.max, value)))}
      min={range.min}
      max={range.max}
      step={range.step}
      format={(entry) => formatCheck(kind, entry)}
      accessibilityLabel={ASK[kind]}
    />
  );
}

// ---------------------------------------------------------------------------
// The felt: dealer on top, your hand(s) below
// ---------------------------------------------------------------------------

function TableRows({ round, playing }: { round: RoundState; playing: boolean }) {
  const { dealerHand, playerHands, activeHandIndex } = round;
  const holeHidden = !dealerHand.holeRevealed;
  const dealerShown = holeHidden ? dealerHand.cards.slice(1) : dealerHand.cards;
  const dealerTotal = evaluateCards(dealerShown).total;
  const split = playerHands.length > 1;
  const cardWidth = split ? SPLIT_CARD_WIDTH : CARD_WIDTH;

  return (
    <>
      <View style={styles.labelRow} accessible accessibilityLabel={`Dealer shows ${dealerTotal}`}>
        <Text style={styles.seat}>DEALER</Text>
        <Text style={styles.total}>{dealerTotal}</Text>
      </View>
      <Fan cards={dealerHand.cards} width={CARD_WIDTH} maxWidth={FAN_WIDTH} hideFirst={holeHidden} />
      <View style={styles.spacer} />
      {/* The first hand plays first and sits on the right. */}
      <View style={styles.hands}>
        {playerHands.map((entry, index) => {
          const total = evaluateCards(entry.cards).total;
          const live = split && playing && index === activeHandIndex;
          return (
            <View
              key={entry.id}
              style={[styles.hand, split && styles.handSplit, live && styles.handLive]}
              accessible
              accessibilityLabel={`Your hand${split ? ` ${index + 1}` : ''}, ${total}${live ? ', playing now' : ''}`}
            >
              <Fan cards={entry.cards} width={cardWidth} maxWidth={split ? SPLIT_FAN_WIDTH : FAN_WIDTH} />
              <View style={styles.labelRow}>
                <Text style={styles.total}>{total}</Text>
                <Text style={styles.seat}>{entry.isDoubled ? 'YOU · DOUBLED' : 'YOU'}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

interface FanProps {
  readonly cards: readonly Card[];
  readonly width: number;
  readonly maxWidth: number;
  /** The dealer's hole card: drawn face down. */
  readonly hideFirst?: boolean;
}

/** Cards overlapped left to right, squeezed tighter as the hand grows so it never outgrows `maxWidth`. */
function Fan({ cards, width, maxWidth, hideFirst = false }: FanProps) {
  const back = useCardBack();
  const step =
    cards.length > 1 ? Math.max(14, Math.min(width - 10, Math.floor((maxWidth - width) / (cards.length - 1)))) : width;
  const height = Math.round(width / CARD_ASPECT);
  return (
    <View style={styles.fan}>
      {cards.map((card, index) => {
        const shift = index === 0 ? null : { marginLeft: step - width };
        if (hideFirst && index === 0) {
          return (
            <View key={card.id} style={[styles.back, { width, height, borderRadius: cardCornerRadius(width) }]}>
              <Image source={back} style={styles.backImage} contentFit="cover" />
            </View>
          );
        }
        return <CardFace key={card.id} card={card} width={width} style={shift} />;
      })}
    </View>
  );
}

function VerdictLine({ verdict, plain }: { verdict: ShoeRunVerdict; plain: boolean }) {
  if (plain) {
    return <SimpleNote>{verdict.text.toUpperCase()}</SimpleNote>;
  }
  return (
    <SimpleNote tone={verdict.right ? 'right' : 'wrong'}>
      {verdict.right ? '✓ ' : '✗ '}
      {verdict.text.toUpperCase()}
    </SimpleNote>
  );
}

// ---------------------------------------------------------------------------
// Pit boss heat, and the run's results
// ---------------------------------------------------------------------------

function HeatBar({ heat }: { heat: number }) {
  return (
    <View style={styles.heatTrack} accessible accessibilityLabel={`Pit boss heat ${heat} of ${HEAT_LIMIT}`}>
      <View
        style={[styles.heatFill, { width: `${Math.min(100, (heat / HEAT_LIMIT) * 100)}%` }, heat >= 60 && styles.heatHot]}
      />
      <Text style={styles.heatLabel}>PIT BOSS HEAT</Text>
    </View>
  );
}

interface ResultRowsProps {
  readonly score: ShoeRunScore | null;
  readonly spec: ShoeRunLevel;
  readonly you: number;
  readonly flat: number;
}

/** How the run's calls went, by kind. */
function ResultRows({ score, spec, you, flat }: ResultRowsProps) {
  if (!score) {
    return null;
  }
  const kinds = (Object.keys(score.byKind) as (keyof typeof KIND_LABEL)[]).filter((kind) => score.byKind[kind].calls > 0);
  return (
    <View style={styles.results}>
      {kinds.map((kind) => (
        <View key={kind} style={styles.resultRow}>
          <Text style={styles.resultLabel}>{KIND_LABEL[kind]}</Text>
          <Text style={styles.resultValue}>
            {score.byKind[kind].right}/{score.byKind[kind].calls}
          </Text>
        </View>
      ))}
      {spec.betting ? (
        <View style={styles.resultRow}>
          <Text style={styles.resultLabel}>YOU VS FLAT</Text>
          <Text style={styles.resultValue}>
            {units(you)} VS {units(flat)}
          </Text>
        </View>
      ) : null}
      <View style={[styles.resultRow, styles.resultTotal]}>
        <Text style={styles.resultLabel}>OVERALL</Text>
        <Text style={[styles.resultValue, styles.resultStrong]}>{percent(score.accuracy)}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    alignSelf: 'stretch',
    gap: 8,
  },
  felt: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  controls: {
    gap: 10,
  },
  pair: {
    flexDirection: 'row',
    gap: 10,
  },
  choices: {
    flexDirection: 'row',
    gap: 8,
  },
  grow: {
    flex: 1,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  seat: {
    fontFamily: fonts.display,
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: 3,
    color: colors.arcadeCream,
    opacity: 0.85,
    includeFontPadding: false,
  },
  total: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 28,
    color: colors.arcadeGold,
    backgroundColor: colors.arcadePlaque,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: colors.arcadeInk,
    borderRadius: 10,
    paddingHorizontal: 12,
    overflow: 'hidden',
    textAlign: 'center',
    includeFontPadding: false,
  },
  spacer: {
    height: 10,
  },
  hands: {
    flexDirection: 'row-reverse',
    justifyContent: 'center',
    gap: 8,
  },
  hand: {
    alignItems: 'center',
    gap: 8,
  },
  handSplit: {
    padding: 6,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  handLive: {
    borderColor: colors.arcadeGold,
    backgroundColor: colors.arcadeGoldTint,
  },
  fan: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  back: {
    overflow: 'hidden',
    backgroundColor: colors.arcadeCream,
  },
  backImage: {
    width: '100%',
    height: '100%',
  },
  heatTrack: {
    height: 20,
    marginHorizontal: 4,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.simpleStrikeOff,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  heatFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.meterMid,
  },
  heatHot: {
    backgroundColor: colors.meterLow,
  },
  heatLabel: {
    fontFamily: fonts.display,
    fontSize: 13,
    lineHeight: 14,
    letterSpacing: 2,
    color: colors.arcadeCream,
    textAlign: 'center',
    includeFontPadding: false,
  },
  results: {
    alignSelf: 'stretch',
    marginHorizontal: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: colors.arcadeInk,
    backgroundColor: colors.arcadeTileFill,
    gap: 6,
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resultTotal: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 2,
    borderTopColor: colors.arcadeGoldEdge,
  },
  resultLabel: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 20,
    letterSpacing: 2,
    color: colors.arcadeGold,
    includeFontPadding: false,
  },
  resultValue: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 26,
    color: colors.arcadeCream,
    includeFontPadding: false,
  },
  resultStrong: {
    fontSize: 32,
    lineHeight: 34,
    color: colors.arcadeGold,
  },
});
