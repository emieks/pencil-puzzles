# Skyscrapers

Fill the grid with building heights, each once per row and column, so each
clue counts the buildings seen from it.

## Rules

An N×N grid holds buildings of height 1 to N, one in each cell. Clues stand
outside the grid, at either end of a row or column. Some cells may start
with a given height. A line is a row or a column.

- **R1. Rows.** Every row holds each height from 1 to N once.
- **R2. Columns.** Every column holds each height from 1 to N once.
- **R3. Clues.** A clue is the number of buildings seen from it, looking
  along its line. A building is seen when it is taller than every building
  in front of it.
- **R4. Givens.** Given heights cannot be changed.

A line can have a clue at both ends, at one end or at neither.

## Example

Shape `5x5`, easy, seed `2` produces `skyscrapers:5x5:a4a3e1b4e4a`:

```text
Puzzle              Solution
     4   3               4   3
   . . . . .           2 1 5 3 4
   . . . . .           5 2 1 4 3
4  . . . . .        4  1 3 4 5 2
   . . . . .  4        4 5 3 2 1  4
   . . . . .           3 4 2 1 5
           1                   1
```

From the left of row 3, the buildings 1, 3, 4 and 5 are seen, and the 2
behind the 5 is hidden, so the clue is 4. The clue 1 below column 5 puts the
5 at the bottom of that column. `corpus/skyscrapers/` has puzzles from easy
to expert, with solutions.

## Variables

Every cell is a variable: its height, 1 to N, ordered row-major. Given cells
start decided. A cell is open while it has more than one candidate height.

## Rule instances

| Instance | Rule | Broken when |
| --- | --- | --- |
| Each row | R1 | it holds a height twice, or a cell marked empty |
| Each column | R2 | it holds a height twice, or a cell marked empty |
| Each clue | R3 | its line is complete and shows a different number of buildings; or it is partial, holds no height twice, and no way to fill its unmarked cells with the missing heights shows the clue's number |
| Each given cell | R4 | the answer holds a different height there |

R3 on a partial line is judged only over completions that keep R1 and R2 on
that line. The rater's broken check fires when a cell has no candidate left,
when a line has a height that none of its cells can hold, or when a clued
line has every cell decided and shows the wrong number of buildings. With
every cell decided, it is exactly "some rule is broken".

## Techniques

The rater uses the profile `skyscrapers-human`. "The ways to fill a line"
are the orders of the heights 1 to N in its cells that fit every cell's
candidates, each height once.

| Technique | Level | What it does |
| --- | --- | --- |
| `peer_elimination` | bookkeeping | A written-in height is removed from the other cells of its row and column. |
| `clue_bounds` | Easy | A clue of 1 puts N next to it. With a clue c, the k-th cell from the clue (from 0) is at most N - c + 1 + k. |
| `hidden_single` | Easy | A height that only one cell of a line can hold goes there. |
| `naked_single` | Easy | A cell with one candidate left gets that height. |
| `last_cells` | Easy | A clued line with at most three open cells: of the ways to fill them, only those that fit its clues are kept. |
| `clue_orders` | Medium | Of the ways to fill a line, those that fit one of its clues are kept, one clue at a time. |
| `naked_pair` | Medium | Two cells of a line with the same two candidates hold those heights, so the line's other cells lose them. |
| `line_orders` | Hard | The same as `clue_orders`, for both clues of a line at once. |
| `short_contradiction` | Hard | If a cell held one height, the easy and medium techniques would break a rule within 6 steps, so it holds another. |
| `contradiction` | Expert | The same with every technique up to `line_orders`, within 20 steps. |

Shorter contradiction chains are tried first.

Examples, each a row of five cells:

```text
clue_bounds        clue 3:  ≤3 ≤4  .  .  .

clue_orders        clue 2:  .  .  5  .  .
                   only one building is seen before the 5, so the first
                   cell is taller than the second: it holds 2, 3 or 4,
                   and the second 1, 2 or 3

last_cells         clue 3:  1  .  .  5  2
                   3 and 4 are left: 1 3 4 5 2 shows 4 buildings and
                   1 4 3 5 2 shows 3, so the row is 1 4 3 5 2
```

## Parameters

| Parameter | Part of the shape? | Limits | Default |
| --- | --- | --- | --- |
| size | yes | 1-9 | 6 |

The shape is written `<size>x<size>`, such as `6x6`; grids are square.
Puzzles with no solution or several solutions still parse.

The generator fills a random Latin square row by row, then changes it with
up to 1,000 random moves (swapping two rows, two columns, or the heights of
two rows along one of their cycles). A move is kept unless it adds 2x2
swaps that change no clue, or cells that no clue can see. The puzzle starts
with every clue. While it has several solutions, a cell where two solutions
differ gets its height as a given. While the techniques up to the requested
level get stuck, a cell they could not decide gets its height as a given, up
to a quarter of the cells. Clues are then removed in a random order; a
removal is kept if the puzzle still has one solution and the techniques up
to the requested level solve it. An expert request, or one with no level,
returns the first puzzle that reaches expert. Otherwise, when every clue has
been tried, a puzzle at the requested level is returned, and one below it
starts over from a new square.

