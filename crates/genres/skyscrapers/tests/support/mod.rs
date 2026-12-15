#![allow(dead_code)]
// A deliberately independent oracle: plain loops over full grids, sharing
// no code with the solver or the techniques.
use pencil_puzzles_core::SplitMix64;
use pencil_puzzles_skyscrapers::*;

/// The buildings seen along `heights`; 0 is an empty cell.
pub fn seen(heights: &[u8]) -> u8 {
    let mut highest = 0;
    let mut count = 0;
    for &h in heights {
        if h > highest {
            highest = h;
            count += 1;
        }
    }
    count
}

/// Rows then columns of a grid.
fn lines(n: usize, cells: &[u8]) -> Vec<Vec<u8>> {
    (0..n)
        .map(|r| cells[r * n..(r + 1) * n].to_vec())
        .chain((0..n).map(|c| (0..n).map(|r| cells[r * n + c]).collect()))
        .collect()
}

/// Whether a full grid (0 for an empty cell) keeps R1, R2, R3 and R4.
pub fn rules(p: &Puzzle, cells: &[u8]) -> [bool; 4] {
    let n = p.shape().size();
    let ls = lines(n, cells);
    let once = |l: &Vec<u8>| (1..=n as u8).all(|h| l.iter().filter(|&&x| x == h).count() == 1);
    let r1 = ls[..n].iter().all(once);
    let r2 = ls[n..].iter().all(once);
    let c = p.clues();
    let mut r3 = true;
    for k in 0..n {
        let row = &ls[k];
        let col = &ls[n + k];
        let rev = |l: &Vec<u8>| l.iter().rev().copied().collect::<Vec<u8>>();
        for (clue, line) in [
            (c.left[k], row.clone()),
            (c.right[k], rev(row)),
            (c.top[k], col.clone()),
            (c.bottom[k], rev(col)),
        ] {
            if clue != 0 && seen(&line) != clue {
                r3 = false;
            }
        }
    }
    let r4 = (0..cells.len()).all(|i| p.givens()[i] == 0 || p.givens()[i] == cells[i]);
    [r1, r2, r3, r4]
}

/// Every Latin square of side `n`, row by row.
pub fn squares(n: usize) -> Vec<Vec<u8>> {
    fn rows(n: usize) -> Vec<Vec<u8>> {
        let mut out = vec![Vec::new()];
        for _ in 0..n {
            out = out
                .into_iter()
                .flat_map(|p: Vec<u8>| {
                    (1..=n as u8)
                        .filter(|h| !p.contains(h))
                        .map(|h| {
                            let mut q = p.clone();
                            q.push(h);
                            q
                        })
                        .collect::<Vec<_>>()
                })
                .collect();
        }
        out
    }
    let perms = rows(n);
    let mut out = vec![Vec::new()];
    for r in 0..n {
        out = out
            .into_iter()
            .flat_map(|g: Vec<u8>| {
                perms
                    .iter()
                    .filter(|p| (0..n).all(|c| (0..r).all(|rr| g[rr * n + c] != p[c])))
                    .map(|p| {
                        let mut next = g.clone();
                        next.extend(p);
                        next
                    })
                    .collect::<Vec<_>>()
            })
            .collect();
    }
    out
}

pub fn solutions(p: &Puzzle, all: &[Vec<u8>]) -> Vec<Vec<u8>> {
    all.iter()
        .filter(|g| rules(p, g).iter().all(|&b| b))
        .cloned()
        .collect()
}

pub fn answer(shape: Shape, cells: &[u8]) -> Answer {
    let n = shape.size();
    let mut a = Answer::new(shape);
    for (i, &h) in cells.iter().enumerate() {
        a.set(i / n, i % n, h).unwrap();
    }
    a
}

/// The clues of a full grid.
pub fn clues_of(n: usize, g: &[u8]) -> Clues {
    let ls = lines(n, g);
    let rev = |l: &Vec<u8>| l.iter().rev().copied().collect::<Vec<u8>>();
    Clues {
        top: (0..n).map(|c| seen(&ls[n + c])).collect(),
        bottom: (0..n).map(|c| seen(&rev(&ls[n + c]))).collect(),
        left: (0..n).map(|r| seen(&ls[r])).collect(),
        right: (0..n).map(|r| seen(&rev(&ls[r]))).collect(),
    }
}

/// A random puzzle: usually some clues and givens of a square from `all`,
/// sometimes with a random clue or given.
pub fn random_puzzle(rng: &mut SplitMix64, n: usize, all: &[Vec<u8>]) -> Puzzle {
    let g = &all[rng.below(all.len() as u64) as usize];
    let mut clues = clues_of(n, g);
    let keep = rng.below(4) + 1;
    for side in [
        &mut clues.top,
        &mut clues.bottom,
        &mut clues.left,
        &mut clues.right,
    ] {
        for c in side.iter_mut() {
            if rng.below(5) >= keep {
                *c = 0;
            } else if rng.below(12) == 0 {
                *c = rng.below(n as u64) as u8 + 1;
            }
        }
    }
    let givens = (0..n * n)
        .map(|i| match rng.below(10) {
            0 => g[i],
            1 if rng.below(4) == 0 => rng.below(n as u64) as u8 + 1,
            _ => 0,
        })
        .collect();
    Puzzle::new(Shape::new(n).unwrap(), clues, givens).unwrap()
}
