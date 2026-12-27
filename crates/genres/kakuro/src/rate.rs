//! Kakuro ratings and hints with human techniques (`docs/genres/kakuro.md`).
use crate::human::{DIGITS, Grid, PROFILE, analyze, initial_masks};
use crate::*;
use pencil_puzzles_core::human;
use std::{error::Error, fmt};

/// Candidate `v` of white cell `i`: digit `v + 1`.
fn literal(p: &Puzzle, grid: &Grid, i: usize, v: usize) -> Literal {
    Literal {
        place: crate::board::cell(grid.whites[i], p.shape().cols()),
        value: (v + 1).to_string(),
    }
}

fn unique(p: &Puzzle, budget: &Budget) -> Result<Answer, RateError> {
    match solve(p, budget)? {
        Solutions::None => Err(RateError::NoSolution),
        Solutions::Multiple(..) => Err(RateError::MultipleSolutions),
        Solutions::Unique(a) => Ok(a),
    }
}

fn rate_inner(p: &Puzzle, budget: &Budget) -> Result<(Rating, Vec<Step>), RateError> {
    unique(p, budget)?;
    let grid = Grid::new(p);
    let start = initial_masks(&grid);
    let placed = vec![false; start.len()];
    let trace = analyze(&grid, start.clone(), placed, budget, Difficulty::Expert)?;
    if !trace.solved {
        return Err(RateError::Unrated);
    }
    let steps = human::public_steps(&trace, start, |i, v| literal(p, &grid, i, v));
    Ok((human::rating(&trace, &PROFILE), steps))
}

/// Rate a uniquely solvable puzzle by the human techniques it needs, or
/// report it unrated if they cannot finish it.
pub fn rate(p: &Puzzle, budget: &Budget) -> Result<Rating, RateError> {
    rate_inner(p, budget).map(|r| r.0)
}

/// Rate and list the steps.
pub fn rate_with_steps(p: &Puzzle, budget: &Budget) -> Result<(Rating, Vec<Step>), RateError> {
    rate_inner(p, budget)
}

/// Why no hint could be given.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum HintError {
    /// The answer does not fit the puzzle or disagrees with the solution.
    InvalidAnswer(String),
    /// The puzzle cannot be rated.
    Rating(RateError),
}

impl fmt::Display for HintError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidAnswer(s) => f.write_str(s),
            Self::Rating(e) => e.fmt(f),
        }
    }
}

impl Error for HintError {}

impl From<BudgetExceeded> for HintError {
    fn from(_: BudgetExceeded) -> Self {
        Self::Rating(RateError::BudgetExceeded)
    }
}

impl From<RateError> for HintError {
    fn from(e: RateError) -> Self {
        Self::Rating(e)
    }
}

/// The trace from a player's marks, with the candidates it starts from, or
/// `None` when the answer is solved.
fn from_marks(
    p: &Puzzle,
    a: &Answer,
    budget: &Budget,
) -> Result<Option<(human::Trace, Vec<u16>)>, HintError> {
    if !p.fits(a) {
        return Err(HintError::InvalidAnswer(
            "the answer does not fit the puzzle".into(),
        ));
    }
    let solution = unique(p, budget)?;
    let grid = Grid::new(p);
    let cols = p.shape().cols();
    let mut start = initial_masks(&grid);
    let mut placed = vec![false; start.len()];
    for (k, &i) in grid.whites.iter().enumerate() {
        let (r, c) = (i / cols, i % cols);
        match a.get(r, c) {
            Mark::Unmarked => {}
            Mark::Digit(d) if solution.get(r, c) == Mark::Digit(d) => {
                start[k] = (1 << (d - 1)) & DIGITS;
                placed[k] = true;
            }
            _ => {
                return Err(HintError::InvalidAnswer(format!(
                    "the mark in row {}, column {} is wrong",
                    r + 1,
                    c + 1
                )));
            }
        }
    }
    if placed.iter().all(|&p| p) {
        return Ok(None);
    }
    let trace = analyze(&grid, start.clone(), placed, budget, Difficulty::Expert)?;
    Ok(Some((trace, start)))
}

/// The next step for partial digits that agree with the solution: the
/// first technique a solver would use, after routine bookkeeping. Hints
/// never reveal the solution; if the techniques cannot continue, the puzzle
/// is reported unrated.
pub fn hint(p: &Puzzle, a: &Answer, budget: &Budget) -> Result<Hint, HintError> {
    let Some((trace, start)) = from_marks(p, a, budget)? else {
        return Ok(Hint::Solved);
    };
    let grid = Grid::new(p);
    if let Some(step) =
        human::first_skill_step(&trace, start.clone(), |i, v| literal(p, &grid, i, v))
    {
        return Ok(Hint::Step(step));
    }
    // Bookkeeping alone may finish the grid. Otherwise the techniques
    // cannot continue, and a hint never reveals the solution.
    if trace.solved
        && let Some(step) =
            human::public_steps(&trace, start.clone(), |i, v| literal(p, &grid, i, v))
                .into_iter()
                .next()
    {
        return Ok(Hint::Step(step));
    }
    // A cell whose two runs share one digit has no step to settle it.
    if let Some(hint) = lone_candidate(p, &grid, &start, a) {
        return Ok(Hint::Step(hint.step));
    }
    Err(HintError::Rating(RateError::Unrated))
}

/// The hint for an empty cell with one candidate from the start, such as a
/// cell whose two runs share one digit: no step of a trace settles it.
fn lone_candidate(p: &Puzzle, grid: &Grid, masks: &[u16], a: &Answer) -> Option<HintStep> {
    let cols = p.shape().cols();
    let k =
        grid.whites.iter().zip(masks).position(|(&i, m)| {
            m.count_ones() == 1 && a.get(i / cols, i % cols) == Mark::Unmarked
        })?;
    let digit = masks[k].trailing_zeros() as usize;
    Some(human::only_candidate("single", literal(p, grid, k, digit)))
}

/// The steps from a player's marks to the next value they can mark. Empty
/// when the answer is solved.
pub fn hint_steps(p: &Puzzle, a: &Answer, budget: &Budget) -> Result<Vec<HintStep>, HintError> {
    let Some((trace, masks)) = from_marks(p, a, budget)? else {
        return Ok(Vec::new());
    };
    let grid = Grid::new(p);
    let steps = human::steps_to_mark(
        &trace,
        masks.clone(),
        |i, v| literal(p, &grid, i, v),
        |_, _| true,
    );
    if steps.is_empty() {
        // A cell whose two runs share one digit needs no step to settle it.
        return match lone_candidate(p, &grid, &masks, a) {
            Some(step) => Ok(vec![step]),
            None => Err(HintError::Rating(RateError::Unrated)),
        };
    }
    Ok(steps)
}
