import type {
  CardGroupLevel,
  BetSizeLevel,
  CountStreamLevel,
  DeckEstimateLevel,
  IndexPlayLevel,
  TableCountLevel,
  TrueCountLevel,
} from '../../engine/dojo';

/**
 * Levels retired from the ladder when Europa Ice, Ganymede, Titan and Kepler were rebuilt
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

export const TITAN_INSURANCE_CALL: IndexPlayLevel = {
  mode: 'indexPlay',
  level: 1,
  title: 'Insurance Call',
  brief:
    'The dealer shows an Ace and the true count is shown. Take insurance only at +3 or higher. Two strikes.',
  speed: 'normal',
  plays: 'insurance',
  showTrueCount: true,
  streakTarget: 21,
  strikes: 2,
};

export const TITAN_PLAY_CHANGE_STAGES: IndexPlayLevel = {
  mode: 'indexPlay',
  level: 3,
  title: 'Play Change Stages',
  brief:
    'The top plays first, then all of them, then mixed in with normal hands — so you learn when NOT to change. Eight right per stage for a star.',
  speed: 'normal',
  plays: 'top',
  showTrueCount: true,
  stageLength: 8,
  stages: [{ plays: 'top' }, { plays: 'all' }, { plays: 'mixed' }],
  streakTarget: 16,
  strikes: 2,
};

export const TITAN_CHANGE_OR_NOT: IndexPlayLevel = {
  mode: 'indexPlay',
  level: 4,
  title: 'Change or Not',
  brief:
    'A fast stream of hands, each with its count. About one in three is a special play; the rest follow the normal chart. Two strikes.',
  speed: 'fast',
  plays: 'mixed',
  showTrueCount: true,
  streakTarget: 14,
  strikes: 2,
};

export const TITAN_COUNT_ALONG: TableCountLevel = {
  mode: 'tableCount',
  level: 6,
  title: 'Count-Along',
  brief:
    'Boss. Three players at an eight-deck table on autoplay. Before each hand: the true count, then your bet. When the dealer shows an Ace, call insurance too. 85% clears.',
  speed: 'fast',
  deckCount: 8,
  seats: 3,
  play: 'strategy',
  cardBudget: 8 * 52,
  checkpoints: 20,
  questions: ['trueCount', 'betUnits'],
  questionOrder: 'paired',
  pass: { minCorrect: 17, maxRunningCountMisses: 3 },
  answerInput: 'entry',
  showDeckScale: false,
  distractions: false,
  exam: false,
  perHand: true,
  insuranceOnAce: true,
};

export const KEPLER_CASINO_SPEED: CardGroupLevel = {
  mode: 'cardGroup',
  level: 1,
  title: 'Casino Speed',
  brief:
    'Single cards and small groups at real dealer speed. Tap the value or total before the fast meter empties. One strike.',
  speed: 'casino',
  groupSizes: [1, 2, 3],
  groupOrder: 'random',
  emphasizeCancellation: false,
  streakTarget: 21,
  strikes: 1,
};

export const KEPLER_DISTRACTION_STAGES: TableCountLevel = {
  mode: 'tableCount',
  level: 3,
  title: 'Distraction Stages',
  brief:
    'A six-deck table. A quiet start, then the chips, sounds and win/loss calls switch on — and for three stars the dealer starts asking you things. Answer, and keep the count.',
  speed: 'fast',
  deckCount: 6,
  seats: 3,
  play: 'strategy',
  cardBudget: 6 * 52,
  checkpoints: 12,
  questions: ['runningCount'],
  questionOrder: 'alternate',
  pass: { minCorrect: 11, maxRunningCountMisses: 1 },
  answerInput: 'entry',
  showDeckScale: false,
  distractions: false,
  exam: false,
  stagedDistractions: true,
};

export const KEPLER_LONG_SHIFT: CountStreamLevel = {
  mode: 'countStream',
  level: 4,
  title: 'Long Shift',
  brief:
    'Two eight-deck shoes back to back at casino speed, the count starting over with the second. Checks come at random about every fifteen cards. One miss ends the shift.',
  speed: 'casino',
  deckCount: 8,
  cardCount: 2 * 8 * 52,
  checkpoints: 36,
  questions: ['runningCount'],
  questionOrder: 'alternate',
  pass: { minCorrect: 36, maxRunningCountMisses: 0 },
  finalCountQuestion: false,
  answerInput: 'entry',
  showDeckScale: false,
  timed: true,
  checkGap: { min: 12, max: 18 },
  shoes: 2,
};
