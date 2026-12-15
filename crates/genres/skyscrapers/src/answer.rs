//! Answers: a player's marks, complete or partial.

use std::fmt;
use std::str::FromStr;

use pencil_puzzles_core::{ParseError, Position};

use crate::{MAX_SIZE, Shape};

/// A cell marked as having no building, written `0`. Unmarked cells become
/// this when an answer is finished (P4).
pub(crate) const EMPTY: u8 = 10;

/// A player's marks, complete or partial (P4). A solution is a complete
/// answer that satisfies every rule.
///
/// The text form has one line per row: a digit for a building's height,
/// `0` for a cell marked empty and `.` for an unmarked cell.
///
/// ```
/// use pencil_puzzles_skyscrapers::Answer;
///
/// let answer: Answer = "12\n.1".parse().unwrap();
/// assert_eq!(answer.get(0, 1), 2);
/// assert_eq!(answer.get(1, 0), 0);
/// assert!(!answer.is_complete());
/// assert_eq!(answer.finished().to_string(), "12\n01");
/// ```
///
/// With the `serde` feature, an answer is a list of these lines.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", derive(serde::Serialize))]
#[cfg_attr(feature = "serde", serde(into = "Vec<String>"))]
pub struct Answer {
    pub(crate) shape: Shape,
    /// 0 unmarked, 1 to the size a height, [`EMPTY`] marked empty.
    pub(crate) cells: Vec<u8>,
}

impl Answer {
    /// An answer with no marks.
    pub fn new(shape: Shape) -> Self {
        Self {
            shape,
            cells: vec![0; shape.cells()],
        }
    }

    /// Reads an answer from its rows.
    pub fn from_rows<S: AsRef<str>>(rows: &[S]) -> Result<Self, ParseError> {
        let shape = Shape::new(rows.len()).map_err(|e| e.or_at_line(1))?;
        let n = shape.size();
        let mut cells = Vec::with_capacity(shape.cells());
        for (r, row) in rows.iter().enumerate() {
            let row = row.as_ref();
            if row.len() != n {
                return Err(ParseError::at_line(
                    r + 1,
                    format!("row {} needs {n} cells", r + 1),
                ));
            }
            for c in row.bytes() {
                cells.push(match c {
                    b'.' => 0,
                    b'0' => EMPTY,
                    b'1'..=b'9' if usize::from(c - b'0') <= n => c - b'0',
                    _ => {
                        return Err(ParseError::at_line(
                            r + 1,
                            format!("use `.`, `0` or the digits 1 to {n}"),
                        ));
                    }
                });
            }
        }
        Ok(Self { shape, cells })
    }

    /// The answer's shape.
    pub fn shape(&self) -> Shape {
        self.shape
    }

    /// The height at `row`, `col` (both counted from 0), or 0 for a cell
    /// that is unmarked or marked empty.
    ///
    /// # Panics
    ///
    /// Panics if the cell is outside the grid.
    pub fn get(&self, row: usize, col: usize) -> u8 {
        let v = self.cells[self.index(row, col)];
        if v == EMPTY { 0 } else { v }
    }

    /// Sets the height at `row`, `col` (both counted from 0), or erases it
    /// with 0. A cell or height outside the grid is an error.
    pub fn set(&mut self, row: usize, col: usize, height: u8) -> Result<(), ParseError> {
        let n = self.shape.size();
        if row >= n || col >= n || usize::from(height) > n {
            return Err(ParseError::new(
                "the cell or height is outside the grid's range",
            ));
        }
        self.cells[row * n + col] = height;
        Ok(())
    }

    /// Whether every cell is marked, with a height or as empty.
    pub fn is_complete(&self) -> bool {
        !self.cells.contains(&0)
    }

    /// The answer as checked when the player says they have finished: every
    /// unmarked cell counts as empty (P4).
    pub fn finished(&self) -> Self {
        let mut a = self.clone();
        for v in &mut a.cells {
            if *v == 0 {
                *v = EMPTY;
            }
        }
        a
    }

    /// The rows, as written in text.
    pub fn rows(&self) -> Vec<String> {
        self.cells
            .chunks(self.shape.size())
            .map(|row| row.iter().map(|&v| to_char(v)).collect())
            .collect()
    }

    /// Whether every cell has a height.
    pub(crate) fn heights_only(&self) -> bool {
        let n = self.shape.size();
        self.cells.iter().all(|&v| v > 0 && usize::from(v) <= n)
    }

    fn index(&self, row: usize, col: usize) -> usize {
        let n = self.shape.size();
        assert!(
            row < n && col < n,
            "cell ({row}, {col}) is outside a {} grid",
            self.shape
        );
        row * n + col
    }
}

/// The character for a cell value.
pub(crate) fn to_char(v: u8) -> char {
    match v {
        0 => '.',
        EMPTY => '0',
        _ => char::from(b'0' + v),
    }
}

impl fmt::Display for Answer {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.rows().join("\n"))
    }
}

impl FromStr for Answer {
    type Err = ParseError;

    /// Reads one row per line, ignoring blank lines and spaces at the start
    /// and end of lines.
    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let rows: Vec<(usize, &str)> = s
            .lines()
            .enumerate()
            .map(|(i, line)| (i + 1, line.trim()))
            .filter(|(_, line)| !line.is_empty())
            .take(MAX_SIZE + 1)
            .collect();
        let values: Vec<_> = rows.iter().map(|(_, line)| *line).collect();
        Self::from_rows(&values).map_err(|error| {
            let line = match error.position() {
                Position::Line(n) => rows.get(n - 1).map_or(n, |(line, _)| *line),
                _ => 1,
            };
            ParseError::at_line(line, error.message())
        })
    }
}

impl From<Answer> for Vec<String> {
    fn from(answer: Answer) -> Self {
        answer.rows()
    }
}

#[cfg(feature = "serde")]
impl<'de> serde::Deserialize<'de> for Answer {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        use pencil_puzzles_core::serde_helpers::{BoundedText, bounded_vec};
        let rows = bounded_vec::<D, BoundedText<MAX_SIZE>, MAX_SIZE>(d)?;
        let rows: Vec<_> = rows.into_iter().map(|r| r.0).collect();
        Self::from_rows(&rows).map_err(serde::de::Error::custom)
    }
}
