//! Pulls the character geometry out of a PDF's text layer.
//!
//! Kept deliberately thin: everything it does is translate pdfium's types into
//! the plain [`CharBox`](super::layout::CharBox) values that
//! [`layout`](super::layout) reasons about. All the judgement lives there,
//! where it can be tested without the native library.

use super::columns;
use super::layout::{self, CharBox};
use super::models;
use super::parens;
use super::rules::{self, RuleBox};
use anyhow::Result;
use std::path::Path;

/// How much of a page's area must carry text before it is worth converting.
/// Below this the page is a scan — an image with, at most, a stray label — and
/// P4-2 routes it to Pages mode rather than producing a garbled note.
pub const MIN_CHARS_PER_PAGE: usize = 20;

/// No real glyph in any document this pipeline has been run against is ever
/// set this small; pdfium's own layout filler (CR/LF markers, paragraph and
/// word-gap padding) consistently measures 1.0pt regardless of the
/// surrounding text's real size.
const LAYOUT_FILLER_MAX_SIZE: f32 = 1.5;

/// Whether a character this small is pdfium's own layout filler rather than a
/// real, if tiny, glyph.
///
/// Deliberately **not** based on an empty `font_name()`. That used to be the
/// signal, and held for the first document this pipeline was built against —
/// but a font name is producer-dependent: one real PDF's actual body-text
/// font reports an empty name too, through no fault of its own, and that
/// version of the check silently discarded every word of prose in it.
fn is_layout_filler(font_size: f32) -> bool {
    font_size <= LAYOUT_FILLER_MAX_SIZE
}

#[derive(Debug, Clone)]
pub struct ExtractedImage {
    /// PNG-encoded bytes, ready to write to disk as-is.
    pub data: Vec<u8>,
    pub left: f32,
    pub bottom: f32,
    pub right: f32,
    pub top: f32,
}

#[derive(Debug, Clone)]
pub struct ExtractedPage {
    pub index: usize,
    pub chars: Vec<CharBox>,
    pub images: Vec<ExtractedImage>,
    /// The horizontal rules this page draws — a fraction bar is one, and is
    /// the only record that the row above and below it are a numerator and a
    /// denominator. See [`super::rules`].
    pub rules: Vec<RuleBox>,
}

impl ExtractedPage {
    pub fn is_effectively_empty(&self) -> bool {
        self.chars
            .iter()
            .filter(|c| !c.ch.is_whitespace())
            .take(MIN_CHARS_PER_PAGE)
            .count()
            < MIN_CHARS_PER_PAGE
    }
}

/// Renders every page's text layer, with images interleaved into reading
/// order, to Markdown, one document. Images are referenced by placeholder
/// — see `pdf::models::PendingImage`.
pub fn pages_to_markdown(pages: &[ExtractedPage]) -> models::PdfMarkdownImport {
    pages_to_markdown_with(pages, false)
}

