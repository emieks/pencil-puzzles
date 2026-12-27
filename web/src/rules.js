// What the player's marks say about the rules: the cells in each broken rule, which clues are finished, and what the selected cell's lines or group still need.
import {run} from './model.js';
const sides = (view, i) => {
  const r = Math.floor(i / view.cols), c = i % view.cols;
  return [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([a, b]) => a >= 0 && a < view.rows && b >= 0 && b < view.cols).map(([a, b]) => a * view.cols + b);
};
/** The cells joined to `start` by sides through cells that `inside` accepts. */
export function flood(view, start, inside) {
  const seen = new Set([start]), todo = [start];
  while (todo.length) for (const j of sides(view, todo.pop())) if (!seen.has(j) && inside(j)) { seen.add(j); todo.push(j); }
  return seen;
}
const rowCells = (view, r) => Array.from({length: view.cols}, (_, c) => r * view.cols + c);
const colCells = (view, c) => Array.from({length: view.rows}, (_, r) => r * view.cols + c);
/** The separate parts of the cells that `inside` accepts, smallest first. */
function parts(view, inside) {
  const out = [], seen = new Set();
  view.cells.forEach((_, i) => { if (!inside(i) || seen.has(i)) return; const part = flood(view, i, inside); for (const j of part) seen.add(j); out.push(part); });
  return out.sort((a, b) => a.size - b.size);
}
/** For each value that appears more than once in `cells`, the cells that have it. */
function repeats(cells, value) {
  const at = new Map();
  for (const i of cells) { const v = value(i); if (v !== null) at.set(v, [...(at.get(v) || []), i]); }
  return [...at].filter(([, list]) => list.length > 1);
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** The groups of islands on a Hashi board that drawn bridges, and places still open for one, hold together; smallest first. */
function islandGroups(view, values) {
  const n = view.cells.length, drawn = k => Number(values[n + k]) || 0, need = new Map(), have = new Map(), ends = new Map();
  view.cells.forEach((cell, i) => { if (cell.circled) { need.set(i, Number(cell.value)); have.set(i, 0); ends.set(i, []); } });
  const links = view.links.map((link, k) => { const p = link.place.link; return {k, p, a: p.row * view.cols + p.col, b: p.row2 * view.cols + p.col2}; });
  for (const {k, a, b} of links) { have.set(a, have.get(a) + drawn(k)); have.set(b, have.get(b) + drawn(k)); }
  const open = l => have.get(l.a) < need.get(l.a) && have.get(l.b) < need.get(l.b) && links.every(m => !drawn(m.k) || !crosses(l.p, m.p));
  for (const l of links) if (drawn(l.k) || open(l)) { ends.get(l.a).push(l.b); ends.get(l.b).push(l.a); }
  const out = [], seen = new Set();
  for (const start of need.keys()) {
    if (seen.has(start)) continue;
    const group = new Set([start]), todo = [start];
    while (todo.length) for (const j of ends.get(todo.pop())) if (!group.has(j)) { group.add(j); todo.push(j); }
    for (const i of group) seen.add(i);
    out.push(group);
  }
  return out.sort((a, b) => a.size - b.size);
}
/** Whether two links cross between their ends. */
function crosses(p, q) {
  if ((p.row === p.row2) === (q.row === q.row2)) return false;
  const [h, v] = p.row === p.row2 ? [p, q] : [q, p];
  return v.col > h.col && v.col < h.col2 && h.row > v.row && h.row < v.row2;
}
/**
 * Turns the engine's broken rules into what the player shows for each: a sentence, the cells and links it involves, and its clue.
 * `clue` is `{side, index}` for a clue beside the grid, and `part` names the half of a Kakuro block.
 */
export function brokenRules(genre, view, values, violations) {
  const blank = view.marks[0].value, n = view.cells.length, is = v => i => values[i] === v, shaded = is('#'), dotted = is('-');
  return violations.flatMap(v => {
    const p = v.place, rule = v.rule, about = Object.fromEntries(v.values || []);
    const line = p.row !== undefined ? {name: `Row ${p.row + 1}`, cells: rowCells(view, p.row), clue: {side: 'right', index: p.row}} : p.col !== undefined ? {name: `Column ${p.col + 1}`, cells: colCells(view, p.col), clue: {side: 'bottom', index: p.col}} : null;
    const at = p.cell ? p.cell.row * view.cols + p.cell.col : -1, region = p.region === undefined ? [] : view.cells.flatMap((c, i) => c.region === p.region ? [i] : []);
    const make = (text, cells = [], more = {}) => [{text, cells: [...cells], links: [], ...more}];
    const marked = () => make('The marked cells break a rule.', line ? line.cells.filter(i => values[i] !== blank) : at >= 0 ? [at] : region.filter(i => values[i] !== blank));
    switch (genre) {
      case 'aquarium': {
        if (line) return about.count > about.clue ? make(`${line.name} has more water than its number.`, line.cells.filter(shaded), {clue: line.clue}) : make(`${line.name} has too little room left for its water.`, line.cells.filter(dotted), {clue: line.clue});
        const row = i => Math.floor(i / view.cols), top = Math.min(...region.filter(shaded).map(row)), low = Math.max(...region.filter(dotted).map(row));
        return make('A tank has air level with its water or below it.', region.filter(i => (dotted(i) && row(i) >= top) || (shaded(i) && row(i) <= low)));
      }
      case 'binairo': {
        if (!line) return marked();
        if (rule === 1) return make(`${line.name} has ${about.length} ${about.digit}s side by side.`, line.cells.slice(about.start, about.start + about.length));
        if (rule === 2) { const digit = about.zeros > about.ones ? '0' : '1'; return make(`${line.name} has too many ${digit}s.`, line.cells.filter(is(digit))); }
        const rows = p.row !== undefined;
        return make(`${rows ? 'Rows' : 'Columns'} ${about.same_as + 1} and ${(rows ? p.row : p.col) + 1} are the same.`, [...(rows ? rowCells : colCells)(view, about.same_as), ...line.cells]);
      }
      case 'chocona':
        if (rule === 1) return about.count > about.clue ? make(`A region of ${about.clue} has ${plural(about.count, 'shaded cell')}.`, region.filter(shaded)) : make(`A region has too few open cells to reach ${about.clue}.`, region.filter(dotted));
        return make('A shaded group can no longer be a rectangle.', flood(view, at, shaded));
      case 'fillomino': {
        if (rule !== 1) return marked();
        const group = flood(view, at, is(String(about.number)));
        return make(about.cells > about.number ? `A group of ${about.number}s has ${about.cells} cells.` : `A group of ${about.number}s has no room for ${plural(about.number, 'cell')}.`, group);
      }
      case 'hashi': {
        if (rule === 1) return make(about.bridges > about.number ? `An island of ${about.number} has ${plural(about.bridges, 'bridge')}.` : `An island of ${about.number} has no room for its bridges.`, [at]);
        if (rule === 2) {
          const {row, col} = p.cell, links = view.links.flatMap((l, k) => { const q = l.place.link, through = q.row === q.row2 ? q.row === row && q.col < col && col < q.col2 : q.col === col && q.row < row && row < q.row2; return through && Number(values[n + k]) ? [n + k] : []; });
          return make('Two bridges cross.', [], {links});
        }
        return make('Some islands are cut off from the rest.', islandGroups(view, values)[0] ?? []);
      }
      case 'hitori':
        if (rule === 1 && line) return make(`${line.name} has more than one unshaded ${about.number}.`, line.cells.filter(i => dotted(i) && view.cells[i].label === String(about.number)));
        if (rule === 2) return make('Two shaded cells share a side.', [at]);
        return make('Some unshaded cells are cut off from the rest.', parts(view, i => !shaded(i)).find(part => [...part].some(dotted)) ?? view.cells.keys());
      case 'kakurasu':
        return about.total > about.clue ? make(`${line.name} adds up to ${about.total}, more than ${about.clue}.`, line.cells.filter(shaded), {clue: line.clue}) : make(`${line.name} can no longer add up to ${about.clue}.`, line.cells.filter(i => values[i] !== blank), {clue: line.clue});
      case 'kakuro': {
        if (rule !== 1) return marked();
        const down = about.down === 1, first = at + (down ? view.cols : 1), cells = run(view, first, down ? 1 : 0, down ? 0 : 1), filled = cells.filter(i => values[i] !== blank), more = {block: at, part: down ? 'lower' : 'upper'};
        if (about.repeated !== undefined) return make(`A run has more than one ${about.repeated}.`, cells.filter(is(String(about.repeated))));
        return about.total > about.sum ? make(`A run adds up to ${about.total}, more than ${about.sum}.`, filled, more) : make(filled.length === cells.length ? `A run adds up to ${about.total}, less than ${about.sum}.` : `A run can no longer add up to ${about.sum}.`, filled, more);
      }
      case 'nurikabe': {
        const land = i => !shaded(i) && values[i] !== blank;
        if (rule === 1) {
          const island = flood(view, at, land), numbers = [...island].filter(i => !view.cells[i].editable);
          return make(numbers.length > 1 ? 'Two numbers are in one island.' : about.minimum > about.clue ? `The island of ${about.clue} has too many cells.` : `The island of ${about.clue} has too little room.`, island);
        }
        if (rule === 4) return make('A 2×2 block is all sea.', [at, at + 1, at + view.cols, at + view.cols + 1]);
        if (rule === 3 && about.components === 0) return make('The board has no sea.', [...view.cells.keys()].filter(land));
        if (rule === 3) return make('Part of the sea is cut off from the rest.', [...(parts(view, i => !land(i)).find(part => [...part].some(shaded)) ?? [])].filter(shaded));
        const joined = parts(view, land).find(part => [...part].filter(i => !view.cells[i].editable).length > 1);
        if (joined) return make('Two numbers are in one island.', joined);
        const lost = parts(view, i => !shaded(i)).find(part => [...part].some(dotted) && ![...part].some(i => !view.cells[i].editable));
        return make('Some island cells cannot belong to a number.', [...(lost ?? [])].filter(dotted));
      }
      case 'skyscrapers':
      case 'sudoku': {
        if (p.clue) return make(`The clue ${about.clue} can no longer be met.`, [], {clue: p.clue});
        const cells = line?.cells ?? region, found = repeats(cells, i => values[i] === blank ? null : values[i]);
        if (!found.length) return marked();
        return found.flatMap(([digit, where]) => make(`${line?.name ?? 'A box'} has more than one ${digit}.`, where));
      }
      default: return marked();
    }
  });
}
/** The clues that are finished, for dimming: lines and cells by index, and halves of Kakuro blocks as `index-upper` and `index-lower`. */
export function finishedClues(genre, view, values) {
  const done = {rows: new Set(), cols: new Set(), cells: new Set(), parts: new Set()}, blank = view.marks[0].value;
  const lines = (total) => {
    for (let r = 0; r < view.rows; r++) if (total(rowCells(view, r)) === Number(view.right[r])) done.rows.add(r);
    for (let c = 0; c < view.cols; c++) if (total(colCells(view, c)) === Number(view.bottom[c])) done.cols.add(c);
  };
  if (genre === 'aquarium') lines(cells => cells.filter(i => values[i] === '#').length);
  if (genre === 'kakurasu') lines(cells => cells.reduce((sum, i, k) => sum + (values[i] === '#' ? k + 1 : 0), 0));
  if (genre === 'chocona') {
    const count = new Map();
    view.cells.forEach((cell, i) => { if (values[i] === '#') count.set(cell.region, (count.get(cell.region) || 0) + 1); });
    view.cells.forEach((cell, i) => { if (cell.label && (count.get(cell.region) || 0) === Number(cell.label)) done.cells.add(i); });
  }
  if (genre === 'nurikabe') view.cells.forEach((cell, i) => {
    if (cell.editable) return;
    const island = flood(view, i, j => values[j] !== '#' && values[j] !== blank);
    if (island.size === Number(cell.value) && ![...island].some(j => j !== i && !view.cells[j].editable)) done.cells.add(i);
  });
  if (genre === 'kakuro') view.cells.forEach((cell, b) => {
    if (cell.block) for (const [part, step, dr, dc] of [['upper', 1, 0, 1], ['lower', view.cols, 1, 0]]) {
      if (!cell.block[part]) continue;
      const digits = run(view, b + step, dr, dc).map(i => values[i]);
      if (!digits.includes(blank) && new Set(digits).size === digits.length && digits.reduce((sum, d) => sum + Number(d), 0) === Number(cell.block[part])) done.parts.add(`${b}-${part}`);
    }
  });
  return done;
}
/** What the selected cell's lines (Kakurasu) or group (Fillomino) still need, as short lines of text. */
export function remaining(genre, view, values, i) {
  if (i < 0) return [];
  if (genre === 'kakurasu') {
    const r = Math.floor(i / view.cols), c = i % view.cols;
    return [['Row', r, rowCells(view, r), view.right[r]], ['Column', c, colCells(view, c), view.bottom[c]]].map(([name, k, cells, clue]) => {
      const left = Number(clue) - cells.reduce((sum, j, at) => sum + (values[j] === '#' ? at + 1 : 0), 0);
      return `${name} ${k + 1}: ${left > 0 ? `${left} left of ${clue}` : left === 0 ? `${clue} reached` : `over ${clue} by ${-left}`}`;
    });
  }
  if (genre === 'fillomino' && values[i] !== view.marks[0].value) return [`Group of ${values[i]}s: ${flood(view, i, j => values[j] === values[i]).size} of ${plural(Number(values[i]), 'cell')}`];
  return [];
}
/**
 * One step of Chocona's bookkeeping, seen straight from the marks: a region that has its number or needs all its open cells, or a group that has to fill its rectangle. Null when none settles a cell in `places`.
 */
export function choconaStep(view, values, places) {
  const wanted = new Set(places), shaded = i => values[i] === '#', open = i => values[i] === view.marks[0].value;
  const pick = (cells, text, area) => { const found = cells.filter(i => wanted.has(i)); return found.length ? {places: found, text, area} : null; };
  for (const cell of view.cells) {
    if (!cell.label) continue;
    const region = view.cells.flatMap((c, i) => c.region === cell.region ? [i] : []), have = region.filter(shaded).length, free = region.filter(open).length, clue = Number(cell.label);
    const step = have === clue ? pick(region.filter(open), 'This region has reached its number, so the rest stays unshaded.', region) : have + free === clue ? pick(region.filter(open), 'This region needs all its open cells to reach its number.', region) : null;
    if (step) return step;
  }
  for (const group of parts(view, shaded)) {
    const rows = [...group].map(i => Math.floor(i / view.cols)), cols = [...group].map(i => i % view.cols), box = [];
    for (let r = Math.min(...rows); r <= Math.max(...rows); r++) for (let c = Math.min(...cols); c <= Math.max(...cols); c++) box.push(r * view.cols + c);
    const step = pick(box.filter(open), 'This shaded group has to fill out its rectangle.', box);
    if (step) return step;
  }
  return null;
}
