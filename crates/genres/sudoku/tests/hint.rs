use pencil_puzzles_sudoku::*;

#[test]
fn a_wrong_mark_names_its_row_and_column_from_one() {
    let p = Puzzle::from_id("sudoku:4x4:....2.3..3.4....").unwrap();
    let mut a = Answer::new(p.shape());
    a.set(2, 2, 1).unwrap();
    let err = hint(&p, &a, &Budget::unlimited()).unwrap_err();
    assert_eq!(err.to_string(), "the mark in row 3, column 3 is wrong");
}
