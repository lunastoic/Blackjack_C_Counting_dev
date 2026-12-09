import { defaultRng, fisherYatesShuffle, Rng } from '../shoe/rng';

/**
 * Heat Check — Kepler Fortune's level 4. Things a player might do at the
 * table slide down one at a time; the player drops each into LOOKS NORMAL or
 * GETS NOTICED.
 *
 * Counting is legal, but a casino can ask a counter to stop playing, and it
 * spots counters by how they act. The cover rule the next level grades is the
 * one the bet cards drill: raise a bet by no more than double at a time;
 * lowering is always fine.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type HeatVerdict = 'normal' | 'noticed';

/** The two bins, left to right. */
export const HEAT_BINS: readonly HeatVerdict[] = ['normal', 'noticed'];

export const HEAT_BIN_LABELS: Readonly<Record<HeatVerdict, string>> = {
  normal: 'LOOKS NORMAL',
  noticed: 'GETS NOTICED',
};

/** The small line under each bin's name. */
export const HEAT_BIN_HINTS: Readonly<Record<HeatVerdict, string>> = {
  normal: 'KEEP DOING IT',
  noticed: 'COUNTER BEHAVIOUR',
};

/** A card's sentence is at most this long, and its reason this long. */
export const HEAT_TEXT_MAX = 60;
export const HEAT_WHY_MAX = 80;
/** Between these shares of a deal get noticed. */
export const HEAT_NOTICED_MIN_SHARE = 0.4;
export const HEAT_NOTICED_MAX_SHARE = 0.6;
/** Never more than this many of the same verdict in a row. */
export const HEAT_MAX_RUN = 3;
/** The most a bet can be raised in one hand without drawing eyes: this many times the last bet. */
export const HEAT_RAISE_LIMIT = 2;

export interface HeatCard {
  readonly id: string;
  /** One short sentence, second person. */
  readonly text: string;
  readonly verdict: HeatVerdict;
  /** One short sentence shown after a miss. */
  readonly why: string;
  /** A bet-change card: the bet before and after, in units. */
  readonly from?: number;
  readonly to?: number;
}

/** A bet change, by the cover rule: more than double is noticed; double or less, and any drop, is normal. */
export function heatBetVerdict(from: number, to: number): HeatVerdict {
  return to > from * HEAT_RAISE_LIMIT ? 'noticed' : 'normal';
}

function units(count: number): string {
  return `${count} ${count === 1 ? 'unit' : 'units'}`;
}

/** A bet-change card. Its verdict and its reason come from the cover rule, never by hand. */
function bet(id: string, text: string, from: number, to: number): HeatCard {
  const verdict = heatBetVerdict(from, to);
  const limit = from * HEAT_RAISE_LIMIT;
  const why =
    to < from
      ? 'Lowering a bet never draws eyes. Drop it as far as you like.'
      : verdict === 'noticed'
        ? `${to} is more than double ${from}. From ${units(from)}, stop at ${limit}.`
        : to === limit
          ? `${to} is double ${from}. Doubling is the most you can raise.`
          : `${to} is less than double ${from}. A small raise is fine.`;
  return { id, text, verdict, why, from, to };
}

function noticed(id: string, text: string, why: string): HeatCard {
  return { id, text, verdict: 'noticed', why };
}

function normal(id: string, text: string, why: string): HeatCard {
  return { id, text, verdict: 'normal', why };
}

