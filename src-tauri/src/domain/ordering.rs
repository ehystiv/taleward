use crate::error::AppError;

const STEP: f64 = 1000.0;
const MIN_GAP: f64 = 1e-6;

/// Where a new or moved item goes among its siblings.
#[derive(Debug, PartialEq)]
pub struct Placement {
    pub sort: f64,
    /// Siblings that get a new `sort` because the gap ran out (the whole list, renumbered).
    pub renumbered: Vec<(String, f64)>,
}

/// Computes the `sort` of an item inserted after `after`, or before `before`, or at the end.
/// `siblings` are `(id, sort)` ordered by sort and exclude the item itself; `after` wins over `before`.
pub fn place(
    siblings: &[(String, f64)],
    after: Option<&str>,
    before: Option<&str>,
) -> Result<Placement, AppError> {
    let position = |id: &str| {
        siblings
            .iter()
            .position(|(s, _)| s == id)
            .ok_or_else(|| AppError::InvalidInput(format!("{id} is not a sibling")))
    };
    let index = match (after, before) {
        (Some(id), _) => position(id)? + 1,
        (None, Some(id)) => position(id)?,
        (None, None) => siblings.len(),
    };
    let low = index.checked_sub(1).map(|i| siblings[i].1);
    let high = siblings.get(index).map(|s| s.1);
    let sort = match (low, high) {
        (Some(l), Some(h)) if h - l < MIN_GAP => return Ok(renumber(siblings, index)),
        (Some(l), Some(h)) => (l + h) / 2.0,
        (Some(l), None) => l + STEP,
        (None, Some(h)) => h - STEP,
        (None, None) => STEP,
    };
    Ok(Placement {
        sort,
        renumbered: Vec::new(),
    })
}

/// Spaces every item `STEP` apart, leaving a slot at `index` for the new one.
fn renumber(siblings: &[(String, f64)], index: usize) -> Placement {
    let slot = |i: usize| STEP * (i as f64 + 1.0);
    let renumbered = siblings
        .iter()
        .enumerate()
        .map(|(i, (id, _))| (id.clone(), slot(if i >= index { i + 1 } else { i })))
        .collect();
    Placement {
        sort: slot(index),
        renumbered,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::{fixture, rstest};

    #[fixture]
    fn siblings() -> Vec<(String, f64)> {
        vec![
            ("a".into(), 1000.0),
            ("b".into(), 2000.0),
            ("c".into(), 3000.0),
        ]
    }

    #[rstest]
    #[case::between(Some("a"), None, 1500.0)]
    #[case::between_before(None, Some("b"), 1500.0)]
    #[case::to_start(None, Some("a"), 0.0)]
    #[case::to_end(Some("c"), None, 4000.0)]
    #[case::append(None, None, 4000.0)]
    #[case::after_wins(Some("a"), Some("c"), 1500.0)]
    fn computes_the_sort(
        siblings: Vec<(String, f64)>,
        #[case] after: Option<&str>,
        #[case] before: Option<&str>,
        #[case] expected: f64,
    ) {
        let placement = place(&siblings, after, before).unwrap();

        assert_eq!(placement.sort, expected);
        assert!(placement.renumbered.is_empty());
    }

    #[test]
    fn first_item_gets_the_step() {
        assert_eq!(place(&[], None, None).unwrap().sort, STEP);
    }

    #[test]
    fn renumbers_everything_when_the_gap_is_tiny() {
        let siblings = vec![("a".into(), 1.0), ("b".into(), 1.0 + 1e-9)];

        let placement = place(&siblings, Some("a"), None).unwrap();

        assert_eq!(placement.sort, 2000.0);
        assert_eq!(
            placement.renumbered,
            vec![("a".to_string(), 1000.0), ("b".to_string(), 3000.0)]
        );
    }

    #[test]
    fn rejects_an_unknown_neighbour() {
        let result = place(&[], Some("ghost"), None);

        assert!(matches!(result, Err(AppError::InvalidInput(_))));
    }
}
