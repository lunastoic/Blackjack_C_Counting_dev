import { Card, hiLoValue, isFaceUp, withVisibility } from '../cards/card';
import { evaluateCards } from '../hand/evaluate';
import { defaultRng, Rng } from '../shoe/rng';
import { cardsRemaining, createShoe, draw, Shoe } from '../shoe/shoe';
import { recommendAction } from '../strategy/recommend';
import type { PitchTableLevel } from './games';

/**
 * Pitch Table — a hand-dealt game where the other players' cards stay face
 * down. The whole run is planned up front as a list of timed beats; the store
 * only steps through them.
 *
 * A round, as the player sees it:
 *   deal      every seat gets two face-down cards; the dealer one up, one down
 *   hit       a seat's hit card lands face up
 *   bust      the seat's hole cards flip; the hand is gone on the next beat
 *   holeFlip  the dealer's hole card flips, then the dealer draws face up
 *   reveal    one seat's hole cards flip; the hand is gone on the next beat
 *   clear     the dealer's cards are scooped: the round is over
 *
 * Every card is seen face up exactly once in its round, so the running count
 * after a round is the Hi-Lo sum of every card dealt since the last shuffle.
 *
 * Pure TypeScript — no React / RN imports (see architecture-guard test).
 */

export type PitchBeatKind =
  | 'shuffle'
  | 'deal'
  | 'hit'
  | 'bust'
  | 'holeFlip'
  | 'dealerHit'
  | 'reveal'
  | 'clear';

export interface PitchBeat {
  readonly kind: PitchBeatKind;
  /** 1-based round the beat belongs to (a shuffle belongs to the round it comes before). */
  readonly round: number;
  /** The seat the beat is about (deal / hit / bust / reveal), or null for the dealer and the table. */
  readonly seat: number | null;
  /** The table once the beat has landed. A card's `visibility` is how it lies. */
  readonly dealer: readonly Card[];
  readonly seats: readonly (readonly Card[])[];
  /** Hi-Lo sum of every card seen face up since the last shuffle, this beat included. */
  readonly runningCount: number;
}

export interface PitchRound {
  /** 1-based. */
  readonly round: number;
  /** A fresh shoe was shuffled just before this round. */
  readonly shuffled: boolean;
  /** Every card drawn this round, in the order it left the shoe. */
  readonly cards: readonly Card[];
  /** The running count once the round is scooped. */
  readonly runningCount: number;
  /** The round's `clear` beat. */
  readonly endBeat: number;
}

export interface PitchCheck {
  /** The round the check comes after (1-based). */
  readonly afterRound: number;
  /** The `clear` beat the table pauses on. */
  readonly beatIndex: number;
  readonly correct: number;
}

export interface PitchTablePlan {
  readonly beats: readonly PitchBeat[];
  readonly rounds: readonly PitchRound[];
  readonly checks: readonly PitchCheck[];
}

/** A fresh shoe is shuffled when fewer cards than this are left before a round. */
export const PITCH_RESHUFFLE_AT = 20;

/** The dealer draws to 17 and stands on every 17. */
const DEALER_STANDS_ON = 17;

/** Count checks a run of this level asks. */
export function pitchTableCheckCount(spec: PitchTableLevel): number {
  return Math.floor(spec.rounds / spec.checkEvery);
}

/**
 * Stars for a finished run: every check right is three, one miss two (the
 * "85% clears" bar at five checks), two misses one, more nothing.
 */
export function pitchTableStars(misses: number): number {
  return Math.max(0, 3 - misses);
}

function total(cards: readonly Card[]): number {
  return evaluateCards(cards).total;
}

function isNatural(cards: readonly Card[]): boolean {
  return cards.length === 2 && total(cards) === 21;
}

