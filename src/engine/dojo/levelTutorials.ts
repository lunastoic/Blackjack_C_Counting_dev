import { flashLevelKey } from './countFlash';

/**
 * Per-level walkthroughs — one to three short slides (four at most) shown the
 * first time a level starts, explaining what that level asks for. The Hi-Lo
 * values primer (FlashTutorial) runs only before map 1, level 1; its slide
 * here follows the primer.
 */

export interface TutorialSlide {
  readonly title: string;
  readonly body: string;
}

export const MAX_TUTORIAL_SLIDES = 4;

const slides = (
  ...entries: readonly (readonly [title: string, body: string])[]
): readonly TutorialSlide[] => entries.map(([title, body]) => ({ title, body }));

const LEVEL_TUTORIALS: Readonly<Record<string, readonly TutorialSlide[]>> = {
  // -------------------------------------------------------------------------
  // Map 1 — Running Count Basics
  // -------------------------------------------------------------------------
  // One slide: the primer has just run, so the first level is a single tap away.
  '1:1': slides([
    'One card at a time',
    'Tap its value: −1, 0 or +1, before the meter runs dry. Twenty-one right clears the level; a fourth miss ends the run.',
  ]),
  '1:2': slides(
    ['Cancel them out', 'A +1 and a −1 add up to 0. Drag a 2–6 onto the nearest 10–A and both vanish.'],
    ['Zeros just go', 'A 7, 8 or 9 is already 0 — tap it to clear it.'],
    ['Call what’s left', 'When no pairs are left, tap the count of the cards still on the board.'],
    ['Watch the meter', 'It drains while the grid is up; every clear tops it up. A bad drop costs a strike.'],
  ),
  '1:3': slides(
    ['Pairs, then threes, then fours', 'Add the cards in each group and tap the total. Eight right at each size earns a star.'],
    ['Cancel first, then count', 'Pair every high with a low. Whatever is left over is the answer.'],
  ),
  '1:4': slides(
    ['Card Rain', 'Cards drop from the top one at a time. The total is never shown — start at 0 and add each card.'],
    ['When the rain stops', 'Every 5 to 10 cards it pauses. Type the running count since the very first card.'],
  ),
  '1:5': slides(
    ['Table night: your hands, your count', 'A one-deck shoe. You play every hand — the glowing button is the book play.'],
    ['Count before you bet', 'Before each hand, call the running count before the clock runs out.'],
    ['Eighty percent clears it', 'Ten hands. Every count right earns all three stars.'],
  ),
  '1:6': slides(
    ['Boss: Zero Hero', 'A full deck always counts back to 0, so the deal stops early: somewhere from card 39 to 48.'],
    ['Type the count', 'When the cards stop, type the running count. Three rounds; two right clears it.'],
  ),

  // -------------------------------------------------------------------------
  // Map 2 — Io Inferno: basic strategy
  // -------------------------------------------------------------------------
  '2:1': slides(
    ['Fill the chart', 'Part of the hit-or-stand chart is missing. Drag an S or an H tile into each gap.'],
    ['Two boards', 'A wrong tile is a strike. Finish both boards to clear the level.'],
  ),
  '2:2': slides(
    ['Paint the doubles', 'Swipe across the boxes where the book says to double. Some rows have none.'],
    ['Row by row', 'Tap Row Done to check a row. Hard totals first, then soft hands.'],
  ),
  '2:3': slides(
    ['Split or keep', 'A pair comes up against the dealer’s card. Pull the cards apart to split, or keep them together.'],
    ['Beat the clock', 'Twelve pairs a stage, and the clock gets shorter. A miss or a slow answer is a strike.'],
  ),
  '2:4': slides(
    ['Sort the hands', 'Drag each hand into its bin: hit, stand, double or split.'],
    ['Three waves', 'Ten hands a wave, a star for each. A hand in the wrong bin is a strike.'],
  ),
  '2:5': slides(
    ['Table night', 'Ten hands. Every move is graded and no button lights up.'],
    ['Count before you bet', 'Before each hand, call the running count — eight seconds on the clock.'],
  ),
  '2:6': slides(
    ['Boss: a clean shoe', 'A whole two-deck shoe that you play, calling the count before every hand.'],
    ['Three strikes of each', 'A third bad move or a third wrong count ends it. 85% clears.'],
  ),

  // -------------------------------------------------------------------------
  // Map 3 — Europa Ice: the true count
  // -------------------------------------------------------------------------
  '3:1': slides(
    ['Which shoe is better?', 'Each shoe shows a running count and a discard tray. Tap the one that is better for you.'],
    ['Count per deck', 'A big count spread over many decks is worth less than a small one near the end.'],
  ),
  '3:2': slides(
    ['Deal it out', 'The running count is a pile of chips. Each deck left is a box. Give every box the same.'],
    ['Left over stays', 'What one box holds is the true count. Chips that can’t make a full round stay in the pile.'],
  ),
  '3:3': slides(
    ['The true count', 'Running count ÷ decks left, rounded down. +8 with 2 decks left is +4.'],
    ['Fill the grid', 'Drag true counts into the gaps. Whole decks, then half decks, then minus counts.'],
  ),
  '3:4': slides(
    ['Read the tray', 'The top row is now discard trays. Take the cards dealt from the shoe to get decks left.'],
    ['Then divide', 'Drag in the true count for each box. Three strikes for the run.'],
  ),
  '3:5': slides(
    ['Table night, true count', 'Twelve hands at a four-deck table, with the right move lit for you.'],
    ['Call the true count', 'Before each hand, the TRUE count — ten seconds on the clock.'],
  ),
  '3:6': slides(
    ['Boss: the ice table', 'Sixteen hands at a six-deck table. No chart, and your moves are graded.'],
    ['Two calls per hand', 'Before each deal: the running count, then the true count. 85% clears.'],
  ),

  // -------------------------------------------------------------------------
  // Map 4 — Ganymede: betting the count
  // -------------------------------------------------------------------------
  '4:1': slides(
    ['The betting ramp', 'A step for each true count. Stack chips until every step holds its bet.'],
    ['One shape', 'True count take one off: flat at the bottom, one more chip a step, never more than 8.'],
  ),
  '4:2': slides(
    ['Chip rush', 'True-count cards slide toward the edge. Bet on the front one.'],
    ['Drop the right stack', 'Drag the stack onto the circle before it escapes. Each wave is faster.'],
  ),
  '4:3': slides(
    ['What is a unit?', 'One unit is your bankroll ÷ 1,000. On $10,000 a unit is $10.'],
    ['Push the chips', 'Work out the bet, then push reds, greens and blacks into the circle until the money is right.'],
  ),
  '4:4': slides(
    ['Ride the count', 'The true count moves like a line on a chart. Slide the lever so your bet follows it.'],
    ['Walk away', 'At −2 or lower, slide down to WALK. Out of step for 3 seconds is a strike.'],
  ),
  '4:5': slides(
    ['Table night, your bets', 'Fifteen hands at a two-deck table. You size every bet, or walk away.'],
    ['Walk at −2', 'Bets and moves are graded. Walking sits you down at a fresh shoe. 85% clears.'],
  ),
  '4:6': slides(
    ['Boss: high roller', 'Three players on autoplay at a six-deck table. You watch and count.'],
    ['One call per hand', 'Before each hand, set your bet. A miss shows the counts you should have had. 85% clears.'],
  ),

  // -------------------------------------------------------------------------
  // Map 5 — Titan: playing the count
  // -------------------------------------------------------------------------
  '5:1': slides(
    ['Insurance', 'The dealer shows an Ace. Insure only when the true count is +3 or higher.'],
    ['Push or flick', 'Push your chip onto the line to insure. Flick it away to pass.'],
  ),
  '5:2': slides(
    ['The seven numbers', 'Seven plays change with the count. Each has one number to remember.'],
    ['Match them', 'Drag each hand onto the true count where its play changes.'],
  ),
  '5:3': slides(
    ['Patches, not a new chart', 'A true count sits on top of the chart you know. Only a few boxes change.'],
    ['Patch what changes', 'Drag S and D onto the boxes that change at that count. Leave the rest alone.'],
  ),
  '5:4': slides(
    ['Chart or change?', 'Each hand comes with a count. Has the count reached that hand’s number?'],
    ['Two bins', 'Chart Play if not, Change It if so. Most hands stay on the chart.'],
  ),
  '5:5': slides(
    ['Table night, no count shown', 'Fifteen hands at a two-deck table. You keep the count yourself.'],
    ['Change, insure, or leave', 'Play the count plays, insure at +3, and leave the table at −2 or lower.'],
  ),
  '5:6': slides(
    ['Boss: the Titan table', 'Twenty hands at a six-deck table with nothing shown.'],
    ['Everything graded', 'Bets, moves, count plays and insurance, with a count check every third hand.'],
  ),

  // -------------------------------------------------------------------------
  // Map 6 — Kepler: the final exam
  // -------------------------------------------------------------------------
  '6:1': slides(
    ['One deck, on the clock', 'Tap to flip each card and keep the count. Four cards are held back.'],
    ['Set the final count', 'When the deck runs out, set your count on the reel. Under 30 seconds clears it.'],
  ),
  '6:2': slides(
    ['Skip the zeros', 'A low card with a high card is 0. So is a hand of 7s, 8s and 9s.'],
    ['Tap, then count', 'Tap each hand that adds to 0. Count what is left and set it on the reel.'],
  ),
  '6:3': slides(
    ['Never recount', 'You hold one number. The old cards are face down and already counted.'],
    ['Add the new cards', 'Add only the new cards to your number and set the new total on the reel.'],
  ),
  '6:4': slides(
    ['Counting is legal', 'But a casino can ask you to stop. Players get spotted by how they act.'],
    ['Normal or noticed?', 'Drag each one into a bin. The cover rule: never raise by more than double.'],
  ),
  '6:5': slides(
    ['The long shift', 'About thirty hands of an eight-deck shoe, with chips and noise around you.'],
    ['Climb slowly', 'Raise your bet by no more than double at a time. Dropping is always fine.'],
  ),
  '6:6': slides(
    ['Final boss', 'An eight-deck shoe with the pit boss watching. Everything is graded.'],
    ['Cover and walk', 'Never more than double your last bet. Walk away at −2 or lower. 90% clears.'],
  ),
};

/** The walkthrough for one level (empty if none is written). */
export function levelTutorial(mapId: number, level: number): readonly TutorialSlide[] {
  return LEVEL_TUTORIALS[flashLevelKey(mapId, level)] ?? [];
}
