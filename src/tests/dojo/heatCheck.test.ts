import { flashLevelKey, trainingLevelSpec } from '../../engine/dojo';
import {
  dealHeatCards,
  HEAT_BIN_LABELS,
  HEAT_BINS,
  HEAT_CARDS,
  HEAT_MAX_RUN,
  HEAT_NOTICED_MAX_SHARE,
  HEAT_NOTICED_MIN_SHARE,
  HEAT_TEXT_MAX,
  HEAT_WHY_MAX,
  heatBetVerdict,
  heatFeedbackLine,
  heatLongestRun,
  heatVerdictCounts,
  HeatVerdict,
} from '../../engine/dojo/heatCheck';
import { seededRng } from '../../engine/shoe/rng';
import { createDefaultSave } from '../../persistence/defaults';
import { __resetPersistenceForTests } from '../../persistence/hydrate';
import { useDojoStore } from '../../stores/dojoStore';
import { useEconomyStore } from '../../stores/economyStore';
import {
  __setHeatCheckRngForTests,
  HEAT_MISS_BEAT_MS,
  HEAT_RIGHT_BEAT_MS,
  useHeatCheckStore,
} from '../../stores/heatCheckStore';
import { useProgressionStore } from '../../stores/progressionStore';
import { useSettingsStore } from '../../stores/settingsStore';

const store = () => useHeatCheckStore.getState();
const PER_STAGE = 14;

function wrongBin(verdict: HeatVerdict): HeatVerdict {
  return HEAT_BINS.find((bin) => bin !== verdict)!;
}

/** Sorts every card right until the stage ends (status leaves 'playing'). Returns the cards sorted. */
function playStageRight(): string[] {
  const ids: string[] = [];
  let guard = 0;
  while (store().status === 'playing' && guard++ < 2000) {
    if (store().judging) {
      jest.advanceTimersByTime(100);
      continue;
    }
    const front = store().queue[0];
    ids.push(front.id);
    expect(store().sort(front.verdict)).toBe(true);
  }
  return ids;
}

describe('heat check — the cards', () => {
  it('has at least 44 cards with unique ids, short sentences and a reason each', () => {
    expect(HEAT_CARDS.length).toBeGreaterThanOrEqual(44);
    expect(new Set(HEAT_CARDS.map((card) => card.id)).size).toBe(HEAT_CARDS.length);
    expect(new Set(HEAT_CARDS.map((card) => card.text)).size).toBe(HEAT_CARDS.length);
    for (const card of HEAT_CARDS) {
      expect(card.text.length).toBeGreaterThan(10);
      expect(card.text.length).toBeLessThanOrEqual(HEAT_TEXT_MAX);
      expect(card.text).toMatch(/^(You|Your|After) /);
      expect(card.text).toMatch(/\.$/);
      expect(card.why.length).toBeGreaterThan(10);
      expect(card.why.length).toBeLessThanOrEqual(HEAT_WHY_MAX);
      expect(card.why).toMatch(/\.$/);
      expect(HEAT_BINS).toContain(card.verdict);
    }
  });

  it('is roughly half and half, with enough of each for three stages without a repeat', () => {
    const counts = heatVerdictCounts(HEAT_CARDS);
    expect(counts.normal + counts.noticed).toBe(HEAT_CARDS.length);
    expect(counts.normal).toBeGreaterThanOrEqual(22);
    expect(counts.noticed).toBeGreaterThanOrEqual(22);
    expect(Math.abs(counts.normal - counts.noticed)).toBeLessThanOrEqual(4);
    // Three stages can each ask for up to 60% of one verdict.
    const most = Math.floor(PER_STAGE * HEAT_NOTICED_MAX_SHARE);
    expect(counts.noticed).toBeGreaterThanOrEqual(3 * most);
    expect(counts.normal).toBeGreaterThanOrEqual(3 * most);
  });

  it('every bet card agrees with the doubling rule', () => {
    const bets = HEAT_CARDS.filter((card) => card.from !== undefined || card.to !== undefined);
    const raises = bets.filter((card) => card.to! > card.from!);
    const drops = bets.filter((card) => card.to! < card.from!);
    expect(raises.length + drops.length).toBe(bets.length);
    for (const card of raises) {
      expect(card.to! > card.from! * 2).toBe(card.verdict === 'noticed');
      expect(card.verdict).toBe(heatBetVerdict(card.from!, card.to!));
    }
    for (const card of drops) {
      expect(card.verdict).toBe('normal');
    }
    // Both sides of the rule, with different numbers, and an exact double among them.
    expect(raises.filter((card) => card.verdict === 'noticed').length).toBeGreaterThanOrEqual(5);
    expect(raises.filter((card) => card.verdict === 'normal').length).toBeGreaterThanOrEqual(5);
    expect(raises.filter((card) => card.to === card.from! * 2).length).toBeGreaterThanOrEqual(3);
    expect(drops.length).toBeGreaterThanOrEqual(3);
    expect(new Set(bets.map((card) => `${card.from}>${card.to}`)).size).toBe(bets.length);
  });

  it('the units on a bet card are the units in its sentence', () => {
    for (const card of HEAT_CARDS) {
      const numbers = (card.text.match(/\d+/g) ?? []).map(Number);
      if (card.from !== undefined && card.to !== undefined) {
        expect(numbers).toEqual([card.from, card.to]);
      }
    }
    // Every sentence that reads "from N unit(s) … to M" is tagged.
    for (const card of HEAT_CARDS.filter((item) => /from \d+ units? .*to \d+/.test(item.text))) {
      expect(card.from).toBeDefined();
      expect(card.to).toBeDefined();
    }
  });

  it('the cover rule: double is the most; a drop is always fine', () => {
    expect(heatBetVerdict(1, 2)).toBe('normal');
    expect(heatBetVerdict(3, 6)).toBe('normal');
    expect(heatBetVerdict(1, 3)).toBe('noticed');
    expect(heatBetVerdict(2, 8)).toBe('noticed');
    expect(heatBetVerdict(8, 1)).toBe('normal');
    expect(heatBetVerdict(4, 4)).toBe('normal');
  });

  it('says YES after a right bin and the reason after a wrong one', () => {
    const card = HEAT_CARDS.find((item) => item.id === 'bet-1-4')!;
    expect(card.verdict).toBe('noticed');
    expect(heatFeedbackLine(card, 'noticed')).toBe('YES: GETS NOTICED.');
    expect(heatFeedbackLine(card, 'normal')).toBe(card.why);
    expect(card.why).toBe('4 is more than double 1. From 1 unit, stop at 2.');
    const calm = HEAT_CARDS.find((item) => item.id === 'bet-8-1')!;
    expect(heatFeedbackLine(calm, 'normal')).toBe(`YES: ${HEAT_BIN_LABELS.normal}.`);
    expect(heatFeedbackLine(calm, 'noticed')).toMatch(/^Lowering a bet/);
  });
});

