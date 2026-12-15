//! A puzzle's shape and the generator's parameters.

use std::fmt;
use std::str::FromStr;

use pencil_puzzles_core::ParseError;

/// The largest side length: digits go up to 9.
pub const MAX_SIZE: usize = 9;

/// A square grid of side 1 to [`MAX_SIZE`], written like `6x6`. The side is
/// also the highest building.
///
/// ```
/// use pencil_puzzles_skyscrapers::Shape;
///
/// let shape: Shape = "5x5".parse().unwrap();
/// assert_eq!(shape.size(), 5);
/// assert_eq!(shape.to_string(), "5x5");
/// assert!("5x6".parse::<Shape>().is_err());
/// ```
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "serde", serde(into = "String", try_from = "String"))]
pub struct Shape {
    size: usize,
}

impl Shape {
    /// A shape with this side length, from 1 to [`MAX_SIZE`].
    pub fn new(size: usize) -> Result<Self, ParseError> {
        if !(1..=MAX_SIZE).contains(&size) {
            return Err(ParseError::new(format!(
                "a Skyscrapers grid has 1 to {MAX_SIZE} rows and as many columns"
            )));
        }
        Ok(Self { size })
    }

    /// The side length, which is also the highest building.
    pub fn size(self) -> usize {
        self.size
    }

    /// The number of cells.
    pub fn cells(self) -> usize {
        self.size * self.size
    }
}

impl Default for Shape {
    /// 6×6.
    fn default() -> Self {
        Self { size: 6 }
    }
}

impl fmt::Display for Shape {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}x{}", self.size, self.size)
    }
}

impl FromStr for Shape {
    type Err = ParseError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let b = s.as_bytes();
        let digit = |at: usize| b.get(at).is_some_and(|c| (b'1'..=b'9').contains(c));
        let message = format!("Skyscrapers shapes are square, from 1x1 to {MAX_SIZE}x{MAX_SIZE}");
        if !digit(0) {
            return Err(ParseError::at_char(1, message));
        }
        if b.get(1) != Some(&b'x') {
            return Err(ParseError::at_char(2, message));
        }
        if !digit(2) || b[2] != b[0] {
            return Err(ParseError::at_char(3, message));
        }
        if b.len() > 3 {
            return Err(ParseError::at_char(4, message));
        }
        Self::new(usize::from(b[0] - b'0'))
    }
}

impl From<Shape> for String {
    fn from(shape: Shape) -> Self {
        shape.to_string()
    }
}

impl TryFrom<String> for Shape {
    type Error = ParseError;

    fn try_from(s: String) -> Result<Self, Self::Error> {
        s.parse()
    }
}

/// What the generator is given besides the difficulty and seed: the shape.
///
/// Skyscrapers has no generator settings beyond the shape, so the
/// parameters are written the same way, like `6x6`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
#[cfg_attr(feature = "serde", derive(serde::Serialize, serde::Deserialize))]
#[cfg_attr(feature = "serde", serde(into = "String", try_from = "String"))]
#[non_exhaustive]
pub struct Params {
    /// The shape of the puzzles to generate.
    pub shape: Shape,
}

impl Params {
    /// Parameters for puzzles of the given shape.
    pub fn new(shape: Shape) -> Self {
        Self { shape }
    }
}

impl fmt::Display for Params {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.shape.fmt(f)
    }
}

impl FromStr for Params {
    type Err = ParseError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        s.parse().map(Self::new)
    }
}

impl From<Params> for String {
    fn from(params: Params) -> Self {
        params.to_string()
    }
}

impl TryFrom<String> for Params {
    type Error = ParseError;

    fn try_from(s: String) -> Result<Self, Self::Error> {
        s.parse()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shapes_are_strict() {
        for good in ["1x1", "4x4", "9x9"] {
            assert_eq!(good.parse::<Shape>().unwrap().to_string(), good);
        }
        for (bad, at) in [
            ("", 1),
            ("5", 2),
            ("5x", 3),
            ("x5", 1),
            ("05x5", 1),
            ("5X5", 2),
            (" 5x5", 1),
            ("0x0", 1),
            ("5x6", 3),
            ("10x10", 2),
            ("5x5x5", 4),
        ] {
            let e = bad.parse::<Shape>().unwrap_err();
            assert_eq!(
                e.position(),
                pencil_puzzles_core::Position::Char(at),
                "{bad:?}"
            );
        }
    }
}
