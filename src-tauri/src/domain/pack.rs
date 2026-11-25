use crate::domain::entity::{Attrs, BoxColor, Doc, EntityData, EntityType};
use crate::domain::map::{Alignment, Grid, MapKind, PinKind, Rect};
use crate::error::AppError;
use serde::{Deserialize, Serialize};
use specta::Type;

/// Descriptive fields of a content pack, written to its manifest.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackMeta {
    pub name: String,
    pub version: String,
    pub author: String,
    pub license: String,
}

/// What the GM picked to put in a pack.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackSelection {
    pub entity_ids: Vec<String>,
    pub map_ids: Vec<String>,
}

/// What exporting a selection would write, including what the export adds on its own.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackExportPreview {
    pub entities: u32,
    pub maps: u32,
    pub images: u32,
    /// Places pulled in so maps and nested places keep their parents.
    pub added_places: u32,
    /// Mentions of entities outside the pack, which become plain text.
    pub plain_mentions: u32,
}

/// Entities of one type found in a pack.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackTypeCount {
    pub entity_type: EntityType,
    pub count: u32,
}

/// What importing a pack would add to the open campaign.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackPreview {
    pub meta: PackMeta,
    /// Name of the game system the pack was made for, when its manifest says so.
    pub system_name: Option<String>,
    /// Name of the open campaign's game system.
    pub campaign_system: String,
    pub counts: Vec<PackTypeCount>,
    pub maps: u32,
    pub images: u32,
    /// The pack holds a world map and the campaign already has one.
    pub world_map_becomes_interactive: bool,
}

/// What an import added.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PackImportResult {
    pub entities: u32,
    pub maps: u32,
}

/// Value of `format` in a pack manifest.
pub const PACK_FORMAT: &str = "taleward-pack";
/// The only pack layout this version reads and writes.
pub const PACK_FORMAT_VERSION: u32 = 1;

/// `manifest.json`: what the pack is, read first so a newer layout is caught before the rest.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Manifest {
    pub format: String,
    pub format_version: u32,
    pub name: String,
    pub version: String,
    pub author: String,
    pub license: String,
    pub system_name: Option<String>,
}

/// An entity of a pack; its id is local to the pack and its type comes from `data`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackEntity {
    pub id: String,
    pub name: String,
    /// File name of the image inside `images/`.
    pub image: Option<String>,
    pub body: Option<Doc>,
    pub data: EntityData,
}

/// Kinds of link a pack carries; mentions are rebuilt from the bodies instead.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PackLinkKind {
    HasSpell,
    HasItem,
    MemberOf,
    Follows,
    SubQuestOf,
    FactionRelation,
    LocatedIn,
    NoteOf,
}

impl PackLinkKind {
    /// Types of the entity the link leaves and of the one it reaches.
    pub fn ends(self) -> (EntityType, EntityType) {
        match self {
            Self::HasSpell => (EntityType::Npc, EntityType::Spell),
            Self::HasItem => (EntityType::Npc, EntityType::Item),
            Self::MemberOf => (EntityType::Npc, EntityType::Faction),
            Self::Follows | Self::SubQuestOf => (EntityType::Quest, EntityType::Quest),
            Self::FactionRelation => (EntityType::Faction, EntityType::Faction),
            Self::LocatedIn => (EntityType::Place, EntityType::Place),
            Self::NoteOf => (EntityType::Note, EntityType::Place),
        }
    }
}

/// A link between two entities of the pack.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackLink {
    pub from: String,
    pub to: String,
    pub kind: PackLinkKind,
    pub role: Option<String>,
    pub sort: f64,
}

/// `entities.json`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackEntities {
    pub entities: Vec<PackEntity>,
    pub links: Vec<PackLink>,
}

/// A token without its battle state.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackToken {
    pub id: String,
    pub entity: Option<String>,
    pub label: Option<String>,
    pub x: f64,
    pub y: f64,
    pub size: u8,
    pub alignment: Alignment,
    pub hidden: bool,
}

/// A pin or map link.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackPin {
    pub id: String,
    pub kind: PinKind,
    pub x: f64,
    pub y: f64,
    pub color: BoxColor,
    pub label: Option<String>,
    pub body: Option<Doc>,
    pub entity: Option<String>,
    pub map: Option<String>,
    pub icon: Option<String>,
    pub scale: f64,
    pub hidden: bool,
}

/// A text area.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PackArea {
    pub id: String,
    pub rect: Rect,
    pub body: Option<String>,
}

/// `maps/<id>.json`: a map with what is drawn on it, without fog or battle state.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PackMap {
    pub id: String,
    /// Id of the Place entity that names the map.
    pub place: String,
    pub kind: MapKind,
    pub is_combat: bool,
    pub image: String,
    pub grid: Grid,
    pub tokens: Vec<PackToken>,
    pub pins: Vec<PackPin>,
    pub areas: Vec<PackArea>,
}

