use crate::domain::combat::{EncounterDelta, TokenCondition};
use crate::domain::entity::{BoxColor, Doc, EntitySummary};
use crate::domain::fog::FogChange;
use crate::error::AppError;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

/// Edge of one map image tile, in pixels.
pub const TILE_SIZE: u32 = 2048;
const MAX_ICON_LEN: usize = 48;

fn invalid(message: &str) -> AppError {
    AppError::InvalidInput(message.into())
}

/// Largest coordinate, offset or length accepted, in image pixels or cells; maps are far smaller.
pub const MAX_COORD: f64 = 1e6;
const GRID_SIZE: std::ops::RangeInclusive<f64> = 1.0..=100_000.0;
const PIN_SCALE: std::ops::RangeInclusive<f64> = 0.1..=10.0;
const ZOOM: std::ops::RangeInclusive<f64> = 0.01..=100.0;

/// Finite and small enough that loops over the map always end.
pub fn bounded(values: &[f64]) -> bool {
    values.iter().all(|v| v.is_finite() && v.abs() <= MAX_COORD)
}

/// Text stored in a column for a unit-variant enum.
pub fn to_text<T: Serialize>(value: &T) -> Result<String, AppError> {
    match serde_json::to_value(value)? {
        Value::String(text) => Ok(text),
        _ => Err(AppError::Database("expected a text enum".into())),
    }
}

/// Parses the text of a column back into a unit-variant enum.
pub fn from_text<T: DeserializeOwned>(text: &str) -> Result<T, AppError> {
    Ok(serde_json::from_value(Value::String(text.into()))?)
}

/// World map (unique) or an interactive map.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum MapKind {
    Interactive,
    World,
}

/// Shape of the grid cells.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum GridShape {
    Square,
    Hex,
}

/// Grid overlay of a map; sizes and offsets are in image pixels.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Grid {
    pub shape: GridShape,
    pub size: f64,
    pub offset_x: f64,
    pub offset_y: f64,
    /// `#rrggbb`.
    pub color: String,
    pub opacity: f64,
    pub visible: bool,
}

impl Default for Grid {
    fn default() -> Self {
        Self {
            shape: GridShape::Square,
            size: 50.0,
            offset_x: 0.0,
            offset_y: 0.0,
            color: "#e7ce92".into(),
            opacity: 0.35,
            visible: true,
        }
    }
}

impl Grid {
    /// Checks the cell size, offsets, color and opacity.
    pub fn validate(&self) -> Result<(), AppError> {
        if !bounded(&[self.offset_x, self.offset_y]) || !GRID_SIZE.contains(&self.size) {
            return Err(invalid("the grid size or offset is out of range"));
        }
        if !(0.0..=1.0).contains(&self.opacity) {
            return Err(invalid("the grid opacity must be between 0 and 1"));
        }
        let hex = self.color.strip_prefix('#').unwrap_or_default();
        if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(invalid("the grid color must look like #rrggbb"));
        }
        Ok(())
    }
}

/// Where the camera was last left on a map.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct Viewport {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

impl Viewport {
    /// Checks the zoom and coordinates.
    pub fn validate(&self) -> Result<(), AppError> {
        if !bounded(&[self.x, self.y]) || !ZOOM.contains(&self.zoom) {
            return Err(invalid("the camera is out of range"));
        }
        Ok(())
    }
}

/// A map; its name is the name of its Place.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Map {
    pub id: String,
    pub place_id: String,
    pub name: String,
    pub kind: MapKind,
    pub is_combat: bool,
    pub image_asset_id: String,
    pub width: u32,
    pub height: u32,
    pub grid: Grid,
    pub viewport: Option<Viewport>,
    pub folder_id: Option<String>,
    pub sort: f64,
}

/// A map as shown on a card of the Map Mode home.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapSummary {
    pub id: String,
    pub place_id: String,
    pub name: String,
    pub kind: MapKind,
    pub is_combat: bool,
    pub image_asset_id: String,
    pub width: u32,
    pub height: u32,
    pub folder_id: Option<String>,
    pub sort: f64,
}

