# pencil-puzzles-skyscrapers

Skyscrapers for [pencil-puzzles](../../../README.md): solving, checking, rating, hints
and generation. The rules, formats and techniques are in
[docs/genres/skyscrapers.md](../../../docs/genres/skyscrapers.md).

The `serde` feature adds JSON. The `pencil-puzzles` crate re-exports this one
as `pencil_puzzles::skyscrapers` and registers it for the command-line tool and web app.
