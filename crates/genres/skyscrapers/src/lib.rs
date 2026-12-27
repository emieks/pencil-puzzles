//! Skyscrapers (also known as Towers): fill the grid with building heights
//! so that every row and column holds each height once, and each clue
//! outside the grid counts the buildings seen from it.
//!
//! The rules, formats and techniques are described in
//! `docs/genres/skyscrapers.md` in the repository.
//!
//! ```
//! use pencil_puzzles_skyscrapers::{Budget, GenerateOptions, Puzzle, Solutions};
//!
//! let budget = Budget::unlimited();
//! let options = GenerateOptions::new("5x5".parse().unwrap(), 42);
//! let generated = pencil_puzzles_skyscrapers::generate(&options, &budget).unwrap();
//! let solutions = pencil_puzzles_skyscrapers::solve(&generated.puzzle, &budget).unwrap();
//! assert_eq!(solutions, Solutions::Unique(generated.solution.clone()));
//! assert_eq!(Puzzle::from_id(&generated.puzzle.id()).unwrap(), generated.puzzle);
//! ```
//!
//! # Features
//!
//! - `serde`: implements `Serialize` and `Deserialize` for [`Puzzle`],
//!   [`Answer`], [`Shape`] and [`Params`].
#![forbid(unsafe_code)]
#![warn(missing_docs)]
mod answer;
mod board;
mod generate;
mod genre;
mod human;
mod line;
mod model;
mod rate;
mod shape;
pub use answer::Answer;
pub use board::{check, count_solutions, solve};
pub use generate::{GenerateError, GenerateOptions, Generated, generate};
pub use genre::Skyscrapers;
pub use model::{Clues, Puzzle, Record, parse_records, write_record};
pub use pencil_puzzles_core::{
    Budget, BudgetExceeded, Difficulty, Hint, HintStep, Literal, ParseError, Place, RateError,
    Rating, Side, Solutions, Step, Violation,
};
pub use rate::{HintError, hint, hint_steps, rate, rate_with_steps};
pub use shape::{MAX_SIZE, Params, Shape};
