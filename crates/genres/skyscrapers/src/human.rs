//! Skyscrapers' human techniques, plugged into the shared solve loop
//! (`pencil_puzzles_core::human`). Each technique is deterministic and never
//! consults the solution.
use crate::board::{Line, lines};
use crate::line::{self, orders};
use crate::{MAX_SIZE, Puzzle};
use pencil_puzzles_core::human::{Candidates, HumanStep, Kind, Profile, Technique, Trace};
use pencil_puzzles_core::{Budget, BudgetExceeded, Difficulty};
use std::cell::RefCell;
use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};

/// A hasher for the cache's keys, which are already well mixed by
/// [`Grid::orders`].
#[derive(Default)]
struct KeyHasher(u64);

impl Hasher for KeyHasher {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.0 = (self.0 ^ u64::from(b)).wrapping_mul(0x100_0000_01b3);
        }
    }
    fn write_u128(&mut self, k: u128) {
        let x = (k as u64) ^ ((k >> 64) as u64).rotate_left(29);
        self.0 = (x ^ x >> 31).wrapping_mul(0x9e37_79b9_7f4a_7c15);
    }
}

type Cache = HashMap<u128, line::Orders, BuildHasherDefault<KeyHasher>>;

/// Cached line results kept before the cache is cleared.
const CACHE_LIMIT: usize = 1 << 16;

/// Longest Hard contradiction chain.
const SHORT_CHAIN: usize = 6;
/// Longest Expert contradiction chain.
const LONG_CHAIN: usize = 20;

/// What the techniques read besides candidates.
pub(crate) struct Grid {
    n: usize,
    /// Rows, then columns.
    lines: Vec<Line>,
    /// The cells sharing a row or column with each cell, without the cell.
    peers: Vec<Vec<usize>>,
    /// For each line and side with a clue: the line's cells from that side
    /// and the heights the clue alone allows in each.
    bounds: Vec<(usize, Vec<usize>, [u16; MAX_SIZE])>,
    /// Line results by candidates and clues, since contradiction chains
    /// ask about the same lines again and again.
    cache: RefCell<Cache>,
}

impl Grid {
    pub(crate) fn new(p: &Puzzle) -> Self {
        let n = p.shape().size();
        let peers = (0..n * n)
            .map(|i| {
                let (r, c) = (i / n, i % n);
                (0..n)
                    .filter(|&k| k != c)
                    .map(|k| r * n + k)
                    .chain((0..n).filter(|&k| k != r).map(|k| k * n + c))
                    .collect()
            })
            .collect();
        let lines = lines(p);
        let mut clue_bounds = Vec::new();
        for (k, l) in lines.iter().enumerate() {
            for (clue, from_start) in [(l.start, true), (l.end, false)] {
                if clue != 0 {
                    let mut cells = l.cells[..n].to_vec();
                    if !from_start {
                        cells.reverse();
                    }
                    clue_bounds.push((k, cells, bounds(n, clue)));
                }
            }
        }
        Self {
            n,
            lines,
            peers,
            bounds: clue_bounds,
            cache: RefCell::new(Cache::default()),
        }
    }

    /// [`orders`] of a line's candidates, cached. A cached result costs one
    /// unit of work, and a new one the work it takes.
    fn orders(
        &self,
        masks: &[u16],
        start: u8,
        end: u8,
        budget: &Budget,
    ) -> Result<line::Orders, BudgetExceeded> {
        let key = masks
            .iter()
            .fold(u128::from(start) << 4 | u128::from(end), |k, &m| {
                k << MAX_SIZE | u128::from(m)
            });
        let mut cache = self.cache.borrow_mut();
        let cached = cache.get(&key).copied();
        if !budget.spend(if cached.is_some() {
            1
        } else {
            line::cost(self.n)
        }) {
            return Err(BudgetExceeded);
        }
        if let Some(o) = cached {
            return Ok(o);
        }
        if cache.len() >= CACHE_LIMIT {
            cache.clear();
        }
        let o = orders(masks, start, end);
        cache.insert(key, o);
        Ok(o)
    }

    fn cells(&self, k: usize) -> &[usize] {
        &self.lines[k].cells[..self.n]
    }
}

type Found = Result<Vec<HumanStep>, BudgetExceeded>;

