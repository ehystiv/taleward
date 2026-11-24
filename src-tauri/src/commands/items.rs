use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{fetch, invalid, live_typed};
use crate::db;
use crate::db::entities::{self, EntityRow};
use crate::db::links::{self, LinkRow};
use crate::domain::entity::{Entity, EntityData, EntitySummary, EntityType};
use crate::error::AppError;
use tauri::State;

const HAS_ITEM: &str = "has_item";

/// Moves an item in or out of the party chest, leaving the rest of the item as it is.
pub fn set_chest(state: &AppState, id: &str, in_chest: bool) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            let row = live_typed(tx, id, EntityType::Item)?;
            let EntityData::Item(mut item) = EntityData::from_json(EntityType::Item, &row.data)?
            else {
                return Err(invalid("the entity is not an item"));
            };
            item.in_party_chest = in_chest;
            rec.track_entity(tx, id)?;
            entities::upsert(
                tx,
                &EntityRow {
                    data: EntityData::Item(item).to_json()?,
                    updated_at: db::now(tx)?,
                    ..row
                },
            )?;
            fetch(tx, id)
        })
    })
}

/// Appends an item to an NPC's gear. Does nothing (and records no undo step) when it is there.
pub fn assign(state: &AppState, item_id: &str, npc_id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        live_typed(&open.conn, item_id, EntityType::Item)?;
        live_typed(&open.conn, npc_id, EntityType::Npc)?;
        if links::get(&open.conn, npc_id, item_id, HAS_ITEM)?.is_some() {
            return Ok(());
        }
        open.write(|tx, rec| {
            rec.track_links(tx, npc_id)?;
            let sort = links::of(tx, npc_id)?
                .iter()
                .filter(|l| l.kind == HAS_ITEM)
                .map(|l| l.sort + 1.0)
                .fold(0.0, f64::max);
            links::upsert(
                tx,
                &LinkRow {
                    from_id: npc_id.into(),
                    to_id: item_id.into(),
                    kind: HAS_ITEM.into(),
                    role: None,
                    sort,
                },
            )
        })
    })
}

/// Removes an item from an NPC's gear. Does nothing (and records no undo step) when it is not there.
pub fn unassign(state: &AppState, item_id: &str, npc_id: &str) -> Result<(), AppError> {
    with_open(state, |open| {
        if links::get(&open.conn, npc_id, item_id, HAS_ITEM)?.is_none() {
            return Ok(());
        }
        open.write(|tx, rec| {
            rec.track_links(tx, npc_id)?;
            links::remove(tx, npc_id, item_id, HAS_ITEM)
        })
    })
}

/// Live NPCs carrying an item, by name.
pub fn holders(state: &AppState, item_id: &str) -> Result<Vec<EntitySummary>, AppError> {
    with_open(state, |open| entities::holders(&open.conn, item_id))
}

/// Puts an item in the party chest or takes it out.
#[tauri::command]
#[specta::specta]
pub fn set_in_party_chest(
    state: State<'_, AppState>,
    id: String,
    in_chest: bool,
) -> Result<Entity, AppError> {
    set_chest(&state, &id, in_chest)
}

/// Gives an item to an NPC.
#[tauri::command]
#[specta::specta]
pub fn assign_item(
    state: State<'_, AppState>,
    item_id: String,
    npc_id: String,
) -> Result<(), AppError> {
    assign(&state, &item_id, &npc_id)
}

/// Takes an item away from an NPC.
#[tauri::command]
#[specta::specta]
pub fn unassign_item(
    state: State<'_, AppState>,
    item_id: String,
    npc_id: String,
) -> Result<(), AppError> {
    unassign(&state, &item_id, &npc_id)
}

/// Lists the NPCs that carry an item.
#[tauri::command]
#[specta::specta]
pub fn item_holders(
    state: State<'_, AppState>,
    item_id: String,
) -> Result<Vec<EntitySummary>, AppError> {
    holders(&state, &item_id)
}