export const HEAT_CARDS: readonly HeatCard[] = [
  // Bet changes: the doubling rule, on both sides.
  bet('bet-1-2', 'You raise your bet from 1 unit to 2.', 1, 2),
  bet('bet-2-4', 'You raise your bet from 2 units to 4.', 2, 4),
  bet('bet-3-6', 'You raise your bet from 3 units to 6.', 3, 6),
  bet('bet-4-8', 'After a win, you raise your bet from 4 units to 8.', 4, 8),
  bet('bet-2-3', 'You raise your bet from 2 units to 3.', 2, 3),
  bet('bet-4-6', 'You raise your bet from 4 units to 6.', 4, 6),
  bet('bet-1-4', 'You raise your bet from 1 unit to 4 in one hand.', 1, 4),
  bet('bet-2-8', 'You raise your bet from 2 units to 8 in one hand.', 2, 8),
  bet('bet-1-8', 'Your bet goes from 1 unit straight to 8.', 1, 8),
  bet('bet-2-5', 'You raise your bet from 2 units to 5.', 2, 5),
  bet('bet-3-10', 'You push your bet from 3 units up to 10.', 3, 10),
  bet('bet-1-3', 'You raise your bet from 1 unit to 3.', 1, 3),
  bet('bet-4-12', 'You raise your bet from 4 units to 12.', 4, 12),
  bet('bet-8-1', 'You lower your bet from 8 units to 1.', 8, 1),
  bet('bet-6-2', 'You drop your bet from 6 units to 2.', 6, 2),
  bet('bet-4-3', 'You lower your bet from 4 units to 3.', 4, 3),
  bet('bet-5-1', 'After a loss, you lower your bet from 5 units to 1.', 5, 1),

  // Gets noticed.
  noticed(
    'top-after-shuffle',
    'You bet your top bet on the first hand after a shuffle.',
    'A fresh shoe gives no reason to bet big. Start small.',
  ),
  noticed(
    'top-count-turns',
    'You jump to your top bet the second the count turns good.',
    'A sudden jump to the top is what the casino looks for. Climb in steps.',
  ),
  noticed(
    'silent-stare',
    'You sit silent and stare at every card that lands.',
    'Silence and staring look like counting. Relax and look up.',
  ),
  noticed(
    'lips-move',
    'Your lips move as each card hits the felt.',
    'Moving lips show you are counting. Keep the count in your head.',
  ),
  noticed(
    'nodding',
    'You nod along as every card is dealt.',
    'Nodding at each card shows you are counting.',
  ),
  noticed(
    'fingers',
    'You count on your fingers at the edge of the table.',
    'Counting on your fingers is easy to spot. Keep it in your head.',
  ),
  noticed(
    'watch-tray',
    'You never take your eyes off the discard tray.',
    'A glance at the tray is fine. Staring at it gives you away.',
  ),
  noticed(
    'leave-every-drop',
    'You leave the table every single time the count drops.',
    'Walking out at every low count is a pattern the casino sees.',
  ),
  noticed(
    'mid-shoe-only',
    'You only ever sit down in the middle of a shoe.',
    'Always joining mid-shoe looks planned. Some tables do not allow it.',
  ),
  noticed(
    'watch-then-jump',
    'You watch from behind, then jump in mid-shoe with a big bet.',
    'Watching, then jumping in big, is a known counter move.',
  ),
  noticed(
    'late-big',
    'You bet big only late in the shoe, shoe after shoe.',
    'Big bets only late in every shoe is a pattern the casino sees.',
  ),
  noticed(
    'refuse-all',
    'You refuse every drink, never chat and never tip, all night.',
    'All work and no fun stands out. Act like you came to play.',
  ),
  noticed(
    'quiet-big-bets',
    'You stop talking every time your big bets go out.',
    'Going quiet with every big bet links your bets to the cards.',
  ),
  noticed(
    'insurance-pattern',
    'You take insurance only when your biggest bets are out.',
    'Insurance only with big bets out is an easy pattern to read.',
  ),
  noticed(
    'odd-play-tray',
    'You check the tray, then stand on 16 against a 10.',
    'An odd play right after checking the tray shows why you made it.',
  ),
  noticed(
    'notepad',
    'You write down cards on a notepad at the table.',
    'Writing things down at the table gets you watched right away.',
  ),
  noticed(
    'phone',
    'You tap numbers into your phone between hands.',
    'Phones at the table get you watched. Devices are not allowed.',
  ),
  noticed(
    'pull-back-shuffle',
    'You drop to 1 unit the instant each shuffle is called.',
    'One drop is fine. The same drop at every shuffle is a pattern.',
  ),

  // Looks normal.
  normal(
    'chat-dealer',
    'You chat with the dealer about the game on TV.',
    'Chatting is what most players do. It is good cover.',
  ),
  normal('joke', 'You joke with the player next to you.', 'Friendly players blend in. It is good cover.'),
  normal('tip', 'You tip the dealer now and then.', 'Most players tip sometimes. It makes you look like one of them.'),
  normal('drink', 'You order a drink from the server.', 'Ordering a drink is what most players do.'),
  normal(
    'break-losing',
    'You take a break after a long losing run.',
    'Players take breaks after losing all the time. Once in a while is fine.',
  ),
  normal(
    'leave-once',
    'You walk away from a cold table once in the evening.',
    'Leaving now and then is normal. Leaving at every low count is not.',
  ),
  normal(
    'min-stuck',
    'You cannot leave a bad shoe, so you bet the minimum.',
    'When you cannot leave, the minimum bet is the quiet way to wait.',
  ),
  normal(
    'look-around',
    'You look around the room between hands.',
    'Looking around is relaxed. It is the opposite of staring at cards.',
  ),
  normal(
    'basic-speed',
    'You play basic strategy at a normal speed.',
    'Good play at a normal speed is common. It draws no eyes.',
  ),
  normal('celebrate', 'You cheer when you get a blackjack.', 'Everyone cheers a blackjack. It is good cover.'),
  normal(
    'ask-rule',
    'You ask the dealer if you can double after a split.',
    'Asking about a rule is what any player does.',
  ),
  normal(
    'fresh-shoe',
    'You sit down at the start of a fresh shoe.',
    'Starting with a fresh shoe is the most normal way to join.',
  ),
  normal(
    'leave-at-shuffle',
    'You leave the table when the dealer shuffles.',
    'The shuffle is a natural time to go. Nobody looks twice.',
  ),
  normal(
    'color-up',
    'You color up your chips before you go.',
    'Trading small chips for big ones when you leave is polite and normal.',
  ),
  normal(
    'glance-tray',
    'You glance at the discard tray once in a while.',
    'A quick glance is fine. Only staring at the tray stands out.',
  ),
];