/// Record a step; true when the technique can stop because the caller
/// applies only the first step found.
fn push(c: &Candidates<'_, Grid>, steps: &mut Vec<HumanStep>, step: Option<HumanStep>) -> bool {
    if let Some(step) = step {
        steps.push(step);
        c.first_only
    } else {
        false
    }
}

/// Write in a single-candidate cell and remove its height from its peers.
fn clear_peers(
    c: &Candidates<'_, Grid>,
    technique: &'static str,
    cell: usize,
    mut support: Vec<usize>,
    units: Vec<usize>,
) -> Option<HumanStep> {
    let bit = c.masks[cell];
    let peers = &c.context.peers[cell];
    if c.placed[cell] && peers.iter().all(|&j| c.masks[j] & bit == 0) {
        return None;
    }
    let changes = peers.iter().map(|&j| (j, c.masks[j] & !bit)).collect();
    support.push(cell);
    let mut step = c.step(technique, support, units, changes)?;
    step.places = Some((cell, bit));
    Some(step)
}

/// The heights held by at least one cell of line `k`, and by at least two.
fn holders(c: &Candidates<'_, Grid>, k: usize) -> (u16, u16) {
    let (mut once, mut twice) = (0u16, 0u16);
    for &i in c.context.cells(k) {
        twice |= once & c.masks[i];
        once |= c.masks[i];
    }
    (once, twice)
}

/// Bookkeeping: the peers of written-in heights lose that height.
fn peer_elimination(c: &Candidates<'_, Grid>) -> Found {
    let g = c.context;
    let n = g.n;
    // A written-in height has a peer to clear only if its row or column
    // holds it twice.
    let twice: Vec<u16> = (0..2 * n).map(|k| holders(c, k).1).collect();
    let mut steps = Vec::new();
    for cell in 0..c.masks.len() {
        c.charge()?;
        let bit = c.masks[cell];
        if c.placed[cell]
            && bit.count_ones() == 1
            && (twice[cell / n] | twice[n + cell % n]) & bit != 0
            && push(
                c,
                &mut steps,
                clear_peers(c, "peer_elimination", cell, Vec::new(), Vec::new()),
            )
        {
            break;
        }
    }
    Ok(steps)
}

/// The heights each cell of a line may hold given one clue alone, from the
/// clue's side: a clue of 1 puts the tallest next to it, and with a clue
/// `c` the `k`-th cell (from 0) is at most `n - c + 1 + k`.
fn bounds(n: usize, clue: u8) -> [u16; MAX_SIZE] {
    let all = (1u16 << n) - 1;
    let mut keep = [all; MAX_SIZE];
    let c = usize::from(clue);
    if c == 1 {
        keep[0] = 1 << (n - 1);
    } else if c >= 2 {
        for (k, mask) in keep.iter_mut().enumerate().take(c - 1) {
            *mask = (1u16 << (n - c + 1 + k)) - 1;
        }
    }
    keep
}

/// Easy: what one clue alone allows near it.
fn clue_bounds(c: &Candidates<'_, Grid>) -> Found {
    let mut steps = Vec::new();
    for (k, cells, keep) in &c.context.bounds {
        c.charge()?;
        if cells
            .iter()
            .zip(keep)
            .all(|(&i, &m)| c.masks[i] & m == c.masks[i])
        {
            continue;
        }
        let changes = cells
            .iter()
            .zip(keep)
            .map(|(&i, &m)| (i, c.masks[i] & m))
            .collect();
        if push(
            c,
            &mut steps,
            c.step("clue_bounds", Vec::new(), vec![*k], changes),
        ) {
            return Ok(steps);
        }
    }
    Ok(steps)
}

/// Easy: a height with one place left in a row or column.
fn hidden_single(c: &Candidates<'_, Grid>) -> Found {
    let g = c.context;
    let mut steps = Vec::new();
    for k in 0..g.lines.len() {
        c.charge()?;
        let cells = g.cells(k);
        let (once, twice) = holders(c, k);
        let mut single = once & !twice;
        while single != 0 {
            let bit = single & single.wrapping_neg();
            single &= single - 1;
            let Some(&i) = cells.iter().find(|&&i| c.masks[i] & bit != 0) else {
                continue;
            };
            let step = if c.masks[i] != bit {
                c.step("hidden_single", cells.to_vec(), vec![k], vec![(i, bit)])
                    .map(|mut s| {
                        s.places = Some((i, bit));
                        s
                    })
            } else if !c.placed[i] {
                // Also single by elimination: a solver sees the hidden
                // single first, so it is written in and its peers cleared.
                clear_peers(c, "hidden_single", i, cells.to_vec(), vec![k])
            } else {
                None
            };
            if push(c, &mut steps, step) {
                return Ok(steps);
            }
        }
    }
    Ok(steps)
}