/// Fields to create a map: with `place_id` the map links that Place, otherwise a Place named `name` is created.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MapInput {
    pub image_asset_id: String,
    pub name: Option<String>,
    pub place_id: Option<String>,
    pub kind: MapKind,
    pub is_combat: bool,
    pub folder_id: Option<String>,
}

/// Editable fields of a map; `name` renames its Place.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MapUpdate {
    pub name: String,
    pub kind: MapKind,
    pub is_combat: bool,
    pub folder_id: Option<String>,
}

/// Who a token fights for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum Alignment {
    Ally,
    Enemy,
    Neutral,
}

/// An NPC or item instance on a map; `x`, `y` are image pixels of its center. The combat fields
/// are edited by the encounter commands only.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Token {
    pub id: String,
    pub map_id: String,
    pub entity_id: Option<String>,
    pub label: Option<String>,
    pub x: f64,
    pub y: f64,
    /// Footprint in grid cells.
    pub size: u8,
    pub alignment: Alignment,
    pub hidden: bool,
    pub hp: Option<i32>,
    pub hp_max: Option<i32>,
    pub initiative: Option<f64>,
    pub in_initiative: bool,
    pub conditions: Vec<TokenCondition>,
}

/// Editable fields of a token.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TokenInput {
    pub entity_id: Option<String>,
    pub label: Option<String>,
    pub x: f64,
    pub y: f64,
    pub size: u8,
    pub alignment: Alignment,
    pub hidden: bool,
}

impl TokenInput {
    /// Checks the position and size.
    pub fn validate(&self) -> Result<(), AppError> {
        if !bounded(&[self.x, self.y]) {
            return Err(invalid("the position is out of range"));
        }
        if !(1..=4).contains(&self.size) {
            return Err(invalid("the token size must be 1 to 4 cells"));
        }
        Ok(())
    }
}

/// A plain marker or a clickable link to another map.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum PinKind {
    Pin,
    Link,
}

/// A pin or map link. Its body is not an entity, so it creates no `mention` links.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Pin {
    pub id: String,
    pub map_id: String,
    pub kind: PinKind,
    pub x: f64,
    pub y: f64,
    pub color: BoxColor,
    pub label: Option<String>,
    pub body: Option<Doc>,
    pub target_entity_id: Option<String>,
    pub target_map_id: Option<String>,
    /// Slug of a frontend icon; links fall back to a default when absent.
    pub icon: Option<String>,
    pub scale: f64,
    pub hidden: bool,
}

/// Editable fields of a pin or link.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PinInput {
    pub kind: PinKind,
    pub x: f64,
    pub y: f64,
    pub color: BoxColor,
    pub label: Option<String>,
    pub body: Option<Doc>,
    pub target_entity_id: Option<String>,
    pub target_map_id: Option<String>,
    pub icon: Option<String>,
    pub scale: f64,
    pub hidden: bool,
}

impl PinInput {
    /// Checks the position, scale, icon slug and the target rules of each kind.
    pub fn validate(&self) -> Result<(), AppError> {
        if !bounded(&[self.x, self.y]) || !PIN_SCALE.contains(&self.scale) {
            return Err(invalid("the pin position or scale is out of range"));
        }
        if let Some(icon) = &self.icon {
            let slug = (1..=MAX_ICON_LEN).contains(&icon.len())
                && icon
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
            if !slug {
                return Err(invalid("the icon must be a lowercase slug"));
            }
        }
        // A new link has no target yet: the GM picks it in the link popover right after placing it.
        match (self.kind, &self.target_entity_id, &self.target_map_id) {
            (PinKind::Link, Some(_), _) | (PinKind::Pin, Some(_), Some(_)) => {
                Err(invalid("a pin targets an entity or a map, not both"))
            }
            _ => Ok(()),
        }
    }
}

