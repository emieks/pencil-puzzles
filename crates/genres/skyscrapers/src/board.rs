//! The exact solver and the checker.
//!
//! The solver keeps every line consistent with the orders that fit it
//! ([`crate::line`]), which also keeps each height once per line, and
//! branches on the cell with the fewest candidates.
use crate::answer::EMPTY;
use crate::line::{self, orders};
use crate::{Answer, BudgetExceeded, MAX_SIZE, Puzzle};
use pencil_puzzles_core::{Budget, ParseError, Place, Side, Solutions, Violation};

/// A row or column: its cells from the start side, and its clues.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Line {
    /// Cell indices from the start (left or top).
    pub cells: [usize; MAX_SIZE],
    /// The clue at the start (left or top), 0 for none.
    pub start: u8,
    /// The clue at the end (right or bottom), 0 for none.
    pub end: u8,
}

/// The puzzle's lines: rows first, then columns.
pub(crate) fn lines(p: &Puzzle) -> Vec<Line> {
    let n = p.shape().size();
    let c = p.clues();
    let mut out = Vec::with_capacity(2 * n);
    for r in 0..n {
        let mut cells = [0; MAX_SIZE];
        for (k, cell) in cells.iter_mut().take(n).enumerate() {
            *cell = r * n + k;
        }
        out.push(Line {
            cells,
            start: c.left[r],
            end: c.right[r],
        });
    }
    for col in 0..n {
        let mut cells = [0; MAX_SIZE];
        for (k, cell) in cells.iter_mut().take(n).enumerate() {
            *cell = k * n + col;
        }
        out.push(Line {
            cells,
            start: c.top[col],
            end: c.bottom[col],
        });
    }
    out
}

/// The candidates before solving: the givens, and every height elsewhere.
pub(crate) fn initial_masks(p: &Puzzle) -> Vec<u16> {
    let all = (1u16 << p.shape().size()) - 1;
    p.givens()
        .iter()
        .map(|&v| if v == 0 { all } else { 1 << (v - 1) })
        .collect()
}

/// The cell at row-major index `i`.
pub(crate) fn cell(i: usize, n: usize) -> Place {
    Place::Cell {
        row: (i / n) as u32,
        col: (i % n) as u32,
    }
}

struct Solver<'a> {
    n: usize,
    lines: Vec<Line>,
    /// The lines through each cell: its row, then its column.
    through: Vec<[usize; 2]>,
    budget: &'a Budget,
}

impl Solver<'_> {
    /// Narrow every line to the orders that fit, until nothing changes.
    /// False if some line has none.
    fn propagate(&self, masks: &mut [u16], mut dirty: Vec<bool>) -> Result<bool, BudgetExceeded> {
        let n = self.n;
        while let Some(k) = dirty.iter().position(|&d| d) {
            dirty[k] = false;
            if !self.budget.spend(line::cost(n)) {
                return Err(BudgetExceeded);
            }
            let l = &self.lines[k];
            let mut line_masks = [0u16; MAX_SIZE];
            for j in 0..n {
                line_masks[j] = masks[l.cells[j]];
            }
            let o = orders(&line_masks[..n], l.start, l.end);
            if o.count == 0 {
                return Ok(false);
            }
            for j in 0..n {
                let i = l.cells[j];
                if o.support[j] != masks[i] {
                    masks[i] = o.support[j];
                    for &other in &self.through[i] {
                        if other != k {
                            dirty[other] = true;
                        }
                    }
                }
            }
        }
        Ok(true)
    }

    /// Visit solutions until `found` returns true.
    fn search(
        &self,
        mut masks: Vec<u16>,
        dirty: Vec<bool>,
        found: &mut dyn FnMut(&[u16]) -> bool,
    ) -> Result<bool, BudgetExceeded> {
        if !self.budget.spend(1) {
            return Err(BudgetExceeded);
        }
        if !self.propagate(&mut masks, dirty)? {
            return Ok(false);
        }
        let open = (0..masks.len())
            .filter(|&i| masks[i].count_ones() > 1)
            .min_by_key(|&i| masks[i].count_ones());
        let Some(i) = open else {
            return Ok(found(&masks));
        };
        let mut m = masks[i];
        while m != 0 {
            let bit = m & m.wrapping_neg();
            m &= m - 1;
            let mut next = masks.clone();
            next[i] = bit;
            let mut dirty = vec![false; 2 * self.n];
            for &k in &self.through[i] {
                dirty[k] = true;
            }
            if self.search(next, dirty, found)? {
                return Ok(true);
            }
        }
        Ok(false)
    }
}

/// Visit the solutions of `p` from candidates `masks` until `found` says stop.
fn visit(
    p: &Puzzle,
    masks: Vec<u16>,
    budget: &Budget,
    found: &mut dyn FnMut(&[u16]) -> bool,
) -> Result<(), BudgetExceeded> {
    let n = p.shape().size();
    let through = (0..n * n).map(|i| [i / n, n + i % n]).collect();
    let solver = Solver {
        n,
        lines: lines(p),
        through,
        budget,
    };
    solver.search(masks, vec![true; 2 * n], found)?;
    Ok(())
}

