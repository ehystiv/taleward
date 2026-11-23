//! Fog of war: an 8-bit coverage mask (255 = covered) of a map, scaled down so its long side is
//! at most `MAX_SIDE` pixels. Operations are the deltas sent to both windows.
use crate::domain::map::Rect;
use crate::error::AppError;
use base64::prelude::{Engine, BASE64_STANDARD};
use image::codecs::png::{CompressionType, FilterType, PngEncoder};
use image::{ExtendedColorType, ImageEncoder, ImageFormat};
use serde::{Deserialize, Serialize};
use specta::Type;

/// Longest side of a fog mask, in pixels.
pub const MAX_SIDE: u32 = 2048;
/// Points accepted by one `fog_stroke_add` call.
const MAX_POINTS: usize = 4096;
const COVERED: u8 = 255;

fn invalid(message: &str) -> AppError {
    AppError::InvalidInput(message.into())
}

/// Whether a brush or rectangle covers or reveals.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum FogMode {
    Cover,
    Reveal,
}

impl FogMode {
    fn value(self) -> u8 {
        match self {
            Self::Cover => COVERED,
            Self::Reveal => 0,
        }
    }
}

/// A point in map pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Type)]
#[serde(deny_unknown_fields)]
pub struct FogPoint {
    pub x: f64,
    pub y: f64,
}

/// A brush stroke segment list: round brush of `radius` map pixels along `points`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FogStroke {
    pub points: Vec<FogPoint>,
    pub radius: f64,
    pub mode: FogMode,
}

impl FogStroke {
    /// Checks the brush size and the points.
    pub fn validate(&self) -> Result<(), AppError> {
        let finite = self
            .points
            .iter()
            .all(|p| p.x.is_finite() && p.y.is_finite());
        if self.points.is_empty() || self.points.len() > MAX_POINTS || !finite {
            return Err(invalid("the stroke needs 1 to 4096 finite points"));
        }
        if !self.radius.is_finite() || self.radius <= 0.0 {
            return Err(invalid("the brush radius must be positive"));
        }
        Ok(())
    }
}

/// A rectangle that covers or reveals.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FogRect {
    pub rect: Rect,
    pub mode: FogMode,
}

impl FogRect {
    /// Checks that the rectangle is finite and has a positive size.
    pub fn validate(&self) -> Result<(), AppError> {
        let r = &self.rect;
        let finite = [r.x, r.y, r.w, r.h].iter().all(|v| v.is_finite());
        if !finite || r.w <= 0.0 || r.h <= 0.0 {
            return Err(invalid("the fog rectangle needs a positive size"));
        }
        Ok(())
    }
}

/// One change of a fog mask, as drawn. `Reset` follows undo and redo: refetch the mask.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", content = "data")]
pub enum FogOp {
    Stroke(FogStroke),
    Rect(FogRect),
    /// Covers or reveals the whole map.
    Fill(FogMode),
    Reset,
}

/// A fog change of a map, sent to the windows.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FogChange {
    pub map_id: String,
    pub op: FogOp,
}

/// A whole mask for the initial load of a window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FogMaskData {
    pub width: u32,
    pub height: u32,
    /// Mask pixels per map pixel (at most 1).
    pub scale: f64,
    /// Grayscale PNG, 255 = covered.
    pub png_base64: String,
}

/// The coverage mask of one map.
#[derive(Debug, Clone, PartialEq)]
pub struct FogMask {
    pub width: u32,
    pub height: u32,
    pub scale: f64,
    data: Vec<u8>,
}

/// Mask size and scale for a map of the given size.
fn layout(map_width: u32, map_height: u32) -> (u32, u32, f64) {
    let scale = (f64::from(MAX_SIDE) / f64::from(map_width.max(map_height))).min(1.0);
    let side = |n: u32| ((f64::from(n) * scale).ceil() as u32).max(1);
    (side(map_width), side(map_height), scale)
}

impl FogMask {
    /// A mask with nothing covered.
    pub fn revealed(map_width: u32, map_height: u32) -> Self {
        let (width, height, scale) = layout(map_width, map_height);
        Self {
            data: vec![0; width as usize * height as usize],
            width,
            height,
            scale,
        }
    }

