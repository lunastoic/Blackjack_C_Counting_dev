import type { PlayerAction } from '../blackjack/rules';
import { fisherYatesShuffle, Rng } from '../shoe/rng';
import { COUNT_PLAYS, IndexPlay, INSURANCE_INDEX } from '../strategy/indexPlays';
import type { MatchSevenLevel } from './games';

/**
 * Match the Seven — Titan Mirage's level 2. Seven hand tiles and a line of
 * true counts. Each tile goes on the count where its play changes: insurance
 * at `INSURANCE_INDEX`, and the six `COUNT_PLAYS` at their own index. The
 * numbers always come from the index-play table, never from here.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export const MATCH_SEVEN_INSURANCE_ID = 'insurance';

export interface SevenTile {
  /** The index play's id, or `MATCH_SEVEN_INSURANCE_ID`. */
  readonly id: string;
  /** "16 v 10", "10 v A", "INSURANCE". */
  readonly label: string;
  /** What you do from the count up: "STAND", "DOUBLE", "INSURE". */
  readonly play: string;
  /** The true count where the play changes: the column this tile belongs in. */
  readonly answer: number;
}

const PLAY_LABELS: Readonly<Record<PlayerAction, string>> = {
  hit: 'HIT',
  stand: 'STAND',
  double: 'DOUBLE',
  split: 'SPLIT',
};

function playTile(play: IndexPlay): SevenTile {
  const hand = play.hand === 'pair10' ? '10,10' : String(play.hand);
  const up = play.up === 11 ? 'A' : String(play.up);
  return { id: play.id, label: `${hand} v ${up}`, play: PLAY_LABELS[play.action], answer: play.index };
}

/** The seven, in the order they are taught: insurance first, then the six count plays. */
export const SEVEN_TILES: readonly SevenTile[] = [
  { id: MATCH_SEVEN_INSURANCE_ID, label: 'INSURANCE', play: 'INSURE', answer: INSURANCE_INDEX },
  ...COUNT_PLAYS.map(playTile),
];

function range(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, step) => from + step);
}

/**
 * The count line: every true count from the lowest answer to the highest, so
 * a count none of the seven changes at is still there as an empty column.
 */
export const MATCH_SEVEN_COLUMNS: readonly number[] = range(
  Math.min(...SEVEN_TILES.map((tile) => tile.answer)),
  Math.max(...SEVEN_TILES.map((tile) => tile.answer)),
);

/** A true count as the line prints it: "0", "+3". */
export function formatSevenCount(count: number): string {
  return count > 0 ? `+${count}` : String(count);
}

/** A board's tiles, shuffled. */
export function dealSevenTiles(rng: Rng): SevenTile[] {
  return fisherYatesShuffle(SEVEN_TILES, rng);
}

/** Whether `tile` belongs on true count `column`. */
export function isSevenMatch(tile: SevenTile, column: number): boolean {
  return tile.answer === column;
}

/** The line after a wrong column. It never gives the answer away. */
export function sevenMissLine(column: number): string {
  return `NOT ${formatSevenCount(column)}`;
}

/** The tiles that belong on `column`, for the finished board. */
export function sevenTilesAt(column: number): SevenTile[] {
  return SEVEN_TILES.filter((tile) => tile.answer === column);
}

type SevenStage = MatchSevenLevel['stages'][number];

/** The stage's settings; a stage past the list plays as the last one. */
export function matchSevenStage(spec: Pick<MatchSevenLevel, 'stages'>, stage: number): SevenStage {
  return spec.stages[Math.max(0, Math.min(stage, spec.stages.length - 1))];
}
