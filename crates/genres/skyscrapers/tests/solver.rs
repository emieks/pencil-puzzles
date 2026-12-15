mod support;
use pencil_puzzles_core::{Genre, SplitMix64};
use pencil_puzzles_skyscrapers::*;

/// T1: the solver agrees with brute force.
#[test]
fn solver_matches_brute_force() {
    let mut rng = SplitMix64::new(311);
    for n in 1..=4 {
        let s = Shape::new(n).unwrap();
        let all = support::squares(n);
        let empty = Puzzle::new(s, Clues::none(n), vec![0; n * n]).unwrap();
        assert_eq!(
            count_solutions(&empty, usize::MAX, &Budget::unlimited()).unwrap(),
            all.len()
        );
        for _ in 0..300 {
            let p = support::random_puzzle(&mut rng, n, &all);
            let truth = support::solutions(&p, &all);
            assert_eq!(
                count_solutions(&p, usize::MAX, &Budget::unlimited()).unwrap(),
                truth.len(),
                "{}",
                p.id()
            );
            match solve(&p, &Budget::unlimited()).unwrap() {
                Solutions::None => assert!(truth.is_empty()),
                Solutions::Unique(a) => {
                    assert_eq!(truth.len(), 1);
                    assert_eq!(a, support::answer(s, &truth[0]));
                }
                Solutions::Multiple(a, b) => {
                    assert!(truth.len() > 1);
                    assert_ne!(a, b);
                    assert!(p.is_solved_by(&a) && p.is_solved_by(&b));
                }
            }
        }
    }
}

/// T1 on a larger shape: puzzles made from the clues of a 5x5 square
/// have that square among their solutions.
#[test]
fn larger_puzzles_keep_their_squares() {
    let mut rng = SplitMix64::new(5);
    let all = support::squares(5);
    for _ in 0..40 {
        let g = &all[rng.below(all.len() as u64) as usize];
        let p = Puzzle::new(Shape::new(5).unwrap(), support::clues_of(5, g), vec![0; 25]).unwrap();
        let truth = support::solutions(&p, &all);
        assert!(truth.contains(g));
        assert_eq!(
            count_solutions(&p, usize::MAX, &Budget::unlimited()).unwrap(),
            truth.len()
        );
    }
}

/// T6: on complete grids the checker reports exactly the rules each grid
/// breaks.
#[test]
fn checker_matches_brute_force_on_complete_grids() {
    let mut rng = SplitMix64::new(7);
    for n in 2..=4 {
        let s = Shape::new(n).unwrap();
        let all = support::squares(n);
        for _ in 0..30 {
            let p = support::random_puzzle(&mut rng, n, &all);
            for k in 0..200 {
                let mut cells: Vec<u8> = if k % 2 == 0 {
                    all[rng.below(all.len() as u64) as usize].clone()
                } else {
                    (0..n * n).map(|_| rng.below(n as u64) as u8 + 1).collect()
                };
                if k % 5 == 0 {
                    cells[rng.below((n * n) as u64) as usize] = 0;
                }
                let a = support::answer(s, &cells).finished();
                let violations = check(&p, &a).unwrap();
                for (rule, &kept) in support::rules(&p, &cells).iter().enumerate() {
                    assert_eq!(
                        violations.iter().any(|v| v.rule == rule as u32 + 1),
                        !kept,
                        "{} {a} R{}",
                        p.id(),
                        rule + 1
                    );
                }
            }
        }
    }
}

/// T6: a partial answer is never reported for a rule that some way of
/// filling its unmarked cells would keep. R3 is judged over completions
/// that keep R1 and R2.
#[test]
fn partial_checks_never_flag_a_rule_some_completion_keeps() {
    let mut rng = SplitMix64::new(92);
    for n in 2..=4 {
        let s = Shape::new(n).unwrap();
        let all = support::squares(n);
        for _ in 0..300 {
            let p = support::random_puzzle(&mut rng, n, &all);
            let g = &all[rng.below(all.len() as u64) as usize];
            // At most 6 unmarked cells; marks mostly from a square.
            let mut marks: Vec<u8> = (0..n * n)
                .map(|i| match rng.below(8) {
                    0 => rng.below(n as u64) as u8 + 1,
                    _ => g[i],
                })
                .collect();
            for _ in 0..6 {
                marks[rng.below((n * n) as u64) as usize] = 0;
            }
            let a = support::answer(s, &marks);
            // An unmarked cell with a given holds it.
            for (i, m) in marks.iter_mut().enumerate() {
                if *m == 0 {
                    *m = p.givens()[i];
                }
            }
            let open: Vec<usize> = (0..n * n).filter(|&i| marks[i] == 0).collect();
            let mut completions = Vec::new();
            for mut code in 0..(n as u32).pow(open.len() as u32) {
                let mut c = marks.clone();
                for &i in &open {
                    c[i] = (code % n as u32) as u8 + 1;
                    code /= n as u32;
                }
                completions.push(c);
            }
            for v in check(&p, &a).unwrap() {
                let rule = v.rule as usize - 1;
                for c in &completions {
                    let r = support::rules(&p, c);
                    let judged = rule != 2 || (r[0] && r[1]);
                    assert!(
                        !judged || !r[rule],
                        "R{} flagged although a completion keeps it: {} {a}",
                        v.rule,
                        p.id()
                    );
                }
            }
        }
    }
}

