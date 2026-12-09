use crate::commands::campaign::{with_open, AppState};
use crate::commands::systems;
use crate::db::entities::{self, EntityRow};
use crate::db::links::{self, LinkRow};
use crate::db::{self, assets, folders};
use crate::domain::entity::{
    Backlink, Doc, Entity, EntityData, EntityInput, EntitySummary, EntityType, ItemData,
    JournalData, JournalDate,
};
use crate::domain::ordering;
use crate::domain::system::default_rarities;
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use std::collections::HashSet;
use tauri::State;

pub(crate) fn invalid(message: &str) -> AppError {
    AppError::InvalidInput(message.into())
}

fn not_found(id: &str) -> AppError {
    AppError::NotFound(id.into())
}

/// Row of an entity that exists and is not in the Trash.
pub(crate) fn live_row(conn: &Connection, id: &str) -> Result<EntityRow, AppError> {
    entities::row(conn, id)?
        .filter(|r| r.deleted_at.is_none())
        .ok_or_else(|| not_found(id))
}

/// Row of a live entity that must be of the given type.
pub(crate) fn live_typed(
    conn: &Connection,
    id: &str,
    entity_type: EntityType,
) -> Result<EntityRow, AppError> {
    let row = live_row(conn, id)?;
    if row.parsed_type()? != entity_type {
        return Err(invalid("the entity has the wrong type"));
    }
    Ok(row)
}

/// Full entity by id, in the Trash or not.
pub(crate) fn fetch(conn: &Connection, id: &str) -> Result<Entity, AppError> {
    entities::get(conn, id)?.ok_or_else(|| not_found(id))
}

fn check_folder(conn: &Connection, folder_id: &str, scope: &str) -> Result<(), AppError> {
    let folder = folders::get(conn, folder_id)?.ok_or_else(|| not_found(folder_id))?;
    if folder.scope != scope {
        return Err(invalid("the folder belongs to another section"));
    }
    Ok(())
}

fn check_links(conn: &Connection, input: &EntityInput) -> Result<(), AppError> {
    if input.entity_type != EntityType::Npc && !input.links.is_empty() {
        return Err(invalid("only NPCs have linked lists"));
    }
    let mut seen = HashSet::new();
    for link in &input.links {
        let target = entities::type_of(conn, &link.to_id)?.ok_or_else(|| not_found(&link.to_id))?;
        if target != link.kind.target_type() {
            return Err(invalid("the link target has the wrong type"));
        }
        if !seen.insert((link.to_id.as_str(), link.kind.as_str())) {
            return Err(invalid("duplicate link"));
        }
    }
    Ok(())
}

/// Validates an input and returns its trimmed name.
fn validate(conn: &Connection, input: &EntityInput) -> Result<String, AppError> {
    let entity_type = input.entity_type;
    if input.data.entity_type() != entity_type {
        return Err(invalid("data does not match the entity type"));
    }
    input.data.validate()?;
    if let EntityData::Journal(JournalData {
        date: JournalDate::Game(time),
    }) = &input.data
    {
        db::campaign::calendar(conn)?.validate_time(time)?;
    }
    let name = input.name.trim();
    if name.is_empty() {
        return Err(invalid("the name is empty"));
    }
    if let Some(asset_id) = &input.image_asset_id {
        if !assets::exists(conn, asset_id)? {
            return Err(not_found(asset_id));
        }
    }
    if let Some(folder_id) = &input.folder_id {
        check_folder(conn, folder_id, entity_type.as_str())?;
    }
    check_links(conn, input)?;
    Ok(name.into())
}

/// Computes the `sort` for `id` among the entities of a folder, renumbering siblings if needed.
fn place(
    conn: &Connection,
    rec: &mut Recorder,
    entity_type: EntityType,
    folder_id: Option<&str>,
    id: &str,
    (after, before): (Option<&str>, Option<&str>),
) -> Result<f64, AppError> {
    let siblings = entities::siblings(conn, entity_type, folder_id, id)?;
    let placement = ordering::place(&siblings, after, before)?;
    for (sibling_id, sort) in &placement.renumbered {
        rec.track_entity(conn, sibling_id)?;
        entities::set_sort(conn, sibling_id, *sort)?;
    }
    Ok(placement.sort)
}

