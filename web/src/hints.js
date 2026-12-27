// What the player says about each technique the engine's hints use. `{value}` stands for the mark the hint leads to, and `{area}` for where it looks, such as "row 3".
const tries = {
  short_contradiction: 'Try the other choice in the outlined place and follow what it forces. A rule breaks within a few steps.',
  contradiction: 'Try the other choice in the outlined place and follow what it forces. After a longer chain, a rule breaks.',
};
const digits = {
  hidden_single: '{value} fits in only one cell of {area}.',
  naked_single: 'Every other digit already appears in line with this cell.',
  peer_elimination: 'The digits already written leave one choice here.',
  naked_pair: 'Two cells here can only hold the same two digits. Those digits are used up, so the other cells lose them.',
};
export const HINTS = {
  aquarium: {...tries,
    routine: 'Water lies level in a tank and fills it from the bottom, and a line stops at its number. That settles these cells.',
    too_big: 'Filling this tank would put more water in the line than its number allows.',
    needed: 'Without water in this tank, the line cannot reach its number.',
    combinations: 'Go through the ways these tanks can add up to the number. The outlined cells come out the same in all of them.',
  },
  binairo: {...tries,
    routine: 'This line already has all of one digit, so the rest are the other.',
    pair: 'Two equal digits are side by side. A third would make three in a row.',
    gap: 'Two equal digits have one cell between them. The same digit there would make three in a row.',
    one_left: 'This line needs one more of a digit, and most places for it would leave three in a row elsewhere.',
    duplicate: 'This line needs one more of a digit. Some places for it leave three in a row, and others make a copy of a finished line.',
  },
  chocona: {...tries,
    routine: 'A region has reached its number or needs all its open cells, or a shaded group has to fill out its rectangle.',
    bend: 'Shading this cell would join a group that cannot be a rectangle.',
    overflow: 'Shading this cell would stretch a rectangle into a region and pass its number.',
    combinations: 'Go through the ways to shade this region. The outlined cells come out the same in all of them.',
  },
  fillomino: {...tries,
    region_complete: 'This group has its full size, so its neighbours hold other numbers.',
    too_big: 'Writing the same number here would join groups into one that is too large.',
    only_exit: 'This group has to grow, and there is one way out.',
    exact_room: 'This group has exactly as much room as it needs, so it fills all of it.',
    no_room: 'Some numbers need more room than there is around these cells.',
    pair: 'These two cells are closed in. Go through the ways to fill them.',
    must_include: 'This group cannot reach its size without the outlined cell.',
    completions: 'This group is nearly complete. Go through the ways to finish it.',
    pocket: 'This small area is closed in. Go through the ways to fill it.',
    forced: 'One of the numbers would break a rule here at once.',
  },
  hashi: {...tries,
    island_complete: 'This island has all its bridges, so it gets no more.',
    crossing: 'Bridges cannot cross, so a bridge here blocks the others.',
    island_bounds: 'Count how many bridges this island needs and how many each direction can hold.',
    isolated_pair: 'Joining these two islands this way would finish both and cut them off from the rest.',
    only_connection: 'This is the only link left between two parts of the puzzle, so it needs a bridge.',
    forced: 'One of the choices here would break a rule at once.',
  },
  hitori: {...tries,
    routine: 'Cells beside a shaded cell stay unshaded, and repeats of an unshaded number in its line are shaded.',
    sandwich: 'This cell sits between two equal numbers. One of them is shaded, and shaded cells cannot touch.',
    pair: 'Two equal numbers are side by side. One of them stays, so every other copy in the line is shaded.',
    corner: 'Leaving this corner unshaded would shade both of its neighbours and cut it off.',
    cut: 'Shading this cell would split the unshaded cells into separate parts.',
    forced: 'One of the choices here breaks a rule almost at once.',
  },
  kakurasu: {...tries,
    line_complete: 'This line has reached its number, so the rest stays unshaded.',
    too_heavy: 'This cell is worth more than the line still needs.',
    needed: 'Without this cell, the rest of the line cannot reach its number.',
    combinations: 'Go through the few ways to reach this number. The outlined cells come out the same in all of them.',
    many_combinations: 'Go through the ways to reach this number. There are many, but the outlined cells come out the same in all of them.',
  },
  kakuro: {...tries,
    digit_used: 'A digit appears once in a run, and the digits already written leave one choice here.',
    single: 'One digit is left for this cell.',
    sum_combinations: 'Go through the sets of digits that add up to this sum.',
    only_cell: 'Every way to make this sum uses {value}, and it fits in only one cell of the run.',
    combination_fit: 'Go through the ways to make this sum, and keep those whose digits all fit in the cells.',
  },
  nurikabe: {...tries,
    island_complete: 'This island has all its cells, so the sea surrounds it.',
    all_complete: 'Every island is complete, so the rest is sea.',
    separate_clues: 'This cell touches two islands. Leaving it as land would join them.',
    no_pool: 'Three cells of this 2×2 block are sea, so the fourth is land.',
    island_exit: 'This island has to grow, and there is one way out.',
    sea_exit: 'This part of the sea has to reach the rest, and there is one way out.',
    unreachable: 'No island has enough cells left to reach this far.',
    forced: 'The other choice here would break a rule at once.',
  },
  skyscrapers: {...tries, ...digits,
    naked_single: 'One height is left for this cell.',
    peer_elimination: 'The heights already written leave one choice here.',
    naked_pair: 'Two cells here can only hold the same two heights. Those heights are used up, so the other cells lose them.',
    clue_bounds: 'Tall buildings close to a clue hide the ones behind them. The clue limits how tall each cell can be.',
    last_cells: 'A few cells are open in this line. Go through the ways to fill them that fit its clues.',
    clue_orders: 'Go through the ways to fill this line that fit one of its clues.',
    line_orders: 'Go through the ways to fill this line that fit both of its clues.',
  },
  sudoku: {...tries, ...digits,
    pointing: 'In this box, one digit fits only in cells of a single line. It is somewhere in those cells, so the rest of the line loses it.',
    claiming: 'In this line, one digit fits only inside a single box. It is somewhere in those cells, so the rest of the box loses it.',
    hidden_pair: 'Two digits fit in only the same two cells here, so those cells hold nothing else.',
    naked_triple: 'Three cells here share only three digits, so the other cells lose them.',
    hidden_triple: 'Three digits fit in only the same three cells here, so those cells hold nothing else.',
    naked_quad: 'Four cells here share only four digits, so the other cells lose them.',
    hidden_quad: 'Four digits fit in only the same four cells here, so those cells hold nothing else.',
    x_wing: 'In two lines, one digit fits only in the same two crossing lines. It uses both, so the rest of the crossing lines lose it.',
    swordfish: 'In three lines, one digit fits only in the same three crossing lines, so the rest of the crossing lines lose it.',
    jellyfish: 'In four lines, one digit fits only in the same four crossing lines, so the rest of the crossing lines lose it.',
    skyscraper: 'In two lines, one digit has two places each, and two of those places line up. One of the other two holds the digit.',
    two_string_kite: 'A row and a column each have two places for one digit, and two of those places share a box. One of the other two holds the digit.',
    turbot_fish: 'Two pairs of places for one digit are linked, so at least one end of the chain holds it.',
    xy_wing: 'The three cells have two choices each. Whichever digit the middle one takes, one of the others holds the shared digit.',
    xyz_wing: 'Whichever digit the middle cell takes, one of the three cells holds the shared digit.',
    w_wing: 'Two cells have the same two choices and are linked, so one of them holds the shared digit.',
    simple_coloring: 'Follow one digit through the places where it has two choices. The places fall into two sets, and one whole set is right.',
    extended_coloring: 'Follow one digit through the places where it has two choices. The places fall into two sets, and one whole set is right.',
    x_chain: 'Follow one digit along this chain. At least one end holds it.',
    xy_chain: 'Follow this chain of cells with two choices. At least one end holds the shared digit.',
  },
};
/** Skyscrapers techniques that read the clues of one line. Each line is a page of its own. */
const CLUE_LINES = new Set(['clue_bounds','last_cells','clue_orders','line_orders']);
/** Techniques whose reasoning spreads over the board, so a hint points at the cells they settle. */
const SPREAD = new Set(['routine','forced','unreachable','all_complete','short_contradiction','contradiction']);
/**
 * Turns the engine's steps into the pages of a hint. A page has the text, the cells and links to look at (`area`), and the ones it is about (`target`). The first page only says where to look, and the last page's target is what can be filled in.
 * `index` gives the position of a place among the marks, `valueName` names a removed value, and `places` are the positions the last step settles.
 */
