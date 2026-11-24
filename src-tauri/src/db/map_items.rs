use super::maps::{json_column, opt_json_column, text_column};
use crate::domain::map::{to_text, Area, Pin, Token};
use crate::error::AppError;
use rusqlite::{params, Connection, OptionalExtension, Row};

const TOKEN: &str = "SELECT id, map_id, entity_id, label, x, y, size, alignment, hidden,
    hp, hp_max, initiative, in_initiative, conditions FROM map_tokens";
const PIN: &str = "SELECT id, map_id, kind, x, y, color, label, body, target_entity_id,
    target_map_id, icon, scale, hidden FROM map_pins";
const AREA: &str = "SELECT id, map_id, geometry, body FROM map_areas";

fn token_row(r: &Row) -> rusqlite::Result<Token> {
    Ok(Token {
        id: r.get(0)?,
        map_id: r.get(1)?,
        entity_id: r.get(2)?,
        label: r.get(3)?,
        x: r.get(4)?,
        y: r.get(5)?,
        size: r.get(6)?,
        alignment: text_column(r, 7)?,
        hidden: r.get(8)?,
        hp: r.get(9)?,
        hp_max: r.get(10)?,
        initiative: r.get(11)?,
        in_initiative: r.get(12)?,
        conditions: json_column(r, 13)?,
    })
}

fn pin_row(r: &Row) -> rusqlite::Result<Pin> {
    Ok(Pin {
        id: r.get(0)?,
        map_id: r.get(1)?,
        kind: text_column(r, 2)?,
        x: r.get(3)?,
        y: r.get(4)?,
        color: text_column(r, 5)?,
        label: r.get(6)?,
        body: opt_json_column(r, 7)?,
        target_entity_id: r.get(8)?,
        target_map_id: r.get(9)?,
        icon: r.get(10)?,
        scale: r.get(11)?,
        hidden: r.get(12)?,
    })
}

fn area_row(r: &Row) -> rusqlite::Result<Area> {
    Ok(Area {
        id: r.get(0)?,
        map_id: r.get(1)?,
        rect: json_column(r, 2)?,
        body: r.get(3)?,
    })
}

/// A token by id.
pub fn token(conn: &Connection, id: &str) -> Result<Option<Token>, AppError> {
    Ok(conn
        .query_row(&format!("{TOKEN} WHERE id = ?1"), [id], token_row)
        .optional()?)
}

/// The tokens of a map, oldest first.
pub fn tokens_of(conn: &Connection, map_id: &str) -> Result<Vec<Token>, AppError> {
    let mut stmt = conn.prepare(&format!("{TOKEN} WHERE map_id = ?1 ORDER BY id"))?;
    let rows = stmt.query_map([map_id], token_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Inserts a token, or overwrites it when the id exists.
pub fn upsert_token(conn: &Connection, t: &Token) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO map_tokens (id, map_id, entity_id, label, x, y, size, alignment, hidden,
                                 hp, hp_max, initiative, in_initiative, conditions)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
         ON CONFLICT(id) DO UPDATE SET map_id = excluded.map_id, entity_id = excluded.entity_id,
           label = excluded.label, x = excluded.x, y = excluded.y, size = excluded.size,
           alignment = excluded.alignment, hidden = excluded.hidden, hp = excluded.hp,
           hp_max = excluded.hp_max, initiative = excluded.initiative,
           in_initiative = excluded.in_initiative, conditions = excluded.conditions",
        params![
            t.id,
            t.map_id,
            t.entity_id,
            t.label,
            t.x,
            t.y,
            t.size,
            to_text(&t.alignment)?,
            t.hidden,
            t.hp,
            t.hp_max,
            t.initiative,
            t.in_initiative,
            serde_json::to_string(&t.conditions)?
        ],
    )?;
    Ok(())
}

/// Deletes a token.
pub fn delete_token(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM map_tokens WHERE id = ?1", [id])?;
    Ok(())
}

