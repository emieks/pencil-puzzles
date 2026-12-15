use pencil_puzzles_core::{Position, SplitMix64};
use pencil_puzzles_skyscrapers::*;

const SAMPLE: &str = "genre: skyscrapers\ntop: 2..\nbottom: .2.\nleft: 3..\nright: ...";

#[test]
fn all_formats_round_trip_with_metadata() {
    for text in [
        SAMPLE.to_string(),
        "genre: skyscrapers\nsource: project\nlicense: MIT\ntop: 3..\nbottom: ...\nleft: ...\nright: ...\ngrid:\n..2\n...\n...\nsolution:\n132\n213\n321".into(),
        "genre: skyscrapers\ntop: 1\nbottom: 1\nleft: 1\nright: 1".into(),
        "genre: skyscrapers\ntop: .........\nbottom: .........\nleft: .........\nright: 9........".into(),
    ] {
        let r = parse_records(&text).unwrap().remove(0);
        assert_eq!(write_record(&r), text);
        assert_eq!(Puzzle::from_id(&r.puzzle.id()).unwrap(), r.puzzle);
        #[cfg(feature = "serde")]
        assert_eq!(
            serde_json::from_str::<Puzzle>(&serde_json::to_string(&r.puzzle).unwrap()).unwrap(),
            r.puzzle
        );
    }
    let p: Puzzle = SAMPLE.parse().unwrap();
    assert_eq!(p.id(), "skyscrapers:3x3:2c2a3e");
    assert_eq!(p.clues().bottom, [0, 2, 0]);
    let with_givens: Puzzle = "top: 3..\nbottom: ...\nleft: ...\nright: ...\ngrid:\n..2\n...\n..."
        .parse()
        .unwrap();
    assert_eq!(with_givens.id(), "skyscrapers:3x3:3k/b2f");
    let a: Answer = "12\n.0".parse().unwrap();
    assert_eq!(a.to_string().parse::<Answer>().unwrap(), a);
    #[cfg(feature = "serde")]
    {
        assert_eq!(
            serde_json::to_string(&p).unwrap(),
            r#"{"top":"2..","bottom":".2.","left":"3..","right":"..."}"#
        );
        assert_eq!(
            serde_json::to_string(&with_givens).unwrap(),
            r#"{"top":"3..","bottom":"...","left":"...","right":"...","grid":["..2","...","..."]}"#
        );
        assert_eq!(
            serde_json::from_str::<Answer>(&serde_json::to_string(&a).unwrap()).unwrap(),
            a
        );
    }
}