/// Serializes the body and derives its plain text, with mentions spelled as the target names.
fn body_columns(
    conn: &Connection,
    input: &EntityInput,
) -> Result<(Option<String>, Option<String>), AppError> {
    let Some(body) = &input.body else {
        return Ok((None, None));
    };
    let names = entities::names_of(conn, &body.mention_ids())?;
    Ok((
        Some(serde_json::to_string(body)?),
        Some(body.plain_text(&names)),
    ))
}

/// Replaces the NPC links and the body mentions of an entity.
fn save_links(conn: &Connection, id: &str, input: &EntityInput) -> Result<(), AppError> {
    let mentions = input
        .body
        .as_ref()
        .map(Doc::mention_ids)
        .unwrap_or_default();
    let mut rows = links::rows_for(id, &input.links);
    rows.extend(links::mention_rows(conn, id, &mentions)?);
    links::replace(conn, id, &rows)
}

/// Recomputes the formula fields of an NPC with the campaign's game system. A campaign without
/// a system copy leaves the stats as sent.
fn compute_npc_stats(conn: &Connection, data: &mut EntityData) -> Result<(), AppError> {
    let EntityData::Npc(npc) = data else {
        return Ok(());
    };
    match systems::system_in(conn) {
        Ok(system) => system.compute_stats(&mut npc.stats),
        Err(AppError::UnknownSystem) => {}
        Err(e) => return Err(e),
    }
    Ok(())
}

/// An item rarity must be offered by the campaign's game system, unless it is unchanged.
/// Orphans (rarities removed from the system later) keep loading and saving as they are.
fn check_rarity(
    conn: &Connection,
    data: &EntityData,
    previous: Option<&str>,
) -> Result<(), AppError> {
    let EntityData::Item(ItemData {
        rarity: Some(rarity),
        ..
    }) = data
    else {
        return Ok(());
    };
    if previous == Some(rarity.as_str()) {
        return Ok(());
    }
    let rarities = match systems::system_in(conn) {
        Ok(system) => system.rarities,
        Err(AppError::UnknownSystem) => default_rarities(),
        Err(e) => return Err(e),
    };
    if rarities.iter().any(|r| &r.key == rarity) {
        Ok(())
    } else {
        Err(AppError::InvalidInput(format!(
            "\"{rarity}\" is not a rarity of the game system"
        )))
    }
}

/// The rarity an item already has, if the stored data is an item.
fn stored_rarity(existing: &EntityRow) -> Result<Option<String>, AppError> {
    Ok(
        match EntityData::from_json(existing.parsed_type()?, &existing.data)? {
            EntityData::Item(item) => item.rarity,
            _ => None,
        },
    )
}

pub(crate) fn create_in(
    conn: &Connection,
    rec: &mut Recorder,
    input: EntityInput,
) -> Result<Entity, AppError> {
    create_checked(conn, rec, input, None)
}

/// Creates an entity; an item rarity equal to `known_rarity` is not checked
/// (pack import passes the item's own rarity to keep orphans).
pub(crate) fn create_checked(
    conn: &Connection,
    rec: &mut Recorder,
    mut input: EntityInput,
    known_rarity: Option<&str>,
) -> Result<Entity, AppError> {
    let name = validate(conn, &input)?;
    check_rarity(conn, &input.data, known_rarity)?;
    compute_npc_stats(conn, &mut input.data)?;
    let id = db::new_id();
    let now = db::now(conn)?;
    rec.track_entity(conn, &id)?;
    rec.track_links(conn, &id)?;
    let folder_id = input.folder_id.as_deref();
    let sort = place(conn, rec, input.entity_type, folder_id, &id, (None, None))?;
    let (body, body_text) = body_columns(conn, &input)?;
    let row = EntityRow {
        id: id.clone(),
        entity_type: input.entity_type.as_str().into(),
        name,
        image_asset_id: input.image_asset_id.clone(),
        body,
        body_text,
        data: input.data.to_json()?,
        folder_id: input.folder_id.clone(),
        favorite: input.favorite,
        sort,
        deleted_at: None,
        created_at: now.clone(),
        updated_at: now,
    };
    entities::upsert(conn, &row)?;
    save_links(conn, &id, &input)?;
    fetch(conn, &id)
}