    /// Reads a PNG written by `to_png`; it must match the mask size of the map.
    pub fn from_png(bytes: &[u8], map_width: u32, map_height: u32) -> Result<Self, AppError> {
        let gray = image::load_from_memory_with_format(bytes, ImageFormat::Png)
            .map_err(|e| AppError::Io(format!("unreadable fog mask: {e}")))?
            .into_luma8();
        let (width, height, scale) = layout(map_width, map_height);
        if gray.dimensions() != (width, height) {
            return Err(AppError::Io("the fog mask does not fit the map".into()));
        }
        Ok(Self {
            data: gray.into_raw(),
            width,
            height,
            scale,
        })
    }

    /// Grayscale PNG of the mask; uniform areas compress to a few KB, which keeps undo snapshots small.
    pub fn to_png(&self) -> Result<Vec<u8>, AppError> {
        let mut out = vec![];
        PngEncoder::new_with_quality(&mut out, CompressionType::Default, FilterType::NoFilter)
            .write_image(&self.data, self.width, self.height, ExtendedColorType::L8)
            .map_err(|e| AppError::Io(e.to_string()))?;
        Ok(out)
    }

    /// The mask as sent to a window.
    pub fn to_data(&self) -> Result<FogMaskData, AppError> {
        Ok(FogMaskData {
            width: self.width,
            height: self.height,
            scale: self.scale,
            png_base64: BASE64_STANDARD.encode(self.to_png()?),
        })
    }

    /// Whether the mask pixel under a map point is covered; outside the map nothing is.
    pub fn covered_at(&self, x: f64, y: f64) -> bool {
        let (px, py) = (x * self.scale, y * self.scale);
        if px < 0.0 || py < 0.0 || px >= f64::from(self.width) || py >= f64::from(self.height) {
            return false;
        }
        self.data[py as usize * self.width as usize + px as usize] == COVERED
    }

    /// Applies an operation drawn by the GM; `Reset` changes nothing.
    pub fn apply(&mut self, op: &FogOp) {
        match op {
            FogOp::Stroke(s) => self.stroke(&s.points, s.radius, s.mode),
            FogOp::Rect(r) => self.rect(&r.rect, r.mode),
            FogOp::Fill(mode) => self.data.fill(mode.value()),
            FogOp::Reset => {}
        }
    }

    /// Paints a capsule (a round brush dragged along each segment); one point paints a dot.
    fn stroke(&mut self, points: &[FogPoint], radius: f64, mode: FogMode) {
        let r = (radius * self.scale).max(0.5);
        let scale = self.scale;
        let at = |p: &FogPoint| (p.x * scale, p.y * scale);
        match points {
            [only] => self.capsule(at(only), at(only), r, mode),
            _ => points
                .windows(2)
                .for_each(|w| self.capsule(at(&w[0]), at(&w[1]), r, mode)),
        }
    }

    fn capsule(&mut self, a: (f64, f64), b: (f64, f64), r: f64, mode: FogMode) {
        let clamp = |v: f64, max: u32| v.clamp(0.0, f64::from(max)) as usize;
        let x0 = clamp((a.0.min(b.0) - r).floor(), self.width);
        let x1 = clamp((a.0.max(b.0) + r).ceil(), self.width);
        let y0 = clamp((a.1.min(b.1) - r).floor(), self.height);
        let y1 = clamp((a.1.max(b.1) + r).ceil(), self.height);
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let len2 = dx * dx + dy * dy;
        let value = mode.value();
        for y in y0..y1 {
            for x in x0..x1 {
                let (px, py) = (x as f64 + 0.5 - a.0, y as f64 + 0.5 - a.1);
                let t = if len2 == 0.0 {
                    0.0
                } else {
                    ((px * dx + py * dy) / len2).clamp(0.0, 1.0)
                };
                let (ex, ey) = (px - t * dx, py - t * dy);
                if ex * ex + ey * ey <= r * r {
                    self.data[y * self.width as usize + x] = value;
                }
            }
        }
    }

