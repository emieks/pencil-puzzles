//! Validated puzzles, their formats, and strict shared records.
use crate::answer::to_char;
use crate::{Answer, MAX_SIZE, Params, Shape};
use pencil_puzzles_core::{
    ParseError, Position, Side, id,
    text::{self, Document, Writer},
};
use std::{fmt, str::FromStr};

/// The genre's text limits: rows, and bytes in a row.
pub(crate) const LIMITS: text::GridLimits = text::GridLimits::new(MAX_SIZE, MAX_SIZE);

/// The clues around the grid, each a building count or 0 for none.
///
/// `top` and `bottom` have one clue per column, from left to right; `left`
/// and `right` one per row, from top to bottom.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Clues {
    /// Clues above the columns.
    pub top: Vec<u8>,
    /// Clues below the columns.
    pub bottom: Vec<u8>,
    /// Clues left of the rows.
    pub left: Vec<u8>,
    /// Clues right of the rows.
    pub right: Vec<u8>,
}

impl Clues {
    /// No clues on any side of a grid of side `size`.
    pub fn none(size: usize) -> Self {
        Self {
            top: vec![0; size],
            bottom: vec![0; size],
            left: vec![0; size],
            right: vec![0; size],
        }
    }

    /// The clues of one side.
    pub fn side(&self, side: Side) -> &[u8] {
        match side {
            Side::Top => &self.top,
            Side::Bottom => &self.bottom,
            Side::Left => &self.left,
            Side::Right => &self.right,
        }
    }

    pub(crate) fn side_mut(&mut self, side: Side) -> &mut Vec<u8> {
        match side {
            Side::Top => &mut self.top,
            Side::Bottom => &mut self.bottom,
            Side::Left => &mut self.left,
            Side::Right => &mut self.right,
        }
    }
}

/// The sides in the order of the text format and IDs.
pub(crate) const SIDES: [Side; 4] = [Side::Top, Side::Bottom, Side::Left, Side::Right];

/// The key of a side in the text format.
fn key(side: Side) -> &'static str {
    match side {
        Side::Top => "top",
        Side::Bottom => "bottom",
        Side::Left => "left",
        Side::Right => "right",
    }
}

/// A grid with clues around it and, optionally, some given heights.
///
/// ```
/// use pencil_puzzles_skyscrapers::Puzzle;
///
/// let puzzle: Puzzle = "top: 2..\nbottom: .2.\nleft: 3..\nright: ...".parse().unwrap();
/// assert_eq!(puzzle.clues().left, [3, 0, 0]);
/// assert_eq!(puzzle.id(), "skyscrapers:3x3:2c2a3e");
/// ```
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "serde", serde(into = "PuzzleData", try_from = "PuzzleData"))]
pub struct Puzzle {
    shape: Shape,
    clues: Clues,
    givens: Vec<u8>,
}

impl Puzzle {
    /// A puzzle from its clues and each cell's given height in row-major
    /// order, with 0 for a cell without one. Clues and heights go from 0 to
    /// the side length. Contradictory clues are allowed and solve to no
    /// solution.
    pub fn new(shape: Shape, clues: Clues, givens: Vec<u8>) -> Result<Self, ParseError> {
        let n = shape.size();
        for side in SIDES {
            let line = clues.side(side);
            if line.len() != n {
                return Err(ParseError::new(format!(
                    "a {shape} grid needs {n} {} clues",
                    key(side)
                )));
            }
            if line.iter().any(|&c| usize::from(c) > n) {
                return Err(ParseError::new(format!("clues go from 1 to {n}")));
            }
        }
        if givens.len() != shape.cells() || givens.iter().any(|&v| usize::from(v) > n) {
            return Err(ParseError::new(format!(
                "a {shape} grid needs {} cells with heights from 1 to {n}",
                shape.cells()
            )));
        }
        Ok(Self {
            shape,
            clues,
            givens,
        })
    }

    /// The puzzle's shape.
    pub fn shape(&self) -> Shape {
        self.shape
    }

    /// The clues around the grid.
    pub fn clues(&self) -> &Clues {
        &self.clues
    }

    /// The given heights in row-major order, 0 where there is none.
    pub fn givens(&self) -> &[u8] {
        &self.givens
    }

    /// Whether any cell has a given height.
    pub fn has_givens(&self) -> bool {
        self.givens.iter().any(|&v| v != 0)
    }

    /// The givens as text rows.
    pub fn rows(&self) -> Vec<String> {
        self.givens
            .chunks(self.shape.size())
            .map(|row| row.iter().map(|&v| to_char(v)).collect())
            .collect()
    }

