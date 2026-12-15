//! Reproducible generation: a random Latin square with every clue, then
//! clues removed one at a time while the human techniques up to the
//! requested level still solve the puzzle.
use crate::line;
use crate::model::SIDES;
use crate::*;
use pencil_puzzles_core::Solutions;
use pencil_puzzles_core::SplitMix64;
use pencil_puzzles_core::search::{Construct, Move, Outcome, SearchError, search};
use std::{error::Error, fmt};

/// Reproducible generator inputs.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub struct GenerateOptions {
    /// Shape and generator parameters.
    pub params: Params,
    /// Exact requested level, or any level from Easy to Expert.
    pub difficulty: Option<Difficulty>,
    /// Reproducible seed.
    pub seed: u64,
    /// Maximum candidates screened.
    pub max_attempts: u32,
}

impl GenerateOptions {
    /// Options accepting Easy through Expert, at most 10,000 candidates.
    pub fn new(params: Params, seed: u64) -> Self {
        Self {
            params,
            difficulty: None,
            seed,
            max_attempts: 10_000,
        }
    }
}

/// A generated puzzle and its solution.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub struct Generated {
    /// The puzzle, with exactly one solution.
    pub puzzle: Puzzle,
    /// Its solution.
    pub solution: Answer,
    /// Its full rating.
    pub rating: Rating,
    /// The seed it was generated from.
    pub seed: u64,
    /// Candidates screened.
    pub attempts: u32,
}

/// Why no puzzle was generated.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum GenerateError {
    /// The request cannot be met, such as an Extreme puzzle.
    UnsupportedRequest(&'static str),
    /// No puzzle was found within the attempt limit.
    AttemptsExhausted {
        /// Candidates screened.
        attempts: u32,
    },
    /// The work budget ran out.
    BudgetExceeded,
}

impl fmt::Display for GenerateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnsupportedRequest(reason) => f.write_str(reason),
            Self::AttemptsExhausted { attempts } => write!(
                f,
                "no Skyscrapers of the requested level found in {attempts} attempts; try another size or level"
            ),
            Self::BudgetExceeded => {
                f.write_str("the work budget ran out before a Skyscrapers was found")
            }
        }
    }
}

impl Error for GenerateError {}

impl From<BudgetExceeded> for GenerateError {
    fn from(_: BudgetExceeded) -> Self {
        Self::BudgetExceeded
    }
}

/// Why `generate` turns down a level at a shape, if it does.
pub(crate) fn unsupported(shape: Shape, difficulty: Option<Difficulty>) -> Option<&'static str> {
    match difficulty {
        Some(Difficulty::Extreme) => Some(
            "Extreme Skyscrapers generation is unavailable: no Extreme human technique profile is supported",
        ),
        Some(Difficulty::Medium | Difficulty::Hard | Difficulty::Expert) if shape.size() < 4 => {
            Some("Medium, Hard and Expert Skyscrapers generation need a grid of at least 4x4")
        }
        _ => None,
    }
}

/// A random Latin square, filled row by row. Each row is a random way to
/// give every cell a height its column does not have yet; a partial Latin
/// square of full rows can always take another row.
fn latin_square(
    n: usize,
    rng: &mut SplitMix64,
    budget: &Budget,
) -> Result<Vec<u8>, BudgetExceeded> {
    fn row(
        k: usize,
        n: usize,
        free: &[u16],
        used: u16,
        out: &mut [u8],
        rng: &mut SplitMix64,
        budget: &Budget,
    ) -> Result<bool, BudgetExceeded> {
        if k == n {
            return Ok(true);
        }
        if !budget.spend(1) {
            return Err(BudgetExceeded);
        }
        let mut options: Vec<u8> = (0..n as u8)
            .filter(|&v| free[k] & !used & 1 << v != 0)
            .collect();
        rng.shuffle(&mut options);
        for v in options {
            out[k] = v + 1;
            if row(k + 1, n, free, used | 1 << v, out, rng, budget)? {
                return Ok(true);
            }
        }
        Ok(false)
    }
    let all = (1u16 << n) - 1;
    let mut free = vec![all; n];
    let mut grid = vec![0; n * n];
    for r in 0..n {
        let mut out = vec![0; n];
        let filled = row(0, n, &free, 0, &mut out, rng, budget)?;
        debug_assert!(filled, "a Latin rectangle always extends");
        for (c, &v) in out.iter().enumerate() {
            free[c] &= !(1 << (v - 1));
            grid[r * n + c] = v;
        }
    }
    Ok(grid)
}