export interface HeatDealOptions {
  /** Cards already shown this run: the deal prefers others. */
  readonly seen?: ReadonlySet<string>;
  /** Cards already dealt this stage: never dealt again while others are left. */
  readonly exclude?: ReadonlySet<string>;
  /** The verdicts of the cards just before this deal, oldest first, so a run does not cross the join. */
  readonly tail?: readonly HeatVerdict[];
}

/** The longest run of one verdict in a row. */
export function heatLongestRun(verdicts: readonly HeatVerdict[]): number {
  let longest = 0;
  let run = 0;
  for (let n = 0; n < verdicts.length; n++) {
    run = n > 0 && verdicts[n] === verdicts[n - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** How many of a deal of `count` get noticed: a whole number inside the share limits. */
function noticedCount(count: number, rng: Rng): number {
  const low = Math.ceil(count * HEAT_NOTICED_MIN_SHARE);
  const high = Math.floor(count * HEAT_NOTICED_MAX_SHARE);
  if (high < low) {
    // Too few cards for the limits to hold a whole number (a deal of one).
    return rng() < 0.5 ? Math.floor(count / 2) : Math.ceil(count / 2);
  }
  return low + Math.min(high - low, Math.floor(rng() * (high - low + 1)));
}

/** `count` cards of one verdict: unseen ones first, then seen ones, then (only if it must) ones already dealt. */
function draw(verdict: HeatVerdict, count: number, rng: Rng, options: HeatDealOptions): HeatCard[] {
  const pool = fisherYatesShuffle(
    HEAT_CARDS.filter((card) => card.verdict === verdict),
    rng,
  );
  const open = pool.filter((card) => !options.exclude?.has(card.id));
  const ordered = [
    ...open.filter((card) => !options.seen?.has(card.id)),
    ...open.filter((card) => options.seen?.has(card.id)),
    ...pool.filter((card) => options.exclude?.has(card.id)),
  ];
  return ordered.slice(0, count);
}

function runOk(tail: readonly HeatVerdict[], cards: readonly HeatCard[]): boolean {
  return heatLongestRun([...tail.slice(-HEAT_MAX_RUN), ...cards.map((card) => card.verdict)]) <= HEAT_MAX_RUN;
}

/** Fallback order: take from the fuller pile unless that would make a run too long. */
function weave(tail: readonly HeatVerdict[], cards: readonly HeatCard[]): HeatCard[] {
  const piles: Record<HeatVerdict, HeatCard[]> = {
    normal: cards.filter((card) => card.verdict === 'normal'),
    noticed: cards.filter((card) => card.verdict === 'noticed'),
  };
  const verdicts = tail.slice(-HEAT_MAX_RUN);
  const out: HeatCard[] = [];
  while (piles.normal.length + piles.noticed.length > 0) {
    const fuller: HeatVerdict = piles.noticed.length > piles.normal.length ? 'noticed' : 'normal';
    const other: HeatVerdict = fuller === 'noticed' ? 'normal' : 'noticed';
    const lastRun = verdicts.slice(-HEAT_MAX_RUN);
    const blocked = lastRun.length === HEAT_MAX_RUN && lastRun.every((verdict) => verdict === fuller);
    const from = (blocked && piles[other].length > 0) || piles[fuller].length === 0 ? other : fuller;
    const card = piles[from].shift()!;
    out.push(card);
    verdicts.push(card.verdict);
  }
  return out;
}

/**
 * `count` cards for the lane: no card twice, between 40% and 60% of them
 * noticed, never more than three of one verdict in a row (the cards in
 * `tail` count toward a run), and cards not yet seen this run come first.
 */
export function dealHeatCards(count: number, rng: Rng = defaultRng, options: HeatDealOptions = {}): HeatCard[] {
  const total = Math.max(0, Math.min(count, HEAT_CARDS.length));
  const want = noticedCount(total, rng);
  const hot = draw('noticed', want, rng, options);
  const cool = draw('normal', total - hot.length, rng, options);
  const cards = [...hot, ...cool];
  const tail = options.tail ?? [];
  for (let attempt = 0; attempt < 60; attempt++) {
    const order = fisherYatesShuffle(cards, rng);
    if (runOk(tail, order)) {
      return order;
    }
  }
  return weave(tail, fisherYatesShuffle(cards, rng));
}

/** How many cards of each verdict are in a deal. */
export function heatVerdictCounts(cards: readonly Pick<HeatCard, 'verdict'>[]): Record<HeatVerdict, number> {
  const counts: Record<HeatVerdict, number> = { normal: 0, noticed: 0 };
  for (const card of cards) {
    counts[card.verdict] += 1;
  }
  return counts;
}

/** The line shown after an answer: "YES: LOOKS NORMAL." or, after a wrong bin, the card's reason. */
export function heatFeedbackLine(card: Pick<HeatCard, 'verdict' | 'why'>, picked: HeatVerdict): string {
  return picked === card.verdict ? `YES: ${HEAT_BIN_LABELS[card.verdict]}.` : card.why;
}
