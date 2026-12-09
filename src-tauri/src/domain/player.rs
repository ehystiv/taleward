//! What the Player Window may see. Everything the players receive is built here from GM data by
//! allow-listing fields, so a new GM-only field can never reach them by accident (rule 8).
use crate::domain::combat::TokenCondition;
use crate::domain::entity::BoxColor;
use crate::domain::fog::{FogChange, FogMaskData};
use crate::domain::map::{Alignment, Grid, MapChange, MapTiles, Pin, PinKind, Rect, Token};
use crate::domain::system::SystemCondition;
use serde::{Deserialize, Serialize};
use specta::Type;
use std::collections::HashSet;

/// A condition badge: label and swatch only, no durations.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerCondition {
    pub label: String,
    /// `None` for the GM's custom conditions.
    pub color: Option<BoxColor>,
}

/// A token that is not hidden. No HP, initiative, entity id or combat bookkeeping.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerToken {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub size: u8,
    pub alignment: Alignment,
    pub label: Option<String>,
    /// Absolute path of the NPC's image, for the asset protocol.
    pub image_path: Option<String>,
    pub conditions: Vec<PlayerCondition>,
}

/// A pin or map link that is not hidden: marker only, no description and no target.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerPin {
    pub id: String,
    pub kind: PinKind,
    pub x: f64,
    pub y: f64,
    pub color: BoxColor,
    pub label: Option<String>,
    pub icon: Option<String>,
    pub scale: f64,
}

/// The shown map: its image tiles and grid, but not its name (a Place name can spoil).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerMap {
    pub id: String,
    pub width: u32,
    pub height: u32,
    pub grid: Grid,
    pub tiles: MapTiles,
}

/// An image shown fullscreen to the players.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImageOverlay {
    /// Absolute path of the image file, for the asset protocol.
    pub path: String,
    pub title: String,
}

/// Everything the Player Window draws, fetched on load and after `Reloaded`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PlayerView {
    pub map: Option<PlayerMap>,
    pub tokens: Vec<PlayerToken>,
    pub pins: Vec<PlayerPin>,
    pub fog: Option<FogMaskData>,
    /// The world rectangle the GM pushed, fitted on this screen; `None` fits the whole map.
    pub view: Option<Rect>,
    pub image: Option<ImageOverlay>,
    pub blank: bool,
    pub active_token_id: Option<String>,
}

/// Payload of the `player://changed` event, sent to the Player Window only.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", content = "data")]
pub enum PlayerChange {
    /// Another map is shown: refetch the view.
    MapShown,
    /// Undo, redo, or a change of the shown map itself: refetch the view.
    Reloaded,
    TokenUpserted(PlayerToken),
    TokenRemoved(String),
    PinUpserted(PlayerPin),
    PinRemoved(String),
    /// The active turn, only when that token is visible to the players.
    ActiveTokenChanged(Option<String>),
    FogChanged(FogChange),
    ShowImage(ImageOverlay),
    HideImage,
    Blank(bool),
    ViewSent(Rect),
    Fit,
}

/// Ids of the tokens and pins the players currently know, so removals of hidden things never
/// reach them.
pub type Known = HashSet<String>;

/// Looks up what a view needs beyond the item itself.
pub struct Resolver<'a> {
    pub system: &'a [SystemCondition],
    pub image_of: &'a dyn Fn(&Token) -> Option<String>,
    /// Whether the fog covers a map point; covered items are withheld like hidden ones.
    pub covered: &'a dyn Fn(f64, f64) -> bool,
}

fn condition_view(c: &TokenCondition, system: &[SystemCondition]) -> PlayerCondition {
    let known = system.iter().find(|s| s.key == c.key);
    PlayerCondition {
        label: known
            .map(|s| s.label.clone())
            .or_else(|| c.label.clone())
            .unwrap_or_default(),
        color: known.map(|s| s.color),
    }
}

/// The players' view of a token; `None` when it is hidden or under fog.
pub fn token_view(token: &Token, resolver: &Resolver) -> Option<PlayerToken> {
    if token.hidden || (resolver.covered)(token.x, token.y) {
        return None;
    }
    Some(PlayerToken {
        id: token.id.clone(),
        x: token.x,
        y: token.y,
        size: token.size,
        alignment: token.alignment,
        label: token.label.clone(),
        image_path: (resolver.image_of)(token),
        conditions: token
            .conditions
            .iter()
            .map(|c| condition_view(c, resolver.system))
            .collect(),
    })
}