/// Moves tried on a square to remove hidden swaps.
const CLIMB: usize = 1000;

/// The 2x2 swaps the clues cannot see: cells `(r1, c1)`, `(r2, c2)` with one
/// height and `(r1, c2)`, `(r2, c1)` with another, where swapping the two
/// heights changes no clue of the two rows and two columns. Each one gives
/// the full set of clues a second solution.
fn hidden_swaps(n: usize, g: &[u8]) -> usize {
    let row = |g: &[u8], r: usize| line::seen((0..n).map(|c| g[r * n + c]));
    let row_end = |g: &[u8], r: usize| line::seen((0..n).rev().map(|c| g[r * n + c]));
    let col = |g: &[u8], c: usize| line::seen((0..n).map(|r| g[r * n + c]));
    let col_end = |g: &[u8], c: usize| line::seen((0..n).rev().map(|r| g[r * n + c]));
    let mut count = 0;
    let mut swapped = g.to_vec();
    for r1 in 0..n {
        for r2 in r1 + 1..n {
            for c1 in 0..n {
                let v = g[r1 * n + c1];
                let Some(c2) = (0..n).find(|&c| g[r2 * n + c] == v) else {
                    continue;
                };
                if c2 <= c1 || g[r2 * n + c1] != g[r1 * n + c2] {
                    continue;
                }
                let w = g[r1 * n + c2];
                for (i, x) in [
                    (r1 * n + c1, w),
                    (r1 * n + c2, v),
                    (r2 * n + c1, v),
                    (r2 * n + c2, w),
                ] {
                    swapped[i] = x;
                }
                let same = [r1, r2].iter().all(|&r| {
                    row(g, r) == row(&swapped, r) && row_end(g, r) == row_end(&swapped, r)
                }) && [c1, c2].iter().all(|&c| {
                    col(g, c) == col(&swapped, c) && col_end(g, c) == col_end(&swapped, c)
                });
                count += usize::from(same);
                for (i, x) in [
                    (r1 * n + c1, v),
                    (r1 * n + c2, w),
                    (r2 * n + c1, w),
                    (r2 * n + c2, v),
                ] {
                    swapped[i] = x;
                }
            }
        }
    }
    count
}

/// Cells no clue can see: a taller building stands between the cell and
/// each of the four edges.
fn hidden_cells(n: usize, g: &[u8]) -> usize {
    let mut seen = vec![false; n * n];
    let mut mark = |cells: &mut dyn Iterator<Item = usize>| {
        let mut highest = 0;
        for i in cells {
            if g[i] > highest {
                highest = g[i];
                seen[i] = true;
            }
        }
    };
    for k in 0..n {
        mark(&mut (0..n).map(|c| k * n + c));
        mark(&mut (0..n).rev().map(|c| k * n + c));
        mark(&mut (0..n).map(|r| r * n + k));
        mark(&mut (0..n).rev().map(|r| r * n + k));
    }
    seen.iter().filter(|&&s| !s).count()
}