pub(crate) fn update_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    mut input: EntityInput,
) -> Result<Entity, AppError> {
    let existing = live_row(conn, id)?;
    if existing.parsed_type()? != input.entity_type {
        return Err(invalid("the type of an entity cannot change"));
    }
    let name = validate(conn, &input)?;
    check_rarity(conn, &input.data, stored_rarity(&existing)?.as_deref())?;
    compute_npc_stats(conn, &mut input.data)?;
    rec.track_entity(conn, id)?;
    rec.track_links(conn, id)?;
    // A different folder puts the entity at the end of it.
    let sort = if input.folder_id == existing.folder_id {
        existing.sort
    } else {
        let folder_id = input.folder_id.as_deref();
        place(conn, rec, input.entity_type, folder_id, id, (None, None))?
    };
    let (body, body_text) = body_columns(conn, &input)?;
    let row = EntityRow {
        name,
        image_asset_id: input.image_asset_id.clone(),
        body,
        body_text,
        data: input.data.to_json()?,
        folder_id: input.folder_id.clone(),
        favorite: input.favorite,
        sort,
        updated_at: db::now(conn)?,
        ..existing
    };
    entities::upsert(conn, &row)?;
    save_links(conn, id, &input)?;
    fetch(conn, id)
}

fn duplicate_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    name: &str,
) -> Result<Entity, AppError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(invalid("the name is empty"));
    }
    let original = live_row(conn, id)?;
    let new_id = db::new_id();
    let now = db::now(conn)?;
    rec.track_entity(conn, &new_id)?;
    rec.track_links(conn, &new_id)?;
    let sort = place(
        conn,
        rec,
        original.parsed_type()?,
        original.folder_id.as_deref(),
        &new_id,
        (Some(id), None),
    )?;
    let copied: Vec<LinkRow> = links::of(conn, id)?
        .into_iter()
        .map(|l| LinkRow {
            from_id: new_id.clone(),
            ..l
        })
        .collect();
    let row = EntityRow {
        id: new_id.clone(),
        name: name.to_string(),
        favorite: false,
        sort,
        created_at: now.clone(),
        updated_at: now,
        ..original
    };
    entities::upsert(conn, &row)?;
    links::replace(conn, &new_id, &copied)?;
    fetch(conn, &new_id)
}

fn favorite_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    favorite: bool,
) -> Result<Entity, AppError> {
    let row = live_row(conn, id)?;
    rec.track_entity(conn, id)?;
    let row = EntityRow {
        favorite,
        updated_at: db::now(conn)?,
        ..row
    };
    entities::upsert(conn, &row)?;
    fetch(conn, id)
}

fn move_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    folder_id: Option<String>,
    neighbours: (Option<&str>, Option<&str>),
) -> Result<Entity, AppError> {
    let row = live_row(conn, id)?;
    let entity_type = row.parsed_type()?;
    if let Some(folder_id) = &folder_id {
        check_folder(conn, folder_id, entity_type.as_str())?;
    }
    rec.track_entity(conn, id)?;
    let sort = place(conn, rec, entity_type, folder_id.as_deref(), id, neighbours)?;
    let row = EntityRow {
        folder_id,
        sort,
        updated_at: db::now(conn)?,
        ..row
    };
    entities::upsert(conn, &row)?;
    fetch(conn, id)
}

