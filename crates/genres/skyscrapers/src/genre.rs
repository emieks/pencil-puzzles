//! Skyscrapers' shared contract and its view of clues and heights.
use crate::answer::EMPTY;
use crate::model::{LIMITS, SIDES, read_document};
use crate::*;
use pencil_puzzles_core::{
    ClueInput, Generation, Genre, MarkOption, Metadata, PuzzleEditor, Rule, Side, View, ViewCell,
    text::Document,
};

/// Skyscrapers: a Latin square of building heights, with clues saying how
/// many buildings are seen from the edge.
#[derive(Clone, Copy, Debug, Default)]
pub struct Skyscrapers;

static METADATA: Metadata = {
    let mut m = Metadata::new(
        "skyscrapers",
        "Skyscrapers",
        "Fill the grid with building heights, each once per row and column, so each clue counts the buildings seen from it.",
    );
    m.aliases = &["towers", "building-puzzle"];
    m.rules = &[
        Rule::new(1, "rows"),
        Rule::new(2, "columns"),
        Rule::new(3, "clues"),
        Rule::new(4, "givens"),
    ];
    m
};

fn clue_text(c: u8) -> String {
    if c == 0 { String::new() } else { c.to_string() }
}

impl Genre for Skyscrapers {
    fn text_limits() -> pencil_puzzles_core::text::GridLimits {
        LIMITS
    }
    type Shape = Shape;
    type Params = Params;
    type Puzzle = Puzzle;
    type Answer = Answer;
    type GenerateError = GenerateError;
    type HintError = HintError;
    fn metadata() -> &'static Metadata {
        &METADATA
    }
    fn params_for_shape(shape: Shape) -> Params {
        Params::new(shape)
    }
    fn parse_document(doc: Document) -> Result<Record, ParseError> {
        read_document(doc)
    }
    fn write_record(record: &Record) -> String {
        write_record(record)
    }
    fn id(puzzle: &Puzzle) -> String {
        puzzle.id()
    }
    fn from_id(id: &str) -> Result<Puzzle, ParseError> {
        Puzzle::from_id(id)
    }
    /// Unmarked cells with a given take the given's height.
    fn parse_answer(p: &Puzzle, text: &str) -> Result<Answer, ParseError> {
        let mut a: Answer = text.parse()?;
        if a.shape() != p.shape() {
            return Err(ParseError::new("the answer has the wrong shape"));
        }
        for (v, &g) in a.cells.iter_mut().zip(p.givens()) {
            if g != 0 && *v == 0 {
                *v = g;
            }
        }
        Ok(a)
    }
    fn empty_answer(p: &Puzzle) -> Answer {
        Answer {
            shape: p.shape(),
            cells: p.givens().to_vec(),
        }
    }
    fn finished(answer: &Answer) -> Answer {
        answer.finished()
    }
    fn solve(puzzle: &Puzzle, budget: &Budget) -> Result<Solutions<Answer>, BudgetExceeded> {
        solve(puzzle, budget)
    }
    fn rate(puzzle: &Puzzle, budget: &Budget) -> Result<Rating, RateError> {
        rate(puzzle, budget)
    }
    fn rate_with_steps(puzzle: &Puzzle, budget: &Budget) -> Result<(Rating, Vec<Step>), RateError> {
        rate_with_steps(puzzle, budget)
    }
    fn supports(params: &Params, difficulty: Option<Difficulty>) -> bool {
        crate::generate::unsupported(params.shape, difficulty).is_none()
    }
    fn generate(
        params: &Params,
        difficulty: Option<Difficulty>,
        seed: u64,
        max_attempts: u32,
        budget: &Budget,
    ) -> Result<Generation<Puzzle, Answer>, GenerateError> {
        let mut options = GenerateOptions::new(*params, seed);
        options.difficulty = difficulty;
        options.max_attempts = max_attempts;
        let g = generate(&options, budget)?;
        let mut record = Record::new(g.puzzle);
        record.solution = Some(g.solution);
        record.shared.params = Some(params.to_string());
        record.shared.difficulty = difficulty;
        record.shared.seed = Some(seed);
        record.shared.rating = Some((g.rating.level, g.rating.score));
        Ok(Generation::new(record, g.rating, g.attempts))
    }
    fn check(
        puzzle: &Puzzle,
        answer: &Answer,
        budget: &Budget,
    ) -> Result<Vec<Violation>, Box<dyn std::error::Error + Send + Sync>> {
        let n = puzzle.shape().size();
        if !budget.spend((4 * n) as u64 * crate::line::cost(n)) {
            return Err(Box::new(BudgetExceeded));
        }
        Ok(check(puzzle, answer)?)
    }
    fn hint(puzzle: &Puzzle, answer: &Answer, budget: &Budget) -> Result<Hint, HintError> {
        hint(puzzle, answer, budget)
    }
    fn hint_steps(
        puzzle: &Puzzle,
        answer: &Answer,
        budget: &Budget,
    ) -> Result<Vec<HintStep>, HintError> {
        hint_steps(puzzle, answer, budget)
    }
    /// Given cells show their height and cannot be changed. The clues are
    /// on all four sides.
    fn view(p: &Puzzle, answer: Option<&Answer>) -> View {
        let answer = answer.filter(|a| a.shape() == p.shape());
        let n = p.shape().size();
        let mut v = View::default();
        v.rows = n as u32;
        v.cols = n as u32;
        let c = p.clues();
        v.top = c.top.iter().map(|&x| clue_text(x)).collect();
        v.bottom = c.bottom.iter().map(|&x| clue_text(x)).collect();
        v.left = c.left.iter().map(|&x| clue_text(x)).collect();
        v.right = c.right.iter().map(|&x| clue_text(x)).collect();
        v.top_left_clues = true;
        v.marks = vec![MarkOption::new(".", "Unmarked", "")];
        v.marks.extend(
            (1..=n).map(|h| MarkOption::new(&h.to_string(), &h.to_string(), &h.to_string())),
        );
        v.cells = p
            .givens()
            .iter()
            .enumerate()
            .map(|(i, &given)| {
                let value = if given != 0 {
                    given
                } else {
                    answer.map_or(0, |a| a.cells[i])
                };
                let text = match value {
                    0 => ".".into(),
                    EMPTY => "0".into(),
                    h => h.to_string(),
                };
                let mut cell = ViewCell::editable(text);
                cell.editable = given == 0;
                cell
            })
            .collect();
        v.finish_note = "Every cell needs a height.".into();
        v.instructions = format!(
            "Fill the grid with buildings of height 1 to {n}, each height once in every row and column.\nA clue says how many buildings are seen from it, looking along its row or column: a building hides every lower one behind it.\nPrinted heights stay fixed."
        );
        v
    }
    fn answer_from_values(p: &Puzzle, values: &[String]) -> Result<Answer, ParseError> {
        let shape = p.shape();
        let n = shape.size();
        if values.len() != shape.cells() {
            return Err(ParseError::new("the marks must match the Skyscrapers grid"));
        }
        let mut a = Answer::new(shape);
        for (i, s) in values.iter().enumerate() {
            let v = match s.as_str() {
                "." => 0,
                "0" => EMPTY,
                _ => match s.parse::<u8>() {
                    Ok(h) if h >= 1 && usize::from(h) <= n => h,
                    _ => return Err(ParseError::new("use heights within the grid's range")),
                },
            };
            let given = p.givens()[i];
            if given != 0 && v != 0 && v != given {
                return Err(ParseError::new("printed heights cannot be changed"));
            }
            a.cells[i] = if given != 0 { given } else { v };
        }
        Ok(a)
    }
    /// The fields are the clues on top, bottom, left and right, then a
    /// given height or nothing for every cell.
    fn editor(shape: Shape, puzzle: Option<&Puzzle>) -> PuzzleEditor {
        let n = shape.size();
        let blank =
            Puzzle::new(shape, Clues::none(n), vec![0; shape.cells()]).expect("valid shape");
        let p = puzzle.unwrap_or(&blank);
        let n = p.shape().size();
        let mut view = Self::view(p, None);
        for side in [
            &mut view.top,
            &mut view.bottom,
            &mut view.left,
            &mut view.right,
        ] {
            side.fill(String::new());
        }
        let mut fields: Vec<ClueInput> = SIDES
            .iter()
            .flat_map(|&side| {
                p.clues().side(side).iter().enumerate().map(move |(i, &c)| {
                    ClueInput::new(
                        Place::Clue {
                            side,
                            index: i as u32,
                        },
                        clue_text(c),
                        1,
                        n as u32,
                        true,
                    )
                })
            })
            .collect();
        fields.extend(p.givens().iter().enumerate().map(|(i, &g)| {
            ClueInput::new(crate::board::cell(i, n), clue_text(g), 1, n as u32, true)
        }));
        PuzzleEditor::new(p.shape().to_string(), view, fields)
    }
    fn puzzle_from_editor(shape: Shape, values: &[String]) -> Result<Puzzle, ParseError> {
        let n = shape.size();
        if values.len() != 4 * n + shape.cells() {
            return Err(ParseError::new(
                "enter the clues and givens of a Skyscrapers grid",
            ));
        }
        let read = |s: &String| -> Result<u8, ParseError> {
            if s.is_empty() {
                return Ok(0);
            }
            match s.parse::<u8>() {
                Ok(v) if v >= 1 && usize::from(v) <= n && s.len() == 1 => Ok(v),
                _ => Err(ParseError::new(format!(
                    "clues and givens go from 1 to {n}"
                ))),
            }
        };
        let numbers = values.iter().map(read).collect::<Result<Vec<_>, _>>()?;
        let mut clues = Clues::none(n);
        for (k, side) in SIDES.into_iter().enumerate() {
            let line: &mut Vec<u8> = match side {
                Side::Top => &mut clues.top,
                Side::Bottom => &mut clues.bottom,
                Side::Left => &mut clues.left,
                Side::Right => &mut clues.right,
            };
            *line = numbers[k * n..(k + 1) * n].to_vec();
        }
        Puzzle::new(shape, clues, numbers[4 * n..].to_vec())
    }
    fn render(puzzle: &Puzzle, answer: Option<&Answer>) -> String {
        puzzle.render(answer)
    }
}
