//! Image-based receipt printing. Cheap Arabic thermal printers can't shape or
//! connect Arabic letters in text mode, so we RENDER the receipt to a 1-bit
//! monochrome bitmap and send it as an ESC/POS raster image (GS v 0). Works on
//! any ESC/POS printer regardless of code-page support.
//!
//! Two bundled fonts are used per glyph: a modern Latin sans (Inter) for
//! English text/digits, and Amiri for Arabic (it includes the presentation
//! forms our shaper emits). A tiny line markup controls layout:
//!   - first line `#!doc:ltr` or `#!doc:rtl` sets table/text direction (default rtl)
//!   - a line may start with `#!<flags> ` where flags ∈ b(old) c(enter) l(eft)
//!     r(ight) h(=big header, implies bold+center)
//!   - a TAB-separated line is a table row (columns)
//!   - `[hr]`, or a run of '=' / '-', draws a horizontal rule

use fontdue::{Font, FontSettings};
use std::sync::OnceLock;

/// Printable width of an 80mm thermal printer at 203 dpi, in dots.
pub const WIDTH: usize = 576;

const AMIRI: &[u8] = include_bytes!("../assets/Amiri-Regular.ttf");
const INTER: &[u8] = include_bytes!("../assets/Inter-Regular.ttf");
/// Brand logo printed at the top of the customer receipt (see `[logo]` markup).
const LOGO: &[u8] = include_bytes!("../assets/king.png");

/// Target logo width on the receipt, in dots (centered). Height is proportional.
const LOGO_WIDTH: usize = 280;

/// The bundled logo decoded once to (width, height, grayscale ink coverage
/// where 255 = full black ink), already scaled to `LOGO_WIDTH`.
/// Handles RGBA transparency (transparent background stays white) and boosts
/// contrast so metallic/gold logos print crisply on 1-bit thermal paper.
fn logo() -> &'static (usize, usize, Vec<u8>) {
    static L: OnceLock<(usize, usize, Vec<u8>)> = OnceLock::new();
    L.get_or_init(|| {
        match image::load_from_memory(LOGO) {
            Ok(img) => {
                let rgba = img.to_rgba8();
                let (w0, h0) = (rgba.width().max(1), rgba.height().max(1));
                let target_w = LOGO_WIDTH.min(WIDTH - 24) as u32;
                let target_h = ((h0 as f32) * (target_w as f32 / w0 as f32)).round().max(1.0) as u32;
                let scaled = image::imageops::resize(&rgba, target_w, target_h, image::imageops::FilterType::Triangle);
                let ink: Vec<u8> = scaled
                    .pixels()
                    .map(|p| {
                        let [r, g, b, a] = p.0;
                        if a < 25 {
                            return 0;
                        }
                        let lum = 0.299 * r as f32 + 0.587 * g as f32 + 0.114 * b as f32;
                        let alpha_f = a as f32 / 255.0;
                        let boosted = ((255.0 - lum) * 2.2 + 95.0).clamp(0.0, 255.0);
                        (boosted * alpha_f).round().clamp(0.0, 255.0) as u8
                    })
                    .collect();
                (target_w as usize, target_h as usize, ink)
            }
            Err(_) => (0, 0, Vec::new()),
        }
    })
}

fn amiri() -> &'static Font {
    static F: OnceLock<Font> = OnceLock::new();
    F.get_or_init(|| Font::from_bytes(AMIRI, FontSettings::default()).expect("Amiri"))
}
fn inter() -> &'static Font {
    static F: OnceLock<Font> = OnceLock::new();
    F.get_or_init(|| Font::from_bytes(INTER, FontSettings::default()).expect("Inter"))
}

fn is_arabic(c: char) -> bool {
    matches!(c, '\u{0600}'..='\u{06FF}' | '\u{FB50}'..='\u{FEFF}')
}
/// Arabic renders a bit smaller than Latin at the same px, so scale it up to
/// visually balance mixed lines.
const AR_SCALE: f32 = 1.14;

fn font_for(c: char) -> &'static Font {
    if is_arabic(c) {
        amiri()
    } else {
        inter()
    }
}
fn size_for(c: char, px: f32) -> f32 {
    if is_arabic(c) {
        px * AR_SCALE
    } else {
        px
    }
}

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------