/// With `slide_anchors`, every page — blank ones too, so numbers match the
/// PDF's — opens with a `<!--sN-->` comment that `[[Lecture#sN]]` jumps to.
pub fn pages_to_markdown_with(
    pages: &[ExtractedPage],
    slide_anchors: bool,
) -> models::PdfMarkdownImport {
    let mut chunks: Vec<String> = Vec::new();
    let mut pending: Vec<models::PendingImage> = Vec::new();
    let mut next_placeholder = 0usize;

    let mut flagged_slides: Vec<usize> = Vec::new();
    let mut figures: Vec<models::SlideFigure> = Vec::new();

    for (page_number, page) in (1..).zip(pages) {
        if slide_anchors {
            chunks.push(format!("<!--s{page_number}-->"));
            if page.is_effectively_empty() {
                flagged_slides.push(page_number);
            }
        }
        let regions = columns::segment_regions(&page.chars);

        if regions.is_empty() {
            // No text on this page at all. An ordinary blank page has no
            // images either and is skipped, unchanged from today — but a
            // page that is *entirely* one large figure (no text layer of
            // its own) still has images worth keeping rather than silently
            // losing an entire page's content.
            if page.images.is_empty() {
                continue;
            }
            let image_refs = take_images_as_refs(&page.images, &mut pending, &mut next_placeholder);
            record_figures(
                &mut figures,
                slide_anchors,
                page_number,
                &page.images,
                &image_refs,
            );
            let markdown = layout::chars_rules_and_images_to_markdown(&[], &[], &image_refs);
            if !markdown.trim().is_empty() {
                chunks.push(markdown.trim_end().to_string());
            }
            continue;
        }

        let region_bounds: Vec<(f32, f32)> =
            regions.iter().map(|r| layout::row_x_extent(r)).collect();
        let mut images_by_region: Vec<Vec<&ExtractedImage>> = vec![Vec::new(); regions.len()];
        for img in &page.images {
            let center_x = (img.left + img.right) / 2.0;
            if let Some((best_index, _)) =
                region_bounds.iter().enumerate().min_by(|(_, a), (_, b)| {
                    x_distance(center_x, a)
                        .partial_cmp(&x_distance(center_x, b))
                        .unwrap_or(std::cmp::Ordering::Equal)
                })
            {
                images_by_region[best_index].push(img);
            }
        }

        for ((region, bounds), imgs) in regions.iter().zip(&region_bounds).zip(images_by_region) {
            let owned: Vec<ExtractedImage> = imgs.into_iter().cloned().collect();
            let image_refs = take_images_as_refs(&owned, &mut pending, &mut next_placeholder);
            record_figures(
                &mut figures,
                slide_anchors,
                page_number,
                &owned,
                &image_refs,
            );
            let region_rules = columns::rules_for_region(&page.rules, *bounds);
            let markdown =
                layout::chars_rules_and_images_to_markdown(region, &region_rules, &image_refs);
            if !markdown.trim().is_empty() {
                chunks.push(markdown.trim_end().to_string());
            }
        }
    }

    let mut markdown = chunks.join("\n\n");
    if !markdown.is_empty() {
        markdown.push('\n');
    }
    models::PdfMarkdownImport {
        markdown,
        images: pending,
        flagged_slides,
        figures,
    }
}

/// `images` and `refs` are parallel, as `take_images_as_refs` returns them.
fn record_figures(
    figures: &mut Vec<models::SlideFigure>,
    slide_anchors: bool,
    slide: usize,
    images: &[ExtractedImage],
    refs: &[layout::ImageRef],
) {
    if !slide_anchors {
        return;
    }
    figures.extend(images.iter().zip(refs).map(|(img, r)| models::SlideFigure {
        slide,
        placeholder: r.placeholder.clone(),
        left: img.left,
        bottom: img.bottom,
        right: img.right,
        top: img.top,
    }));
}

/// Plain per-page text for search indexing — Pages-mode notes have no
/// Markdown body of their own to index, so this is the only route their
/// content has into FTS. Deliberately stops at `group_lines`: word/line
/// spacing, nothing more. No column ordering, no maths reconstruction, no
/// figure handling — those exist to make `pages_to_markdown` readable prose,
/// which a search index doesn't need.
///
/// Every page, including the last, ends in a form feed (`pdftotext`'s
/// convention) so `commands::pdf::find_page` can recover page numbers; a
/// sidecar with no form feed predates that and carries no page boundaries.
pub fn pages_to_text(pages: &[ExtractedPage]) -> String {
    pages
        .iter()
        .map(|page| {
            let lines = layout::group_lines(&page.chars)
                .iter()
                .map(|line| line.text())
                .collect::<Vec<_>>()
                .join("\n");
            format!("{lines}\u{c}")
        })
        .collect()
}

/// Distance from `x` to the nearest edge of `bounds` — `0.0` when `x` falls
/// inside it. Used to assign an image that doesn't cleanly land inside any
/// single multi-column region (e.g. one spanning a gutter) to whichever
/// region is closest, rather than dropping it.
fn x_distance(x: f32, bounds: &(f32, f32)) -> f32 {
    let (x0, x1) = *bounds;
    if x < x0 {
        x0 - x
    } else if x > x1 {
        x - x1
    } else {
        0.0
    }
}