/// Change a Latin square into another: swap two rows or two columns, or
/// swap the heights of two rows along one of their cycles (the columns
/// reached by following each height of one row to its place in the other).
fn shake(n: usize, g: &mut [u8], rng: &mut SplitMix64) {
    let a = rng.below(n as u64) as usize;
    let b = (a + 1 + rng.below(n as u64 - 1) as usize) % n;
    match rng.below(3) {
        0 => {
            for c in 0..n {
                g.swap(a * n + c, b * n + c);
            }
        }
        1 => {
            for r in 0..n {
                g.swap(r * n + a, r * n + b);
            }
        }
        _ => {
            let mut c = rng.below(n as u64) as usize;
            let first = c;
            loop {
                let below = g[b * n + c];
                g.swap(a * n + c, b * n + c);
                let Some(next) = (0..n).find(|&k| k != c && g[a * n + k] == below) else {
                    break;
                };
                c = next;
                if c == first {
                    break;
                }
            }
        }
    }
}

/// A random Latin square with as few hidden swaps as a short climb finds.
fn square(n: usize, rng: &mut SplitMix64, budget: &Budget) -> Result<Vec<u8>, BudgetExceeded> {
    let mut g = latin_square(n, rng, budget)?;
    if n < 4 {
        return Ok(g);
    }
    let score_of = |g: &[u8]| (hidden_swaps(n, g), hidden_cells(n, g));
    if !budget.spend((n * n * n) as u64) {
        return Err(BudgetExceeded);
    }
    let mut score = score_of(&g);
    for _ in 0..CLIMB {
        if score == (0, 0) {
            break;
        }
        if !budget.spend((n * n * n) as u64) {
            return Err(BudgetExceeded);
        }
        let mut next = g.clone();
        shake(n, &mut next, rng);
        let s = score_of(&next);
        if s <= score {
            g = next;
            score = s;
        }
    }
    Ok(g)
}

/// Every clue of a complete grid.
fn all_clues(n: usize, grid: &[u8]) -> Clues {
    let row = |r: usize| (0..n).map(move |c| grid[r * n + c]);
    let col = |c: usize| (0..n).map(move |r| grid[r * n + c]);
    Clues {
        top: (0..n).map(|c| line::seen(col(c))).collect(),
        bottom: (0..n).map(|c| line::seen(col(c).rev())).collect(),
        left: (0..n).map(|r| line::seen(row(r))).collect(),
        right: (0..n).map(|r| line::seen(row(r).rev())).collect(),
    }
}

/// A candidate: a complete grid, the clues and givens shown, and the order
/// in which clues are tried for removal. Clue `k` is on side `SIDES[k / n]`.
#[derive(Clone)]
struct Candidate {
    solution: Answer,
    clues: Clues,
    givens: Vec<u8>,
    order: Vec<usize>,
    /// The next place in the order to try.
    next: usize,
    /// Whether this candidate was screened at Expert.
    expert: bool,
}

struct Digger {
    shape: Shape,
    /// Return the first Expert puzzle found instead of trying every clue:
    /// each Expert screen costs far more than one at a lower level. With
    /// no level requested, a candidate that reached Expert is also done.
    first_expert: bool,
}

/// The most givens a candidate may get before starting over: a quarter of
/// the cells.
fn max_givens(shape: Shape) -> usize {
    shape.cells() / 4
}

impl Digger {
    fn clue(&self, c: &Candidate, k: usize) -> u8 {
        let n = self.shape.size();
        c.clues.side(SIDES[k / n])[k % n]
    }
}

impl Construct for Digger {
    type Candidate = Candidate;
    type Puzzle = Puzzle;

    fn build(&self, rng: &mut SplitMix64, budget: &Budget) -> Result<Candidate, BudgetExceeded> {
        let n = self.shape.size();
        let grid = square(n, rng, budget)?;
        let mut order: Vec<usize> = (0..4 * n).collect();
        rng.shuffle(&mut order);
        Ok(Candidate {
            clues: all_clues(n, &grid),
            solution: Answer {
                shape: self.shape,
                cells: grid,
            },
            givens: vec![0; self.shape.cells()],
            order,
            next: 0,
            expert: false,
        })
    }

    fn puzzle(&self, c: &Candidate) -> Puzzle {
        Puzzle::new(self.shape, c.clues.clone(), c.givens.clone())
            .expect("generated clues fit the shape")
    }