    /// Whether a complete answer obeys every rule and keeps the givens.
    pub fn is_solved_by(&self, a: &Answer) -> bool {
        a.is_complete() && crate::check(self, a).is_ok_and(|v| v.is_empty())
    }

    /// The puzzle's ID, such as `skyscrapers:3x3:2c2a3e`: the clues on top,
    /// bottom, left and right, then `/` and the givens if there are any. A
    /// letter stands for a run of empty places (`a` for 1 to `z` for 26).
    pub fn id(&self) -> String {
        let clues: Vec<u8> = SIDES
            .iter()
            .flat_map(|&s| self.clues.side(s).iter().copied())
            .collect();
        let mut description = describe(&clues);
        if self.has_givens() {
            description.push('/');
            description.push_str(&describe(&self.givens));
        }
        id::join("skyscrapers", &self.shape.to_string(), &description)
    }

    /// Read a puzzle ID, reporting the first wrong character.
    pub fn from_id(source: &str) -> Result<Self, ParseError> {
        let (genre, shape, desc) = id::split(source)?;
        if genre != "skyscrapers" {
            return Err(ParseError::at_char(1, "expected a skyscrapers ID"));
        }
        let parsed: Shape = shape.parse().map_err(|e: ParseError| {
            ParseError::at_char(
                genre.len()
                    + 1
                    + match e.position() {
                        Position::Char(n) => n,
                        _ => 1,
                    },
                e.message(),
            )
        })?;
        let n = parsed.size();
        let start = genre.len() + shape.len() + 3;
        let (clue_part, given_part) = match desc.split_once('/') {
            Some((c, g)) => (c, Some(g)),
            None => (desc, None),
        };
        let at = |offset: usize| {
            move |(i, m): (usize, String)| ParseError::at_char(start + offset + i, m)
        };
        let clues = read_description(clue_part, 4 * n, n).map_err(at(0))?;
        let givens = match given_part {
            Some(g) => read_description(g, n * n, n).map_err(at(clue_part.len() + 1))?,
            None => vec![0; n * n],
        };
        let mut c = Clues::none(n);
        for (k, side) in SIDES.into_iter().enumerate() {
            *c.side_mut(side) = clues[k * n..(k + 1) * n].to_vec();
        }
        if given_part.is_some() && givens.iter().all(|&v| v == 0) {
            return Err(ParseError::at_char(
                start + clue_part.len(),
                "leave out the `/` when there are no givens",
            ));
        }
        Self::new(parsed, c, givens)
    }

    /// Draw the grid for a terminal, with the clues around it: the givens,
    /// and the answer's heights in the other cells, with `.` for empty cells.
    pub fn render(&self, answer: Option<&Answer>) -> String {
        if answer.is_some_and(|a| a.shape() != self.shape) {
            return "the answer has the wrong shape".into();
        }
        let n = self.shape.size();
        let clue = |c: u8| if c == 0 { ' ' } else { char::from(b'0' + c) };
        let edge = |line: &[u8]| {
            let mut s = String::from("  ");
            for &c in line {
                s.push(' ');
                s.push(clue(c));
            }
            s.trim_end().to_string()
        };
        let mut out = vec![edge(&self.clues.top)];
        for r in 0..n {
            let mut s = String::new();
            s.push(clue(self.clues.left[r]));
            s.push(' ');
            for c in 0..n {
                let v = match self.givens[r * n + c] {
                    0 => answer.map_or(0, |a| a.get(r, c)),
                    g => g,
                };
                s.push(' ');
                s.push(if v == 0 { '.' } else { char::from(b'0' + v) });
            }
            s.push_str("  ");
            s.push(clue(self.clues.right[r]));
            out.push(s.trim_end().to_string());
        }
        out.push(edge(&self.clues.bottom));
        out.join("\n")
    }
}

/// Run letters: `a` is 1 empty place, `z` is 26.
const RUN: u8 = 26;

/// An ID part: a digit for each number, and a letter for each run of
/// zeros; a run longer than 26 is `z`s followed by one more letter.
fn describe(values: &[u8]) -> String {
    let mut out = String::new();
    let mut run = 0u32;
    let flush = |out: &mut String, run: &mut u32| {
        while *run > 0 {
            let n = (*run).min(u32::from(RUN));
            out.push(char::from(b'a' + n as u8 - 1));
            *run -= n;
        }
    };
    for &v in values {
        if v == 0 {
            run += 1;
        } else {
            flush(&mut out, &mut run);
            out.push(char::from(b'0' + v));
        }
    }
    flush(&mut out, &mut run);
    out
}