#[test]
fn violations_carry_their_numbers() {
    let p: Puzzle = "top: 3..\nbottom: ...\nleft: ..1\nright: ...\ngrid:\n1..\n...\n..."
        .parse()
        .unwrap();
    let a: Answer = "213\n2..\n...".parse().unwrap();
    let violations = check(&p, &a).unwrap();
    assert_eq!(
        violations,
        [
            Violation::new(2, Place::Col(0), vec![("filled", 2), ("size", 3)]),
            Violation::new(
                4,
                Place::Cell { row: 0, col: 0 },
                vec![("given", 1), ("actual", 2)]
            ),
        ]
    );
    // Column 1 repeats a height, so its clue is not judged. With 1 above 3,
    // no order of column 1 shows the 3 buildings its clue needs.
    let c: Answer = "...\n3..\n...".parse().unwrap();
    assert_eq!(
        check(&p, &c).unwrap(),
        [Violation::new(
            3,
            Place::Clue {
                side: Side::Top,
                index: 0
            },
            vec![("clue", 3), ("seen", 2)]
        )]
    );
    // A clue of 1 on a line with a lower building next to it.
    let b: Answer = "1..\n...\n2..".parse().unwrap();
    // Column 1 can no longer rise 1, 2, 3 from the top either.
    let left = check(&p, &b).unwrap();
    assert_eq!(
        left,
        [
            Violation::new(
                3,
                Place::Clue {
                    side: Side::Left,
                    index: 2
                },
                vec![("clue", 1), ("seen", 1)]
            ),
            Violation::new(
                3,
                Place::Clue {
                    side: Side::Top,
                    index: 0
                },
                vec![("clue", 3), ("seen", 2)]
            )
        ]
    );
}

#[test]
fn budgets_shape_errors_and_finished_answers() {
    let p: Puzzle = "top: 2.\nbottom: ..\nleft: ..\nright: ..".parse().unwrap();
    assert_eq!(solve(&p, &Budget::new(0)), Err(BudgetExceeded));
    let Solutions::Unique(solution) = solve(&p, &Budget::unlimited()).unwrap() else {
        panic!("not unique");
    };
    assert_eq!(solution.to_string(), "12\n21");
    assert!(p.is_solved_by(&solution));
    assert!(check(&p, &Answer::new("4x4".parse().unwrap())).is_err());
    // Finished, blanks are empty cells.
    let finished = Answer::new(p.shape()).finished();
    let rules: Vec<u32> = check(&p, &finished)
        .unwrap()
        .iter()
        .map(|v| v.rule)
        .collect();
    assert_eq!(rules, [1, 1, 2, 3, 2]);
    let none: Puzzle = "top: 22\nbottom: ..\nleft: ..\nright: ..".parse().unwrap();
    assert_eq!(solve(&none, &Budget::unlimited()).unwrap(), Solutions::None);
}

#[test]
fn view_shows_clues_givens_and_marks() {
    let p: Puzzle = "top: 2.\nbottom: .1\nleft: ..\nright: 2.\ngrid:\n1.\n.."
        .parse()
        .unwrap();
    let mut a = Answer::new(p.shape());
    a.set(1, 1, 1).unwrap();
    let view = Skyscrapers::view(&p, Some(&a));
    let values: Vec<_> = view.cells.iter().map(|c| c.value.as_str()).collect();
    assert_eq!(values, ["1", ".", ".", "1"]);
    let editable: Vec<_> = view.cells.iter().map(|c| c.editable).collect();
    assert_eq!(editable, [false, true, true, true]);
    assert_eq!(view.top, ["2", ""]);
    assert_eq!(view.bottom, ["", "1"]);
    assert_eq!(view.right, ["2", ""]);
    assert!(view.top_left_clues);
    let marks: Vec<_> = view.marks.iter().map(|m| m.value.as_str()).collect();
    assert_eq!(marks, [".", "1", "2"]);
    let values: Vec<String> = [".", "2", "0", "1"].map(String::from).to_vec();
    assert_eq!(
        Skyscrapers::answer_from_values(&p, &values)
            .unwrap()
            .to_string(),
        "12\n01"
    );
    assert!(Skyscrapers::answer_from_values(&p, &values[..3]).is_err());
    let bad: Vec<String> = ["2", "2", "0", "1"].map(String::from).to_vec();
    assert!(Skyscrapers::answer_from_values(&p, &bad).is_err());
    let editor = Skyscrapers::editor("3x3".parse().unwrap(), None);
    assert_eq!(editor.fields.len(), 12 + 9);
    assert!(
        editor
            .fields
            .iter()
            .all(|f| f.value.is_empty() && f.max == 3)
    );
    assert_eq!(
        editor.fields[11].place,
        Place::Clue {
            side: Side::Right,
            index: 2
        }
    );
    let loaded = Skyscrapers::editor("6x6".parse().unwrap(), Some(&p));
    let fields: Vec<String> = loaded.fields.iter().map(|f| f.value.clone()).collect();
    assert_eq!(fields, ["2", "", "", "1", "", "", "2", "", "1", "", "", ""]);
    let made = Skyscrapers::puzzle_from_editor("2x2".parse().unwrap(), &fields).unwrap();
    assert_eq!(made, p);
    let mut wrong = fields.clone();
    wrong[1] = "3".into();
    assert!(Skyscrapers::puzzle_from_editor("2x2".parse().unwrap(), &wrong).is_err());
    assert!(Skyscrapers::puzzle_from_editor("2x2".parse().unwrap(), &fields[..3]).is_err());
    assert_eq!(p.render(Some(&a)), "   2\n   1 .  2\n   . 1\n     1");
}