    fn rect(&mut self, rect: &Rect, mode: FogMode) {
        let clamp = |v: f64, max: u32| v.clamp(0.0, f64::from(max)) as usize;
        let x0 = clamp((rect.x * self.scale).floor(), self.width);
        let x1 = clamp(((rect.x + rect.w) * self.scale).ceil(), self.width);
        let y0 = clamp((rect.y * self.scale).floor(), self.height);
        let y1 = clamp(((rect.y + rect.h) * self.scale).ceil(), self.height);
        for y in y0..y1 {
            let row = y * self.width as usize;
            self.data[row + x0..row + x1].fill(mode.value());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    fn pt(x: f64, y: f64) -> FogPoint {
        FogPoint { x, y }
    }

    fn stroke(points: Vec<FogPoint>, radius: f64, mode: FogMode) -> FogOp {
        FogOp::Stroke(FogStroke {
            points,
            radius,
            mode,
        })
    }

    fn rect(x: f64, y: f64, w: f64, h: f64, mode: FogMode) -> FogOp {
        FogOp::Rect(FogRect {
            rect: Rect { x, y, w, h },
            mode,
        })
    }

    #[rstest]
    #[case(100, 100, 100, 100, 1.0)]
    #[case(2048, 1000, 2048, 1000, 1.0)]
    #[case(8000, 8000, 2048, 2048, 0.256)]
    #[case(8000, 4000, 2048, 1024, 0.256)]
    #[case(1, 8000, 1, 2048, 0.256)]
    fn scales_the_long_side_down_to_2048(
        #[case] w: u32,
        #[case] h: u32,
        #[case] mask_w: u32,
        #[case] mask_h: u32,
        #[case] scale: f64,
    ) {
        let mask = FogMask::revealed(w, h);

        assert_eq!((mask.width, mask.height), (mask_w, mask_h));
        assert!((mask.scale - scale).abs() < 1e-9);
    }

    #[test]
    fn a_new_mask_covers_nothing() {
        assert!(!FogMask::revealed(100, 100).covered_at(50.0, 50.0));
    }

    #[rstest]
    #[case::on_the_path(50.0, 50.0, true)]
    #[case::inside_the_brush(50.0, 58.0, true)]
    #[case::beyond_the_brush(50.0, 70.0, false)]
    #[case::past_the_end_cap(5.0, 50.0, false)]
    fn a_stroke_covers_a_capsule_around_its_segment(
        #[case] x: f64,
        #[case] y: f64,
        #[case] covered: bool,
    ) {
        let mut mask = FogMask::revealed(100, 100);

        mask.apply(&stroke(
            vec![pt(20.0, 50.0), pt(80.0, 50.0)],
            10.0,
            FogMode::Cover,
        ));

        assert_eq!(mask.covered_at(x, y), covered);
    }

    #[test]
    fn a_single_point_paints_a_dot() {
        let mut mask = FogMask::revealed(100, 100);

        mask.apply(&stroke(vec![pt(50.0, 50.0)], 5.0, FogMode::Cover));

        assert!(mask.covered_at(50.0, 50.0));
        assert!(!mask.covered_at(60.0, 50.0));
    }

    #[test]
    fn reveal_strokes_clear_covered_pixels() {
        let mut mask = FogMask::revealed(100, 100);
        mask.apply(&FogOp::Fill(FogMode::Cover));

        mask.apply(&stroke(vec![pt(50.0, 50.0)], 5.0, FogMode::Reveal));

        assert!(!mask.covered_at(50.0, 50.0));
        assert!(mask.covered_at(10.0, 10.0));
    }

    #[test]
    fn strokes_use_map_pixels_on_a_scaled_mask() {
        let mut mask = FogMask::revealed(8000, 8000);

        mask.apply(&stroke(vec![pt(4000.0, 4000.0)], 100.0, FogMode::Cover));

        assert!(mask.covered_at(4000.0, 4000.0));
        assert!(mask.covered_at(4090.0, 4000.0));
        assert!(!mask.covered_at(4200.0, 4000.0));
    }

    #[test]
    fn strokes_off_the_map_are_clipped() {
        let mut mask = FogMask::revealed(100, 100);

        mask.apply(&stroke(
            vec![pt(-500.0, -500.0), pt(-400.0, -400.0)],
            5.0,
            FogMode::Cover,
        ));

        assert_eq!(mask, FogMask::revealed(100, 100));
    }

    #[rstest]
    #[case::inside(30.0, 30.0, true)]
    #[case::edge_pixel(10.0, 10.0, true)]
    #[case::outside(9.0, 30.0, false)]
    #[case::past_the_far_edge(50.0, 30.0, false)]
    fn a_rectangle_fills_its_area(#[case] x: f64, #[case] y: f64, #[case] covered: bool) {
        let mut mask = FogMask::revealed(100, 100);

        mask.apply(&rect(10.0, 10.0, 40.0, 40.0, FogMode::Cover));

        assert_eq!(mask.covered_at(x, y), covered);
    }

    #[test]
    fn a_reveal_rectangle_clears_part_of_a_covered_map() {
        let mut mask = FogMask::revealed(100, 100);
        mask.apply(&FogOp::Fill(FogMode::Cover));

        mask.apply(&rect(0.0, 0.0, 20.0, 20.0, FogMode::Reveal));

        assert!(!mask.covered_at(5.0, 5.0));
        assert!(mask.covered_at(50.0, 50.0));
    }

    #[test]
    fn fill_and_reset() {
        let mut mask = FogMask::revealed(10, 10);

        mask.apply(&FogOp::Fill(FogMode::Cover));
        mask.apply(&FogOp::Reset);
        assert!(mask.covered_at(5.0, 5.0));

        mask.apply(&FogOp::Fill(FogMode::Reveal));
        assert_eq!(mask, FogMask::revealed(10, 10));
    }

    #[test]
    fn covered_at_ignores_points_outside_the_map() {
        let mut mask = FogMask::revealed(10, 10);
        mask.apply(&FogOp::Fill(FogMode::Cover));

        assert!(!mask.covered_at(-1.0, 5.0));
        assert!(!mask.covered_at(5.0, 10.0));
    }

    #[test]
    fn png_round_trips() {
        let mut mask = FogMask::revealed(300, 200);
        mask.apply(&stroke(
            vec![pt(100.0, 100.0), pt(200.0, 150.0)],
            20.0,
            FogMode::Cover,
        ));

        let back = FogMask::from_png(&mask.to_png().unwrap(), 300, 200).unwrap();

        assert_eq!(back, mask);
    }

    #[rstest]
    #[case::not_a_png(b"nope".to_vec(), 100, 100)]
    #[case::wrong_size(FogMask::revealed(50, 50).to_png().unwrap(), 100, 100)]
    fn rejects_bad_pngs(#[case] bytes: Vec<u8>, #[case] w: u32, #[case] h: u32) {
        assert!(matches!(
            FogMask::from_png(&bytes, w, h),
            Err(AppError::Io(_))
        ));
    }

    #[test]
    fn a_mostly_uniform_2048_snapshot_is_small() {
        let mut mask = FogMask::revealed(2048, 2048);
        mask.apply(&FogOp::Fill(FogMode::Cover));
        mask.apply(&stroke(
            vec![pt(500.0, 500.0), pt(900.0, 700.0)],
            60.0,
            FogMode::Reveal,
        ));

        assert!(mask.to_png().unwrap().len() < 100_000);
    }

    #[test]
    fn to_data_carries_the_png_as_base64() {
        let data = FogMask::revealed(100, 50).to_data().unwrap();

        let png = BASE64_STANDARD.decode(&data.png_base64).unwrap();
        assert_eq!((data.width, data.height, data.scale), (100, 50, 1.0));
        assert_eq!(FogMask::from_png(&png, 100, 50).unwrap().width, 100);
    }

    #[rstest]
    #[case::ok(vec![pt(1.0, 2.0)], 5.0, true)]
    #[case::no_points(vec![], 5.0, false)]
    #[case::nan_point(vec![pt(f64::NAN, 0.0)], 5.0, false)]
    #[case::zero_radius(vec![pt(1.0, 1.0)], 0.0, false)]
    #[case::infinite_radius(vec![pt(1.0, 1.0)], f64::INFINITY, false)]
    #[case::too_many(vec![pt(1.0, 1.0); 4097], 5.0, false)]
    fn validates_strokes(#[case] points: Vec<FogPoint>, #[case] radius: f64, #[case] ok: bool) {
        let s = FogStroke {
            points,
            radius,
            mode: FogMode::Cover,
        };

        assert_eq!(s.validate().is_ok(), ok);
    }

    #[rstest]
    #[case(10.0, 10.0, true)]
    #[case(0.0, 10.0, false)]
    #[case(f64::NAN, 10.0, false)]
    fn validates_rectangles(#[case] w: f64, #[case] h: f64, #[case] ok: bool) {
        let r = FogRect {
            rect: Rect {
                x: 0.0,
                y: 0.0,
                w,
                h,
            },
            mode: FogMode::Reveal,
        };

        assert_eq!(r.validate().is_ok(), ok);
    }
}