/// Read an ID part of `count` values from 0 to `max`, giving the 0-based
/// position of an error.
fn read_description(desc: &str, count: usize, max: usize) -> Result<Vec<u8>, (usize, String)> {
    let mut values = Vec::with_capacity(count);
    let mut previous = b'1';
    for (at, b) in desc.bytes().enumerate() {
        let run = match b {
            b'1'..=b'9' if usize::from(b - b'0') <= max => 1,
            b'a'..=b'z' => {
                if previous.is_ascii_lowercase() && previous != b'z' {
                    return Err((at, "only a `z` run may be followed by another run".into()));
                }
                usize::from(b - b'a' + 1)
            }
            _ => {
                return Err((
                    at,
                    format!("use the digits 1 to {max}, or a-z for 1 to 26 empty places"),
                ));
            }
        };
        if values.len() + run > count {
            return Err((at, "the description has too many places".into()));
        }
        if b.is_ascii_digit() {
            values.push(b - b'0');
        } else {
            values.extend(std::iter::repeat_n(0, run));
        }
        previous = b;
    }
    if values.len() != count {
        return Err((desc.len(), "the description has too few places".into()));
    }
    Ok(values)
}

/// Read one side's clues as written in text: a digit or `.` for each.
fn read_side(text: &str, n: Option<usize>) -> Result<Vec<u8>, String> {
    let len = text.len();
    if len == 0 || len > MAX_SIZE || n.is_some_and(|n| n != len) {
        return Err(match n {
            Some(n) => format!("this side needs {n} clues"),
            None => format!("a side has 1 to {MAX_SIZE} clues"),
        });
    }
    text.bytes()
        .map(|b| match b {
            b'.' => Ok(0),
            b'1'..=b'9' if usize::from(b - b'0') <= len => Ok(b - b'0'),
            _ => Err(format!("use `.` or the digits 1 to {len} for clues")),
        })
        .collect()
}

fn write_side(line: &[u8]) -> String {
    line.iter()
        .map(|&c| if c == 0 { '.' } else { char::from(b'0' + c) })
        .collect()
}

#[cfg(feature = "serde")]
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct PuzzleData {
    #[serde(deserialize_with = "read_text")]
    top: String,
    #[serde(deserialize_with = "read_text")]
    bottom: String,
    #[serde(deserialize_with = "read_text")]
    left: String,
    #[serde(deserialize_with = "read_text")]
    right: String,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "read_rows"
    )]
    grid: Option<Vec<String>>,
}

#[cfg(feature = "serde")]
fn read_text<'de, D: serde::Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    use pencil_puzzles_core::serde_helpers::BoundedText;
    <BoundedText<MAX_SIZE> as serde::Deserialize>::deserialize(d).map(|s| s.0)
}

#[cfg(feature = "serde")]
fn read_rows<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Vec<String>>, D::Error> {
    use pencil_puzzles_core::serde_helpers::{BoundedText, bounded_vec};
    bounded_vec::<D, BoundedText<MAX_SIZE>, MAX_SIZE>(d)
        .map(|v| Some(v.into_iter().map(|s| s.0).collect()))
}

#[cfg(feature = "serde")]
impl From<Puzzle> for PuzzleData {
    fn from(p: Puzzle) -> Self {
        Self {
            top: write_side(&p.clues.top),
            bottom: write_side(&p.clues.bottom),
            left: write_side(&p.clues.left),
            right: write_side(&p.clues.right),
            grid: p.has_givens().then(|| p.rows()),
        }
    }
}

#[cfg(feature = "serde")]
impl TryFrom<PuzzleData> for Puzzle {
    type Error = ParseError;
    fn try_from(d: PuzzleData) -> Result<Self, ParseError> {
        let top = read_side(&d.top, None).map_err(ParseError::new)?;
        let n = Some(top.len());
        let side = |s: &str| read_side(s, n).map_err(ParseError::new);
        let clues = Clues {
            top,
            bottom: side(&d.bottom)?,
            left: side(&d.left)?,
            right: side(&d.right)?,
        };
        let shape = Shape::new(clues.top.len())?;
        let givens = match d.grid {
            Some(rows) => read_givens(&rows, shape)?,
            None => vec![0; shape.cells()],
        };
        Puzzle::new(shape, clues, givens)
    }
}

/// Read the givens' rows: a height or `.` for each cell.
fn read_givens<S: AsRef<str>>(rows: &[S], shape: Shape) -> Result<Vec<u8>, ParseError> {
    if rows.len() != shape.size() {
        return Err(ParseError::at_line(
            1,
            format!("the grid needs {} rows", shape.size()),
        ));
    }
    let a = Answer::from_rows(rows)?;
    if a.cells.contains(&crate::answer::EMPTY) {
        let r = a
            .cells
            .iter()
            .position(|&v| v == crate::answer::EMPTY)
            .unwrap_or(0)
            / shape.size();
        return Err(ParseError::at_line(
            r + 1,
            "use `.` for a cell without a given",
        ));
    }
    Ok(a.cells)
}

