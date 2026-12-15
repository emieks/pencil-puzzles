//! The orders of one line that fit its candidates and clues.
//!
//! The tallest building hides everything behind it, so a line splits at it:
//! the cells before it decide the count seen from the start, and the cells
//! after it the count seen from the end. Each side is a table over the sets
//! of lower heights it uses, with the number of ways to fill those cells in
//! order by how many buildings are seen so far. Both the exact solver and
//! the techniques use it.
use crate::MAX_SIZE;

/// The most sets of lower heights one side of a line can hold.
const SETS: usize = 1 << (MAX_SIZE - 1);
/// Table entries: sets times seen counts.
const ENTRIES: usize = SETS * MAX_SIZE;

/// The orders of a line that fit.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Orders {
    /// For each cell, the heights some fitting order puts there.
    pub support: [u16; MAX_SIZE],
    /// How many orders fit.
    pub count: u32,
}

/// The work one call does, for budgets.
pub(crate) fn cost(n: usize) -> u64 {
    1 << n.saturating_sub(1)
}

/// The orders of a line whose cells have `masks` (bit `h - 1` for height
/// `h`), listed from the start side, with the clue `start` at the start and
/// `end` at the end (0 for none). Each order holds every height once.
pub(crate) fn orders(masks: &[u16], start: u8, end: u8) -> Orders {
    let n = masks.len();
    debug_assert!((1..=MAX_SIZE).contains(&n));
    let tallest = 1u16 << (n - 1);
    let sets = 1usize << (n - 1);
    let lower = sets - 1;
    // With a clue c, a side needs c - 1 buildings seen before the tallest;
    // without one, every count is the same.
    let dim = |clue: u8| usize::from(clue).max(1);
    let (ds, de) = (dim(start), dim(end));
    let (ts, te) = (ds - 1, de - 1);
    let mut before = [0u32; ENTRIES];
    let mut after = [0u32; ENTRIES];
    fill(&mut before, sets, ds, start != 0, |k| masks[k]);
    fill(&mut after, sets, de, end != 0, |k| masks[n - 1 - k]);
    let mut support = [0u16; MAX_SIZE];
    let mut count = 0u32;
    for s in 0..sets {
        let k = s.count_ones() as usize;
        let ways = before[s * ds + ts] * after[(lower ^ s) * de + te];
        if masks[k] & tallest != 0 && ways > 0 {
            count += ways;
            support[k] |= tallest;
        }
    }
    if count == 0 {
        return Orders { support, count };
    }
    // Which cells before the tallest can hold which heights: a step from a
    // reachable state to one that can still finish.
    let fin_after = |s: usize| after[(lower ^ s) * de + te];
    let fin_before = |t: usize| before[(lower ^ t) * ds + ts];
    mark(
        &before,
        &mut support,
        sets,
        ds,
        start != 0,
        &|k| masks[k],
        &|s, k| masks[k] & tallest != 0 && fin_after(s) > 0,
        |k| k,
    );
    mark(
        &after,
        &mut support,
        sets,
        de,
        end != 0,
        &|k| masks[n - 1 - k],
        &|t, k| masks[n - 1 - k] & tallest != 0 && fin_before(t) > 0,
        |k| n - 1 - k,
    );
    Orders { support, count }
}

/// Fill `table[s * dim + c]` with the ways to put the heights of `s` in the
/// first `|s|` cells from one side, seeing `c` of them. A count that
/// reaches `dim` cannot fit the clue and is dropped; without a clue
/// (`counted` false) every count stays 0.
fn fill(table: &mut [u32], sets: usize, dim: usize, counted: bool, mask: impl Fn(usize) -> u16) {
    let lower = (sets - 1) as u16;
    table[0] = 1;
    for s in 0..sets {
        let k = s.count_ones() as usize;
        if s == sets - 1 {
            break;
        }
        let free = mask(k) & lower & !(s as u16);
        for c in 0..dim {
            let ways = table[s * dim + c];
            if ways == 0 {
                continue;
            }
            let mut m = free;
            while m != 0 {
                let v = m.trailing_zeros() as usize;
                m &= m - 1;
                let seen = counted && s >> v == 0;
                let c2 = c + usize::from(seen);
                if c2 < dim {
                    table[(s | 1 << v) * dim + c2] += ways;
                }
            }
        }
    }
}