export function buildPitchTable(spec: PitchTableLevel, rng: Rng = defaultRng): PitchTablePlan {
  const beats: PitchBeat[] = [];
  const rounds: PitchRound[] = [];
  const checks: PitchCheck[] = [];

  let shoe: Shoe = createShoe(spec.deckCount, rng);
  let runningCount = 0;

  for (let round = 1; round <= spec.rounds; round += 1) {
    let dealer: Card[] = [];
    let seats: Card[][] = Array.from({ length: spec.seats }, () => []);
    const drawn: Card[] = [];

    const push = (kind: PitchBeatKind, seat: number | null): void => {
      beats.push({ kind, round, seat, dealer: [...dealer], seats: seats.map((hand) => [...hand]), runningCount });
    };
    const take = (faceUp: boolean): Card => {
      const next = draw(shoe, faceUp ? 'faceUp' : 'faceDown');
      shoe = next.shoe;
      drawn.push(next.card);
      if (faceUp) {
        runningCount += hiLoValue(next.card.rank);
      }
      return next.card;
    };
    /** Turns every face-down card of a hand over, counting each as it shows. */
    const flip = (hand: readonly Card[]): Card[] =>
      hand.map((card) => {
        if (isFaceUp(card)) {
          return card;
        }
        runningCount += hiLoValue(card.rank);
        return withVisibility(card, 'faceUp');
      });
    /** Scoops a seat's cards; they are gone from the next beat on. */
    const scoop = (seat: number): void => {
      seats = seats.map((hand, index) => (index === seat ? [] : hand));
    };

    const shuffled = round > 1 && cardsRemaining(shoe) < PITCH_RESHUFFLE_AT;
    if (shuffled) {
      shoe = createShoe(spec.deckCount, rng);
      runningCount = 0;
      push('shuffle', null);
    }

    // The deal: two passes round the table, the players' cards face down.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let seat = 0; seat < spec.seats; seat += 1) {
        seats[seat] = [...seats[seat], take(false)];
        push('deal', seat);
      }
      dealer = [...dealer, take(pass === 0)];
      push('deal', null);
    }

    // The seats play the book, hit or stand only: a double is one hit, a pair is never split.
    // A dealer blackjack ends the round before anyone acts.
    const up = dealer[0];
    let pending: number | null = null;
    const live: number[] = [];
    for (let seat = 0; seat < spec.seats; seat += 1) {
      let hand = seats[seat];
      let done = isNatural(dealer);
      let bust = false;
      while (!done && total(hand) < 21 && cardsRemaining(shoe) > 0) {
        const play = recommendAction(
          { cards: hand, isFromSplit: false },
          up.rank,
          { canDouble: hand.length === 2, canSplit: false },
          spec.deckCount,
        ).preferredAction;
        if (play === 'stand') {
          break;
        }
        if (pending !== null) {
          scoop(pending);
          pending = null;
        }
        hand = [...hand, take(true)];
        seats[seat] = hand;
        push('hit', seat);
        bust = total(hand) > 21;
        done = bust || play === 'double';
      }
      if (bust) {
        seats[seat] = flip(hand);
        push('bust', seat);
        pending = seat;
      } else {
        live.push(seat);
      }
    }

    // The dealer: the hole card always shows, then draws only if a hand is still in.
    if (pending !== null) {
      scoop(pending);
      pending = null;
    }
    dealer = flip(dealer);
    push('holeFlip', null);
    while (live.length > 0 && total(dealer) < DEALER_STANDS_ON && cardsRemaining(shoe) > 0) {
      dealer = [...dealer, take(true)];
      push('dealerHit', null);
    }

    // Settle: each hand still in is turned over in turn, then scooped.
    for (const seat of live) {
      if (pending !== null) {
        scoop(pending);
      }
      seats[seat] = flip(seats[seat]);
      push('reveal', seat);
      pending = seat;
    }
    if (pending !== null) {
      scoop(pending);
    }
    dealer = [];
    push('clear', null);

    const endBeat = beats.length - 1;
    rounds.push({ round, shuffled, cards: drawn, runningCount, endBeat });
    if (round % spec.checkEvery === 0) {
      checks.push({ afterRound: round, beatIndex: endBeat, correct: runningCount });
    }
  }

  return { beats, rounds, checks };
}