fn answer(p: &Puzzle, masks: &[u16]) -> Answer {
    let mut a = Answer::new(p.shape());
    for (v, &m) in a.cells.iter_mut().zip(masks) {
        *v = m.trailing_zeros() as u8 + 1;
    }
    a
}

/// Find no solution, the only one, or two different ones (P5).
pub fn solve(p: &Puzzle, budget: &Budget) -> Result<Solutions<Answer>, BudgetExceeded> {
    let mut found = Vec::new();
    visit(p, initial_masks(p), budget, &mut |m| {
        found.push(answer(p, m));
        found.len() == 2
    })?;
    Ok(match found.len() {
        0 => Solutions::None,
        1 => Solutions::Unique(found.remove(0)),
        _ => Solutions::Multiple(found.remove(0), found.remove(0)),
    })
}

/// Count solutions from candidate masks, stopping at `limit`.
pub(crate) fn count_from(
    p: &Puzzle,
    masks: Vec<u16>,
    limit: usize,
    budget: &Budget,
) -> Result<usize, BudgetExceeded> {
    let mut count = 0;
    if limit > 0 {
        visit(p, masks, budget, &mut |_| {
            count += 1;
            count == limit
        })?;
    }
    Ok(count)
}

/// Count solutions, stopping at `limit`.
pub fn count_solutions(p: &Puzzle, limit: usize, budget: &Budget) -> Result<usize, BudgetExceeded> {
    count_from(p, initial_masks(p), limit, budget)
}

/// Every broken rule of an answer (P8). R1 and R2: a row or column holds a
/// height twice, or a cell marked empty, so it cannot hold every height. R3:
/// on a complete line, the buildings seen from the clue differ from it; on a
/// partial line that keeps R1 and R2, no way to fill it fits the clue. R4: a
/// cell differs from its given.
pub fn check(p: &Puzzle, a: &Answer) -> Result<Vec<Violation>, ParseError> {
    if a.shape() != p.shape() {
        return Err(ParseError::new("the answer has the wrong shape"));
    }
    let n = p.shape().size();
    let all = (1u16 << n) - 1;
    // Unmarked cells take their given, if any.
    let value = |i: usize| match a.cells[i] {
        0 => p.givens()[i],
        v => v,
    };
    let mut out = Vec::new();
    for (k, l) in lines(p).iter().enumerate() {
        let values: Vec<u8> = l.cells[..n].iter().map(|&i| value(i)).collect();
        let mut used = 0u16;
        let mut keeps = true;
        for &v in &values {
            let bit = if v == EMPTY || v == 0 {
                0
            } else {
                1 << (v - 1)
            };
            if v == EMPTY || used & bit != 0 {
                keeps = false;
            }
            used |= bit;
        }
        let filled = values.iter().filter(|&&v| v != 0).count();
        let (rule, place) = if k < n {
            (1, Place::Row(k as u32))
        } else {
            (2, Place::Col((k - n) as u32))
        };
        if !keeps {
            out.push(Violation::new(
                rule,
                place,
                vec![("filled", filled as i64), ("size", n as i64)],
            ));
        }
        let complete = filled == n;
        let (start_side, end_side, index) = if k < n {
            (Side::Left, Side::Right, k)
        } else {
            (Side::Top, Side::Bottom, k - n)
        };
        let height = |v: u8| if v == EMPTY { 0 } else { v };
        for (side, clue, from_start) in [(start_side, l.start, true), (end_side, l.end, false)] {
            if clue == 0 {
                continue;
            }
            let seen = if from_start {
                line::seen(values.iter().map(|&v| height(v)))
            } else {
                line::seen(values.iter().rev().map(|&v| height(v)))
            };
            let broken = if complete {
                seen != clue
            } else if keeps {
                let masks: Vec<u16> = values
                    .iter()
                    .map(|&v| if v == 0 { all } else { 1 << (v - 1) })
                    .collect();
                let (s, e) = if from_start { (clue, 0) } else { (0, clue) };
                orders(&masks, s, e).count == 0
            } else {
                false
            };
            if broken {
                out.push(Violation::new(
                    3,
                    Place::Clue {
                        side,
                        index: index as u32,
                    },
                    vec![("clue", i64::from(clue)), ("seen", i64::from(seen))],
                ));
            }
        }
    }
    for (i, (&given, &actual)) in p.givens().iter().zip(&a.cells).enumerate() {
        if given != 0 && actual != 0 && actual != given {
            out.push(Violation::new(
                4,
                cell(i, n),
                vec![
                    ("given", i64::from(given)),
                    (
                        "actual",
                        if actual == EMPTY {
                            0
                        } else {
                            i64::from(actual)
                        },
                    ),
                ],
            ));
        }
    }
    Ok(out)
}