/// Easy: an unplaced cell with one candidate left.
fn naked_single(c: &Candidates<'_, Grid>) -> Found {
    let mut steps = Vec::new();
    for cell in 0..c.masks.len() {
        c.charge()?;
        if !c.placed[cell]
            && c.masks[cell].count_ones() == 1
            && push(
                c,
                &mut steps,
                clear_peers(c, "naked_single", cell, Vec::new(), Vec::new()),
            )
        {
            break;
        }
    }
    Ok(steps)
}

/// The step that narrows line `k` to the orders fitting the given clues.
fn narrow(
    c: &Candidates<'_, Grid>,
    technique: &'static str,
    k: usize,
    start: u8,
    end: u8,
) -> Result<Option<HumanStep>, BudgetExceeded> {
    let g = c.context;
    let cells = g.cells(k);
    let mut masks = [0u16; MAX_SIZE];
    for (m, &i) in masks.iter_mut().zip(cells) {
        *m = c.masks[i];
    }
    let o = g.orders(&masks[..g.n], start, end, c.budget)?;
    if cells
        .iter()
        .zip(o.support)
        .all(|(&i, s)| c.masks[i] & s == c.masks[i])
    {
        return Ok(None);
    }
    let changes = cells
        .iter()
        .zip(o.support)
        .map(|(&i, s)| (i, c.masks[i] & s))
        .collect();
    Ok(c.step(technique, cells.to_vec(), vec![k], changes))
}

/// Easy: a clued line with at most three open cells; of the ways to finish
/// it, keep those its clues allow.
fn last_cells(c: &Candidates<'_, Grid>) -> Found {
    let g = c.context;
    let mut steps = Vec::new();
    for (k, l) in g.lines.iter().enumerate() {
        c.charge()?;
        if l.start == 0 && l.end == 0 {
            continue;
        }
        let open = g
            .cells(k)
            .iter()
            .filter(|&&i| c.masks[i].count_ones() > 1)
            .count();
        if open == 0 || open > 3 {
            continue;
        }
        if push(c, &mut steps, narrow(c, "last_cells", k, l.start, l.end)?) {
            return Ok(steps);
        }
    }
    Ok(steps)
}

/// Medium: the ways to fill a line that fit one of its clues.
fn clue_orders(c: &Candidates<'_, Grid>) -> Found {
    let g = c.context;
    let mut steps = Vec::new();
    for (k, l) in g.lines.iter().enumerate() {
        for (start, end) in [(l.start, 0), (0, l.end)] {
            if start == 0 && end == 0 {
                continue;
            }
            if push(c, &mut steps, narrow(c, "clue_orders", k, start, end)?) {
                return Ok(steps);
            }
        }
    }
    Ok(steps)
}

/// Medium: two cells of a line with the same two candidates hold those two
/// heights, so the line's other cells lose them.
fn naked_pair(c: &Candidates<'_, Grid>) -> Found {
    let g = c.context;
    let mut steps = Vec::new();
    for k in 0..g.lines.len() {
        let cells = g.cells(k);
        for (a, &i) in cells.iter().enumerate() {
            let pair = c.masks[i];
            if pair.count_ones() != 2 {
                continue;
            }
            for &j in &cells[a + 1..] {
                c.charge()?;
                if c.masks[j] != pair
                    || cells
                        .iter()
                        .all(|&x| x == i || x == j || c.masks[x] & pair == 0)
                {
                    continue;
                }
                let changes = cells
                    .iter()
                    .filter(|&&x| x != i && x != j)
                    .map(|&x| (x, c.masks[x] & !pair))
                    .collect();
                if push(
                    c,
                    &mut steps,
                    c.step("naked_pair", vec![i, j], vec![k], changes),
                ) {
                    return Ok(steps);
                }
            }
        }
    }
    Ok(steps)
}

