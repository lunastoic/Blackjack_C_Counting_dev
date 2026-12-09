import { betUnitsForTrueCount } from '../betting/betRamp';
import { defaultRng, Rng } from '../shoe/rng';

/**
 * Make the Bet — Ganymede Grand's level 3. A bankroll and a true count come
 * up; one unit is the bankroll ÷ 1,000 and the true count says how many units
 * (the bet ramp's own rule: take one off, 1 at the least, 8 at the most). The
 * player pushes real chip colours into the circle until the money is right.
 * Only the total counts, not which chips make it.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

/** The true counts a bet may be asked on: low enough for the 1-unit floor, high enough for the 8-unit cap. */
export const MAKE_BET_TRUE_COUNT_MIN = -1;
export const MAKE_BET_TRUE_COUNT_MAX = 10;

/** One unit is the bankroll divided by this. */
export const MAKE_BET_UNITS_IN_BANKROLL = 1000;

/** The circle holds no more chips than this. */
export const MAKE_BET_MAX_CHIPS = 40;

export interface BetAsk {
  /** "10000/30": bankroll and the right amount. Two asks with the same key are the same bet. */
  readonly key: string;
  readonly bankroll: number;
  readonly trueCount: number;
  /** Units the true count calls for. */
  readonly units: number;
  /** Dollars in one unit. */
  readonly unit: number;
  /** The right bet, in dollars. */
  readonly amount: number;
}

/** Dollars in one unit of a bankroll. */
export function betUnitDollars(bankroll: number): number {
  return bankroll / MAKE_BET_UNITS_IN_BANKROLL;
}

/** The bet for a bankroll at a true count. The units are the bet ramp's own. */
export function makeBetAsk(bankroll: number, trueCount: number): BetAsk {
  const units = betUnitsForTrueCount(trueCount);
  const unit = betUnitDollars(bankroll);
  const amount = units * unit;
  return { key: `${bankroll}/${amount}`, bankroll, trueCount, units, unit, amount };
}

/** Every true count a bet may be asked on, lowest first. */
export function makeBetTrueCounts(): number[] {
  const counts: number[] = [];
  for (let count = MAKE_BET_TRUE_COUNT_MIN; count <= MAKE_BET_TRUE_COUNT_MAX; count++) {
    counts.push(count);
  }
  return counts;
}

/** Every bet a stage can ask: each of its bankrolls at each true count. */
export function makeBetPool(bankrolls: readonly number[]): BetAsk[] {
  const counts = makeBetTrueCounts();
  return bankrolls.flatMap((bankroll) => counts.map((count) => makeBetAsk(bankroll, count)));
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/**
 * The next bet to ask. Never the bet before (`lastKey`: same bankroll and
 * same amount), and a true count not in `usedTrueCounts` while there is one,
 * so a run of bets walks the whole range: the floor and the cap both come up.
 */
export function nextBetAsk(
  bankrolls: readonly number[],
  rng: Rng = defaultRng,
  lastKey?: string,
  usedTrueCounts?: ReadonlySet<number>,
): BetAsk {
  const pool = makeBetPool(bankrolls);
  const notLast = pool.filter((ask) => ask.key !== lastKey);
  const fresh = notLast.filter((ask) => !usedTrueCounts?.has(ask.trueCount));
  const choices = [fresh, notLast, pool].find((list) => list.length > 0);
  if (!choices) {
    throw new Error('Make the Bet needs a bankroll');
  }
  return pick(choices, rng);
}

/** Dollars in a pile of chips. */
export function chipsTotal(chips: readonly number[]): number {
  return chips.reduce((sum, chip) => sum + chip, 0);
}

/** Whether the chips in the circle are the right money. Which chips make it does not matter. */
export function judgeBet(ask: BetAsk, chips: readonly number[]): boolean {
  return chips.length > 0 && chipsTotal(chips) === ask.amount;
}

/** One way to make an amount: biggest chips first. (Short of the amount when the chips cannot make it.) */
export function chipsForAmount(amount: number, chipValues: readonly number[]): number[] {
  const chips: number[] = [];
  let left = amount;
  for (const value of [...chipValues].sort((a, b) => b - a)) {
    while (value > 0 && left >= value && chips.length < MAKE_BET_MAX_CHIPS) {
      chips.push(value);
      left -= value;
    }
  }
  return chips;
}

/** How many of each chip value are in the circle, in the order of `chipValues`. */
export function chipCounts(
  chips: readonly number[],
  chipValues: readonly number[],
): { readonly value: number; readonly count: number }[] {
  return chipValues.map((value) => ({ value, count: chips.filter((chip) => chip === value).length }));
}

/** "$10,000" */
export function dollarsLabel(amount: number): string {
  const whole = Math.abs(Math.round(amount));
  const text = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${amount < 0 ? '−' : ''}$${text}`;
}

/** "+4", "0", "−1". */
export function betCountLabel(trueCount: number): string {
  if (trueCount > 0) {
    return `+${trueCount}`;
  }
  return trueCount < 0 ? `−${Math.abs(trueCount)}` : '0';
}

/** "BANKROLL $10,000" */
export function betBankrollLine(ask: Pick<BetAsk, 'bankroll'>): string {
  return `BANKROLL ${dollarsLabel(ask.bankroll)}`;
}

/** "TRUE COUNT +4" */
export function betTrueCountLine(ask: Pick<BetAsk, 'trueCount'>): string {
  return `TRUE COUNT ${betCountLabel(ask.trueCount)}`;
}

/** "+4 → 3 UNITS × $10 = $30" */
export function betSumLine(ask: BetAsk): string {
  const units = `${ask.units} ${ask.units === 1 ? 'UNIT' : 'UNITS'}`;
  return `${betCountLabel(ask.trueCount)} → ${units} × ${dollarsLabel(ask.unit)} = ${dollarsLabel(ask.amount)}`;
}

function bankrollsLabel(bankrolls: readonly number[]): string {
  const top = bankrolls.length === 0 ? 0 : Math.max(...bankrolls);
  return bankrolls.length > 1 ? `BANKROLLS UP TO ${dollarsLabel(top)}` : `${dollarsLabel(top)} BANKROLL`;
}

/** "12 BETS MADE. BANKROLLS UP TO $10,000 NEXT." — the line between stages. */
export function betStageDoneLine(
  stages: readonly { readonly bankrolls: readonly number[] }[],
  stage: number,
  perStage: number,
): string {
  const next = stages[stage + 1];
  const done = `${perStage} BETS MADE.`;
  return next ? `${done} ${bankrollsLabel(next.bankrolls)} NEXT.` : done;
}