#[test]
fn malformed_inputs_have_positions_and_respect_limits() {
    for (text, line) in [
        ("top: 2..\nbottom: .2\nleft: 3..\nright: ...", 2),
        ("top: 2..\nbottom: .2.\nleft: 3..\nright: ..4", 4),
        ("top: 2..\nbottom: .2.\nleft: 3..", 1),
        ("top: 2.0\nbottom: .2.\nleft: 3..\nright: ...", 1),
        ("top: ..........\nbottom: .\nleft: .\nright: .", 1),
        (
            "top: 2..\nbottom: .2.\nleft: 3..\nright: ...\ngrid:\n...\n.4.\n...",
            7,
        ),
        (
            "top: 2..\nbottom: .2.\nleft: 3..\nright: ...\ngrid:\n...\n...",
            6,
        ),
        (
            "top: 2..\nbottom: .2.\nleft: 3..\nright: ...\ngrid:\n...\n.0.\n...",
            7,
        ),
        (
            "top: 2..\nbottom: .2.\nleft: 3..\nright: ...\nsolution:\n123\n231\n31.",
            5,
        ),
        (
            "top: 2..\nbottom: .2.\nleft: 3..\nright: ...\nparams: 3x4",
            5,
        ),
        ("top: 2..\nbottom: .2.\nleft: 3..\nright: ...\nrows: 1", 5),
    ] {
        assert_eq!(
            text.parse::<Puzzle>().unwrap_err().position(),
            Position::Line(line),
            "{text:?}"
        );
    }
    for (id, at) in [
        ("skyscrapers:3x3:2c2a3", 22),
        ("skyscrapers:3x3:2c2a3f", 22),
        ("skyscrapers:3x3:2c2a3ef", 23),
        ("skyscrapers:3x3:4l", 17),
        ("skyscrapers:3x3:2ab", 19),
        ("skyscrapers:3x3:l/i", 18),
        ("skyscrapers:3x3:l/4h", 19),
        ("skyscrapers:3x3:l/a1", 21),
        ("skyscrapers:3x4:l", 15),
        ("skyscrapers:10x10:l", 14),
        ("sudoku:3x3:l", 1),
    ] {
        assert_eq!(
            Puzzle::from_id(id).unwrap_err().position(),
            Position::Char(at),
            "{id}"
        );
    }
    assert!(Puzzle::from_id(&"x".repeat(4097)).is_err());
    let shape: Shape = "3x3".parse().unwrap();
    assert!(Puzzle::new(shape, Clues::none(2), vec![0; 9]).is_err());
    assert!(Puzzle::new(shape, Clues::none(3), vec![0; 8]).is_err());
    assert!(Puzzle::new(shape, Clues::none(3), vec![4; 9]).is_err());
    let mut big = Clues::none(3);
    big.top[0] = 4;
    assert!(Puzzle::new(shape, big, vec![0; 9]).is_err());
    assert!("1x".parse::<Answer>().is_err());
    assert!("12\n1".parse::<Answer>().is_err());
    assert!("13\n21".parse::<Answer>().is_err());
    #[cfg(feature = "serde")]
    for json in [
        r#"{"top":"2..","bottom":".2.","left":"3..","right":"...","extra":1}"#.to_string(),
        r#"{"top":"2..","bottom":".2.","left":"3.."}"#.to_string(),
        r#"{"top":"2..","bottom":".2","left":"3..","right":"..."}"#.to_string(),
        r#"{"top":"..........","bottom":".","left":".","right":"."}"#.to_string(),
        r#"{"top":"2..","bottom":".2.","left":"3..","right":"...","grid":["..."]}"#.to_string(),
        serde_json::json!({"top": "2..", "bottom": "...", "left": "...", "right": "...", "grid": vec!["..."; 20]}).to_string(),
    ] {
        assert!(serde_json::from_str::<Puzzle>(&json).is_err(), "{json}");
    }
}

#[test]
fn ten_thousand_mutations_do_not_panic() {
    let inputs = [
        "genre: skyscrapers\ntop: 3..\nbottom: ...\nleft: ...\nright: ...\ngrid:\n..2\n...\n...\nsolution:\n132\n213\n321",
        "skyscrapers:5x5:2c2a3e1b4c3/b2f",
        r#"{"top":"3..","bottom":"...","left":"...","right":"...","grid":["..2","...","..."]}"#,
    ];
    let mut rng = SplitMix64::new(67);
    for i in 0..10000 {
        let mut b = inputs[i % 3].as_bytes().to_vec();
        for _ in 0..=rng.below(4) {
            let at = rng.below((b.len() + 1) as u64) as usize;
            if at < b.len() {
                b[at] = rng.below(256) as u8;
            } else {
                b.push(rng.below(256) as u8);
            }
        }
        let s = String::from_utf8_lossy(&b);
        if let Ok(p) = s.parse::<Puzzle>() {
            let _ = rate(&p, &Budget::new(10_000));
        }
        let _ = s.parse::<Answer>();
        if let Ok(p) = Puzzle::from_id(&s) {
            let _ = solve(&p, &Budget::new(10_000));
        }
        #[cfg(feature = "serde")]
        {
            let _ = serde_json::from_str::<Puzzle>(&s);
            let _ = serde_json::from_str::<Answer>(&s);
        }
    }
}