/// A Skyscrapers puzzle as read from text, with its solution and shared keys.
pub type Record = pencil_puzzles_core::Record<Puzzle, Answer>;

/// Read Skyscrapers documents, keeping their shared keys (F6-F8).
pub fn parse_records(source: &str) -> Result<Vec<Record>, ParseError> {
    let docs = text::parse_with_limits(source, LIMITS)?;
    if docs.is_empty() {
        return Err(ParseError::at_line(1, "there is no puzzle"));
    }
    if docs.len() > 1 && docs.iter().any(|d| d.genre().is_none()) {
        return Err(ParseError::at_line(1, "each puzzle needs a genre line"));
    }
    docs.into_iter().map(read_document).collect()
}

fn block_line(line: usize, e: &ParseError) -> usize {
    line + match e.position() {
        Position::Line(n) => n,
        _ => 1,
    }
}

pub(crate) fn read_document(mut doc: Document) -> Result<Record, ParseError> {
    let start = doc.start_line();
    if doc.genre().is_some_and(|g| g != "skyscrapers") {
        return Err(ParseError::at_line(start, "expected a skyscrapers puzzle"));
    }
    let params_line = doc.line_of("params");
    let mut shared = doc.take_shared()?;
    let mut clues = Clues::default();
    let mut n = None;
    for side in SIDES {
        let (text, line) = doc.require_text(key(side))?;
        let values = read_side(&text, n).map_err(|m| ParseError::at_line(line, m))?;
        n = Some(values.len());
        *clues.side_mut(side) = values;
    }
    let shape = Shape::new(n.unwrap_or(0)).map_err(|e| e.or_at_line(start))?;
    let givens = match doc.take_grid("grid")? {
        Some(grid) => read_givens(&grid.rows, shape)
            .map_err(|e| ParseError::at_line(block_line(grid.line, &e), e.message()))?,
        None => vec![0; shape.cells()],
    };
    let p = Puzzle::new(shape, clues, givens).map_err(|e| e.or_at_line(start))?;
    if let Some(params) = &shared.params {
        params
            .parse::<Params>()
            .map_err(|e| ParseError::at_line(params_line.unwrap_or(start), e.message()))?;
    }
    let solution = shared
        .solution
        .take()
        .map(|block| {
            let a = Answer::from_rows(&block.rows)
                .map_err(|e| ParseError::at_line(block_line(block.line, &e), e.message()))?;
            if a.shape() != p.shape() || !a.heights_only() {
                return Err(ParseError::at_line(
                    block.line,
                    "the solution must give every cell a height",
                ));
            }
            Ok(a)
        })
        .transpose()?;
    doc.finish()?;
    let mut r = Record::new(p);
    r.solution = solution;
    r.shared = shared;
    Ok(r)
}

/// Write a record in canonical text.
pub fn write_record(record: &Record) -> String {
    let p = &record.puzzle;
    let mut writer = Writer::new("skyscrapers");
    writer.shared_info(&record.shared);
    for side in SIDES {
        writer.text(key(side), &write_side(p.clues.side(side)));
    }
    if p.has_givens() {
        writer.grid("grid", p.rows());
    }
    let mut shared = record.shared.clone();
    shared.solution = record.solution.as_ref().map(|a| text::GridBlock {
        rows: a.rows(),
        line: 0,
    });
    writer.shared_record(&shared);
    writer.finish()
}

impl fmt::Display for Puzzle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&write_record(&Record::new(self.clone())))
    }
}

impl FromStr for Puzzle {
    type Err = ParseError;
    fn from_str(source: &str) -> Result<Self, ParseError> {
        let mut r = parse_records(source)?;
        if r.len() != 1 {
            return Err(ParseError::at_line(1, "expected one puzzle"));
        }
        Ok(r.remove(0).puzzle)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn descriptions_round_trip_and_point_at_errors() {
        let mut values = vec![0; 36];
        values[0] = 3;
        values[35] = 1;
        let d = describe(&values);
        assert_eq!(d, "3zh1");
        assert_eq!(read_description(&d, 36, 6).unwrap(), values);
        assert_eq!(read_description("1c", 4, 2).unwrap(), [1, 0, 0, 0]);
        assert_eq!(read_description("1ab", 4, 2).unwrap_err().0, 2);
        assert_eq!(read_description("1d", 4, 2).unwrap_err().0, 1);
        assert_eq!(read_description("13", 4, 2).unwrap_err().0, 1);
        assert_eq!(read_description("1212A", 4, 2).unwrap_err().0, 4);
        assert_eq!(read_description("12", 4, 2).unwrap_err().0, 2);
    }
}