/// Lists non-deleted entities of a type by sort order; see `db::entities::list` for the folder rules.
pub fn list(
    state: &AppState,
    entity_type: EntityType,
    folder_id: Option<&str>,
    include_subfolders: bool,
) -> Result<Vec<EntitySummary>, AppError> {
    with_open(state, |open| {
        entities::list(&open.conn, entity_type, folder_id, include_subfolders)
    })
}

/// Returns one entity with its body and links.
pub fn get(state: &AppState, id: &str) -> Result<Entity, AppError> {
    with_open(state, |open| fetch(&open.conn, id))
}

/// Entities that link to this one and are not in the Trash.
pub fn backlinks(state: &AppState, id: &str) -> Result<Vec<Backlink>, AppError> {
    with_open(state, |open| links::backlinks(&open.conn, id))
}

/// Creates an entity at the end of its folder.
pub fn create(state: &AppState, input: EntityInput) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| create_in(tx, rec, input))
    })
}

/// Replaces the editable fields of an entity (and its NPC links).
pub fn update(state: &AppState, id: &str, input: EntityInput) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| update_in(tx, rec, id, input))
    })
}

/// Copies an entity under the given name right after the original, with its spell and item links.
pub fn duplicate(state: &AppState, id: &str, name: &str) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| duplicate_in(tx, rec, id, name))
    })
}

/// Stars or unstars an entity.
pub fn favorite(state: &AppState, id: &str, favorite: bool) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| favorite_in(tx, rec, id, favorite))
    })
}

/// Moves an entity into a folder (or the root) after `after_id` or before `before_id`;
/// with neither it goes to the end.
pub fn move_to(
    state: &AppState,
    id: &str,
    folder_id: Option<String>,
    after_id: Option<&str>,
    before_id: Option<&str>,
) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| move_in(tx, rec, id, folder_id, (after_id, before_id)))
    })
}

/// Lists the entities of a section, optionally within a folder.
#[tauri::command]
#[specta::specta]
pub fn list_entities(
    state: State<'_, AppState>,
    entity_type: EntityType,
    folder_id: Option<String>,
    include_subfolders: bool,
) -> Result<Vec<EntitySummary>, AppError> {
    list(
        &state,
        entity_type,
        folder_id.as_deref(),
        include_subfolders,
    )
}

/// Returns one entity with its body and links.
#[tauri::command]
#[specta::specta]
pub fn get_entity(state: State<'_, AppState>, id: String) -> Result<Entity, AppError> {
    get(&state, &id)
}

/// Creates an entity.
#[tauri::command]
#[specta::specta]
pub fn create_entity(state: State<'_, AppState>, input: EntityInput) -> Result<Entity, AppError> {
    create(&state, input)
}

/// Updates an entity.
#[tauri::command]
#[specta::specta]
pub fn update_entity(
    state: State<'_, AppState>,
    id: String,
    input: EntityInput,
) -> Result<Entity, AppError> {
    update(&state, &id, input)
}

/// Duplicates an entity.
#[tauri::command]
#[specta::specta]
pub fn duplicate_entity(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<Entity, AppError> {
    duplicate(&state, &id, &name)
}

/// Stars or unstars an entity.
#[tauri::command]
#[specta::specta]
pub fn set_favorite(
    state: State<'_, AppState>,
    id: String,
    favorite: bool,
) -> Result<Entity, AppError> {
    self::favorite(&state, &id, favorite)
}

/// Moves an entity to a folder and position.
#[tauri::command]
#[specta::specta]
pub fn move_entity(
    state: State<'_, AppState>,
    id: String,
    folder_id: Option<String>,
    after_id: Option<String>,
    before_id: Option<String>,
) -> Result<Entity, AppError> {
    move_to(
        &state,
        &id,
        folder_id,
        after_id.as_deref(),
        before_id.as_deref(),
    )
}

/// Lists the entities that link to an entity ("Referenced by").
#[tauri::command]
#[specta::specta]
pub fn entity_backlinks(state: State<'_, AppState>, id: String) -> Result<Vec<Backlink>, AppError> {
    backlinks(&state, &id)
}