/// Add to `support` the heights the cells of one side can hold in some
/// fitting order: going back from the sets where the tallest can follow
/// (`ends`), mark the steps from reachable states to states that finish.
/// `cell` turns a position on this side into the line's cell index.
#[allow(clippy::too_many_arguments)]
fn mark(
    table: &[u32],
    support: &mut [u16; MAX_SIZE],
    sets: usize,
    dim: usize,
    counted: bool,
    mask: &dyn Fn(usize) -> u16,
    ends: &dyn Fn(usize, usize) -> bool,
    cell: impl Fn(usize) -> usize,
) {
    let lower = (sets - 1) as u16;
    let target = dim - 1;
    // finishes[s * dim + c]: from this state some order fits.
    let mut finishes = [false; ENTRIES];
    for s in (0..sets).rev() {
        let k = s.count_ones() as usize;
        for c in 0..dim {
            if table[s * dim + c] == 0 {
                continue;
            }
            let mut ok = c == target && ends(s, k);
            if s != sets - 1 {
                let mut m = mask(k) & lower & !(s as u16);
                while m != 0 {
                    let v = m.trailing_zeros() as usize;
                    m &= m - 1;
                    let c2 = c + usize::from(counted && s >> v == 0);
                    if c2 < dim && finishes[(s | 1 << v) * dim + c2] {
                        ok = true;
                        support[cell(k)] |= 1 << v;
                    }
                }
            }
            finishes[s * dim + c] = ok;
        }
    }
}

/// How many buildings are seen from the start of a line of heights, where
/// 0 is an empty cell.
pub(crate) fn seen(heights: impl Iterator<Item = u8>) -> u8 {
    let mut highest = 0;
    let mut count = 0;
    for h in heights {
        if h > highest {
            highest = h;
            count += 1;
        }
    }
    count
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Every order of 1..=n, by plain recursion.
    fn permutations(n: usize) -> Vec<Vec<u8>> {
        if n == 0 {
            return vec![Vec::new()];
        }
        let mut out = Vec::new();
        for p in permutations(n - 1) {
            for at in 0..=p.len() {
                let mut q = p.clone();
                q.insert(at, n as u8);
                out.push(q);
            }
        }
        out
    }

    fn brute(masks: &[u16], start: u8, end: u8) -> Orders {
        let mut support = [0u16; MAX_SIZE];
        let mut count = 0;
        for p in permutations(masks.len()) {
            let fits = p.iter().zip(masks).all(|(&h, &m)| m & 1 << (h - 1) != 0)
                && (start == 0 || seen(p.iter().copied()) == start)
                && (end == 0 || seen(p.iter().rev().copied()) == end);
            if fits {
                count += 1;
                for (k, &h) in p.iter().enumerate() {
                    support[k] |= 1 << (h - 1);
                }
            }
        }
        Orders { support, count }
    }

    #[test]
    fn matches_brute_force_on_random_lines() {
        let mut rng = pencil_puzzles_core::SplitMix64::new(5);
        for n in 1..=7usize {
            for _ in 0..300 {
                let all = (1u16 << n) - 1;
                let masks: Vec<u16> = (0..n)
                    .map(|_| match rng.below(3) {
                        0 => all,
                        _ => (rng.below(1 << n) as u16 & all) | 1 << rng.below(n as u64),
                    })
                    .collect();
                let start = rng.below(n as u64 + 1) as u8;
                let end = rng.below(n as u64 + 1) as u8;
                assert_eq!(
                    orders(&masks, start, end),
                    brute(&masks, start, end),
                    "{masks:?} {start} {end}"
                );
            }
        }
    }

    #[test]
    fn counts_full_lines() {
        // 4 orders of 1..4 are seen as 2 from the start and 3 from the end...
        assert_eq!(orders(&[15; 4], 0, 0).count, 24);
        assert_eq!(orders(&[511; 9], 0, 0).count, 362_880);
        assert_eq!(orders(&[511; 9], 9, 0).count, 1);
        assert_eq!(orders(&[511; 9], 1, 1).count, 0);
        assert_eq!(seen([2, 0, 1, 3].into_iter()), 2);
    }
}