/// The players' view of a pin or link; `None` when it is hidden or under fog.
pub fn pin_view(pin: &Pin, resolver: &Resolver) -> Option<PlayerPin> {
    if pin.hidden || (resolver.covered)(pin.x, pin.y) {
        return None;
    }
    Some(PlayerPin {
        id: pin.id.clone(),
        kind: pin.kind,
        x: pin.x,
        y: pin.y,
        color: pin.color,
        label: pin.label.clone(),
        icon: pin.icon.clone(),
        scale: pin.scale,
    })
}

/// A token write as the players see it: visible tokens are upserted, a token that just became
/// hidden is removed, and a hidden one they never knew produces nothing.
fn token_delta(token: &Token, known: &mut Known, resolver: &Resolver) -> Option<PlayerChange> {
    match token_view(token, resolver) {
        Some(view) => {
            known.insert(view.id.clone());
            Some(PlayerChange::TokenUpserted(view))
        }
        None => known
            .remove(&token.id)
            .then(|| PlayerChange::TokenRemoved(token.id.clone())),
    }
}

fn pin_delta(pin: &Pin, known: &mut Known, resolver: &Resolver) -> Option<PlayerChange> {
    match pin_view(pin, resolver) {
        Some(view) => {
            known.insert(view.id.clone());
            Some(PlayerChange::PinUpserted(view))
        }
        None => known
            .remove(&pin.id)
            .then(|| PlayerChange::PinRemoved(pin.id.clone())),
    }
}

fn removal(map_id: &str, id: &str, shown: &str, known: &mut Known) -> Option<String> {
    (map_id == shown && known.remove(id)).then(|| id.to_string())
}

/// After a fog change: upserts what the fog just uncovered and removes what it just covered.
/// Items whose visibility did not change produce nothing, so strokes stay cheap.
pub fn fog_deltas(
    tokens: &[Token],
    pins: &[Pin],
    known: &mut Known,
    resolver: &Resolver,
) -> Vec<PlayerChange> {
    let mut out = vec![];
    for t in tokens {
        if known.contains(&t.id) != token_view(t, resolver).is_some() {
            out.extend(token_delta(t, known, resolver));
        }
    }
    for p in pins {
        if known.contains(&p.id) != pin_view(p, resolver).is_some() {
            out.extend(pin_delta(p, known, resolver));
        }
    }
    out
}

