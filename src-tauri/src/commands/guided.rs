use crate::commands::campaign::{with_open, AppState};
use crate::commands::entities::{create_in, invalid, live_row};
use crate::db::links::{self, LinkRow};
use crate::db::{entities, guided_path};
use crate::domain::entity::{
    Attrs, Doc, EntityData, EntityInput, EntitySummary, PlaceData, QuestCategory, QuestData,
};
use crate::domain::guided::{GuidedPath, GuidedStep, GuidedStepView, TransferLabels, STEPS};
use crate::error::AppError;
use crate::undo::Recorder;
use rusqlite::Connection;
use tauri::State;

const SETTING: u8 = 1;
const INCIDENT: u8 = 2;

fn text_node(text: &str) -> Doc {
    Doc {
        node_type: "text".into(),
        content: None,
        text: Some(text.into()),
        attrs: None,
        marks: None,
    }
}

fn mention_node(id: &str) -> Doc {
    Doc {
        node_type: "mention".into(),
        content: None,
        text: None,
        attrs: Some(Attrs {
            id: Some(id.into()),
            ..Default::default()
        }),
        marks: None,
    }
}

fn paragraph(content: Vec<Doc>) -> Doc {
    Doc {
        node_type: "paragraph".into(),
        content: Some(content),
        text: None,
        attrs: None,
        marks: None,
    }
}

/// A description made of one paragraph per non-empty line, then one paragraph of mentions.
fn description(texts: &[&str], mentions: &[&str]) -> Option<Doc> {
    let mut blocks: Vec<Doc> = texts
        .iter()
        .flat_map(|t| t.lines())
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|l| paragraph(vec![text_node(l)]))
        .collect();
    if !mentions.is_empty() {
        let mut chips = Vec::new();
        for id in mentions {
            if !chips.is_empty() {
                chips.push(text_node(" "));
            }
            chips.push(mention_node(id));
        }
        blocks.push(paragraph(chips));
    }
    (!blocks.is_empty()).then(|| Doc {
        node_type: "doc".into(),
        content: Some(blocks),
        text: None,
        attrs: None,
        marks: None,
    })
}

/// Creates one entity with the step's text as description; mentions go in a final paragraph.
fn spawn(
    conn: &Connection,
    rec: &mut Recorder,
    data: EntityData,
    name: &str,
    texts: &[&str],
    mentions: &[Option<&str>],
) -> Result<String, AppError> {
    let mentions: Vec<&str> = mentions.iter().flatten().copied().collect();
    let input = EntityInput {
        entity_type: data.entity_type(),
        name: name.into(),
        image_asset_id: None,
        folder_id: None,
        favorite: false,
        body: description(texts, &mentions),
        data,
        links: vec![],
    };
    Ok(create_in(conn, rec, input)?.id)
}

fn quest() -> EntityData {
    EntityData::Quest(QuestData {
        category: QuestCategory::Main,
        ..Default::default()
    })
}

fn place() -> EntityData {
    EntityData::Place(PlaceData::default())
}

fn note() -> EntityData {
    EntityData::Note(Default::default())
}

fn npc() -> EntityData {
    EntityData::Npc(Default::default())
}

fn link(
    conn: &Connection,
    rec: &mut Recorder,
    (from, to): (&str, &str),
    kind: &str,
    sort: usize,
) -> Result<(), AppError> {
    rec.track_structure(conn, from)?;
    links::upsert(
        conn,
        &LinkRow {
            from_id: from.into(),
            to_id: to.into(),
            kind: kind.into(),
            role: None,
            sort: sort as f64,
        },
    )
}

/// The entities of `ids` that are not in the Trash (purged ones are gone).
fn live_summaries(conn: &Connection, ids: &[String]) -> Result<Vec<EntitySummary>, AppError> {
    let mut live = Vec::new();
    for id in ids {
        live.extend(entities::summary(conn, id)?.filter(|e| e.deleted_at.is_none()));
    }
    Ok(live)
}

/// The main entity of a transferred step, when it is still alive.
fn main_of(conn: &Connection, step: u8) -> Result<Option<String>, AppError> {
    let created = guided_path::get(conn, step)?.created;
    Ok(created
        .into_iter()
        .next()
        .filter(|id| live_row(conn, id).is_ok()))
}

