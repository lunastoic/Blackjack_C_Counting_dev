import { Card, hiLoValue, isFaceUp } from '../../engine/cards/card';
import { flashLevelKey, PitchTableLevel, trainingLevelSpec } from '../../engine/dojo';
import {
  buildPitchTable,
  PITCH_RESHUFFLE_AT,
  pitchTableCheckCount,
  PitchTablePlan,
  pitchTableStars,
} from '../../engine/dojo/pitchTable';
import { evaluateCards } from '../../engine/hand/evaluate';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import { __setPitchTableRngForTests, pitchBeatMs, usePitchTableStore } from '../../stores/pitchTableStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => usePitchTableStore.getState();
const spec = trainingLevelSpec(6, 8) as PitchTableLevel;

const hiLo = (cards: readonly Card[]) => cards.reduce((sum, card) => sum + hiLoValue(card.rank), 0);

/** Plans from a run of seeds, so the rules are checked on many shoes. */
function plans(count = 30): PitchTablePlan[] {
  return Array.from({ length: count }, (_, seed) => buildPitchTable(spec, seededRng(seed + 1)));
}

/** Deals on until the table stops to ask, or the run is over. */
function runToCheck(): void {
  let guard = 0;
  while (store().phase !== 'asking' && store().phase !== 'done' && guard++ < 20000) {
    jest.advanceTimersByTime(100);
  }
}

/** Plays the whole run, missing the checks whose 0-based index is in `missed`. */
function playRun(missed: readonly number[] = []): void {
  store().begin();
  let guard = 0;
  while (store().phase !== 'done' && guard++ < 50) {
    runToCheck();
    if (store().phase !== 'asking') {
      break;
    }
    const index = store().checkIndex;
    const { correct } = store().plan!.checks[index];
    store().answer(missed.includes(index) ? correct + 1 : correct);
    jest.advanceTimersByTime(1600);
  }
}