    /// Stuck candidates name the cells where two solutions differ, or the
    /// cells the techniques could not decide.
    fn screen(
        &self,
        p: &Puzzle,
        cap: Difficulty,
        budget: &Budget,
    ) -> Result<Outcome, BudgetExceeded> {
        // Most rejected removals leave several solutions, which the exact
        // solver finds faster than the techniques get stuck.
        if let Solutions::Multiple(a, b) = solve(p, budget)? {
            let differ = (0..p.shape().cells())
                .filter(|&i| a.cells[i] != b.cells[i])
                .collect();
            return Ok(Outcome::Stuck(differ));
        }
        Ok(crate::human::analyze(p, budget, cap, false)?.outcome())
    }

    /// A stuck candidate gets one of the cells it names as a given; a
    /// solved one loses the next clue in its order.
    fn change(
        &self,
        c: &mut Candidate,
        outcome: &Outcome,
        _: Difficulty,
        rng: &mut SplitMix64,
    ) -> Move<Candidate> {
        if let Outcome::Solved(Difficulty::Expert, _) = outcome {
            c.expert = true;
        }
        if let Outcome::Stuck(cells) = outcome {
            let given = c.givens.iter().filter(|&&v| v != 0).count();
            if cells.is_empty() || given >= max_givens(self.shape) {
                return Move::Restart;
            }
            let i = cells[rng.below(cells.len() as u64) as usize];
            let mut more = c.clone();
            more.givens[i] = c.solution.cells[i];
            return Move::Force(more);
        }
        while c.next < c.order.len() && self.clue(c, c.order[c.next]) == 0 {
            c.next += 1;
        }
        let Some(&k) = c.order.get(c.next) else {
            return Move::Restart;
        };
        c.next += 1;
        let n = self.shape.size();
        let mut fewer = c.clone();
        fewer.clues.side_mut(SIDES[k / n])[k % n] = 0;
        Move::Try(fewer)
    }

    fn finished(&self, c: &Candidate) -> bool {
        self.first_expert || c.expert || c.order[c.next..].iter().all(|&k| self.clue(c, k) == 0)
    }

    fn patience(&self) -> u32 {
        // Rejected removals are normal; a candidate ends when its order does.
        u32::MAX
    }

    fn certify(&self, p: &Puzzle, budget: &Budget) -> Result<Option<Rating>, BudgetExceeded> {
        match crate::rate(p, budget) {
            Ok(rating) => Ok(Some(rating)),
            Err(RateError::BudgetExceeded) => Err(BudgetExceeded),
            Err(_) => Ok(None),
        }
    }
}

/// Generate with the shared search loop. A random Latin square starts with
/// every clue shown; clues are removed in a random order, each removal kept
/// if the puzzle keeps one solution and the techniques up to the requested
/// level solve it. When every clue has been tried, a puzzle at the
/// requested level is rated in full and returned; one below it starts over
/// from a new square. Extreme is not supported, and Medium, Hard and Expert
/// need a grid of at least 4x4.
pub fn generate(options: &GenerateOptions, budget: &Budget) -> Result<Generated, GenerateError> {
    let shape = options.params.shape;
    if let Some(reason) = unsupported(shape, options.difficulty) {
        return Err(GenerateError::UnsupportedRequest(reason));
    }
    let digger = Digger {
        shape,
        first_expert: options.difficulty == Some(Difficulty::Expert),
    };
    match search(
        &digger,
        options.difficulty,
        options.seed,
        options.max_attempts,
        budget,
    ) {
        Ok(found) => Ok(Generated {
            puzzle: digger.puzzle(&found.candidate),
            solution: found.candidate.solution,
            rating: found.rating,
            seed: options.seed,
            attempts: found.attempts,
        }),
        Err(SearchError::BudgetExceeded) => Err(GenerateError::BudgetExceeded),
        Err(SearchError::AttemptsExhausted(attempts)) => {
            Err(GenerateError::AttemptsExhausted { attempts })
        }
    }
}