export function hintPages(genre, steps, {index, valueName, places, placeText, where, limit}) {
  const groups = [];
  for (const step of steps) {
    const last = groups.at(-1);
    const same = last && last.technique === step.technique && (!CLUE_LINES.has(step.technique) || JSON.stringify(last.places) === JSON.stringify(step.places));
    if (same && step !== steps.at(-1)) { last.places.push(...step.places); last.removed.push(...step.removed); }
    else groups.push({technique: step.technique, places: [...step.places], removed: [...step.removed]});
  }
  const pages = groups.map((group, k) => {
    const final = k === groups.length - 1, target = new Set(final ? places : group.removed.map(l => index(l.place)));
    let area = new Set([...group.places.map(index), ...target]);
    if (SPREAD.has(group.technique) || area.size > limit) area = new Set(target);
    const values = [...new Set(group.removed.map(l => valueName(l.value)))];
    const text = HINTS[genre]?.[group.technique] ?? 'The rules leave one choice here.';
    const result = final ? placeText : values.length <= 3 ? `This rules out ${values.join(' and ')} in the outlined places.` : 'This rules out some choices in the outlined places.';
    return {text: text.includes('{area}') ? text.replaceAll('{area}', where(area)) : text, result, area, target, clues: CLUE_LINES.has(group.technique)};
  });
  return [{text: `Look at ${where(pages[0].area)}.`, result: '', area: pages[0].area, target: new Set(), clues: pages[0].clues}, ...pages];
}
/** What a player does in each game, in a few words, for the overview and the top of the player. */
export const GOALS = {
  aquarium: 'Fill the tanks with water to match the clues.',
  binairo: 'Fill the grid with 0s and 1s, never three alike in a row.',
  chocona: 'Shade rectangles so each region matches its number.',
  fillomino: 'Divide the grid into groups as big as the numbers in them.',
  hashi: 'Connect the islands with bridges until every number is met.',
  hitori: 'Shade cells until no number repeats in a row or column.',
  kakurasu: 'Shade cells whose positions add up to the clues.',
  kakuro: 'A crossword with digits: each run adds up to its clue.',
  nurikabe: 'Shade the sea and leave islands of the right size.',
  skyscrapers: 'Place buildings so each clue counts the ones seen from it.',
  sudoku: 'Put every digit once in each row, column and box.',
};