describe('heat check — the deal', () => {
  it('a stage has no repeats, 40–60% noticed, and never four of a kind in a row', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const cards = dealHeatCards(PER_STAGE, seededRng(seed));
      expect(cards).toHaveLength(PER_STAGE);
      expect(new Set(cards.map((card) => card.id)).size).toBe(PER_STAGE);
      const { noticed } = heatVerdictCounts(cards);
      expect(noticed / PER_STAGE).toBeGreaterThanOrEqual(HEAT_NOTICED_MIN_SHARE);
      expect(noticed / PER_STAGE).toBeLessThanOrEqual(HEAT_NOTICED_MAX_SHARE);
      expect(heatLongestRun(cards.map((card) => card.verdict))).toBeLessThanOrEqual(HEAT_MAX_RUN);
    }
  });

  it('holds the rules at other sizes too', () => {
    for (let seed = 1; seed <= 100; seed++) {
      for (const count of [4, 5, 10, 20]) {
        const cards = dealHeatCards(count, seededRng(seed));
        expect(cards).toHaveLength(count);
        expect(new Set(cards.map((card) => card.id)).size).toBe(count);
        const { noticed } = heatVerdictCounts(cards);
        expect(noticed / count).toBeGreaterThanOrEqual(HEAT_NOTICED_MIN_SHARE);
        expect(noticed / count).toBeLessThanOrEqual(HEAT_NOTICED_MAX_SHARE);
        expect(heatLongestRun(cards.map((card) => card.verdict))).toBeLessThanOrEqual(HEAT_MAX_RUN);
      }
    }
  });

  it('prefers cards not yet seen, skips cards already dealt, and keeps a run from crossing the join', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const random = seededRng(seed);
      const first = dealHeatCards(PER_STAGE, random);
      const seen = new Set(first.map((card) => card.id));
      const second = dealHeatCards(PER_STAGE, random, { seen });
      expect(second.filter((card) => seen.has(card.id))).toHaveLength(0);
      for (const card of second) {
        seen.add(card.id);
      }
      const third = dealHeatCards(PER_STAGE, random, { seen });
      expect(third.filter((card) => seen.has(card.id))).toHaveLength(0);

      // A top-up inside a stage: nothing already dealt, and no run of four across the join.
      const exclude = new Set(first.map((card) => card.id));
      const tail = first.map((card) => card.verdict);
      const more = dealHeatCards(4, random, { exclude, tail });
      expect(more.filter((card) => exclude.has(card.id))).toHaveLength(0);
      expect(heatLongestRun([...tail, ...more.map((card) => card.verdict)])).toBeLessThanOrEqual(HEAT_MAX_RUN);
    }
  });

  it('counts the longest run', () => {
    expect(heatLongestRun([])).toBe(0);
    expect(heatLongestRun(['normal', 'normal', 'noticed', 'noticed', 'noticed', 'normal'])).toBe(3);
  });
});

