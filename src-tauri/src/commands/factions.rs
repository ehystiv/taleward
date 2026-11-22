use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{create_in, fetch, invalid, live_typed};
use crate::db::entities;
use crate::db::links::{self, LinkRow};
use crate::domain::entity::{Entity, EntityInput, EntityType, Member, Relation, RelationKind};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::State;

const MEMBER_OF: &str = "member_of";
const RELATION: &str = "faction_relation";

fn members_of(conn: &Connection, faction_id: &str) -> Result<Vec<Member>, AppError> {
    live_typed(conn, faction_id, EntityType::Faction)?;
    links::linked(conn, faction_id, MEMBER_OF, false)?
        .into_iter()
        .filter_map(|l| {
            let member = entities::summary(conn, &l.from_id).transpose()?;
            Some(member.map(|npc| Member {
                npc,
                role: l.role.unwrap_or_default(),
                sort: l.sort,
            }))
        })
        .collect()
}

fn relations_of(conn: &Connection, faction_id: &str) -> Result<Vec<Relation>, AppError> {
    live_typed(conn, faction_id, EntityType::Faction)?;
    let mut rows = links::linked(conn, faction_id, RELATION, true)?;
    rows.extend(links::linked(conn, faction_id, RELATION, false)?);
    let mut relations = rows
        .into_iter()
        .filter_map(|l| {
            let other = if l.from_id == faction_id {
                &l.to_id
            } else {
                &l.from_id
            };
            let kind = RelationKind::parse(l.role.as_deref()?)?;
            let other = entities::summary(conn, other).transpose()?;
            Some(other.map(|other| Relation { other, kind }))
        })
        .collect::<Result<Vec<_>, _>>()?;
    relations.sort_by(|a, b| a.other.name.cmp(&b.other.name));
    Ok(relations)
}

/// Sort that appends after the current members.
fn next_sort(conn: &Connection, faction_id: &str) -> Result<f64, AppError> {
    let last = links::linked(conn, faction_id, MEMBER_OF, false)?
        .last()
        .map_or(0.0, |l| l.sort);
    Ok(last + 1.0)
}

fn add_member(
    conn: &Connection,
    rec: &mut Recorder,
    faction_id: &str,
    npc_id: &str,
    sort: f64,
) -> Result<(), AppError> {
    rec.track_structure(conn, npc_id)?;
    links::upsert(
        conn,
        &LinkRow {
            from_id: npc_id.into(),
            to_id: faction_id.into(),
            kind: MEMBER_OF.into(),
            role: Some(String::new()),
            sort,
        },
    )
}

fn add_members_in(
    conn: &Connection,
    rec: &mut Recorder,
    faction_id: &str,
    npc_ids: &[String],
) -> Result<(), AppError> {
    live_typed(conn, faction_id, EntityType::Faction)?;
    let mut sort = next_sort(conn, faction_id)?;
    for npc_id in npc_ids {
        live_typed(conn, npc_id, EntityType::Npc)?;
        if links::get(conn, npc_id, faction_id, MEMBER_OF)?.is_none() {
            add_member(conn, rec, faction_id, npc_id, sort)?;
            sort += 1.0;
        }
    }
    Ok(())
}

fn member_link(conn: &Connection, faction_id: &str, npc_id: &str) -> Result<LinkRow, AppError> {
    links::get(conn, npc_id, faction_id, MEMBER_OF)?
        .ok_or_else(|| AppError::NotFound(npc_id.into()))
}

fn set_relation_in(
    conn: &Connection,
    rec: &mut Recorder,
    (a, b): (&str, &str),
    kind: Option<RelationKind>,
) -> Result<(), AppError> {
    if a == b {
        return Err(invalid("a faction cannot relate to itself"));
    }
    live_typed(conn, a, EntityType::Faction)?;
    live_typed(conn, b, EntityType::Faction)?;
    let (from, to) = if a < b { (a, b) } else { (b, a) };
    rec.track_structure(conn, from)?;
    links::remove(conn, from, to, RELATION)?;
    if let Some(kind) = kind {
        links::upsert(
            conn,
            &LinkRow {
                from_id: from.into(),
                to_id: to.into(),
                kind: RELATION.into(),
                role: Some(kind.as_str().into()),
                sort: 0.0,
            },
        )?;
    }
    Ok(())
}