/// A rectangle in image pixels.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    /// Checks that the rectangle is finite and has a positive size.
    pub fn validate(&self) -> Result<(), AppError> {
        if !bounded(&[self.x, self.y, self.w, self.h]) || self.w <= 0.0 || self.h <= 0.0 {
            return Err(invalid("the rectangle needs a positive size"));
        }
        Ok(())
    }
}

/// A text area drawn on a map.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Area {
    pub id: String,
    pub map_id: String,
    pub rect: Rect,
    /// Plain text.
    pub body: Option<String>,
}

/// Editable fields of a text area.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AreaInput {
    pub rect: Rect,
    pub body: Option<String>,
}

impl AreaInput {
    /// Checks that the rectangle has a positive size.
    pub fn validate(&self) -> Result<(), AppError> {
        self.rect.validate()
    }
}

/// How a map image is cut: `cols` x `rows` tiles of `size` pixels (edge tiles are smaller).
/// Tile `<col>_<row>.webp` lives in `dir`, an absolute path.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapTiles {
    pub size: u32,
    pub cols: u32,
    pub rows: u32,
    pub dir: String,
}

/// A map with everything on it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapDetail {
    pub map: Map,
    pub tiles: MapTiles,
    pub tokens: Vec<Token>,
    pub pins: Vec<Pin>,
    pub areas: Vec<Area>,
    /// Entities that tokens and pins point to, so the canvas can show names and images.
    pub entities: Vec<EntitySummary>,
}

/// The panel below the map: the Place and what links to it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapPanel {
    pub place: EntitySummary,
    pub body: Option<Doc>,
    pub quests: Vec<EntitySummary>,
    pub notes: Vec<EntitySummary>,
}

/// A map that went away.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MapRef {
    pub map_id: String,
}

/// A token, pin or area that went away.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ItemRef {
    pub map_id: String,
    pub id: String,
}

/// Payload of the `map://changed` event, sent after each committed map write.
/// `EncounterUpdated` carries every token a combat write changed plus the encounter counters.
/// `Reloaded` follows undo and redo: refetch the open map.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", content = "data")]
pub enum MapChange {
    MapUpdated(Map),
    MapRemoved(MapRef),
    TokenUpserted(Token),
    TokenRemoved(ItemRef),
    PinUpserted(Pin),
    PinRemoved(ItemRef),
    AreaUpserted(Area),
    AreaRemoved(ItemRef),
    EncounterUpdated(EncounterDelta),
    /// A fog operation, drawn live; undo and redo send `FogOp::Reset`.
    FogChanged(FogChange),
    Reloaded,
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    fn grid(f: impl FnOnce(&mut Grid)) -> Grid {
        let mut g = Grid::default();
        f(&mut g);
        g
    }

    #[rstest]
    #[case::defaults(Grid::default(), true)]
    #[case::zero_size(grid(|g| g.size = 0.0), false)]
    #[case::nan_offset(grid(|g| g.offset_x = f64::NAN), false)]
    #[case::huge_offset(grid(|g| g.offset_x = 3.2e299), false)]
    #[case::tiny_cells(grid(|g| g.size = 1e-300), false)]
    #[case::huge_cells(grid(|g| g.size = 1e7), false)]
    #[case::opacity_high(grid(|g| g.opacity = 1.1), false)]
    #[case::opacity_negative(grid(|g| g.opacity = -0.1), false)]
    #[case::short_color(grid(|g| g.color = "#fff".into()), false)]
    #[case::no_hash(grid(|g| g.color = "e7ce92".into()), false)]
    #[case::not_hex(grid(|g| g.color = "#e7ce9z".into()), false)]
    fn validates_the_grid(#[case] grid: Grid, #[case] ok: bool) {
        assert_eq!(grid.validate().is_ok(), ok);
    }