describe('heat check — the level', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetPersistenceForTests();
    const defaults = createDefaultSave();
    useDojoStore.getState().hydrate(defaults.dojo);
    useEconomyStore.getState().hydrate(defaults.economy);
    useProgressionStore.getState().hydrate(defaults.progression);
    useSettingsStore.getState().hydrate(defaults.settings);
    __setHeatCheckRngForTests(seededRng(11));
    store().load(6, 4);
  });

  afterEach(() => {
    store().reset();
    __setHeatCheckRngForTests();
    jest.useRealTimers();
  });

  it('is Kepler level 4: three stages of fourteen, three strikes, no clock', () => {
    expect(trainingLevelSpec(6, 4)).toMatchObject({
      mode: 'game',
      game: 'heatCheck',
      perStage: PER_STAGE,
      stageCount: 3,
      strikes: 3,
      unit: 'SORTED',
    });
    expect(store().spec?.game).toBe('heatCheck');
    expect(store().status).toBe('idle');
    expect(store().stageCount).toBe(3);
    expect(store().queue).toHaveLength(0);
  });

  it('begin deals the stage, with no clock and no timer running', () => {
    store().begin();
    expect(store().status).toBe('playing');
    expect(store().queue).toHaveLength(PER_STAGE);
    expect(store().target).toBe(PER_STAGE);
    expect(store().clock).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
    jest.advanceTimersByTime(60000);
    expect(store().misses).toBe(0);
    expect(store().status).toBe('playing');
  });

  it('a right bin counts, fills the bin, lights it for a beat, then the next card is live', () => {
    store().begin();
    const [front, next] = store().queue;
    expect(store().sort(front.verdict)).toBe(true);
    expect(store().progress).toBe(1);
    expect(store().tally[front.verdict]).toBe(1);
    expect(store().judging).toBe(true);
    expect(store().result).toMatchObject({ cardKey: front.key, right: true, correct: front.verdict });
    expect(store().result?.line).toBe(`YES: ${HEAT_BIN_LABELS[front.verdict]}.`);
    // No answer is taken during the beat.
    expect(store().sort(next.verdict)).toBe(false);
    expect(store().progress).toBe(1);
    jest.advanceTimersByTime(HEAT_RIGHT_BEAT_MS - 1);
    expect(store().judging).toBe(true);
    jest.advanceTimersByTime(1);
    expect(store().judging).toBe(false);
    expect(store().queue[0].key).toBe(next.key);
  });

  it('a wrong bin is a strike and shows why for a beat; the card is not replaced', () => {
    store().begin();
    const [front, next] = store().queue;
    expect(store().sort(wrongBin(front.verdict))).toBe(false);
    expect(store().misses).toBe(1);
    expect(store().progress).toBe(0);
    expect(store().tally).toEqual({ normal: 0, noticed: 0 });
    expect(store().result).toMatchObject({ right: false, correct: front.verdict, picked: wrongBin(front.verdict) });
    expect(store().result?.line).toBe(front.why);
    jest.advanceTimersByTime(HEAT_MISS_BEAT_MS - 1);
    expect(store().judging).toBe(true);
    jest.advanceTimersByTime(1);
    expect(store().judging).toBe(false);
    expect(store().queue).toHaveLength(PER_STAGE - 1);
    expect(store().queue[0].key).toBe(next.key);
  });

  it('the stage still needs fourteen right after misses: the lane tops itself up without a repeat', () => {
    store().begin();
    const shown: string[] = [];
    const verdicts: HeatVerdict[] = [];
    for (let miss = 0; miss < 3; miss++) {
      const front = store().queue[0];
      shown.push(front.id);
      verdicts.push(front.verdict);
      store().sort(wrongBin(front.verdict));
      jest.advanceTimersByTime(HEAT_MISS_BEAT_MS);
    }
    expect(store().misses).toBe(3);
    expect(store().status).toBe('playing');
    let guard = 0;
    while (store().status === 'playing' && guard++ < 2000) {
      if (store().judging) {
        jest.advanceTimersByTime(100);
        continue;
      }
      const front = store().queue[0];
      shown.push(front.id);
      verdicts.push(front.verdict);
      expect(store().sort(front.verdict)).toBe(true);
    }
    expect(store().progress).toBe(PER_STAGE);
    expect(store().stars).toBe(1);
    expect(store().tally.normal + store().tally.noticed).toBe(PER_STAGE);
    expect(shown).toHaveLength(PER_STAGE + 3);
    expect(new Set(shown).size).toBe(shown.length);
    expect(heatLongestRun(verdicts)).toBeLessThanOrEqual(HEAT_MAX_RUN);
  });

  it('a strike past the limit ends the run as failed, with no timers left', () => {
    store().begin();
    let guard = 0;
    let last = store().queue[0];
    while (store().status === 'playing' && guard++ < 200) {
      if (store().judging) {
        jest.advanceTimersByTime(100);
        continue;
      }
      last = store().queue[0];
      store().sort(wrongBin(last.verdict));
    }
    expect(store().status).toBe('failed');
    expect(store().misses).toBe(4);
    expect(store().stars).toBe(0);
    expect(store().clock).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
    // The reason for the last miss is still there for the failed panel.
    expect(store().result?.line).toBe(last.why);
    expect(store().sort('normal')).toBe(false);
    expect(store().misses).toBe(4);
  });

  it('reset mid-beat leaves no timers and an empty lane', () => {
    store().begin();
    store().sort(wrongBin(store().queue[0].verdict));
    expect(jest.getTimerCount()).toBe(1);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
    expect(store().status).toBe('idle');
    expect(store().queue).toHaveLength(0);
    expect(store().result).toBeNull();
    expect(store().judging).toBe(false);
    expect(store().misses).toBe(0);
    store().begin();
    store().sort(store().queue[0].verdict);
    store().reset();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('a perfect run: a star a stage, a pause at the clear, then the level is complete', () => {
    const spec = trainingLevelSpec(6, 4);
    store().begin();
    const first = playStageRight();
    expect(first).toHaveLength(PER_STAGE);
    expect(store().stars).toBe(1);
    expect(store().status).toBe('feedback');
    jest.advanceTimersByTime(1400);
    expect(store().status).toBe('playing');
    expect(store().stage).toBe(1);
    expect(store().tally).toEqual({ normal: 0, noticed: 0 });
    const second = playStageRight();
    expect(store().status).toBe('cleared');
    expect(store().stars).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
    expect(useDojoStore.getState().flashLevels[flashLevelKey(6, 4)]).toBe(2);
    store().keepGoing();
    expect(store().stage).toBe(2);
    const third = playStageRight();
    // Three stages, and no card came up twice in the whole run.
    expect(new Set([...first, ...second, ...third]).size).toBe(3 * PER_STAGE);
    expect(store().stars).toBe(3);
    expect(store().misses).toBe(0);
    expect(store().status).toBe(spec.mode === 'game' && spec.countCheck ? 'countCheck' : 'levelComplete');
    expect(jest.getTimerCount()).toBe(0);
    store().finishCountCheck();
    expect(store().status).toBe('levelComplete');
    expect(useDojoStore.getState().flashLevels[flashLevelKey(6, 4)]).toBe(3);
  });

  it('every stage of a run keeps the dealing rules, over many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      __setHeatCheckRngForTests(seededRng(seed));
      store().begin();
      for (let stage = 0; stage < 3; stage++) {
        const queue = store().queue;
        expect(queue).toHaveLength(PER_STAGE);
        expect(new Set(queue.map((card) => card.id)).size).toBe(PER_STAGE);
        const { noticed } = heatVerdictCounts(queue);
        expect(noticed).toBeGreaterThanOrEqual(Math.ceil(PER_STAGE * HEAT_NOTICED_MIN_SHARE));
        expect(noticed).toBeLessThanOrEqual(Math.floor(PER_STAGE * HEAT_NOTICED_MAX_SHARE));
        expect(heatLongestRun(queue.map((card) => card.verdict))).toBeLessThanOrEqual(HEAT_MAX_RUN);
        playStageRight();
        if (store().status === 'feedback') {
          jest.advanceTimersByTime(1400);
        } else {
          store().keepGoing();
        }
      }
      expect(store().stars).toBe(3);
      store().reset();
    }
  });

  it('Stop at the clear banks two stars and ends the run', () => {
    store().begin();
    playStageRight();
    jest.advanceTimersByTime(1400);
    playStageRight();
    store().stopRun();
    expect(['countCheck', 'levelComplete']).toContain(store().status);
    expect(store().stars).toBe(2);
  });

  it('sorting outside play is ignored', () => {
    expect(store().sort('normal')).toBe(false);
    store().begin();
    playStageRight();
    expect(store().status).toBe('feedback');
    expect(store().sort('normal')).toBe(false);
    expect(store().misses).toBe(0);
  });
});