fn transfer_in(
    conn: &Connection,
    rec: &mut Recorder,
    number: u8,
    labels: &TransferLabels,
) -> Result<(), AppError> {
    let stored = guided_path::get(conn, number)?;
    if !live_summaries(conn, &stored.created)?.is_empty() {
        return Err(invalid("the step was already transferred"));
    }
    let setting = main_of(conn, SETTING)?;
    let incident = main_of(conn, INCIDENT)?;
    let (setting, incident) = (setting.as_deref(), incident.as_deref());
    rec.track_guided_created(conn, number)?;
    let created = match &stored.data {
        GuidedStep::Setting(s) => {
            vec![spawn(conn, rec, place(), &s.name, &[&s.text], &[])?]
        }
        GuidedStep::Incident(s) => {
            vec![spawn(conn, rec, quest(), &s.name, &[&s.text], &[setting])?]
        }
        GuidedStep::Backstory(s) => {
            vec![spawn(
                conn,
                rec,
                note(),
                &s.name,
                &[&s.text],
                &[setting, incident],
            )?]
        }
        GuidedStep::Antagonist(a) => {
            let texts = [a.look.as_str(), a.motivation.as_str()];
            vec![spawn(
                conn,
                rec,
                npc(),
                &a.name,
                &texts,
                &[setting, incident],
            )?]
        }
        GuidedStep::Hooks(s) => {
            vec![spawn(conn, rec, note(), &s.name, &[&s.text], &[incident])?]
        }
        GuidedStep::Fork(f) => {
            let mut ids = Vec::new();
            for (i, outcome) in f.outcomes.iter().enumerate() {
                let id = spawn(conn, rec, quest(), &outcome.name, &[&outcome.text], &[])?;
                if let Some(incident) = incident {
                    link(conn, rec, (&id, incident), "sub_quest_of", i)?;
                }
                ids.push(id);
            }
            ids
        }
        GuidedStep::Dungeon(d) => {
            let dungeon = spawn(conn, rec, place(), &d.name, &[], &[])?;
            if let Some(setting) = setting {
                link(conn, rec, (&dungeon, setting), "located_in", 0)?;
            }
            let mut ids = vec![dungeon.clone()];
            for (i, room) in d.rooms.iter().enumerate() {
                let name = match room.name.trim() {
                    "" => &labels.room_names[i],
                    named => named,
                };
                let id = spawn(conn, rec, place(), name, &[&room.text], &[])?;
                link(conn, rec, (&id, &dungeon), "located_in", i)?;
                ids.push(id);
            }
            ids
        }
    };
    guided_path::set_created(conn, number, &created)
}

fn path_in(conn: &Connection) -> Result<GuidedPath, AppError> {
    let steps = (1..=STEPS)
        .map(|number| {
            let stored = guided_path::get(conn, number)?;
            let created = live_summaries(conn, &stored.created)?;
            Ok(GuidedStepView {
                data: stored.data,
                can_transfer: created.is_empty(),
                created,
            })
        })
        .collect::<Result<_, AppError>>()?;
    Ok(GuidedPath { steps })
}

/// The seven steps with their fields and what their last transfer created.
pub fn path(state: &AppState) -> Result<GuidedPath, AppError> {
    with_open(state, |open| path_in(&open.conn))
}

/// Saves the fields of a step. Autosaved text is not an undo step: the editor has its own undo
/// (§5.4). The entities the step created are kept as they are.
pub fn save_step(state: &AppState, step: GuidedStep) -> Result<(), AppError> {
    with_open(state, |open| {
        let tx = open.conn.transaction()?;
        guided_path::save_data(&tx, step)?;
        Ok(tx.commit()?)
    })
}

/// Creates the entities of a step, linked to the steps already transferred, in one undo step.
pub fn transfer(
    state: &AppState,
    step: u8,
    labels: &TransferLabels,
) -> Result<GuidedPath, AppError> {
    with_open(state, |open| {
        open.write(|tx, rec| transfer_in(tx, rec, step, labels))?;
        path_in(&open.conn)
    })
}

/// Returns the guided path.
#[tauri::command]
#[specta::specta]
pub fn get_guided_path(state: State<'_, AppState>) -> Result<GuidedPath, AppError> {
    path(&state)
}

/// Saves the fields of one guided-path step.
#[tauri::command]
#[specta::specta]
pub fn save_guided_step(state: State<'_, AppState>, step: GuidedStep) -> Result<(), AppError> {
    save_step(&state, step)
}

/// Turns a guided-path step into entities (step number 1 to 7).
#[tauri::command]
#[specta::specta]
pub fn transfer_guided_step(
    state: State<'_, AppState>,
    step: u8,
    labels: TransferLabels,
) -> Result<GuidedPath, AppError> {
    transfer(&state, step, &labels)
}