/// Converts a page's raw extracted images into placeholder-tagged
/// `layout::ImageRef`s, pushing each one's bytes onto `pending` (the list
/// `pages_to_markdown` ultimately returns) as it goes.
fn take_images_as_refs(
    images: &[ExtractedImage],
    pending: &mut Vec<models::PendingImage>,
    next_placeholder: &mut usize,
) -> Vec<layout::ImageRef> {
    images
        .iter()
        .map(|img| {
            let placeholder = format!("pdf-image://{next_placeholder}");
            *next_placeholder += 1;
            pending.push(models::PendingImage {
                placeholder: placeholder.clone(),
                mime: "image/png".to_string(),
                data: img.data.clone(),
            });
            layout::ImageRef {
                placeholder,
                alt: String::new(),
                left: img.left,
                right: img.right,
                y: (img.top + img.bottom) / 2.0,
            }
        })
        .collect()
}

pub fn extract_pages(pdf_path: &Path) -> Result<Vec<ExtractedPage>> {
    #[cfg(feature = "pdf-native")]
    {
        extract_pages_native(pdf_path)
    }
    #[cfg(not(feature = "pdf-native"))]
    {
        anyhow::bail!(
            "PDF text extraction requires the pdf-native feature: {:?}",
            pdf_path
        )
    }
}

/// A real (non-filler) glyph pdfium could only decode to a control-range
/// codepoint, most often a ligature (`ff`/`fi`/`ffi`) or a symbol-font
/// placeholder with no `ToUnicode` entry. Kept raw for a maths face —
/// `latex.rs`'s per-family glyph identification (`is_integral`, `is_oint`,
/// ...) needs the original fallback value to recognize a symbol-font
/// placeholder the same way it already recognizes printable ones like `'Z'`
/// or `'H'`. Collapsed to `U+FFFD` for body text, where the letters it
/// actually represents are producer- and font-specific and unsafe to guess.
fn resolve_fallback_char(
    value: char,
    family: super::maths::Family,
    hyphenation_break: bool,
) -> char {
    if !hyphenation_break && value.is_control() && !family.is_maths() {
        '\u{FFFD}'
    } else {
        value
    }
}

/// Some documents' own font data decodes `ß` (germandbls) as `ÿ` (U+00FF) —
/// confirmed via `text_object().font()` to be the font's own encoding, not an
/// artifact of this extraction path (see `TODO.md`). The font carries no name
/// to key a per-document fix off of, so this can't be scoped tighter than "any
/// body-text `ÿ`" — but `ÿ` has no legitimate occurrence in this app's actual
/// content (German or English CS lecture notes), so treating every body-text
/// `ÿ` as this misdecode is a safe, deliberate substitution, not a guess.
fn correct_known_font_misdecode(value: char, family: super::maths::Family) -> char {
    if value == '\u{FF}' && !family.is_maths() {
        '\u{DF}'
    } else {
        value
    }
}

/// pdfium on Windows reports a character above U+FFFF (every maths italic
/// letter, `𝑝`, `𝜑`) as two entries, one per UTF-16 half, neither of which is a
/// `char` by itself. Returns nothing for the first half and the whole character
/// for the second.
fn decode_unit(unit: u32, pending_high: &mut Option<u16>) -> Option<char> {
    let high = pending_high.take();
    if (0xD800..0xDC00).contains(&unit) {
        *pending_high = u16::try_from(unit).ok();
        return None;
    }
    match (high, u16::try_from(unit)) {
        (Some(high), Ok(low @ 0xDC00..=0xDFFF)) => char::decode_utf16([high, low]).next()?.ok(),
        _ => char::from_u32(unit),
    }
}