struct Canvas {
    w: usize,
    h: usize,
    px: Vec<u8>,
}
impl Canvas {
    fn new(w: usize, h: usize) -> Self {
        Canvas { w, h, px: vec![0; w * h] }
    }
    fn blend(&mut self, x: i32, y: i32, v: u8) {
        if x >= 0 && y >= 0 && (x as usize) < self.w && (y as usize) < self.h {
            let i = y as usize * self.w + x as usize;
            self.px[i] = self.px[i].max(v);
        }
    }
    /// Draw a rectangle outline of the given thickness.
    fn rect(&mut self, left: i32, top: i32, right: i32, bottom: i32, thick: i32) {
        for t in 0..thick {
            for x in left..=right {
                self.blend(x, top + t, 255);
                self.blend(x, bottom - t, 255);
            }
            for y in top..=bottom {
                self.blend(left + t, y, 255);
                self.blend(right - t, y, 255);
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Align {
    Left,
    Center,
    Right,
}

/// Total advance width of a shaped string at base size `px` (mixed fonts).
fn text_width(text: &str, px: f32) -> f32 {
    text.chars()
        .map(|c| font_for(c).metrics(c, size_for(c, px)).advance_width)
        .sum()
}

/// Draw a shaped string left-to-right starting at `start_x`, baseline `baseline`.
fn draw_text(canvas: &mut Canvas, text: &str, px: f32, start_x: f32, baseline: f32, bold: bool) {
    let mut pen = start_x;
    for c in text.chars() {
        let f = font_for(c);
        let sz = size_for(c, px);
        let (m, bitmap) = f.rasterize(c, sz);
        if m.width > 0 && m.height > 0 {
            let gx = (pen + m.xmin as f32).round() as i32;
            let gy = (baseline - (m.height as f32 + m.ymin as f32)).round() as i32;
            for row in 0..m.height {
                for col in 0..m.width {
                    let v = bitmap[row * m.width + col];
                    if v > 0 {
                        canvas.blend(gx + col as i32, gy + row as i32, v);
                        if bold {
                            // Faux-bold: overprint one pixel to the right.
                            canvas.blend(gx + col as i32 + 1, gy + row as i32, v);
                        }
                    }
                }
            }
        }
        pen += m.advance_width;
    }
}

// ---------------------------------------------------------------------------
// Line parsing
// ---------------------------------------------------------------------------

#[derive(Clone, Copy)]
struct Style {
    bold: bool,
    scale: f32,
    align: Option<Align>,
    /// Draw a border around the text (used to make e.g. a table number stand out).
    boxed: bool,
}
impl Default for Style {
    fn default() -> Self {
        Style { bold: false, scale: 1.0, align: None, boxed: false }
    }
}

/// Strip an optional `#!flags ` prefix and return (style, rest).
fn parse_style(line: &str) -> (Style, String) {
    let mut st = Style::default();
    if let Some(rest) = line.strip_prefix("#!") {
        if let Some(sp) = rest.find(' ') {
            let flags = &rest[..sp];
            let content = &rest[sp + 1..];
            for ch in flags.chars() {
                match ch {
                    'b' => st.bold = true,
                    'c' => st.align = Some(Align::Center),
                    'l' => st.align = Some(Align::Left),
                    'r' => st.align = Some(Align::Right),
                    'h' => {
                        st.bold = true;
                        st.scale = 1.7;
                        if st.align.is_none() {
                            st.align = Some(Align::Center);
                        }
                    }
                    's' => st.scale = 1.35, // subtitle-ish (bigger)
                    'x' => st.boxed = true, // draw a border around the text
                    _ => {}
                }
            }
            return (st, content.to_string());
        }
    }
    (st, line.to_string())
}

enum Kind {
    Blank,
    Rule,
    /// Solid black bar across ticket width (used for cancellation tickets)
    BlackBar,
    /// The bundled brand logo, drawn centered.
    Image,
    Text(String),
    Columns(Vec<String>),
}

fn classify(raw: &str) -> (Style, Kind) {
    let (st, body) = parse_style(raw.trim_end_matches(['\r', '\n']));
    let t = body.trim();
    if t.is_empty() {
        return (st, Kind::Blank);
    }
    if t == "[black_bar]" || t == "[cancel_bar]" {
        return (st, Kind::BlackBar);
    }
    if t == "[logo]" {
        return (st, Kind::Image);
    }
    if t == "[hr]" || (t.len() >= 3 && (t.chars().all(|c| c == '=') || t.chars().all(|c| c == '-'))) {
        return (st, Kind::Rule);
    }
    if body.contains('\t') {
        let cells = body
            .split('\t')
            .map(|c| crate::arabic::shape_for_display(c.trim()))
            .collect();
        return (st, Kind::Columns(cells));
    }
    (st, Kind::Text(crate::arabic::shape_for_display(t)))
}

fn column_fracs(n: usize) -> Vec<f32> {
    match n {
        2 => vec![0.72, 0.28],
        3 => vec![0.52, 0.16, 0.32],
        4 => vec![0.40, 0.18, 0.20, 0.22],
        _ => vec![1.0 / n as f32; n],
    }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

/// Render a receipt to a monochrome bitmap; returns (width, height, packed 1bpp).
pub fn render_receipt(content: &str) -> (usize, usize, Vec<u8>) {
    let margin: f32 = 12.0;
    let usable = WIDTH as f32 - margin * 2.0;

    // Leading directives: document direction and an optional compact mode
    // (smaller font + tighter line spacing, used for prep bons so a ticket with
    // many items stays short).
    let mut rtl = true;
    let mut compact = false;
    let mut raw_lines: Vec<&str> = content.split('\n').collect();
    while let Some(first) = raw_lines.first() {
        match first.trim() {
            "#!doc:ltr" => { rtl = false; raw_lines.remove(0); }
            "#!doc:rtl" => { rtl = true; raw_lines.remove(0); }
            "#!compact" => { compact = true; raw_lines.remove(0); }
            _ => break,
        }
    }

    let base_px: f32 = if compact { 28.0 } else { 30.0 };
    let base_lh: f32 = if compact { 36.0 } else { 40.0 };

    // Pre-classify to compute total height (variable per-line by scale).
    let parsed: Vec<(Style, Kind)> = raw_lines.iter().map(|l| classify(l)).collect();
    let logo_h = logo().1 as f32;
    // Extra vertical padding inside a boxed line so the border never touches the
    // glyphs (Arabic ascenders/descenders are tall).
    const BOX_VPAD: f32 = 12.0;
    let line_height = |st: &Style, k: &Kind| -> f32 {
        match k {
            Kind::Blank => base_lh * 0.5,
            Kind::Image => logo_h + 12.0,
            Kind::BlackBar => 38.0,
            _ if st.boxed => base_px * st.scale * 1.15 + BOX_VPAD * 2.0,
            _ => base_lh * st.scale,
        }
    };
    let total_h: f32 = parsed.iter().map(|(st, k)| line_height(st, k)).sum();
    let height = (total_h + margin * 2.0).ceil() as usize;
    let mut canvas = Canvas::new(WIDTH, height.max(1));

    let mut y = margin;
    for (st, kind) in &parsed {
        let px = base_px * st.scale;
        let lh = line_height(st, kind);
        // Boxed lines drop the baseline so the text sits centered with padding
        // above and below; everything else uses the usual baseline.
        let baseline = if st.boxed { y + BOX_VPAD + px * 0.85 } else { y + px * 0.82 };
        match kind {
            Kind::Blank => {}
            Kind::BlackBar => {
                let bar_h = 30.0;
                let y_start = (y + (lh - bar_h) * 0.5).max(0.0) as i32;
                let y_end = y_start + bar_h as i32;
                // Full width of the receipt so cancellation is immediately unmistakable
                for ry in y_start..y_end {
                    for rx in 0..(WIDTH as i32) {
                        canvas.blend(rx, ry, 255);
                    }
                }
            }
            Kind::Image => {
                let (lw, lh_px, ink) = logo();
                if *lw > 0 && *lh_px > 0 {
                    let x0 = ((WIDTH - lw) / 2) as i32;
                    let y0 = (y + 6.0) as i32;
                    for row in 0..*lh_px {
                        for col in 0..*lw {
                            let v = ink[row * lw + col];
                            if v > 0 {
                                canvas.blend(x0 + col as i32, y0 + row as i32, v);
                            }
                        }
                    }
                }
            }
            Kind::Rule => {
                let ry = (y + lh * 0.5) as i32;
                for x in (margin as i32)..((WIDTH as f32 - margin) as i32) {
                    canvas.blend(x, ry, 255);
                    canvas.blend(x, ry + 1, 255);
                }
            }
            Kind::Text(shaped) => {
                let mut size = px;
                let mut w = text_width(shaped, size);
                while w > usable && size > 12.0 {
                    size -= 1.0;
                    w = text_width(shaped, size);
                }
                let align = st.align.unwrap_or(if rtl { Align::Right } else { Align::Left });
                let x = match align {
                    Align::Left => margin,
                    Align::Center => margin + (usable - w) / 2.0,
                    Align::Right => WIDTH as f32 - margin - w,
                };
                let x = x.max(margin);
                if st.boxed {
                    // A border hugging the text (with padding), for emphasis.
                    let pad = 12.0;
                    let left = (x - pad).max(margin - 2.0) as i32;
                    let right = (x + w + pad).min(WIDTH as f32 - margin + 2.0) as i32;
                    let top = (y + 3.0) as i32;
                    let bottom = (y + lh - 3.0) as i32;
                    canvas.rect(left, top, right, bottom, 3);
                }
                draw_text(&mut canvas, shaped, size, x, baseline, st.bold);
            }
            Kind::Columns(cells) => {
                let n = cells.len();
                let fracs = column_fracs(n);
                // Walk cells in data order; place them right→left (rtl) or
                // left→right (ltr). cell[0] is the "primary" (item) column.
                let mut cursor = if rtl { WIDTH as f32 - margin } else { margin };
                for (j, cell) in cells.iter().enumerate() {
                    let cw = usable * fracs[j];
                    let (cell_left, cell_right) = if rtl {
                        (cursor - cw, cursor)
                    } else {
                        (cursor, cursor + cw)
                    };
                    let mut size = px;
                    let mut w = text_width(cell, size);
                    while w > cw - 4.0 && size > 11.0 {
                        size -= 1.0;
                        w = text_width(cell, size);
                    }
                    // Primary column hugs the reading edge; last column the far
                    // edge; middle columns centered.
                    let x = if j == 0 {
                        if rtl { cell_right - w } else { cell_left }
                    } else if j == n - 1 {
                        if rtl { cell_left } else { cell_right - w }
                    } else {
                        cell_left + (cw - w) / 2.0
                    };
                    draw_text(&mut canvas, cell, size, x.max(margin), baseline, st.bold);
                    cursor = if rtl { cell_left } else { cell_right };
                }
            }
        }
        y += lh;
    }

    (WIDTH, canvas.h, pack_1bpp(&canvas))
}

fn pack_1bpp(canvas: &Canvas) -> Vec<u8> {
    let bpr = (canvas.w + 7) / 8;
    let mut out = vec![0u8; bpr * canvas.h];
    for y in 0..canvas.h {
        for x in 0..canvas.w {
            if canvas.px[y * canvas.w + x] >= 128 {
                out[y * bpr + (x / 8)] |= 0x80 >> (x % 8);
            }
        }
    }
    out
}

/// Wrap a packed 1-bpp bitmap into an ESC/POS raster job (init + GS v 0 + cut).
pub fn escpos_raster(width: usize, height: usize, bits: &[u8]) -> Vec<u8> {
    let bpr = (width + 7) / 8;
    let mut out = Vec::with_capacity(bits.len() + 64);
    out.extend_from_slice(b"\x1B\x40"); // ESC @ init
    let mut y = 0;
    while y < height {
        let band = (height - y).min(255);
        out.extend_from_slice(&[
            0x1D, 0x76, 0x30, 0x00,
            (bpr & 0xFF) as u8, ((bpr >> 8) & 0xFF) as u8,
            (band & 0xFF) as u8, ((band >> 8) & 0xFF) as u8,
        ]);
        out.extend_from_slice(&bits[y * bpr..(y + band) * bpr]);
        y += band;
    }
    out.extend_from_slice(b"\n\n\n\n\x1D\x56\x01"); // feed + partial cut
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn save_png(name: &str, sample: &str) {
        let (w, h, bits) = render_receipt(sample);
        let bpr = (w + 7) / 8;
        let mut img = image::GrayImage::new(w as u32, h as u32);
        for yy in 0..h {
            for xx in 0..w {
                let bit = (bits[yy * bpr + xx / 8] >> (7 - (xx % 8))) & 1;
                img.put_pixel(xx as u32, yy as u32, image::Luma([if bit == 1 { 0 } else { 255 }]));
            }
        }
        img.save(name).unwrap();
    }

    #[test]
    fn preview_king_receipt() {
        let s1 = "#!doc:ltr
[logo]
#!cs الملك للطباعة
[hr]
#!b Order #8491\tCASH
Date\t2026/12/04 5:25 pm
Cashier\tأحمد
[hr]
#!b ITEM\tQTY\tTOTAL
[hr]
بانر عادي متر مربع (80.00)\t3\t240.00
كروت شخصية 100 كارت (120.00)\t2\t240.00
استيكر فينيل (60.00)\t1\t60.00
[hr]
Subtotal\t540.00
Discount (10%)\t-54.00
Tax (14%)\t68.04
#!bs TOTAL\t554.04 EGP
[hr]
#!c شكراً لتعاملكم معنا
[hr]
#!c فاقوس. شارع الدروس. أمام فرع اتصالات
#!c بجوار مدرسة المنشأة
#!bc 01061514136";
        save_png("../../receipt_sample_1.png", s1);

        let s2 = "#!doc:ltr
[logo]
#!cs الملك للطباعة
#!c COPY
[hr]
#!b Order #—\tINSTAPAY
Date\t2026/12/04 5:40 pm
Cashier\tمحمد
Note\tبانر 3×2 متر مع تركيب حلقات
[hr]
#!b ITEM\tQTY\tTOTAL
[hr]
بانر دبل فيس (110.00)\t6\t660.00
حلقات كبس نحاس (2.50)\t12\t30.00
تصميم جرافيك (150.00)\t1\t150.00
[hr]
Subtotal\t840.00
#!bs TOTAL\t840.00 EGP
[hr]
#!c شكراً لتعاملكم معنا
[hr]
#!c فاقوس. شارع الدروس. أمام فرع اتصالات
#!c بجوار مدرسة المنشأة
#!bc 01061514136";
        save_png("../../receipt_sample_2.png", s2);
    }
}
