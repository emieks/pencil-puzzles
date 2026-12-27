export function route(pathname, catalogue) {
  const parts = pathname.split('/').filter(Boolean);
  if (!parts.length) return {page:'home'};
  const game = catalogue.find(g => g.metadata.id === parts[0]);
  return game && parts.length === 2 && ['player','solver'].includes(parts[1]) ? {page:parts[1],game} : {page:'missing'};
}
/** The title and description of a page, for the browser tab, search results and link previews. Without a game it is the home page. */
export function pageMeta(game, page) {
  if (!game) return {title:'pencil-puzzles: play and solve pencil puzzles online',description:'Play sudoku, kakuro, nurikabe and more in your browser. Every puzzle has one solution and a level from easy to expert.'};
  const name = game.metadata.name, lower = name.toLowerCase();
  return page === 'solver'
    ? {title:`${name} solver · pencil-puzzles`,description:`Enter ${lower} clues or paste a puzzle ID to get the solution.`}
    : {title:`${name}: play online · pencil-puzzles`,description:`Play ${lower} online from easy to expert. ${game.metadata.summary}`};
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
/** Undoable cell values plus per-cell notes; notes default to empty strings. */
export class History {
  constructor(values, notes = values.map(() => '')) { this.values = [...values]; this.notes = [...notes]; this.past = []; this.future = []; }
  set(values, notes = this.notes) {
    if (same(values, this.values) && same(notes, this.notes)) return false;
    this.past.push([this.values, this.notes]); this.values = [...values]; this.notes = [...notes]; this.future = [];
    return true;
  }
  undo() { if (!this.past.length) return false; this.future.push([this.values, this.notes]); [this.values, this.notes] = this.past.pop(); return true; }
  redo() { if (!this.future.length) return false; this.past.push([this.values, this.notes]); [this.values, this.notes] = this.future.pop(); return true; }
  /** The most recent `limit` undo and redo steps, for saving. */
  steps(limit = 200) { return {past: this.past.slice(-limit), future: this.future.slice(-limit)}; }
  /** Restore saved steps; steps that fail `valid([values, notes])` drop the whole history. */
  restore({past, future}, valid) {
    const ok = list => Array.isArray(list) && list.every(step => Array.isArray(step) && step.length === 2 && valid(step));
    if (ok(past) && ok(future)) { this.past = past.map(([v, n]) => [[...v], [...n]]); this.future = future.map(([v, n]) => [[...v], [...n]]); }
    return this;
  }
}
/** Notes are comma-separated mark values kept in mark order. */
export function toggleNote(notes, value, marks) {
  const set = new Set(notes ? notes.split(',') : []);
  set.has(value) ? set.delete(value) : set.add(value);
  return marks.map(m => m.value).filter(v => set.has(v)).join(',');
}
/** Notes without `value`. */
export function removeNote(notes, value) { return notes ? notes.split(',').filter(v => v !== value).join(',') : notes; }
export function formatTime(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
/** Sets of `length` distinct digits from 1 to `max` that add up to `sum` and contain every digit in `required`, smallest first. */
export function combinations(sum, length, max, required = []) {
  const out = [], pick = [];
  const walk = (from, left) => {
    if (pick.length === length) { if (left === 0 && required.every(d => pick.includes(d))) out.push([...pick]); return; }
    for (let d = from; d <= max && d <= left; d++) { pick.push(d); walk(d + 1, left - d); pick.pop(); }
  };
  walk(1, sum);
  return out;
}
/** Keep `id` first in a list of recent puzzle IDs; returns the new list and the IDs that fell off the end. */
export function remember(list, id, limit) {
  const next = [id, ...(Array.isArray(list) ? list : []).filter(x => x !== id && typeof x === 'string')];
  return {list: next.slice(0, limit), dropped: next.slice(limit)};
}
/** Whether players enter numbers instead of shading: there are marks besides the empty one and none is shaded. Binairo's 1 is a shaded mark, and Hashi has only the empty mark. */
export function entersNumbers(view){return view.marks.length>1&&!view.marks.some(m=>m.shaded);}
/** The cells of the run through `index` in direction (dr, dc), up to the nearest blocks. */
export function run(view,index,dr,dc){
  const cells=[index],r0=Math.floor(index/view.cols),c0=index%view.cols;
  for(const s of [-1,1])for(let r=r0+s*dr,c=c0+s*dc;r>=0&&r<view.rows&&c>=0&&c<view.cols&&!view.cells[r*view.cols+c].block;r+=s*dr,c+=s*dc)cells.push(r*view.cols+c);
  return cells;
}
/** The other cells in either run through `index`. */
export function runCells(view,index){const cells=new Set([...run(view,index,0,1),...run(view,index,1,0)]);cells.delete(index);return cells;}
/** The block holding the clue for the run through `index` in direction (dr, dc), or -1. */
export function clueBlock(view,index,dr,dc){let r=Math.floor(index/view.cols)-dr,c=index%view.cols-dc;while(r>=0&&c>=0&&!view.cells[r*view.cols+c].block){r-=dr;c-=dc;}return r>=0&&c>=0?r*view.cols+c:-1;}
/** Cells whose digit must differ from the digit at `index`. */
export function peerCells(view,index,mode){
  if(mode==='runs')return runCells(view,index);
  const peers=new Set();if(mode!=='regions')return peers;
  const r0=Math.floor(index/view.cols),c0=index%view.cols,region=view.cells[index].region;
  view.cells.forEach((cell,j)=>{if(j!==index&&(Math.floor(j/view.cols)===r0||j%view.cols===c0||(region!=null&&cell.region===region)))peers.add(j);});
  return peers;
}
/** The heights each cell of a Skyscrapers line can have, out of `open`, so that the line meets its clues. A clue of 0 is no clue. */
export function clueHeights(open, start, end) {
  const n = open.length, line = [], kept = open.map(() => new Set());
  const seen = list => { let top = 0, count = 0; for (const h of list) if (h > top) { top = h; count++; } return count; };
  const walk = (top, count) => {
    const k = line.length;
    if (k === n) { if ((!start || count === start) && (!end || seen([...line].reverse()) === end)) line.forEach((h, i) => kept[i].add(h)); return; }
    for (const h of open[k]) {
      if (line.includes(h) || (start && h > top && count === start)) continue;
      line.push(h); walk(Math.max(top, h), count + (h > top ? 1 : 0)); line.pop();
    }
  };
  walk(0, 0);
  return kept;
}
/** Notes for every empty cell: the marks its lines, regions, runs and clues beside the grid still allow. A cell that has notes keeps only those of them that are still allowed. */
export function fillNotes(view, values, notes, mode) {
  const marks = view.marks.map(m => m.value), blank = marks[0], max = Number(marks.at(-1));
  const allowed = view.cells.map((cell, i) => {
    if (values[i] !== blank) return [values[i]];
    const used = new Set([...peerCells(view, i, mode)].map(j => values[j]));
    return marks.slice(1).filter(v => !used.has(v));
  });
  if (view.top_left_clues && mode === 'regions') {
    const clue = text => Number(text) || 0, line = (cells, start, end) => {
      if (!start && !end) return;
      const kept = clueHeights(cells.map(i => allowed[i].map(Number)), start, end);
      // Marks that already break the clue leave the line as it is.
      if (kept.every(set => set.size)) cells.forEach((i, k) => { allowed[i] = allowed[i].filter(v => kept[k].has(Number(v))); });
    };
    for (let r = 0; r < view.rows; r++) line(Array.from({length: view.cols}, (_, c) => r * view.cols + c), clue(view.left[r]), clue(view.right[r]));
    for (let c = 0; c < view.cols; c++) line(Array.from({length: view.rows}, (_, r) => r * view.cols + c), clue(view.top[c]), clue(view.bottom[c]));
  }
  return view.cells.map((cell, i) => {
    if (cell.block || !cell.editable || values[i] !== blank) return notes[i];
    let open = allowed[i];
    if (mode === 'runs') for (const [dr, dc, part] of [[0, 1, 'upper'], [1, 0, 'lower']]) {
      const b = clueBlock(view, i, dr, dc), sum = b >= 0 ? Number(view.cells[b].block[part]) : 0;
      if (!sum) continue;
      const cells = run(view, i, dr, dc), placed = cells.map(j => Number(values[j])).filter(Boolean);
      const sets = combinations(sum, cells.length, max, placed);
      open = open.filter(v => sets.some(s => s.includes(Number(v))));
    }
    const had = notes[i] ? new Set(notes[i].split(',')) : null;
    return open.filter(v => !had || had.has(v)).join(',');
  });
}
/** Unfinished puzzles with marks, latest first. `saves` are `{genre, id, save}`; saves without a progress text have no marks or are from older versions. */
export function unfinished(saves, limit) {
  return saves.filter(({save}) => save && save.solved == null && typeof save.progress === 'string').sort((a, b) => (b.save.at || 0) - (a.save.at || 0)).slice(0, limit);
}
