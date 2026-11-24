use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{create_in, fetch, invalid, live_typed};
use crate::db;
use crate::db::entities::{self, EntityRow};
use crate::db::links::{self, LinkRow};
use crate::domain::entity::{
    ChainNode, ChainTree, Entity, EntityData, EntityInput, EntitySummary, EntityType, QuestChain,
    QuestData, QuestStatus,
};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use std::collections::{HashMap, HashSet};
use tauri::State;

fn quest_data(row: &EntityRow) -> Result<QuestData, AppError> {
    match EntityData::from_json(EntityType::Quest, &row.data)? {
        EntityData::Quest(data) => Ok(data),
        _ => Err(invalid("the entity is not a quest")),
    }
}

/// Edits the quest data of a live quest in place.
fn edit_quest(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    edit: impl FnOnce(&mut QuestData) -> Result<(), AppError>,
) -> Result<(), AppError> {
    let row = live_typed(conn, id, EntityType::Quest)?;
    let mut data = quest_data(&row)?;
    edit(&mut data)?;
    rec.track_entity(conn, id)?;
    let data = EntityData::Quest(data);
    data.validate()?;
    entities::upsert(
        conn,
        &EntityRow {
            data: data.to_json()?,
            updated_at: db::now(conn)?,
            ..row
        },
    )
}

/// Links `child` to `target` with a chain or sub-quest link.
fn link_quests(
    conn: &Connection,
    rec: &mut Recorder,
    child: &str,
    target: &str,
    kind: &str,
) -> Result<(), AppError> {
    rec.track_structure(conn, child)?;
    links::upsert(
        conn,
        &LinkRow {
            from_id: child.into(),
            to_id: target.into(),
            kind: kind.into(),
            role: None,
            sort: 0.0,
        },
    )
}

fn complete_in(
    conn: &Connection,
    rec: &mut Recorder,
    id: &str,
    next_name: Option<String>,
) -> Result<Option<Entity>, AppError> {
    let mut category = None;
    edit_quest(conn, rec, id, |q| {
        q.status = QuestStatus::Completed;
        category = Some(q.category);
        Ok(())
    })?;
    let (Some(name), Some(category)) = (next_name, category) else {
        return Ok(None);
    };
    if !links::linked(conn, id, "follows", false)?.is_empty() {
        return Err(invalid("the quest already has a next quest"));
    }
    let folder_id = live_typed(conn, id, EntityType::Quest)?.folder_id;
    let input = EntityInput {
        entity_type: EntityType::Quest,
        name,
        image_asset_id: None,
        folder_id,
        favorite: false,
        body: None,
        data: EntityData::Quest(QuestData {
            category,
            ..Default::default()
        }),
        links: vec![],
    };
    let next = create_in(conn, rec, input)?;
    link_quests(conn, rec, &next.id, id, "follows")?;
    Ok(Some(next))
}

fn sub_quest_in(
    conn: &Connection,
    rec: &mut Recorder,
    parent_id: &str,
    input: EntityInput,
) -> Result<Entity, AppError> {
    live_typed(conn, parent_id, EntityType::Quest)?;
    if input.entity_type != EntityType::Quest {
        return Err(invalid("a sub-quest must be a quest"));
    }
    let child = create_in(conn, rec, input)?;
    link_quests(conn, rec, &child.id, parent_id, "sub_quest_of")?;
    fetch(conn, &child.id)
}

pub(crate) fn summaries(
    conn: &Connection,
    id: &str,
    kind: &str,
    outgoing: bool,
) -> Result<Vec<EntitySummary>, AppError> {
    links::linked(conn, id, kind, outgoing)?
        .into_iter()
        .filter_map(|l| {
            entities::summary(conn, if outgoing { &l.to_id } else { &l.from_id }).transpose()
        })
        .collect()
}

fn chain_of(conn: &Connection, id: &str) -> Result<QuestChain, AppError> {
    live_typed(conn, id, EntityType::Quest)?;
    Ok(QuestChain {
        previous: summaries(conn, id, "follows", true)?,
        next: summaries(conn, id, "follows", false)?,
        parent: summaries(conn, id, "sub_quest_of", true)?.pop(),
        sub_quests: summaries(conn, id, "sub_quest_of", false)?,
    })
}

