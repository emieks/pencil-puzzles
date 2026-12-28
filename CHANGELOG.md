# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow [Semantic Versioning](https://semver.org/). Changes that
alter generated puzzles are marked **(new puzzles)**, and changes that alter
ratings **(new ratings)**.

## [Unreleased]

### Added

- Skyscrapers (also called towers).
- Rust: `Place::Clue`, `Side` and `View::top_left_clues`.
- Web app: hints that show where to look, explain the deduction and fill in
  the result.
- Web app: a Continue list of unfinished puzzles on the overview, and a panel
  with the time and the best time when a puzzle is solved.
- Web app: digit first entry, and Fill notes for sudoku, skyscrapers and
  kakuro.
- Rust: `HintStep` and `human::steps_to_mark`.
- CLI: `--help` describes every option.

### Changed

- Web app: on phones the controls stay at the bottom of the screen, and the
  size, level and New puzzle are behind one button.
- Web app: New puzzle starts at once and offers a way back to the last puzzle.
- Web app: the overview says what a player does in each game and lists easy
  games to learn first.
- Web app: the player and solver have the board and one column of controls
  beside it, centered and laid out the same for every game. The rules open in
  a window, and rarely used tools are under More.
- Web app: the rules open the first time a game is played.
- Web app: pausing blurs the grid and shows a play button over it.
- Web app: on phones the list of games slides in from the side.
- Web app: Check marks only the cells in each broken rule and says which rule
  is broken.
- Web app: finished clues are dimmed in aquarium, chocona, kakurasu, kakuro and
  nurikabe. Kakurasu shows what the selected cell's row and column still need,
  and fillomino the size of the selected group.
- Web app: aquarium and chocona can be played with the keyboard.
- Web app: dragging marks only cells like the first one, so other marks stay.
- Web app: on phones the marks and buttons stay on screen while a hint is open.
- Web app: hints for skyscrapers highlight the clues, and Fill notes uses them.
- Web app: a simple chocona hint covers one region or rectangle at a time.
- Binairo: a 0 the player enters is shown as a 0. It was a dot.
- Web app: dragging between hashi islands shows where the bridge goes.
- Rust: `Genre` has a new required method, `hint_steps`.

### Fixed

- Web app: Check no longer marks unmarked cells, and its marks stay while
  editing.
- Web app: visual glitches on boards.
- Web app: arrow keys pass over blocks in kakuro, and 0 enters 0 in binairo.
- Web app: large boards fit on phones.
- Web app: New puzzle tries again when a large puzzle takes too much work.
- Sudoku: `Genre::supports` and `generate` turn down levels above easy at 4x4,
  where every puzzle is easy.
- Web app: undoing Show solution starts the clock again.
- Web app: dragging between hashi islands on a touch screen no longer scrolls
  the page.
- Hashi: checking a partial answer reports R3 when a group of islands is
  closed off, such as when every island in it has its bridges.
- Kakuro: `hint` no longer reports the puzzle as unrated when the only empty
  cell has one candidate shared by its two runs. It gives an Easy `single`
  step, as `hint_steps` does.
- Chocona: `rate` and `hint` work when a region has 64 or more open cells.
- CLI: `hint` shows the value of a cell with one candidate.
- CLI: `--help` and usage errors work after a genre name.
- Sudoku, skyscrapers and fillomino: `hint` works on an empty 1x1 grid.
- Sudoku: `hint` names the row and column of a wrong mark.
- Puzzle IDs: errors point at the right character when an alias is used.
- JSON: `params` with a line break are rejected.
- Aquarium and chocona: IDs of one-column boards can be read back.
- Hitori, fillomino and nurikabe: one-column grids with two-digit numbers can
  be read back.
- Web app: changing a solved puzzle makes it unfinished again.
- Web app: two tabs with the same puzzle keep the newest marks.
- Web app: 2x2 skyscrapers and fillomino boards of one or two cells have the
  keypad and notes of the other number games.
- Web app: small fixes to dialogs, the solver page and nurikabe's Check.

## [0.5.0] - 2026-11-13

### Added

- Aquarium, binairo (also called takuzu) and chocona.
- CLI: `completions <shell>` prints a shell completion script.
- `llms.txt` at https://pencil-puzzles.org/llms.txt.
- Rust: `Genre::supports` and `MarkOption::tone`.

### Changed

- Web app: new layout, and pages change without reloading. New puzzle asks
  for a second press once a game has moves.
- Web app: sizes and levels that cannot be generated together are grayed out,
  and sudoku offers only 4x4 and 9x9.