describe('pitch table — the plan', () => {
  it('is the face-down table before Kepler’s boss', () => {
    expect(spec).toMatchObject({
      mode: 'game',
      game: 'pitchTable',
      deckCount: 2,
      seats: 3,
      rounds: 15,
      checkEvery: 3,
    });
    expect(pitchTableCheckCount(spec)).toBe(5);
  });

  it('deals every seat two face-down cards, and the dealer one up and one down', () => {
    for (const plan of plans(10)) {
      for (const round of plan.rounds) {
        const beats = plan.beats.filter((beat) => beat.round === round.round && beat.kind === 'deal');
        expect(beats).toHaveLength((spec.seats + 1) * 2);
        const dealt = beats[beats.length - 1];
        for (const seat of dealt.seats) {
          expect(seat).toHaveLength(2);
          expect(seat.some(isFaceUp)).toBe(false);
        }
        expect(dealt.dealer.map(isFaceUp)).toEqual([true, false]);
      }
    }
  });

  it('shows every card face up exactly once in the round it is dealt in', () => {
    for (const plan of plans()) {
      for (const round of plan.rounds) {
        const beats = plan.beats.filter((beat) => beat.round === round.round && beat.kind !== 'shuffle');
        const flips = new Map<string, number>();
        const wasUp = new Map<string, boolean>();
        for (const beat of beats) {
          for (const card of [...beat.dealer, ...beat.seats.flat()]) {
            const up = isFaceUp(card);
            // A card that has shown its face never turns back over.
            expect(wasUp.get(card.id) === true && !up).toBe(false);
            if (up && wasUp.get(card.id) !== true) {
              flips.set(card.id, (flips.get(card.id) ?? 0) + 1);
            }
            wasUp.set(card.id, up);
          }
        }
        // Every card drawn was on the table, and turned face up once.
        expect([...flips.keys()].sort()).toEqual(round.cards.map((card) => card.id).sort());
        expect([...flips.values()].every((count) => count === 1)).toBe(true);
        // The round ends with the table scooped.
        const last = plan.beats[round.endBeat];
        expect(last.kind).toBe('clear');
        expect(last.dealer).toHaveLength(0);
        expect(last.seats.every((seat) => seat.length === 0)).toBe(true);
      }
    }
  });

  it('counts what is face up: after a round, the Hi-Lo sum of every card dealt since the shuffle', () => {
    let shuffles = 0;
    for (const plan of plans()) {
      let sinceShuffle: Card[] = [];
      let seen = 0;
      const up = new Set<string>();
      let beatAt = 0;
      for (const round of plan.rounds) {
        if (round.shuffled) {
          shuffles += 1;
          sinceShuffle = [];
          seen = 0;
        }
        up.clear();
        // Walk the round's beats, counting each card the first time it shows.
        for (; beatAt <= round.endBeat; beatAt += 1) {
          const beat = plan.beats[beatAt];
          for (const card of [...beat.dealer, ...beat.seats.flat()]) {
            if (isFaceUp(card) && !up.has(card.id)) {
              up.add(card.id);
              seen += hiLoValue(card.rank);
            }
          }
          expect(beat.runningCount).toBe(seen);
        }
        sinceShuffle = [...sinceShuffle, ...round.cards];
        expect(round.runningCount).toBe(hiLo(sinceShuffle));
        expect(plan.beats[round.endBeat].runningCount).toBe(round.runningCount);
      }
    }
    // Fifteen rounds do not fit in two decks: the reshuffle is really exercised.
    expect(shuffles).toBeGreaterThan(0);
  });

  it('keeps the players’ hole cards face down until the hand busts or is settled', () => {
    for (const plan of plans()) {
      for (const beat of plan.beats) {
        beat.seats.forEach((seat, index) => {
          const shown = (beat.kind === 'bust' || beat.kind === 'reveal') && beat.seat === index;
          if (seat.length === 0) {
            return;
          }
          // The two hole cards flip together, on the seat's own reveal beat only.
          expect(seat.slice(0, 2).map(isFaceUp)).toEqual(seat.length === 1 ? [shown] : [shown, shown]);
          // Hit cards always land face up.
          expect(seat.slice(2).every(isFaceUp)).toBe(true);
        });
        if (beat.kind === 'bust') {
          expect(evaluateCards(beat.seats[beat.seat!]).total).toBeGreaterThan(21);
        }
        if (beat.kind === 'reveal') {
          expect(evaluateCards(beat.seats[beat.seat!]).total).toBeLessThanOrEqual(21);
        }
      }
    }
  });

  it('scoops a shown hand on the next beat, and the dealer stands on 17', () => {
    for (const plan of plans()) {
      plan.beats.forEach((beat, index) => {
        if (beat.kind === 'bust' || beat.kind === 'reveal') {
          expect(plan.beats[index + 1].seats[beat.seat!]).toHaveLength(0);
        }
        if (beat.kind === 'dealerHit') {
          expect(evaluateCards(beat.dealer.slice(0, -1)).total).toBeLessThan(17);
        }
      });
    }
  });

  it('puts a check after rounds 3, 6, 9, 12 and 15, with the count at that point', () => {
    for (const plan of plans()) {
      expect(plan.checks.map((check) => check.afterRound)).toEqual([3, 6, 9, 12, 15]);
      for (const check of plan.checks) {
        const round = plan.rounds[check.afterRound - 1];
        expect(check.beatIndex).toBe(round.endBeat);
        expect(check.correct).toBe(round.runningCount);
      }
      expect(plan.checks[4].beatIndex).toBe(plan.beats.length - 1);
    }
  });

  it('shuffles when the shoe runs low, and the count starts again from 0', () => {
    for (const plan of plans()) {
      let left = spec.deckCount * 52;
      for (const round of plan.rounds) {
        const first = plan.beats.findIndex((beat) => beat.round === round.round);
        if (round.shuffled) {
          expect(left).toBeLessThan(PITCH_RESHUFFLE_AT);
          expect(plan.beats[first]).toMatchObject({ kind: 'shuffle', runningCount: 0, dealer: [] });
          expect(round.runningCount).toBe(hiLo(round.cards));
          left = spec.deckCount * 52;
        } else {
          expect(round.round === 1 || left >= PITCH_RESHUFFLE_AT).toBe(true);
          expect(plan.beats[first].kind).toBe('deal');
        }
        left -= round.cards.length;
        expect(left).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('scores by misses: three stars clean, two with one miss, one with two', () => {
    expect(pitchTableStars(0)).toBe(3);
    expect(pitchTableStars(1)).toBe(2);
    expect(pitchTableStars(2)).toBe(1);
    expect(pitchTableStars(3)).toBe(0);
    expect(pitchTableStars(5)).toBe(0);
  });
});

describe('pitch table — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setPitchTableRngForTests(seededRng(8));
    store().load(6, 8);
  });

  afterEach(() => {
    store().reset();
    __setPitchTableRngForTests();
    jest.useRealTimers();
  });

  const banked = () => useDojoStore.getState().flashLevels[flashLevelKey(6, 8)];

  it('loads the level at rest', () => {
    expect(store().spec).toBe(spec);
    expect(store()).toMatchObject({ status: 'idle', phase: 'idle', target: 5, progress: 0, beatIndex: -1 });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('deals by itself at the level’s pace', () => {
    store().begin();
    expect(store()).toMatchObject({ status: 'playing', phase: 'dealing', beatIndex: -1 });
    jest.advanceTimersByTime(600);
    expect(store().beatIndex).toBe(0);
    const plan = store().plan!;
    for (let index = 0; index < 12; index += 1) {
      const ms = pitchBeatMs(plan.beats[index], spec);
      jest.advanceTimersByTime(ms - 1);
      expect(store().beatIndex).toBe(index);
      jest.advanceTimersByTime(1);
      expect(store().beatIndex).toBe(index + 1);
    }
    const shown = plan.beats.find((beat) => beat.kind === 'reveal')!;
    expect(pitchBeatMs(shown, spec)).toBe(spec.flipMs);
    expect(pitchBeatMs(plan.beats[0], spec)).toBe(450);
  });

  it('pauses after the third round until the count is answered', () => {
    store().begin();
    runToCheck();
    const plan = store().plan!;
    expect(store().phase).toBe('asking');
    expect(store().checkIndex).toBe(0);
    expect(store().beatIndex).toBe(plan.rounds[2].endBeat);
    expect(plan.beats[store().beatIndex].round).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(60000);
    expect(store().phase).toBe('asking');
    expect(store().beatIndex).toBe(plan.rounds[2].endBeat);

    store().answer(plan.checks[0].correct);
    expect(store()).toMatchObject({ phase: 'result', progress: 1, checksRight: 1, rightSerial: 1, misses: 0 });
    // A second lock-in while the result shows does nothing.
    store().answer(plan.checks[0].correct + 1);
    expect(store().misses).toBe(0);
    jest.advanceTimersByTime(900);
    expect(store().phase).toBe('dealing');
    expect(plan.beats[store().beatIndex].round).toBe(4);
    runToCheck();
    expect(store().checkIndex).toBe(1);
    expect(plan.beats[store().beatIndex].round).toBe(6);
  });

  it('a wrong answer shows the right count for 1600 ms, then play goes on', () => {
    store().begin();
    runToCheck();
    const { correct } = store().plan!.checks[0];
    const beat = store().beatIndex;
    store().answer(correct + 2);
    expect(store().lastResult).toEqual({ given: correct + 2, correct, right: false });
    expect(store()).toMatchObject({ phase: 'result', progress: 0, misses: 1, missSerial: 1, status: 'playing' });
    jest.advanceTimersByTime(1599);
    expect(store().phase).toBe('result');
    expect(store().beatIndex).toBe(beat);
    jest.advanceTimersByTime(1);
    expect(store().phase).toBe('dealing');
    expect(store().beatIndex).toBe(beat + 1);
  });

  it('every check right: three stars, banked, level complete, no timers left', () => {
    playRun();
    expect(store()).toMatchObject({
      status: 'levelComplete',
      phase: 'done',
      stars: 3,
      progress: 5,
      misses: 0,
      stagesDone: 1,
    });
    expect(store().starBank).toMatchObject({ stars: 3 });
    expect(store().outcome).toMatchObject({ stars: 3, firstClear: true });
    expect(banked()).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('one miss still clears, with two stars', () => {
    playRun([1]);
    expect(store()).toMatchObject({ status: 'levelComplete', stars: 2, progress: 4, misses: 1 });
    expect(banked()).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('two misses bank one star but do not clear', () => {
    playRun([0, 4]);
    expect(store()).toMatchObject({ status: 'failed', phase: 'done', stars: 1, progress: 3, misses: 2 });
    expect(store().starBank).toMatchObject({ stars: 1 });
    expect(banked()).toBe(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('three misses earn nothing and bank nothing', () => {
    playRun([0, 2, 3]);
    expect(store()).toMatchObject({ status: 'failed', phase: 'done', stars: 0, progress: 2, misses: 3 });
    expect(store().starBank).toBeNull();
    expect(store().outcome).toBeNull();
    expect(banked()).toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a failed run can be started again from a fresh shoe', () => {
    playRun([0, 1, 2]);
    expect(store().status).toBe('failed');
    store().begin();
    expect(store()).toMatchObject({ status: 'playing', phase: 'dealing', misses: 0, progress: 0, stars: 0, checkIndex: 0 });
    expect(store().beatIndex).toBe(-1);
  });

  it('reset stops the table mid-deal and leaves no timers', () => {
    store().begin();
    jest.advanceTimersByTime(3000);
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
    expect(store()).toMatchObject({ status: 'idle', phase: 'idle', plan: null, beatIndex: -1 });

    // Also while a result is showing.
    store().begin();
    runToCheck();
    store().answer(0);
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(5000);
    expect(store().status).toBe('idle');
  });
});