/// Turns a GM map change into what the players must be told about the shown map.
pub fn filter_change(
    change: &MapChange,
    shown: &str,
    known: &mut Known,
    resolver: &Resolver,
) -> Vec<PlayerChange> {
    match change {
        MapChange::MapUpdated(m) if m.id == shown => vec![PlayerChange::Reloaded],
        MapChange::MapRemoved(r) if r.map_id == shown => vec![PlayerChange::Reloaded],
        MapChange::TokenUpserted(t) if t.map_id == shown => {
            token_delta(t, known, resolver).into_iter().collect()
        }
        MapChange::TokenRemoved(r) => removal(&r.map_id, &r.id, shown, known)
            .map(PlayerChange::TokenRemoved)
            .into_iter()
            .collect(),
        MapChange::PinUpserted(p) if p.map_id == shown => {
            pin_delta(p, known, resolver).into_iter().collect()
        }
        MapChange::PinRemoved(r) => removal(&r.map_id, &r.id, shown, known)
            .map(PlayerChange::PinRemoved)
            .into_iter()
            .collect(),
        MapChange::EncounterUpdated(d) if d.map_id == shown => {
            let mut out: Vec<_> = d
                .tokens
                .iter()
                .filter_map(|t| token_delta(t, known, resolver))
                .collect();
            let active = d.active_token_id.clone().filter(|id| known.contains(id));
            out.push(PlayerChange::ActiveTokenChanged(active));
            out
        }
        MapChange::FogChanged(f) if f.map_id == shown => {
            vec![PlayerChange::FogChanged(f.clone())]
        }
        MapChange::Reloaded => vec![PlayerChange::Reloaded],
        // Text areas and other maps never concern the players.
        _ => vec![],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::combat::EncounterDelta;
    use crate::domain::entity::Doc;
    use crate::domain::fog::{FogMode, FogOp};
    use crate::domain::map::{Area, ItemRef, MapRef, Rect};
    use rstest::{fixture, rstest};

    const SHOWN: &str = "shown";
    /// Items at or beyond this x are under fog in these tests.
    const FOG_X: f64 = 100.0;

    fn token(id: &str, hidden: bool) -> Token {
        Token {
            id: id.into(),
            map_id: SHOWN.into(),
            entity_id: Some(format!("entity-of-{id}")),
            label: Some(format!("label-{id}")),
            x: 1.0,
            y: 2.0,
            size: 2,
            alignment: Alignment::Enemy,
            hidden,
            hp: Some(777),
            hp_max: Some(888),
            initiative: Some(19.5),
            in_initiative: true,
            conditions: vec![
                TokenCondition {
                    key: "poisoned".into(),
                    label: None,
                    rounds: Some(3),
                },
                TokenCondition {
                    key: "custom:marked".into(),
                    label: Some("Marked".into()),
                    rounds: None,
                },
            ],
        }
    }

    fn pin(id: &str, hidden: bool) -> Pin {
        let text = Doc {
            node_type: "text".into(),
            content: None,
            text: Some("SECRET-BODY".into()),
            attrs: None,
            marks: None,
        };
        Pin {
            id: id.into(),
            map_id: SHOWN.into(),
            kind: PinKind::Link,
            x: 3.0,
            y: 4.0,
            color: BoxColor::Rose,
            label: Some(format!("label-{id}")),
            body: Some(Doc {
                content: Some(vec![text]),
                ..Doc {
                    node_type: "doc".into(),
                    content: None,
                    text: None,
                    attrs: None,
                    marks: None,
                }
            }),
            target_entity_id: Some("TARGET-ENTITY".into()),
            target_map_id: Some("TARGET-MAP".into()),
            icon: Some("door".into()),
            scale: 1.5,
            hidden,
        }
    }

    fn system() -> Vec<SystemCondition> {
        vec![SystemCondition {
            key: "poisoned".into(),
            label: "Poisoned".into(),
            color: BoxColor::Green,
        }]
    }

    fn image(_: &Token) -> Option<String> {
        Some("/assets/npc.png".into())
    }

    fn run(change: &MapChange, known: &mut Known) -> Vec<PlayerChange> {
        let system = system();
        let resolver = Resolver {
            system: &system,
            image_of: &image,
            covered: &|x, _| x >= FOG_X,
        };
        filter_change(change, SHOWN, known, &resolver)
    }

    #[fixture]
    fn known() -> Known {
        Known::new()
    }

    #[rstest]
    fn visible_tokens_are_upserted_with_player_safe_fields(mut known: Known) {
        let out = run(&MapChange::TokenUpserted(token("t1", false)), &mut known);

        let [PlayerChange::TokenUpserted(view)] = out.as_slice() else {
            panic!("expected one upsert");
        };
        assert_eq!(view.image_path.as_deref(), Some("/assets/npc.png"));
        assert_eq!(
            view.conditions,
            vec![
                PlayerCondition {
                    label: "Poisoned".into(),
                    color: Some(BoxColor::Green)
                },
                PlayerCondition {
                    label: "Marked".into(),
                    color: None
                },
            ]
        );
        assert!(known.contains("t1"));
    }

    #[rstest]
    fn a_hidden_token_the_players_never_saw_produces_nothing(mut known: Known) {
        assert!(run(&MapChange::TokenUpserted(token("t1", true)), &mut known).is_empty());
    }

    #[rstest]
    fn a_token_becoming_hidden_is_removed_and_becoming_visible_is_upserted(mut known: Known) {
        run(&MapChange::TokenUpserted(token("t1", false)), &mut known);

        let hidden = run(&MapChange::TokenUpserted(token("t1", true)), &mut known);
        let shown = run(&MapChange::TokenUpserted(token("t1", false)), &mut known);

        assert_eq!(hidden, vec![PlayerChange::TokenRemoved("t1".into())]);
        assert!(matches!(shown.as_slice(), [PlayerChange::TokenUpserted(_)]));
    }

    #[rstest]
    fn a_pin_becoming_hidden_is_removed_and_becoming_visible_is_upserted(mut known: Known) {
        run(&MapChange::PinUpserted(pin("p1", false)), &mut known);

        let hidden = run(&MapChange::PinUpserted(pin("p1", true)), &mut known);
        let shown = run(&MapChange::PinUpserted(pin("p1", false)), &mut known);

        assert_eq!(hidden, vec![PlayerChange::PinRemoved("p1".into())]);
        assert!(matches!(shown.as_slice(), [PlayerChange::PinUpserted(_)]));
    }

    #[rstest]
    #[case::token(true)]
    #[case::pin(false)]
    fn removing_something_the_players_never_saw_is_silent(mut known: Known, #[case] token: bool) {
        let r = ItemRef {
            map_id: SHOWN.into(),
            id: "hidden-one".into(),
        };
        let change = if token {
            MapChange::TokenRemoved(r)
        } else {
            MapChange::PinRemoved(r)
        };

        assert!(run(&change, &mut known).is_empty());
    }

    #[rstest]
    fn removing_a_known_token_or_pin_is_forwarded(mut known: Known) {
        run(&MapChange::TokenUpserted(token("t1", false)), &mut known);
        run(&MapChange::PinUpserted(pin("p1", false)), &mut known);
        let r = |id: &str| ItemRef {
            map_id: SHOWN.into(),
            id: id.into(),
        };

        let token_gone = run(&MapChange::TokenRemoved(r("t1")), &mut known);
        let pin_gone = run(&MapChange::PinRemoved(r("p1")), &mut known);

        assert_eq!(token_gone, vec![PlayerChange::TokenRemoved("t1".into())]);
        assert_eq!(pin_gone, vec![PlayerChange::PinRemoved("p1".into())]);
    }

    #[rstest]
    fn encounter_updates_carry_only_the_visible_active_token(mut known: Known) {
        let delta = |active: &str| {
            MapChange::EncounterUpdated(EncounterDelta {
                map_id: SHOWN.into(),
                round: 4,
                active_token_id: Some(active.into()),
                tokens: vec![token("seen", false), token("secret", true)],
            })
        };

        let visible = run(&delta("seen"), &mut known);
        let secret = run(&delta("secret"), &mut known);

        assert_eq!(
            visible.last(),
            Some(&PlayerChange::ActiveTokenChanged(Some("seen".into())))
        );
        assert_eq!(secret.last(), Some(&PlayerChange::ActiveTokenChanged(None)));
    }

    #[rstest]
    fn items_under_fog_are_withheld_like_hidden_ones(mut known: Known) {
        let (mut token, mut pin) = (token("t1", false), pin("p1", false));
        (token.x, pin.x) = (FOG_X, FOG_X);

        let out = [MapChange::TokenUpserted(token), MapChange::PinUpserted(pin)]
            .map(|c| run(&c, &mut known));

        assert!(out.iter().all(Vec::is_empty) && known.is_empty());
    }

    #[rstest]
    fn fog_deltas_upsert_what_was_uncovered_and_remove_what_was_covered(mut known: Known) {
        let at = |x: f64| {
            (
                Token {
                    x,
                    ..token("t-a", false)
                },
                Pin {
                    x,
                    ..pin("p-a", false)
                },
            )
        };
        let (uncovered_t, uncovered_p) = at(1.0);
        let covered_t = Token {
            id: "t-b".into(),
            ..at(FOG_X).0
        };
        let covered_p = Pin {
            id: "p-b".into(),
            ..at(FOG_X).1
        };
        known.extend(["t-b".to_string(), "p-b".to_string()]);
        let system = system();
        let resolver = Resolver {
            system: &system,
            image_of: &image,
            covered: &|x, _| x >= FOG_X,
        };

        let out = fog_deltas(
            &[uncovered_t, covered_t],
            &[uncovered_p, covered_p],
            &mut known,
            &resolver,
        );

        let ids: Vec<_> = out
            .iter()
            .map(|c| match c {
                PlayerChange::TokenUpserted(t) => format!("+{}", t.id),
                PlayerChange::PinUpserted(p) => format!("+{}", p.id),
                PlayerChange::TokenRemoved(id) | PlayerChange::PinRemoved(id) => format!("-{id}"),
                other => panic!("unexpected {other:?}"),
            })
            .collect();
        assert_eq!(ids, ["+t-a", "-t-b", "+p-a", "-p-b"]);
        assert_eq!(known, Known::from(["t-a".to_string(), "p-a".to_string()]));
        let again = fog_deltas(&[], &[], &mut known, &resolver);
        assert!(again.is_empty());
    }

    #[rstest]
    fn fog_changes_of_the_shown_map_are_forwarded(mut known: Known) {
        let fog = |map: &str| {
            MapChange::FogChanged(FogChange {
                map_id: map.into(),
                op: FogOp::Fill(FogMode::Cover),
            })
        };

        assert_eq!(run(&fog(SHOWN), &mut known).len(), 1);
        assert!(run(&fog("other"), &mut known).is_empty());
    }

    #[rstest]
    #[case::map_removed(MapChange::MapRemoved(MapRef { map_id: SHOWN.into() }), true)]
    #[case::reloaded(MapChange::Reloaded, true)]
    #[case::other_map_removed(MapChange::MapRemoved(MapRef { map_id: "other".into() }), false)]
    #[case::area(MapChange::AreaUpserted(Area { id: "a".into(), map_id: SHOWN.into(), rect: Rect { x: 0.0, y: 0.0, w: 1.0, h: 1.0 }, body: Some("AREA-TEXT".into()) }), false)]
    #[case::area_removed(MapChange::AreaRemoved(ItemRef { map_id: SHOWN.into(), id: "a".into() }), false)]
    fn map_level_changes(mut known: Known, #[case] change: MapChange, #[case] reloads: bool) {
        let out = run(&change, &mut known);

        assert_eq!(out == vec![PlayerChange::Reloaded], reloads);
        assert!(reloads || out.is_empty());
    }

    #[rstest]
    fn changes_of_other_maps_are_ignored(mut known: Known) {
        let mut elsewhere = token("t1", false);
        elsewhere.map_id = "other".into();

        assert!(run(&MapChange::TokenUpserted(elsewhere), &mut known).is_empty());
    }

    /// Serializes every delta the filter can produce and checks no GM-only data is in them.
    #[rstest]
    fn no_player_delta_leaks_gm_data(mut known: Known) {
        let changes = [
            MapChange::TokenUpserted(token("hidden-t", true)),
            MapChange::TokenUpserted(token("seen-t", false)),
            MapChange::TokenUpserted(token("seen-t", true)),
            MapChange::TokenRemoved(ItemRef {
                map_id: SHOWN.into(),
                id: "hidden-t".into(),
            }),
            MapChange::PinUpserted(pin("hidden-p", true)),
            MapChange::PinUpserted(pin("seen-p", false)),
            MapChange::EncounterUpdated(EncounterDelta {
                map_id: SHOWN.into(),
                round: 9,
                active_token_id: Some("hidden-t".into()),
                tokens: vec![token("hidden-t", true), token("seen-t", false)],
            }),
            MapChange::AreaUpserted(Area {
                id: "a".into(),
                map_id: SHOWN.into(),
                rect: Rect {
                    x: 0.0,
                    y: 0.0,
                    w: 1.0,
                    h: 1.0,
                },
                body: Some("AREA-TEXT".into()),
            }),
        ];

        let json: String = changes
            .iter()
            .flat_map(|c| run(c, &mut known))
            .map(|c| serde_json::to_string(&c).unwrap())
            .collect();

        assert!(json.contains("label-seen-t") && json.contains("label-seen-p"));
        for secret in [
            "hidden-t",
            "hidden-p",
            "SECRET-BODY",
            "AREA-TEXT",
            "TARGET-ENTITY",
            "TARGET-MAP",
            "entity-of",
            "777",
            "888",
            "19.5",
            "hpMax",
            "initiative",
            "rounds",
            "body",
        ] {
            assert!(!json.contains(secret), "leaked {secret}");
        }
    }
}