#[cfg(feature = "pdf-native")]
fn extract_pages_native(pdf_path: &Path) -> Result<Vec<ExtractedPage>> {
    use pdfium_render::prelude::{PdfFontWeight, PdfPageObject, PdfPageObjectsCommon};

    let pdfium = super::renderer::bind_pdfium()?;
    let doc = pdfium.load_pdf_from_file(pdf_path, None)?;
    let mut pages = Vec::new();

    for (index, page) in doc.pages().iter().enumerate() {
        let text = page.text()?;
        let mut chars = Vec::new();

        let mut pending_high = None;

        for ch in text.chars().iter() {
            let Some(value) = decode_unit(ch.unicode_value(), &mut pending_high) else {
                continue;
            };
            // pdfium injects synthetic characters that describe the text
            // layer's own structure — CR/LF at every line end, plus filler
            // marking a paragraph or word gap. They are not merely useless
            // here (lines are grouped by geometry, not by markers): a row that
            // picks one up has its median font size dragged toward whatever
            // degenerate size the filler reports, which can collapse the
            // baseline tolerance and stop the row grouping anything at all.
            //
            // One control character is worth keeping. A word broken across a
            // line arrives as "…Entwicklungsstel", U+0002, "le" — pdfium
            // reports that U+0002 as `is_hyphen`, and it is the *only* record
            // that the two halves are one word. Nothing in the geometry says
            // so, and pdfium's line marker appears at every line end whether a
            // word was split or not. It becomes a soft hyphen for the layout
            // to reflow across.
            let hyphenation_break = ch.is_hyphen().unwrap_or(false);
            if !hyphenation_break && is_layout_filler(ch.scaled_font_size().value) {
                continue;
            }
            let font = ch.font_name();
            let family = super::maths::family_of(&font);
            // A real (non-filler) glyph pdfium cannot map to a genuine
            // Unicode value — confirmed, via both the per-character API used
            // here and the separate `FPDFText_GetBoundedText` path `dump.rs`
            // cross-checked it against, to be the same underdetermined
            // result rather than an artifact of this extraction path. Most
            // often a ligature (ff/fi/ffi) in a font whose ToUnicode CMap has
            // no entry for it. Which letters it actually represents is
            // producer- and font-specific — the same codepoint means
            // something else in a different document's font, exactly like
            // the `ß`/`∮` glyph-identity problems in `maths.rs`/`latex.rs` —
            // so guessing the letters is not safe here either, for body
            // text. A maths-face glyph is different: its raw fallback value
            // is kept (see `resolve_fallback_char`) so `latex.rs`'s
            // per-family glyph identification can recognize it, the same
            // way it already recognizes printable placeholders like `'Z'`.
            //
            // Dropping it outright, the previous behaviour, is worse than
            // showing the loss: the glyph vanishes but its geometric slot
            // does not, and the resulting gap reads to the space
            // synthesizer as an ordinary word boundary —
            // "Differentialgleichung" silently became the two perfectly
            // plausible words "Di erentialgleichung", with nothing to flag
            // the sentence as broken. Keeping it as U+FFFD keeps the glyph's
            // geometry in its row, so the word stays one word, and makes the
            // loss visible instead of silent.
            let value = correct_known_font_misdecode(
                resolve_fallback_char(value, family, hyphenation_break),
                family,
            );
            // loose_bounds covers the glyph's advance box rather than its inked
            // extent, which is what the space-detection gap logic needs — a
            // comma's tight bounds would leave a gap wide enough to fake a
            // space after every one.
            let Ok(bounds) = ch.loose_bounds() else {
                continue;
            };
            let Ok(origin_y) = ch.origin_y() else {
                continue;
            };

            chars.push(CharBox {
                ch: if hyphenation_break {
                    layout::SOFT_HYPHEN
                } else {
                    value
                },
                x: bounds.left().value,
                y: origin_y.value,
                width: bounds.width().value,
                top: bounds.top().value,
                bottom: bounds.bottom().value,
                family,
                font_size: ch.scaled_font_size().value,
                bold: matches!(
                    ch.font_weight(),
                    Some(PdfFontWeight::Weight700Bold)
                        | Some(PdfFontWeight::Weight800)
                        | Some(PdfFontWeight::Weight900)
                ) || ch.font_is_bold_reenforced(),
                italic: ch.font_is_italic(),
                fixed_pitch: ch.font_is_fixed_pitch(),
            });
        }

        let mut images = Vec::new();
        let mut rules = Vec::new();
        let mut outlines = Vec::new();
        for object in page.objects().iter() {
            match object {
                PdfPageObject::Image(ref image_object) => {
                    if let Some(extracted) = extract_image(image_object, &doc) {
                        images.push(extracted);
                    }
                }
                PdfPageObject::Path(ref path_object) => {
                    outlines.extend(extract_outlines(path_object));
                    if let Some(rule) = extract_rule(path_object) {
                        rules.push(rule);
                    }
                }
                _ => {}
            }
        }
        if rules.len() > rules::MAX_RULES_PER_PAGE {
            rules.clear();
        }
        parens::restore(&mut chars, &outlines);
        parens::settle_variants(&mut chars);

        pages.push(ExtractedPage {
            index,
            chars,
            images,
            rules,
        });
    }

    Ok(pages)
}