/// Labels of the other tokens of a map.
pub fn token_labels(
    conn: &Connection,
    map_id: &str,
    exclude_id: &str,
) -> Result<Vec<String>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT label FROM map_tokens WHERE map_id = ?1 AND id != ?2 AND label IS NOT NULL",
    )?;
    let rows = stmt.query_map(params![map_id, exclude_id], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// A pin or link by id.
pub fn pin(conn: &Connection, id: &str) -> Result<Option<Pin>, AppError> {
    Ok(conn
        .query_row(&format!("{PIN} WHERE id = ?1"), [id], pin_row)
        .optional()?)
}

/// The pins and links of a map, oldest first.
pub fn pins_of(conn: &Connection, map_id: &str) -> Result<Vec<Pin>, AppError> {
    let mut stmt = conn.prepare(&format!("{PIN} WHERE map_id = ?1 ORDER BY id"))?;
    let rows = stmt.query_map([map_id], pin_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The pins and links of every map, oldest first.
pub fn all_pins(conn: &Connection) -> Result<Vec<Pin>, AppError> {
    let mut stmt = conn.prepare(&format!("{PIN} ORDER BY id"))?;
    let rows = stmt.query_map([], pin_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Inserts a pin, or overwrites it when the id exists.
pub fn upsert_pin(conn: &Connection, p: &Pin) -> Result<(), AppError> {
    let body = p.body.as_ref().map(serde_json::to_string).transpose()?;
    conn.execute(
        "INSERT INTO map_pins (id, map_id, kind, x, y, color, label, body, target_entity_id,
                               target_map_id, icon, scale, hidden)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(id) DO UPDATE SET map_id = excluded.map_id, kind = excluded.kind,
           x = excluded.x, y = excluded.y, color = excluded.color, label = excluded.label,
           body = excluded.body, target_entity_id = excluded.target_entity_id,
           target_map_id = excluded.target_map_id, icon = excluded.icon,
           scale = excluded.scale, hidden = excluded.hidden",
        params![
            p.id,
            p.map_id,
            to_text(&p.kind)?,
            p.x,
            p.y,
            to_text(&p.color)?,
            p.label,
            body,
            p.target_entity_id,
            p.target_map_id,
            p.icon,
            p.scale,
            p.hidden
        ],
    )?;
    Ok(())
}

/// Deletes a pin.
pub fn delete_pin(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM map_pins WHERE id = ?1", [id])?;
    Ok(())
}

/// A text area by id.
pub fn area(conn: &Connection, id: &str) -> Result<Option<Area>, AppError> {
    Ok(conn
        .query_row(&format!("{AREA} WHERE id = ?1"), [id], area_row)
        .optional()?)
}

/// The text areas of a map, oldest first.
pub fn areas_of(conn: &Connection, map_id: &str) -> Result<Vec<Area>, AppError> {
    let mut stmt = conn.prepare(&format!("{AREA} WHERE map_id = ?1 ORDER BY id"))?;
    let rows = stmt.query_map([map_id], area_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The text areas of every map, oldest first.
pub fn all_areas(conn: &Connection) -> Result<Vec<Area>, AppError> {
    let mut stmt = conn.prepare(&format!("{AREA} ORDER BY id"))?;
    let rows = stmt.query_map([], area_row)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Inserts a text area, or overwrites it when the id exists.
pub fn upsert_area(conn: &Connection, a: &Area) -> Result<(), AppError> {
    conn.execute(
        "INSERT INTO map_areas (id, map_id, geometry, body) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET map_id = excluded.map_id, geometry = excluded.geometry,
           body = excluded.body",
        params![a.id, a.map_id, serde_json::to_string(&a.rect)?, a.body],
    )?;
    Ok(())
}

/// Deletes a text area.
pub fn delete_area(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM map_areas WHERE id = ?1", [id])?;
    Ok(())
}