/// Every chain (first quest to last) that has more than one quest or any sub-quest.
fn chains_in(conn: &Connection) -> Result<Vec<ChainTree>, AppError> {
    let quests = entities::list(conn, EntityType::Quest, None, true)?;
    let mut next_of = HashMap::new();
    let mut has_previous = HashSet::new();
    for quest in &quests {
        if let Some(next) = links::linked(conn, &quest.id, "follows", false)?
            .into_iter()
            .next()
        {
            has_previous.insert(next.from_id.clone());
            next_of.insert(quest.id.clone(), next.from_id);
        }
    }
    let by_id: HashMap<_, _> = quests.iter().map(|q| (q.id.as_str(), q)).collect();
    let mut trees = Vec::new();
    for start in quests.iter().filter(|q| !has_previous.contains(&q.id)) {
        let mut nodes = Vec::new();
        let mut seen = HashSet::new();
        let mut current = Some(start.id.as_str());
        // `seen` stops a cycle (possible only in a hand-edited database) from looping forever.
        while let Some(id) = current.filter(|id| seen.insert(*id)) {
            nodes.push(ChainNode {
                quest: by_id[id].clone(),
                sub_quests: summaries(conn, id, "sub_quest_of", false)?,
            });
            current = next_of.get(id).map(String::as_str);
        }
        if nodes.len() > 1 || nodes.iter().any(|n| !n.sub_quests.is_empty()) {
            trees.push(ChainTree { quests: nodes });
        }
    }
    Ok(trees)
}

/// Changes the status of a quest.
pub fn set_status(state: &AppState, id: &str, status: QuestStatus) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            edit_quest(tx, rec, id, |q| {
                q.status = status;
                Ok(())
            })?;
            fetch(tx, id)
        })
    })
}

/// Flips the done flag of one objective.
pub fn toggle(state: &AppState, id: &str, objective_id: &str) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| {
            edit_quest(tx, rec, id, |q| {
                let objective = q
                    .objectives
                    .iter_mut()
                    .find(|o| o.id == objective_id)
                    .ok_or_else(|| AppError::NotFound(objective_id.into()))?;
                objective.done = !objective.done;
                Ok(())
            })?;
            fetch(tx, id)
        })
    })
}

/// Completes a quest; with `next_name` also creates the follow-up quest in one undo step.
pub fn complete(
    state: &AppState,
    id: &str,
    next_name: Option<String>,
) -> Result<Option<Entity>, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| complete_in(tx, rec, id, next_name))
    })
}

/// Creates a quest as a sub-quest of `parent_id`.
pub fn add_sub_quest(
    state: &AppState,
    parent_id: &str,
    input: EntityInput,
) -> Result<Entity, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| sub_quest_in(tx, rec, parent_id, input))
    })
}

/// The quests around a quest (chain neighbours, parent and sub-quests), skipping the Trash.
pub fn chain(state: &AppState, id: &str) -> Result<QuestChain, AppError> {
    with_open(state, |open| chain_of(&open.conn, id))
}

/// All chains for the tree view.
pub fn chains(state: &AppState) -> Result<Vec<ChainTree>, AppError> {
    with_open(state, |open| chains_in(&open.conn))
}

/// Changes the status of a quest.
#[tauri::command]
#[specta::specta]
pub fn set_quest_status(
    state: State<'_, AppState>,
    id: String,
    status: QuestStatus,
) -> Result<Entity, AppError> {
    set_status(&state, &id, status)
}

/// Checks or unchecks one objective of a quest.
#[tauri::command]
#[specta::specta]
pub fn toggle_objective(
    state: State<'_, AppState>,
    id: String,
    objective_id: String,
) -> Result<Entity, AppError> {
    toggle(&state, &id, &objective_id)
}

/// Completes a quest; with a name for the next quest, "continue" creates and returns it.
#[tauri::command]
#[specta::specta]
pub fn complete_quest(
    state: State<'_, AppState>,
    id: String,
    next_name: Option<String>,
) -> Result<Option<Entity>, AppError> {
    complete(&state, &id, next_name)
}

/// Creates a sub-quest of a quest.
#[tauri::command]
#[specta::specta]
pub fn create_sub_quest(
    state: State<'_, AppState>,
    parent_id: String,
    input: EntityInput,
) -> Result<Entity, AppError> {
    add_sub_quest(&state, &parent_id, input)
}

/// Returns the chain neighbours and sub-quests of a quest.
#[tauri::command]
#[specta::specta]
pub fn quest_chain(state: State<'_, AppState>, id: String) -> Result<QuestChain, AppError> {
    chain(&state, &id)
}

/// Returns every quest chain with its sub-quests.
#[tauri::command]
#[specta::specta]
pub fn quest_chains(state: State<'_, AppState>) -> Result<Vec<ChainTree>, AppError> {
    chains(&state)
}