/// The closed shapes of a curved path, in page coordinates. Segment points are
/// in the path's own space, so they are fitted into its page `bounds()`.
#[cfg(feature = "pdf-native")]
fn extract_outlines(path: &pdfium_render::prelude::PdfPagePathObject) -> Vec<parens::Outline> {
    use pdfium_render::prelude::{PdfPageObjectCommon, PdfPathSegmentType, PdfPathSegments};

    let mut outlines: Vec<parens::Outline> = Vec::new();
    let mut curved = false;
    for segment in path.segments().iter() {
        curved |= segment.segment_type() == PdfPathSegmentType::BezierTo;
        let (x, y) = segment.point();
        match outlines.last_mut() {
            Some(outline) if segment.segment_type() != PdfPathSegmentType::MoveTo => {
                outline.push((x.value, y.value))
            }
            _ => outlines.push(vec![(x.value, y.value)]),
        }
    }
    let Ok(bounds) = path.bounds() else {
        return Vec::new();
    };
    if !curved {
        return Vec::new();
    }
    let points = || outlines.iter().flatten();
    let min_x = points().map(|p| p.0).fold(f32::MAX, f32::min);
    let max_x = points().map(|p| p.0).fold(f32::MIN, f32::max);
    let min_y = points().map(|p| p.1).fold(f32::MAX, f32::min);
    let max_y = points().map(|p| p.1).fold(f32::MIN, f32::max);
    let scale_x = bounds.width().value / (max_x - min_x).max(f32::EPSILON);
    let scale_y = bounds.height().value / (max_y - min_y).max(f32::EPSILON);
    let (left, bottom) = (bounds.left().value, bounds.bottom().value);
    for point in outlines.iter_mut().flatten() {
        *point = (
            left + (point.0 - min_x) * scale_x,
            bottom + (point.1 - min_y) * scale_y,
        );
    }
    outlines
}

/// One drawn path as a horizontal rule, or `None` when it isn't one.
///
/// Geometry comes from `bounds()` and never from `segments()`: pdfium reports
/// segment coordinates in the path's own object space (a full-width page rule
/// reads `0,0 → 595.3,0` whatever its position on the page), so they are
/// meaningless as page positions. The segments are read only to reject curves
/// — a Bezier's bounding box can be thin and wide while the shape itself is
/// nothing like a rule.
#[cfg(feature = "pdf-native")]
fn extract_rule(path: &pdfium_render::prelude::PdfPagePathObject) -> Option<RuleBox> {
    use pdfium_render::prelude::{PdfPageObjectCommon, PdfPathSegmentType, PdfPathSegments};

    if path
        .segments()
        .iter()
        .any(|segment| segment.segment_type() == PdfPathSegmentType::BezierTo)
    {
        return None;
    }

    let bounds = path.bounds().ok()?;
    rules::horizontal_rule(
        bounds.left().value,
        bounds.right().value,
        bounds.bottom().value,
        bounds.top().value,
    )
}