/// Hard: the ways to fill a line that fit both of its clues at once.
fn line_orders(c: &Candidates<'_, Grid>) -> Found {
    let g = c.context;
    let mut steps = Vec::new();
    for (k, l) in g.lines.iter().enumerate() {
        if l.start == 0 || l.end == 0 {
            continue;
        }
        if push(c, &mut steps, narrow(c, "line_orders", k, l.start, l.end)?) {
            return Ok(steps);
        }
    }
    Ok(steps)
}

fn short_contradiction(c: &Candidates<'_, Grid>) -> Found {
    PROFILE.contradictions(c, "short_contradiction", Difficulty::Medium, SHORT_CHAIN)
}

fn contradiction(c: &Candidates<'_, Grid>) -> Found {
    PROFILE.contradictions(c, "contradiction", Difficulty::Hard, LONG_CHAIN)
}

const fn entry(
    id: &'static str,
    level: Difficulty,
    kind: Kind,
    probes: bool,
    find: pencil_puzzles_core::human::Find<Grid>,
) -> Technique<Grid> {
    Technique {
        id,
        level,
        kind,
        probes,
        find,
    }
}

use Difficulty::{Easy, Expert, Hard, Medium};
use Kind::{Bookkeeping, Skill};

static TECHNIQUES: [Technique<Grid>; 10] = [
    entry(
        "peer_elimination",
        Easy,
        Bookkeeping,
        false,
        peer_elimination,
    ),
    entry("clue_bounds", Easy, Skill, false, clue_bounds),
    entry("hidden_single", Easy, Skill, false, hidden_single),
    entry("naked_single", Easy, Skill, false, naked_single),
    entry("last_cells", Easy, Skill, false, last_cells),
    entry("clue_orders", Medium, Skill, false, clue_orders),
    entry("naked_pair", Medium, Skill, false, naked_pair),
    entry("line_orders", Hard, Skill, false, line_orders),
    entry(
        "short_contradiction",
        Hard,
        Skill,
        true,
        short_contradiction,
    ),
    entry("contradiction", Expert, Skill, true, contradiction),
];

/// Some cell has no candidate, some row or column cannot hold every
/// height, or a clued line whose cells are all decided shows the wrong
/// number of buildings.
fn broken(g: &Grid, masks: &[u16]) -> bool {
    let all = (1u16 << g.n) - 1;
    if masks.contains(&0) {
        return true;
    }
    g.lines.iter().any(|l| {
        let cells = &l.cells[..g.n];
        if cells.iter().fold(0, |m, &i| m | masks[i]) != all {
            return true;
        }
        if (l.start == 0 && l.end == 0) || cells.iter().any(|&i| masks[i].count_ones() != 1) {
            return false;
        }
        let height = |i: &usize| masks[*i].trailing_zeros() as u8 + 1;
        (l.start != 0 && line::seen(cells.iter().map(height)) != l.start)
            || (l.end != 0 && line::seen(cells.iter().rev().map(height)) != l.end)
    })
}

/// The canonical Skyscrapers profile.
pub(crate) static PROFILE: Profile<Grid> = Profile {
    id: "skyscrapers-human",
    techniques: &TECHNIQUES,
    broken,
};

/// Solve from `masks` with techniques up to `cap`; `placed` marks heights
/// already written in.
pub(crate) fn analyze_state(
    g: &Grid,
    masks: Vec<u16>,
    placed: Vec<bool>,
    budget: &Budget,
    cap: Difficulty,
    metrics: bool,
) -> Result<Trace, BudgetExceeded> {
    PROFILE.analyze(g, masks, placed, budget, cap, metrics)
}

