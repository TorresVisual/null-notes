//! PowerPoint draws a parenthesis that has grown past text size as a filled
//! outline, so it is in no text layer. This reads such an outline back into a
//! character. pdfium-free, like `rules.rs`.

use super::layout::CharBox;
use super::maths::Family;

pub type Outline = Vec<(f32, f32)>;

/// Inserts a `(` or `)` for every outline shaped like one that has text on its
/// inner side. The new glyph takes its baseline and size from that text.
pub fn restore(chars: &mut Vec<CharBox>, outlines: &[Outline]) {
    for outline in outlines {
        let Some((ch, left, right, bottom, top)) = read(outline) else {
            continue;
        };
        let gap = |c: &CharBox| {
            if ch == '(' {
                c.x - right
            } else {
                left - (c.x + c.width)
            }
        };
        let neighbour = chars
            .iter()
            .enumerate()
            .filter(|(_, c)| c.y >= bottom && c.y <= top)
            .filter(|(_, c)| gap(c) > -2.0 && gap(c) < top - bottom)
            .max_by(|(_, a), (_, b)| {
                a.font_size
                    .total_cmp(&b.font_size)
                    .then(gap(b).total_cmp(&gap(a)))
            });
        let Some((index, &inner)) = neighbour else {
            continue;
        };
        let paren = CharBox {
            ch,
            x: left,
            width: right - left,
            ..inner
        };
        chars.insert(if ch == '(' { index } else { index + 1 }, paren);
    }
}

/// A size-variant delimiter from a maths font arrives as an extensible-family
/// `(` or `)` followed by a variation selector, set on its own raised line.
/// Drops the selector and puts the parenthesis on the baseline of the text
/// beside it, so the row it belongs to stays whole.
pub fn settle_variants(chars: &mut Vec<CharBox>) {
    let is_selector = |c: &CharBox| ('\u{fe00}'..='\u{fe0f}').contains(&c.ch);
    let variants: Vec<usize> = (0..chars.len())
        .filter(|&i| {
            let c = &chars[i];
            c.family == Family::Extensible
                && matches!(c.ch, '(' | ')')
                && chars.get(i + 1).is_some_and(is_selector)
        })
        .collect();
    for &i in &variants {
        let paren = chars[i];
        let touching = |c: &CharBox| (c.x - (paren.x + paren.width)).max(paren.x - (c.x + c.width));
        let beside = chars
            .iter()
            .filter(|c| c.family != Family::Extensible && !c.ch.is_whitespace())
            .filter(|c| touching(c) < 1.5 && (c.y - paren.y).abs() < 3.0 * paren.font_size)
            .min_by(|a, b| (a.y - paren.y).abs().total_cmp(&(b.y - paren.y).abs()))
            .copied();
        if let Some(beside) = beside {
            chars[i] = CharBox {
                ch: paren.ch,
                x: paren.x,
                width: paren.width,
                ..beside
            };
        }
    }
    let mut index = 0;
    chars.retain(|c| {
        index += 1;
        !(is_selector(c) && variants.contains(&(index - 2)))
    });
}

/// The parenthesis an outline draws, with its left, right, bottom and top: a
/// tall thin crescent whose two tips sit on one side and whose middle bulges
/// to the other.
fn read(outline: &[(f32, f32)]) -> Option<(char, f32, f32, f32, f32)> {
    let (mut left, mut right) = (f32::MAX, f32::MIN);
    let (mut bottom, mut top) = (f32::MAX, f32::MIN);
    for &(x, y) in outline {
        (left, right) = (left.min(x), right.max(x));
        (bottom, top) = (bottom.min(y), top.max(y));
    }
    let (width, height) = (right - left, top - bottom);
    if !(10.0..=150.0).contains(&height) || !(0.08..=0.45).contains(&(width / height)) {
        return None;
    }
    let centre = (left + right) / 2.0;
    let side = |from: f32, to: f32| {
        let xs: Vec<bool> = outline
            .iter()
            .filter(|(_, y)| (from..=to).contains(&((y - bottom) / height)))
            .map(|&(x, _)| x > centre)
            .collect();
        let first = *xs.first()?;
        xs.iter().all(|&x| x == first).then_some(first)
    };
    let (low, middle, high) = (side(0.0, 0.03)?, side(0.4, 0.6)?, side(0.97, 1.0)?);
    if low != high || low == middle {
        return None;
    }
    Some((if middle { ')' } else { '(' }, left, right, bottom, top))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pdf::maths::Family;

    fn glyph(ch: char, x: f32) -> CharBox {
        CharBox {
            ch,
            x,
            y: 111.77,
            width: 10.0,
            top: 130.0,
            bottom: 106.0,
            font_size: 24.0,
            bold: false,
            italic: false,
            fixed_pitch: false,
            family: Family::Text,
        }
    }

    // Both outlines as PowerPoint wrote them around `𝑒 ∨ 𝑝`, thinned.
    fn open() -> Outline {
        vec![
            (289.22, 129.75),
            (289.54, 128.85),
            (285.48, 125.33),
            (284.16, 118.75),
            (285.48, 111.99),
            (289.22, 107.52),
            (283.96, 111.41),
            (282.13, 118.63),
            (283.96, 125.86),
        ]
    }

    fn close() -> Outline {
        vec![
            (341.50, 129.75),
            (346.76, 125.86),
            (348.59, 118.63),
            (346.76, 111.41),
            (341.50, 107.52),
            (341.22, 108.42),
            (345.25, 111.99),
            (346.56, 118.75),
            (345.25, 125.33),
        ]
    }

    fn text(chars: &[CharBox]) -> String {
        chars.iter().map(|c| c.ch).collect()
    }

    #[test]
    fn drawn_parentheses_return_around_the_text_they_enclose() {
        let mut chars = vec![glyph('=', 258.0), glyph('e', 290.0), glyph('p', 327.0)];

        restore(&mut chars, &[close(), open()]);

        assert_eq!(text(&chars), "=(ep)");
    }

    #[test]
    fn a_size_variant_delimiter_settles_onto_the_baseline_of_the_text_beside_it() {
        let variant = |ch: char, x: f32, y: f32, selector: char| {
            let base = CharBox {
                ch,
                x,
                y,
                family: Family::Extensible,
                ..glyph(ch, x)
            };
            [
                base,
                CharBox {
                    ch: selector,
                    ..base
                },
            ]
        };
        let mut chars = vec![glyph('y', 227.0)];
        chars.extend(variant('(', 233.5, 125.0, '\u{fe02}'));
        chars.push(glyph('R', 246.0));
        chars.push(glyph('x', 431.0));
        chars.extend(variant(')', 441.6, 125.0, '\u{fe02}'));

        settle_variants(&mut chars);

        assert_eq!(text(&chars), "y(Rx)");
        assert!(chars
            .iter()
            .all(|c| c.y == 111.77 && c.family == Family::Text));
    }

    #[test]
    fn a_circle_is_not_a_parenthesis() {
        let circle: Outline = (0..16)
            .map(|i| i as f32 * std::f32::consts::TAU / 16.0)
            .map(|a| (285.0 + 11.0 * a.cos(), 118.0 + 11.0 * a.sin()))
            .collect();
        let mut chars = vec![glyph('e', 297.0)];

        restore(&mut chars, &[circle]);

        assert_eq!(text(&chars), "e");
    }

    #[test]
    fn a_crescent_away_from_any_text_is_left_out() {
        let mut chars = vec![glyph('e', 600.0)];

        restore(&mut chars, &[open()]);

        assert_eq!(text(&chars), "e");
    }
}