/// What a mention becomes when a body is copied into or out of a pack.
pub enum Mention {
    Id(String),
    /// Plain text, for an entity the pack leaves out.
    Text(String),
    /// Nothing: the target no longer exists.
    Drop,
}

/// Copies `doc`, letting `decide` choose what each mention becomes.
pub fn rewrite_mentions(
    doc: &Doc,
    decide: &mut impl FnMut(&str) -> Result<Mention, AppError>,
) -> Result<Doc, AppError> {
    Ok(rewrite(doc, decide)?.unwrap_or(Doc {
        node_type: "doc".into(),
        content: None,
        text: None,
        attrs: None,
        marks: None,
    }))
}

fn rewrite(
    doc: &Doc,
    decide: &mut impl FnMut(&str) -> Result<Mention, AppError>,
) -> Result<Option<Doc>, AppError> {
    let target = doc.attrs.as_ref().and_then(|a| a.id.as_deref());
    if let (true, Some(id)) = (doc.node_type == "mention", target) {
        return Ok(match decide(id)? {
            Mention::Id(id) => Some(Doc {
                attrs: Some(Attrs {
                    id: Some(id),
                    ..doc.attrs.clone().unwrap_or_default()
                }),
                ..doc.clone()
            }),
            Mention::Text(text) => Some(Doc {
                node_type: "text".into(),
                content: None,
                text: Some(text),
                attrs: None,
                marks: doc.marks.clone(),
            }),
            Mention::Drop => None,
        });
    }
    let content = doc
        .content
        .as_ref()
        .map(|children| {
            children
                .iter()
                .filter_map(|c| rewrite(c, decide).transpose())
                .collect::<Result<Vec<_>, _>>()
        })
        .transpose()?;
    Ok(Some(Doc {
        content,
        ..doc.clone()
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;
    use serde_json::{json, Value};

    fn doc(value: Value) -> Doc {
        serde_json::from_value(value).unwrap()
    }

    fn paragraph(inline: Value) -> Value {
        json!({"type":"doc","content":[{"type":"paragraph","content":[inline]}]})
    }

    #[rstest]
    #[case::renamed(
        Mention::Id("new".into()),
        json!({"type":"mention","attrs":{"id":"new"},"marks":[{"type":"bold"}]})
    )]
    #[case::plain(
        Mention::Text("Aria".into()),
        json!({"type":"text","text":"Aria","marks":[{"type":"bold"}]})
    )]
    fn rewrites_a_mention(#[case] result: Mention, #[case] expected: Value) {
        let source = doc(paragraph(
            json!({"type":"mention","attrs":{"id":"old"},"marks":[{"type":"bold"}]}),
        ));
        let mut result = Some(result);

        let out = rewrite_mentions(&source, &mut |id| {
            assert_eq!(id, "old");
            Ok(result.take().unwrap())
        })
        .unwrap();

        let inline = serde_json::to_value(out).unwrap()["content"][0]["content"][0].clone();
        assert_eq!(inline, expected);
    }

    #[test]
    fn a_dropped_mention_leaves_no_node() {
        let source = doc(paragraph(json!({"type":"mention","attrs":{"id":"old"}})));

        let out = rewrite_mentions(&source, &mut |_| Ok(Mention::Drop)).unwrap();

        assert_eq!(out.content.unwrap()[0].content, Some(vec![]));
    }

    #[test]
    fn a_failing_decision_stops_the_rewrite() {
        let source = doc(paragraph(json!({"type":"mention","attrs":{"id":"old"}})));

        let out = rewrite_mentions(&source, &mut |_| Err(AppError::InvalidPack("no".into())));

        assert_eq!(out.unwrap_err(), AppError::InvalidPack("no".into()));
    }

    #[test]
    fn text_without_mentions_is_copied_as_it_is() {
        let source = doc(paragraph(json!({"type":"text","text":"hi"})));

        let out = rewrite_mentions(&source, &mut |_| Ok(Mention::Drop)).unwrap();

        assert_eq!(out, source);
    }

    #[rstest]
    #[case(PackLinkKind::HasItem, EntityType::Npc, EntityType::Item)]
    #[case(PackLinkKind::NoteOf, EntityType::Note, EntityType::Place)]
    #[case(
        PackLinkKind::FactionRelation,
        EntityType::Faction,
        EntityType::Faction
    )]
    fn link_kinds_know_their_ends(
        #[case] kind: PackLinkKind,
        #[case] from: EntityType,
        #[case] to: EntityType,
    ) {
        assert_eq!(kind.ends(), (from, to));
    }
}