    #[rstest]
    #[case(1.0, true)]
    #[case(0.0, false)]
    #[case(1e9, false)]
    #[case(f64::INFINITY, false)]
    fn validates_the_viewport_zoom(#[case] zoom: f64, #[case] ok: bool) {
        let viewport = Viewport {
            x: 0.0,
            y: 0.0,
            zoom,
        };
        assert_eq!(viewport.validate().is_ok(), ok);
    }

    fn token(size: u8, x: f64) -> TokenInput {
        TokenInput {
            entity_id: None,
            label: None,
            x,
            y: 0.0,
            size,
            alignment: Alignment::Neutral,
            hidden: false,
        }
    }

    #[rstest]
    #[case(1, 0.0, true)]
    #[case(4, 10.5, true)]
    #[case(0, 0.0, false)]
    #[case(5, 0.0, false)]
    #[case(1, f64::NAN, false)]
    #[case(1, 1e300, false)]
    fn validates_tokens(#[case] size: u8, #[case] x: f64, #[case] ok: bool) {
        assert_eq!(token(size, x).validate().is_ok(), ok);
    }

    fn pin(f: impl FnOnce(&mut PinInput)) -> PinInput {
        let mut p = PinInput {
            kind: PinKind::Pin,
            x: 1.0,
            y: 2.0,
            color: BoxColor::Blue,
            label: None,
            body: None,
            target_entity_id: None,
            target_map_id: None,
            icon: None,
            scale: 1.0,
            hidden: false,
        };
        f(&mut p);
        p
    }

    fn link(f: impl FnOnce(&mut PinInput)) -> PinInput {
        pin(|p| {
            p.kind = PinKind::Link;
            p.target_map_id = Some("m".into());
            f(p);
        })
    }

    #[rstest]
    #[case::plain(pin(|_| {}), true)]
    #[case::entity_target(pin(|p| p.target_entity_id = Some("e".into())), true)]
    #[case::map_target(pin(|p| p.target_map_id = Some("m".into())), true)]
    #[case::both_targets(pin(|p| { p.target_entity_id = Some("e".into()); p.target_map_id = Some("m".into()); }), false)]
    #[case::link_with_map(link(|_| {}), true)]
    #[case::link_without_map_yet(pin(|p| p.kind = PinKind::Link), true)]
    #[case::link_with_entity(link(|p| p.target_entity_id = Some("e".into())), false)]
    #[case::zero_scale(pin(|p| p.scale = 0.0), false)]
    #[case::huge_scale(pin(|p| p.scale = 1e9), false)]
    #[case::far_away(pin(|p| p.x = 1e300), false)]
    #[case::slug_icon(pin(|p| p.icon = Some("door-open-2".into())), true)]
    #[case::link_icon(link(|p| p.icon = Some("stairs".into())), true)]
    #[case::upper_icon(pin(|p| p.icon = Some("Door".into())), false)]
    #[case::empty_icon(pin(|p| p.icon = Some(String::new())), false)]
    #[case::long_icon(pin(|p| p.icon = Some("a".repeat(49))), false)]
    fn validates_pins(#[case] input: PinInput, #[case] ok: bool) {
        assert_eq!(input.validate().is_ok(), ok);
    }

    #[rstest]
    #[case(10.0, 10.0, true)]
    #[case(0.0, 10.0, false)]
    #[case(10.0, -1.0, false)]
    #[case(1e300, 1.0, false)]
    fn validates_areas(#[case] w: f64, #[case] h: f64, #[case] ok: bool) {
        let area = AreaInput {
            rect: Rect {
                x: 0.0,
                y: 0.0,
                w,
                h,
            },
            body: None,
        };
        assert_eq!(area.validate().is_ok(), ok);
    }

    #[test]
    fn enums_round_trip_through_text() {
        assert_eq!(to_text(&MapKind::World).unwrap(), "world");
        assert_eq!(from_text::<PinKind>("link").unwrap(), PinKind::Link);
        assert!(from_text::<PinKind>("door").is_err());
        assert!(to_text(&Grid::default()).is_err());
    }
}