/// Solve from the printed puzzle with techniques up to `cap`.
pub(crate) fn analyze(
    p: &Puzzle,
    budget: &Budget,
    cap: Difficulty,
    metrics: bool,
) -> Result<Trace, BudgetExceeded> {
    let placed = p.givens().iter().map(|&v| v != 0).collect();
    analyze_state(
        &Grid::new(p),
        crate::board::initial_masks(p),
        placed,
        budget,
        cap,
        metrics,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Answer, Clues, Shape};
    use pencil_puzzles_core::SplitMix64;
    use pencil_puzzles_core::human::Find;
    use std::collections::BTreeSet;

    /// Buildings seen along a line, by a plain loop.
    fn seen(line: &[u8]) -> u8 {
        let (mut top, mut count) = (0, 0);
        for &h in line {
            if h > top {
                top = h;
                count += 1;
            }
        }
        count
    }

    /// Every Latin square of side `n`, by plain recursion.
    fn squares(n: usize) -> Vec<Vec<u8>> {
        fn fill(n: usize, g: &mut Vec<u8>, out: &mut Vec<Vec<u8>>) {
            let i = g.len();
            if i == n * n {
                out.push(g.clone());
                return;
            }
            let (r, c) = (i / n, i % n);
            for h in 1..=n as u8 {
                if (0..c).all(|k| g[r * n + k] != h) && (0..r).all(|k| g[k * n + c] != h) {
                    g.push(h);
                    fill(n, g, out);
                    g.pop();
                }
            }
        }
        let mut out = Vec::new();
        fill(n, &mut Vec::new(), &mut out);
        out
    }

    /// Whether a full grid shows every clue of `clues`.
    fn shows(n: usize, clues: &Clues, g: &[u8]) -> bool {
        (0..n).all(|k| {
            let row: Vec<u8> = (0..n).map(|c| g[k * n + c]).collect();
            let col: Vec<u8> = (0..n).map(|r| g[r * n + k]).collect();
            let rev = |l: &[u8]| l.iter().rev().copied().collect::<Vec<u8>>();
            [
                (clues.left[k], row.clone()),
                (clues.right[k], rev(&row)),
                (clues.top[k], col.clone()),
                (clues.bottom[k], rev(&col)),
            ]
            .iter()
            .all(|(clue, line)| *clue == 0 || seen(line) == *clue)
        })
    }

    fn random_clues(rng: &mut SplitMix64, n: usize, g: &[u8], keep: u64) -> Clues {
        let row = |r: usize| (0..n).map(|c| g[r * n + c]).collect::<Vec<u8>>();
        let col = |c: usize| (0..n).map(|r| g[r * n + c]).collect::<Vec<u8>>();
        let rev = |l: Vec<u8>| l.into_iter().rev().collect::<Vec<u8>>();
        let mut pick = |v: u8| if rng.below(4) < keep { v } else { 0 };
        Clues {
            top: (0..n).map(|c| pick(seen(&col(c)))).collect(),
            bottom: (0..n).map(|c| pick(seen(&rev(col(c))))).collect(),
            left: (0..n).map(|r| pick(seen(&row(r)))).collect(),
            right: (0..n).map(|r| pick(seen(&rev(row(r))))).collect(),
        }
    }

    fn masks_of(g: &[u8]) -> Vec<u16> {
        g.iter().map(|&h| 1 << (h - 1)).collect()
    }

    /// `broken` is exact on full grids of side 3, for random clues.
    #[test]
    fn broken_is_exact_on_full_grids() {
        let mut rng = SplitMix64::new(3);
        let n = 3;
        let all = squares(n);
        for _ in 0..30 {
            let g = &all[rng.below(all.len() as u64) as usize];
            let clues = random_clues(&mut rng, n, g, 2);
            let p = Puzzle::new(Shape::new(n).unwrap(), clues.clone(), vec![0; 9]).unwrap();
            let grid = Grid::new(&p);
            for code in 0..3u32.pow(9) {
                let cells: Vec<u8> = (0..9).map(|i| (code / 3u32.pow(i) % 3) as u8 + 1).collect();
                let latin = all.contains(&cells);
                assert_eq!(
                    broken(&grid, &masks_of(&cells)),
                    !(latin && shows(n, &clues, &cells)),
                    "{cells:?}"
                );
            }
        }
    }

    /// Every technique keeps every solution of random partial states,
    /// `broken` never fires while a solution remains, and the checker
    /// reports a broken rule whenever `broken` fires on marks a player
    /// could make (L23, P8).
    #[test]
    fn techniques_keep_every_solution() {
        let mut rng = SplitMix64::new(17);
        let budget = Budget::unlimited();
        let mut fired = BTreeSet::new();
        for n in [4, 5] {
            let all = squares(n);
            let shape = Shape::new(n).unwrap();
            for _ in 0..if n == 4 { 1500 } else { 300 } {
                let truth = &all[rng.below(all.len() as u64) as usize];
                let keep = rng.below(3) + 2;
                let clues = random_clues(&mut rng, n, truth, keep);
                let p = Puzzle::new(shape, clues.clone(), vec![0; n * n]).unwrap();
                let grid = Grid::new(&p);
                let full = (1u16 << n) - 1;
                // Each cell keeps its true height and some others; a few
                // are written in, sometimes wrongly.
                let player = rng.below(3) == 0;
                let mut masks: Vec<u16> = truth
                    .iter()
                    .map(|&h| {
                        let bit = 1u16 << (h - 1);
                        match rng.below(4) {
                            0 => bit,
                            _ if player => full,
                            _ => bit | (rng.below(1 << n) as u16 & full),
                        }
                    })
                    .collect();
                if rng.below(4) == 0 {
                    let i = rng.below((n * n) as u64) as usize;
                    masks[i] = 1 << rng.below(n as u64);
                }
                let fits: Vec<&Vec<u8>> = all
                    .iter()
                    .filter(|g| {
                        g.iter().zip(&masks).all(|(&h, &m)| m & 1 << (h - 1) != 0)
                            && shows(n, &clues, g)
                    })
                    .collect();
                let is_broken = broken(&grid, &masks);
                if !fits.is_empty() {
                    assert!(!is_broken, "broken although a solution fits: {masks:?}");
                }
                if is_broken && player {
                    let mut a = Answer::new(shape);
                    for (i, &m) in masks.iter().enumerate() {
                        if m.count_ones() == 1 {
                            a.set(i / n, i % n, m.trailing_zeros() as u8 + 1).unwrap();
                        }
                    }
                    assert!(!crate::check(&p, &a).unwrap().is_empty(), "{a}");
                }
                let placed: Vec<bool> = masks
                    .iter()
                    .map(|m| m.count_ones() == 1 && rng.below(2) == 0)
                    .collect();
                let candidates = Candidates::new(&grid, &masks, &placed, &budget);
                for technique in &TECHNIQUES {
                    for step in technique.run(&candidates).unwrap() {
                        fired.insert(step.technique);
                        for &(i, keep) in &step.changes {
                            for f in &fits {
                                assert_ne!(
                                    keep & 1 << (f[i] - 1),
                                    0,
                                    "{} removed a true height with {masks:?}",
                                    step.technique
                                );
                            }
                        }
                    }
                }
            }
        }
        for t in &TECHNIQUES {
            assert!(fired.contains(t.id), "{} never fired: {fired:?}", t.id);
        }
    }

    /// The examples on the genre page: what a technique finds in the first
    /// row of a 5x5 puzzle with the given left and right clues.
    #[test]
    fn documented_examples() {
        let budget = Budget::unlimited();
        let run = |left: u8, right: u8, row: &[u16], find: Find<Grid>| -> Vec<u16> {
            let n = row.len();
            let mut clues = Clues::none(n);
            clues.left[0] = left;
            clues.right[0] = right;
            let p = Puzzle::new(Shape::new(n).unwrap(), clues, vec![0; n * n]).unwrap();
            let g = Grid::new(&p);
            let mut masks = vec![(1u16 << n) - 1; n * n];
            masks[..n].copy_from_slice(row);
            let placed = vec![false; n * n];
            let mut after = masks.clone();
            for step in find(&Candidates::new(&g, &masks, &placed, &budget)).unwrap() {
                for (i, keep) in step.changes {
                    after[i] &= keep;
                }
            }
            after[..n].to_vec()
        };
        let all = 0b11111;
        // A clue of 3: the first cell is at most 3, the second at most 4.
        assert_eq!(
            run(3, 0, &[all; 5], clue_bounds),
            [0b00111, 0b01111, all, all, all]
        );
        // A clue of 1 puts the 5 next to it.
        assert_eq!(run(1, 0, &[all; 5], clue_bounds)[0], 0b10000);
        // A clue of 2 with the 5 in the third cell: of the first two cells
        // only one is seen, so the first is the taller.
        assert_eq!(
            run(2, 0, &[all, all, 0b10000, all, all], clue_orders),
            [0b01110, 0b00111, 0b10000, 0b01111, 0b01111]
        );
        // A clue of 3 on 1 . . 5 2: only 1 4 3 5 2 shows 3 buildings.
        assert_eq!(
            run(3, 0, &[0b00001, all, all, 0b10000, 0b00010], last_cells),
            [0b00001, 0b01000, 0b00100, 0b10000, 0b00010]
        );
    }
}