- Web app: larger clue numbers, and clearer example boards on the list of
  genres.
- Web app and documentation: new site icon, page titles, descriptions, link
  previews and sitemaps.

### Removed

- Generator and rater version numbers: `generator_version` and
  `rater_version` in records and Python, and their Rust fields, constants and
  errors. Records that have them still load.

### Fixed

- Web app: a key press no longer outlines the page.

## [0.4.0] - 2026-11-09

### Added

- Documentation site at https://pencil-puzzles.org/docs/.

### Changed

- Sudoku: levels follow common sudoku grading, with X-wing and similar
  techniques at expert. **(new ratings)** **(new puzzles)**
- The web app moved to https://pencil-puzzles.org/.

## [0.3.1] - 2026-11-08

### Added

- Python: `print(puzzle)` shows the grid.
- Python: `generate` without a shape gives the genre's standard size.
- Python: every puzzle has `clues`; kakurasu's is a `KakurasuClues` with
  `rows` and `cols`.
- Rust: the crates are on crates.io.

### Changed

- Generating without a size gives hashi and kakuro 10x10 puzzles (were 7x7
  and 8x8), kakurasu 7x7 (was 6x6) and fillomino 10x10 (was 6x6).
  **(new puzzles)**
- Python: `generate` without a seed picks a random one, kept in
  `Generated.seed` (was 0).
- Sudoku: box lines cross with `+` when printed, also in the command-line
  tool's `--format pretty`.
- README rewritten around the Python package.

### Deprecated

- Python: `givens`, `numbers`, `cells`, `row_clues` and `col_clues`; use
  `clues`.

## [0.3.0] - 2026-11-08

### Added

- Nurikabe: grids up to 10x10 (was 8x8).
- Web app: per-puzzle saves with undo history across reloads, Show mistakes,
  Show solution and Pause, difficulty next to the timer and size presets.
- Web app: selecting several cells at once, keyboard input, kakuro
  combinations for the selected run and easier hashi bridges.
- Rust: `Candidates.first_only`.

### Changed

- Nurikabe: new generator, and solving and rating on bitboards. Generation is
  ~463% faster on average. **(new puzzles)**
- Nurikabe: generating without a size gives 10x10 puzzles (was 6x6).
  **(new puzzles)**
- Sudoku: new generator and rating on bitboards. Generation is ~1791% faster
  on average. **(new puzzles)**
- Kakuro: new generator with symmetric layouts that finds more puzzles at
  12x12 and 16x16. Generation is ~11% slower on average at the sizes where
  both versions find every puzzle. **(new puzzles)**
- Web app: each request may use 100 million operations (was 50 million).
- Genre summaries and rule texts read the same in the library, docs and
  README.

### Fixed

- Web app: highlighting follows each genre's rules.

## [0.2.0] - 2026-11-06

### Added

- Fillomino (up to 10x10), hashi (up to 15x15), hitori (up to 12x12) and
  kakuro (up to 16x16): generate, solve, rate, check and hint.
- Web app: hashi bridges (click between two islands, or Shift with an arrow
  key), hitori numbers under the marks and kakuro blocks with their sums.
  Selecting a kakuro cell highlights its two runs.
- Web app: WASD to move, and Q, E and R to shade, dot and clear a cell.
- Python: `check(..., finished=True)` checks an answer as finished, with
  unmarked cells and undrawn bridges at the genre's default. Hashi steps list
  bridges as `(row, col, row2, col2, value)`.
- Rust: links between cells (`Place::Link`, `View.links`, `ViewLink`),
  `ViewCell.circled`, `ViewCell.label`, `ViewCell.block` with `BlockCell`,
  `ClueInput::text`, `Profile::contradictions_where`, the `grid` module
  (`neighbours`, `flood`, `flood_from`) and `Rng::shuffle`.

### Changed

- Nurikabe: generating without a size gives 6x6 puzzles (was 5x5).
  **(new puzzles)**
- Web app: click shades a cell and right-click dots it, where both used to
  cycle through the marks. Dots are larger.
- Web app: each request may use 50 million operations (was 2 million).

## [0.1.0] - 2026-11-05

### Added

- Sudoku, nurikabe and kakurasu: generate, solve, rate, check and hint.
- Difficulty from easy to expert, set by the hardest technique a puzzle needs.
- Python package, command-line tool and web app.
- Text, ID and JSON formats.
- Work budgets, attempt limits and cancellation.
- Corpus and benchmarks for every genre.