/// Members of a faction (NPCs outside the Trash) in member order.
pub fn members(state: &AppState, faction_id: &str) -> Result<Vec<Member>, AppError> {
    with_open(state, |open| members_of(&open.conn, faction_id))
}

/// Adds NPCs at the end of the member list with an empty role, skipping current members.
pub fn add_members(state: &AppState, faction_id: &str, npc_ids: &[String]) -> Result<(), AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| add_members_in(tx, rec, faction_id, npc_ids))
    })
}

/// Removes an NPC from a faction.
pub fn remove_member(state: &AppState, faction_id: &str, npc_id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            member_link(tx, faction_id, npc_id)?;
            rec.track_structure(tx, npc_id)?;
            links::remove(tx, npc_id, faction_id, MEMBER_OF)
        })
    })
}

/// Sets the free-text role of a member.
pub fn set_member_role(
    state: &AppState,
    faction_id: &str,
    npc_id: &str,
    role: &str,
) -> Result<(), AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let link = member_link(tx, faction_id, npc_id)?;
            rec.track_structure(tx, npc_id)?;
            links::upsert(
                tx,
                &LinkRow {
                    role: Some(role.trim().into()),
                    ..link
                },
            )
        })
    })
}

/// Creates an NPC and adds it to the faction in one undo step.
pub fn create_member(
    state: &AppState,
    faction_id: &str,
    input: EntityInput,
) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            live_typed(tx, faction_id, EntityType::Faction)?;
            if input.entity_type != EntityType::Npc {
                return Err(invalid("a member must be an NPC"));
            }
            let sort = next_sort(tx, faction_id)?;
            let npc = create_in(tx, rec, input)?;
            add_member(tx, rec, faction_id, &npc.id, sort)?;
            fetch(tx, &npc.id)
        })
    })
}

/// Relations of a faction with other factions (outside the Trash), from either side.
pub fn relations(state: &AppState, faction_id: &str) -> Result<Vec<Relation>, AppError> {
    with_open(state, |open| relations_of(&open.conn, faction_id))
}

/// Sets, changes (`Some`) or removes (`None`) the relation of two factions. One row per pair:
/// stored from the smaller id to the larger, so both factions see it.
pub fn set_relation(
    state: &AppState,
    a: &str,
    b: &str,
    kind: Option<RelationKind>,
) -> Result<(), AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| set_relation_in(tx, rec, (a, b), kind))
    })
}

/// Lists the members of a faction with their roles.
#[tauri::command]
#[specta::specta]
pub fn faction_members(
    state: State<'_, AppState>,
    faction_id: String,
) -> Result<Vec<Member>, AppError> {
    members(&state, &faction_id)
}

/// Adds NPCs to a faction, skipping the ones already in it.
#[tauri::command]
#[specta::specta]
pub fn add_faction_members(
    state: State<'_, AppState>,
    faction_id: String,
    npc_ids: Vec<String>,
) -> Result<(), AppError> {
    add_members(&state, &faction_id, &npc_ids)
}

/// Removes an NPC from a faction.
#[tauri::command]
#[specta::specta]
pub fn remove_faction_member(
    state: State<'_, AppState>,
    faction_id: String,
    npc_id: String,
) -> Result<(), AppError> {
    remove_member(&state, &faction_id, &npc_id)
}

/// Sets the role of a faction member.
#[tauri::command]
#[specta::specta]
pub fn set_faction_member_role(
    state: State<'_, AppState>,
    faction_id: String,
    npc_id: String,
    role: String,
) -> Result<(), AppError> {
    set_member_role(&state, &faction_id, &npc_id, &role)
}

/// Creates an NPC directly as a member of a faction.
#[tauri::command]
#[specta::specta]
pub fn create_faction_member(
    state: State<'_, AppState>,
    faction_id: String,
    input: EntityInput,
) -> Result<Entity, AppError> {
    create_member(&state, &faction_id, input)
}

/// Lists the relations of a faction.
#[tauri::command]
#[specta::specta]
pub fn faction_relations(
    state: State<'_, AppState>,
    faction_id: String,
) -> Result<Vec<Relation>, AppError> {
    relations(&state, &faction_id)
}

/// Sets or removes (`None`) the relation between two factions.
#[tauri::command]
#[specta::specta]
pub fn set_faction_relation(
    state: State<'_, AppState>,
    a: String,
    b: String,
    kind: Option<RelationKind>,
) -> Result<(), AppError> {
    set_relation(&state, &a, &b, kind)
}