/// Pulls one embedded raster image's bytes and page bounds out of an image
/// page object. `None` — never an error — when pdfium can't decode this
/// particular image: one bad embedded image must not fail the whole
/// document, the same posture a bad equation already gets (it renders its
/// own KaTeX error rather than breaking the page around it).
///
/// `get_processed_bitmap` (not `get_raw_bitmap`) so filters, masks, and
/// object transforms applied to the image are accounted for — the same
/// bitmap-to-PNG path `renderer.rs`'s whole-page rasterization already
/// uses, for the same reason its own comment gives: building the PNG
/// through this crate's own `image` dependency, rather than pdfium-render's
/// optional (and separately-versioned) `image_api` feature, sidesteps a
/// PNG encoder that isn't compiled in by default under that feature.
#[cfg(feature = "pdf-native")]
fn extract_image(
    image_object: &pdfium_render::prelude::PdfPageImageObject,
    doc: &pdfium_render::prelude::PdfDocument,
) -> Option<ExtractedImage> {
    use pdfium_render::prelude::PdfPageObjectCommon;

    let bounds = image_object.bounds().ok()?;
    let bitmap = image_object.get_processed_bitmap(doc).ok()?;
    let (width, height) = (bitmap.width() as u32, bitmap.height() as u32);
    let rgba = bitmap.as_rgba_bytes();
    let img = image::RgbaImage::from_raw(width, height, rgba)?;

    let mut data = Vec::new();
    image::DynamicImage::ImageRgba8(img)
        .write_to(
            &mut std::io::Cursor::new(&mut data),
            image::ImageOutputFormat::Png,
        )
        .ok()?;

    Some(ExtractedImage {
        data,
        left: bounds.left().value,
        bottom: bounds.bottom().value,
        right: bounds.right().value,
        top: bounds.top().value,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_the_two_halves_of_a_character_above_the_bmp() {
        let mut pending = None;
        let text: String = [0xD835, 0xDC5D, 0x2227, 0xD835, 0xDF11]
            .into_iter()
            .filter_map(|unit| decode_unit(unit, &mut pending))
            .collect();

        assert_eq!(text, "𝑝∧𝜑");
    }

    // pdfium's own layout filler consistently measures 1.0pt in every
    // document seen; ordinary superscripts/subscripts still sit well above
    // this (a 12pt line's script is usually ~8pt), and body text can be
    // 8pt+ in a footnote or caption, so the cutoff has real headroom on
    // both sides.
    #[test]
    fn a_degenerate_size_is_layout_filler() {
        assert!(is_layout_filler(1.0));
        assert!(is_layout_filler(0.0));
    }

    #[test]
    fn ordinary_text_at_any_real_size_is_not_filler() {
        assert!(!is_layout_filler(7.97)); // a real subscript/superscript
        assert!(!is_layout_filler(11.96)); // ordinary body text
        assert!(!is_layout_filler(24.79)); // a heading
    }

    // The bug this guards: one real PDF's body-text font reported an empty
    // font_name() through pdfium for entirely legitimate prose, and a filter
    // keyed on font-name emptiness discarded every word of it. Size is the
    // only signal that told the two apart.
    #[test]
    fn an_empty_font_name_alone_is_not_evidence_of_filler() {
        assert!(
            !is_layout_filler(11.96),
            "a real 11.96pt glyph must never read as filler regardless of its font name"
        );
    }

    #[test]
    fn a_control_fallback_in_body_text_becomes_fffd() {
        assert_eq!(
            resolve_fallback_char('\u{2}', super::super::maths::Family::Text, false),
            '\u{FFFD}'
        );
    }

    #[test]
    fn a_control_fallback_in_a_maths_face_is_kept_raw() {
        assert_eq!(
            resolve_fallback_char('\u{2}', super::super::maths::Family::Extensible, false),
            '\u{2}'
        );
    }

    #[test]
    fn a_printable_fallback_is_never_touched_regardless_of_family() {
        assert_eq!(
            resolve_fallback_char('R', super::super::maths::Family::Extensible, false),
            'R'
        );
        assert_eq!(
            resolve_fallback_char('Z', super::super::maths::Family::Text, false),
            'Z'
        );
    }

    #[test]
    fn a_hyphenation_break_is_never_collapsed_even_if_control() {
        assert_eq!(
            resolve_fallback_char('\u{2}', super::super::maths::Family::Text, true),
            '\u{2}'
        );
    }

    #[test]
    fn a_body_text_yuml_is_corrected_to_eszett() {
        assert_eq!(
            correct_known_font_misdecode('\u{FF}', super::super::maths::Family::Text),
            '\u{DF}'
        );
    }

    #[test]
    fn a_maths_face_yuml_is_left_alone() {
        assert_eq!(
            correct_known_font_misdecode('\u{FF}', super::super::maths::Family::Italic),
            '\u{FF}'
        );
    }

    #[test]
    fn ordinary_characters_are_never_touched_by_the_misdecode_correction() {
        assert_eq!(
            correct_known_font_misdecode('a', super::super::maths::Family::Text),
            'a'
        );
    }

    fn char_at(ch: char, x: f32, y: f32) -> CharBox {
        CharBox {
            ch,
            x,
            y,
            width: 5.0,
            top: y + 7.5,
            bottom: y - 2.5,
            font_size: 10.0,
            bold: false,
            italic: false,
            fixed_pitch: false,
            family: super::super::maths::Family::Text,
        }
    }

    fn page_of(text: &str) -> ExtractedPage {
        ExtractedPage {
            index: 0,
            chars: text
                .chars()
                .enumerate()
                .map(|(i, c)| char_at(c, 72.0 + i as f32 * 5.0, 700.0))
                .collect(),
            images: Vec::new(),
            rules: Vec::new(),
        }
    }

    #[test]
    fn a_page_with_almost_no_text_reads_as_empty() {
        assert!(page_of("Fig. 1").is_effectively_empty());
        assert!(ExtractedPage {
            index: 0,
            chars: vec![],
            images: Vec::new(),
            rules: Vec::new()
        }
        .is_effectively_empty());
    }

    #[test]
    fn pages_to_text_ends_every_page_with_a_form_feed() {
        let pages = vec![page_of("first page"), page_of("second page")];
        assert_eq!(pages_to_text(&pages), "first page\u{c}second page\u{c}");
    }

    #[test]
    fn a_page_of_real_prose_does_not_read_as_empty() {
        assert!(
            !page_of("This is a real sentence with plenty of characters.").is_effectively_empty()
        );
    }

    // Whitespace is not content — a page of spaces is still a scan.
    #[test]
    fn whitespace_does_not_count_towards_the_text_threshold() {
        assert!(page_of(&" ".repeat(200)).is_effectively_empty());
    }

    #[test]
    fn pages_are_concatenated_into_one_document() {
        let pages = vec![
            page_of("First page text here."),
            page_of("Second page text."),
        ];

        let result = pages_to_markdown(&pages);

        assert_eq!(
            result.markdown,
            "First page text here.\n\nSecond page text.\n"
        );
        assert!(result.images.is_empty());
    }

    // Importing a PDF never decides it is an exercise sheet. Splitting is a
    // claim about what the document *is*, and only the reader can make it — a
    // lecture script or a paper would be rewritten just as readily. The
    // splitter lives in `crate::exercises` and runs from a command on the open
    // note; nothing in this module may call it.
    #[test]
    fn importing_a_numbered_document_does_not_turn_it_into_a_task_sheet() {
        let pages = vec![
            page_of("1. Berechnen Sie das Kurvenintegral."),
            page_of("2. Gegeben ist die komplexe Funktion."),
        ];

        let markdown = pages_to_markdown(&pages).markdown;

        assert!(!markdown.contains("## Task"), "import split it: {markdown}");
        assert!(
            !markdown.contains("### Solution"),
            "import scaffolded it: {markdown}"
        );
        assert!(markdown.contains("1. Berechnen Sie das Kurvenintegral."));
    }

    #[test]
    fn a_blank_page_does_not_leave_a_hole_in_the_document() {
        let pages = vec![
            page_of("Real content."),
            ExtractedPage {
                index: 1,
                chars: vec![],
                images: Vec::new(),
                rules: Vec::new(),
            },
            page_of("More content."),
        ];

        assert_eq!(
            pages_to_markdown(&pages).markdown,
            "Real content.\n\nMore content.\n"
        );
    }

    fn image_at(left: f32, bottom: f32, right: f32, top: f32) -> ExtractedImage {
        ExtractedImage {
            data: vec![1, 2, 3, 4],
            left,
            bottom,
            right,
            top,
        }
    }

    #[test]
    fn an_extracted_image_becomes_a_placeholder_and_a_pending_entry() {
        let mut page = page_of("some text on the page");
        page.images.push(image_at(72.0, 690.0, 300.0, 710.0));

        let result = pages_to_markdown(&[page]);

        assert_eq!(result.images.len(), 1);
        assert_eq!(result.images[0].mime, "image/png");
        assert_eq!(result.images[0].data, vec![1, 2, 3, 4]);
        assert!(
            result
                .markdown
                .contains(&format!("![]({})", result.images[0].placeholder)),
            "got: {}",
            result.markdown
        );
    }

    #[test]
    fn a_page_that_is_only_an_image_still_keeps_it() {
        let mut page = ExtractedPage {
            index: 0,
            chars: vec![],
            images: Vec::new(),
            rules: Vec::new(),
        };
        page.images.push(image_at(72.0, 690.0, 300.0, 710.0));

        let result = pages_to_markdown(&[page]);

        assert_eq!(result.images.len(), 1);
        assert!(result.markdown.contains("![]("), "got: {}", result.markdown);
    }

    #[test]
    fn slide_anchors_mark_every_page_once_including_blank_ones() {
        let blank = ExtractedPage {
            index: 1,
            chars: vec![],
            images: Vec::new(),
            rules: Vec::new(),
        };
        let pages = [
            page_of("first slide text"),
            blank,
            page_of("third slide text"),
        ];

        let anchored = pages_to_markdown_with(&pages, true).markdown;

        let anchors: Vec<&str> = anchored
            .lines()
            .filter(|l| l.starts_with("<!--s"))
            .collect();
        assert_eq!(anchors, ["<!--s1-->", "<!--s2-->", "<!--s3-->"]);
        assert_eq!(
            anchored
                .replace("<!--s1-->\n\n", "")
                .replace("<!--s2-->\n\n", "")
                .replace("<!--s3-->\n\n", ""),
            pages_to_markdown(&pages).markdown
        );
    }

    #[test]
    fn figures_are_listed_per_slide_only_with_anchors_and_leave_the_markdown_alone() {
        let mut first = page_of("first slide text");
        first.images.push(image_at(72.0, 690.0, 300.0, 710.0));
        let second = page_of("second slide text");
        let mut third = ExtractedPage {
            index: 2,
            chars: vec![],
            images: Vec::new(),
            rules: Vec::new(),
        };
        third.images.push(image_at(10.0, 20.0, 110.0, 220.0));
        let pages = [first, second, third];

        let anchored = pages_to_markdown_with(&pages, true);
        let slides: Vec<usize> = anchored.figures.iter().map(|f| f.slide).collect();
        assert_eq!(slides, [1, 3]);
        for figure in &anchored.figures {
            assert!(anchored
                .images
                .iter()
                .any(|i| i.placeholder == figure.placeholder));
        }
        assert_eq!(
            (anchored.figures[1].left, anchored.figures[1].top),
            (10.0, 220.0)
        );

        let plain = pages_to_markdown(&pages);
        assert!(plain.figures.is_empty());
        let stripped: String = anchored
            .markdown
            .lines()
            .filter(|l| !l.starts_with("<!--s"))
            .collect::<Vec<_>>()
            .join("\n");
        let plain_stripped: String = plain.markdown.lines().collect::<Vec<_>>().join("\n");
        assert_eq!(
            stripped.split_whitespace().collect::<Vec<_>>(),
            plain_stripped.split_whitespace().collect::<Vec<_>>()
        );
    }

    #[test]
    fn slides_without_usable_text_are_flagged_and_nothing_is_written_for_them() {
        let blank = ExtractedPage {
            index: 1,
            chars: vec![],
            images: Vec::new(),
            rules: Vec::new(),
        };
        let mostly_figure = page_of("Fig. 1");
        let pages = [
            page_of("a slide with plenty of real prose text"),
            blank,
            mostly_figure,
            page_of("another slide with plenty of prose"),
        ];

        let result = pages_to_markdown_with(&pages, true);

        assert_eq!(result.flagged_slides, [2, 3]);
        assert!(!result.markdown.contains("flagged"));
        assert!(pages_to_markdown(&pages).flagged_slides.is_empty());
    }

    #[test]
    fn a_page_with_no_text_and_no_images_produces_nothing() {
        let page = ExtractedPage {
            index: 0,
            chars: vec![],
            images: Vec::new(),
            rules: Vec::new(),
        };
        let result = pages_to_markdown(&[page]);
        assert_eq!(result.markdown, "");
        assert!(result.images.is_empty());
    }
}
