import type {
  BetSizeLevel,
  CountStreamLevel,
  DeckEstimateLevel,
  TableCountLevel,
  TrueCountLevel,
} from '../../engine/dojo';

/**
 * Levels retired from the ladder when Europa Ice and Ganymede were rebuilt
 * on their new games. The drills behind them are still in the engine, so their tests keep
 * these as fixtures.
 */

export const EUROPA_DECKS_LEFT: DeckEstimateLevel = {
  mode: 'deckEstimate',
  level: 1,
  title: 'Decks Left',
  brief:
    'Read the discard tray against the shoe and tap how many decks are still to come. One-deck shoes first, then two, then four — a star for each.',
  speed: 'normal',
  shoeSizes: [1],
  precision: 0.5,
  anyPenetration: false,
  showDeckScale: false,
  stageLength: 8,
  stages: [{ shoeSizes: [1] }, { shoeSizes: [2] }, { shoeSizes: [4] }],
  streakTarget: 16,
  strikes: 3,
};

export const EUROPA_DIVISION_STAGES: TrueCountLevel = {
  mode: 'trueCount',
  level: 3,
  title: 'Division Stages',
  brief:
    'True count = running count ÷ decks left, rounded down. Whole decks first, then half decks, then negative counts — eight right each for a star.',
  speed: 'normal',
  halfDecks: false,
  negatives: false,
  cleanDivision: true,
  answerInput: 'choices',
  maxDecks: 1,
  stageLength: 8,
  stages: [
    { maxDecks: 1, halfDecks: false, negatives: false, cleanDivision: true },
    { maxDecks: 2, halfDecks: true, negatives: false, cleanDivision: false },
    { maxDecks: 4, halfDecks: true, negatives: true, cleanDivision: false },
  ],
  streakTarget: 16,
  strikes: 3,
};

export const EUROPA_LIVE_TRUE_COUNT: CountStreamLevel = {
  mode: 'countStream',
  level: 4,
  title: 'Live True Count',
  brief:
    'Cards stream from a two-deck shoe. At each pause, type the decks left, then the true count — both must be right. Eight checks, two misses allowed.',
  speed: 'normal',
  deckCount: 2,
  cardCount: 92,
  checkpoints: 8,
  questions: ['decksRemaining', 'trueCount'],
  questionOrder: 'paired',
  pass: { minCorrect: 6, maxRunningCountMisses: 2 },
  finalCountQuestion: false,
  answerInput: 'entry',
  showDeckScale: false,
  timed: true,
};

export const EUROPA_COUNT_ALONG: TableCountLevel = {
  mode: 'tableCount',
  level: 6,
  title: 'Count-Along',
  brief:
    'Boss. Two players at a four-deck table and the hands play themselves — you just follow every card. Before each hand, call the running count, then the true count. 85% clears.',
  speed: 'normal',
  deckCount: 4,
  seats: 2,
  play: 'strategy',
  cardBudget: 4 * 52,
  checkpoints: 16,
  questions: ['runningCount', 'trueCount'],
  questionOrder: 'paired',
  pass: { minCorrect: 14, maxRunningCountMisses: 2 },
  answerInput: 'entry',
  showDeckScale: false,
  distractions: false,
  exam: false,
  perHand: true,
};

export const GANYMEDE_BET_THE_COUNT: BetSizeLevel = {
  mode: 'betSize',
  level: 1,
  title: 'Bet the Count',
  brief:
    'A true count appears with the bet chart beside it: true count, minus one, from 1 to 8 units. Pick the bet. After ten right the chart hides. Two strikes.',
  speed: 'normal',
  halfDecks: false,
  showRamp: true,
  showTrueCount: true,
  hideRampAfter: 10,
  answerInput: 'choices',
  streakTarget: 21,
  strikes: 2,
};

export const GANYMEDE_RAMP_STAGES: BetSizeLevel = {
  mode: 'betSize',
  level: 3,
  title: 'Ramp Stages',
  brief:
    'True count shown first; then the running count and decks left, so you work the bet out yourself; then half decks. Eight right per stage for a star.',
  speed: 'normal',
  halfDecks: false,
  showRamp: true,
  showTrueCount: true,
  maxDecks: 2,
  answerInput: 'entry',
  stageLength: 8,
  stages: [
    { showTrueCount: true, maxDecks: 2, halfDecks: false },
    { showTrueCount: false, maxDecks: 4, halfDecks: false },
    { showTrueCount: false, maxDecks: 6, halfDecks: true },
  ],
  streakTarget: 16,
  strikes: 2,
};

export const GANYMEDE_COUNT_THEN_BET: CountStreamLevel = {
  mode: 'countStream',
  level: 4,
  title: 'Count, Then Bet',
  brief:
    'Cards stream from a four-deck shoe and no count is shown. At each pause, type your bet. Ten checks, two misses allowed.',
  speed: 'normal',
  deckCount: 4,
  cardCount: 180,
  checkpoints: 10,
  questions: ['betUnits'],
  questionOrder: 'alternate',
  pass: { minCorrect: 8, maxRunningCountMisses: 2 },
  finalCountQuestion: false,
  answerInput: 'entry',
  showDeckScale: false,
  timed: true,
};