Grids smaller than 4x4 are always easy. Every other size reaches every
level.

## Formats

```text
genre: skyscrapers
top: .4.3.
bottom: ....1
left: ..4..
right: ...4.
```

`top:` and `bottom:` hold one character per column, `left:` and `right:` one
per row: the clue, or `.` for none. The optional `grid:` block has one
character per cell: a given height, or `.` for an empty cell. JSON:

```json
{"genre":"skyscrapers","puzzle":{"top":"2..","bottom":".2.","left":"3..","right":"..."}}
```

A puzzle with givens adds `"grid"`, an array of row strings.

An ID is `skyscrapers:<size>x<size>:<clues>` or
`skyscrapers:<size>x<size>:<clues>/<givens>`, such as
`skyscrapers:3x3:2c2a3e`. The clues are read top, bottom, left, right, each
side in order; the givens row by row. A digit is a clue or a given, and a
letter stands for a run of places without one, `a` for 1 up to `z` for 26.
A longer run is written as `z`s followed by one letter for the rest, so only
a `z` may be followed by another letter. The `/` and the givens are left out
when there are none.

Answers use a digit for a height, `0` for a cell marked empty and `.` for
unmarked, one row per line, or a JSON array of row strings. A cell holds the
answer's height, or its given height if the answer leaves it unmarked.
Finishing makes unmarked cells empty. R1 and R2 violations are reported at
the row or column with `filled` (cells with a mark) and `size`. R3
violations are reported at the clue, a place such as
`{"clue": {"side": "top", "index": 0}}`, with `clue` and `seen` (the marked
buildings seen from the clue). R4 is reported at the cell, with `given` and
`actual`.

## Performance

Measured with `cargo run --release -p pencil-puzzles --example benchmark -- skyscrapers 20`,
seeds 0-19 and default limits, in the run described in
[docs/benchmarks](../benchmarks/README.md). Failures count as infinite
time. Operation counts are in [`skyscrapers.csv`](../benchmarks/skyscrapers.csv).

| Size | Level | Found | Median | 95th percentile | Mean attempts |
| --- | --- | --- | --- | --- | --- |
| 4x4 | any | 20/20 | 0.9 ms | 2.8 ms | 17 |
| 4x4 | easy | 20/20 | 0.9 ms | 1.0 ms | 17 |
| 4x4 | medium | 20/20 | 4.0 ms | 13 ms | 100 |
| 4x4 | hard | 20/20 | 8.6 ms | 25 ms | 186 |
| 4x4 | expert | 20/20 | 6.9 ms | 57 ms | 199 |
| 5x5 | any | 20/20 | 3.2 ms | 13 ms | 21 |
| 5x5 | easy | 20/20 | 2.9 ms | 3.3 ms | 21 |
| 5x5 | medium | 20/20 | 3.2 ms | 8.6 ms | 28 |
| 5x5 | hard | 20/20 | 18 ms | 51 ms | 136 |
| 5x5 | expert | 20/20 | 29 ms | 71 ms | 143 |
| 6x6 | any | 20/20 | 8.5 ms | 95 ms | 21 |
| 6x6 | easy | 20/20 | 7.0 ms | 8.0 ms | 27 |
| 6x6 | medium | 20/20 | 8.1 ms | 10 ms | 25 |
| 6x6 | hard | 20/20 | 33 ms | 122 ms | 85 |
| 6x6 | expert | 20/20 | 24 ms | 66 ms | 38 |
| 7x7 | any | 20/20 | 39 ms | 265 ms | 21 |
| 7x7 | easy | 20/20 | 16 ms | 20 ms | 35 |
| 7x7 | medium | 20/20 | 23 ms | 30 ms | 30 |
| 7x7 | hard | 20/20 | 79 ms | 225 ms | 67 |
| 7x7 | expert | 20/20 | 62 ms | 203 ms | 28 |
| 8x8 | any | 20/20 | 208 ms | 449 ms | 14 |
| 8x8 | easy | 20/20 | 38 ms | 53 ms | 47 |
| 8x8 | medium | 20/20 | 71 ms | 108 ms | 37 |
| 8x8 | hard | 20/20 | 152 ms | 530 ms | 53 |
| 8x8 | expert | 20/20 | 131 ms | 612 ms | 15 |
| 9x9 | any | 20/20 | 303 ms | 1.4 s | 16 |
| 9x9 | easy | 20/20 | 165 ms | 820 ms | 72 |
| 9x9 | medium | 20/20 | 232 ms | 906 ms | 45 |
| 9x9 | hard | 20/20 | 659 ms | 1.5 s | 74 |
| 9x9 | expert | 20/20 | 263 ms | 1.8 s | 15 |

Largest practical size (B1): 9x9 at every level. Rating a corpus puzzle
takes at most 7.3 ms. In WebAssembly
([`web/benchmark.mjs`](https://github.com/emieks/pencil-puzzles/blob/main/web/benchmark.mjs), 6x6), generation took 1.15
times the native time. Memory is O(N^2) for an N×N grid.

## References

Also known as Towers (`towers`) and Building Puzzle (`building-puzzle`).
