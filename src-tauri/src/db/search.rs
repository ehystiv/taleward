use crate::domain::entity::{EntityType, SearchHit};
use crate::error::AppError;
use rusqlite::Connection;

const LIMIT: i64 = 50;
/// Private-use characters wrapping the matches in a snippet; they cannot appear in user text.
const OPEN: &str = "\u{E000}";
const CLOSE: &str = "\u{E001}";

/// Turns user input into an FTS5 query: every word becomes a quoted prefix term.
fn fts_query(query: &str) -> String {
    query
        .split_whitespace()
        .map(|w| format!("\"{}\"*", w.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Full-text search over names and body text, best matches first (names weigh more than bodies).
pub fn search(conn: &Connection, query: &str) -> Result<Vec<SearchHit>, AppError> {
    let fts = fts_query(query);
    if fts.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn.prepare(
        "SELECT e.id, e.type, e.name, e.image_asset_id,
                coalesce(snippet(entities_fts, 1, ?2, ?3, '…', 12), '')
         FROM entities_fts JOIN entities e ON e.rowid = entities_fts.rowid
         WHERE entities_fts MATCH ?1 AND e.deleted_at IS NULL
         ORDER BY bm25(entities_fts, 10.0, 1.0)
         LIMIT ?4",
    )?;
    let rows = stmt.query_map(rusqlite::params![fts, OPEN, CLOSE, LIMIT], |r| {
        Ok((
            r.get::<_, String>(1)?,
            r.get(0)?,
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
        ))
    })?;
    rows.map(|row| {
        let (type_name, id, name, image_asset_id, snippet) = row?;
        let entity_type = EntityType::parse(&type_name)
            .ok_or_else(|| AppError::Database(format!("unknown entity type {type_name}")))?;
        Ok(SearchHit {
            id,
            entity_type,
            name,
            image_asset_id,
            snippet,
        })
    })
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use rstest::{fixture, rstest};
    use std::time::Instant;

    #[fixture]
    fn conn() -> Connection {
        open_in_memory().unwrap()
    }

    fn add(conn: &Connection, id: &str, name: &str, body: &str) {
        conn.execute(
            "INSERT INTO entities (id, type, name, body_text, created_at, updated_at)
             VALUES (?1, 'note', ?2, ?3, 'n', 'n')",
            [id, name, body],
        )
        .unwrap();
    }

    fn ids(hits: &[SearchHit]) -> Vec<&str> {
        hits.iter().map(|h| h.id.as_str()).collect()
    }

    #[rstest]
    #[case::blank("")]
    #[case::spaces("   ")]
    fn blank_query_finds_nothing(conn: Connection, #[case] query: &str) {
        add(&conn, "a", "Aria", "text");

        assert!(search(&conn, query).unwrap().is_empty());
    }

    #[rstest]
    #[case::prefix("drag", true)]
    #[case::case_insensitive("DRAGON", true)]
    #[case::all_terms_required("dragon owl", false)]
    #[case::quote("\"dragon", true)]
    #[case::fts_operators_are_literal("dragon OR (", false)]
    #[case::punctuation_only("!!!", false)]
    fn matches_words_by_prefix(conn: Connection, #[case] query: &str, #[case] found: bool) {
        add(&conn, "a", "Aria", "A sleepy dragon");

        assert_eq!(!search(&conn, query).unwrap().is_empty(), found);
    }

    #[rstest]
    fn name_matches_rank_before_body_only_matches(conn: Connection) {
        add(&conn, "body", "Tavern", "the dragon sleeps here");
        add(&conn, "name", "Dragon", "unrelated");

        let hits = search(&conn, "dragon").unwrap();

        assert_eq!(ids(&hits), ["name", "body"]);
    }

    #[rstest]
    fn snippet_wraps_matches_in_markers(conn: Connection) {
        add(&conn, "a", "Aria", "A sleepy dragon");

        let hits = search(&conn, "dragon").unwrap();

        assert_eq!(hits[0].snippet, "A sleepy \u{E000}dragon\u{E001}");
    }

    #[rstest]
    fn trashed_entities_are_excluded_and_updates_are_indexed(conn: Connection) {
        add(&conn, "a", "Aria", "dragon");
        add(&conn, "b", "Borin", "dragon");
        conn.execute("UPDATE entities SET deleted_at = 'x' WHERE id = 'a'", [])
            .unwrap();
        conn.execute("UPDATE entities SET body_text = 'owl' WHERE id = 'b'", [])
            .unwrap();

        assert!(search(&conn, "dragon").unwrap().is_empty());
        assert_eq!(ids(&search(&conn, "owl").unwrap()), ["b"]);
    }

    #[rstest]
    fn results_are_limited(conn: Connection) {
        for i in 0..LIMIT + 5 {
            add(&conn, &i.to_string(), "Dragon", "");
        }

        assert_eq!(search(&conn, "dragon").unwrap().len() as i64, LIMIT);
    }

    #[rstest]
    fn searching_two_thousand_entities_takes_under_100_ms(conn: Connection) {
        let words = [
            "dragon", "tavern", "river", "oath", "ember", "lantern", "crypt", "bell",
        ];
        let tx = conn.unchecked_transaction().unwrap();
        for i in 0..2000 {
            let body: Vec<_> = (0..60)
                .map(|j| words[(i * 7 + j * 3) % words.len()])
                .collect();
            add(&tx, &i.to_string(), &format!("Entity {i}"), &body.join(" "));
        }
        tx.commit().unwrap();

        let start = Instant::now();
        let hits = search(&conn, "drag tav").unwrap();

        assert!(!hits.is_empty());
        assert!(start.elapsed().as_millis() < 100);
    }
}
