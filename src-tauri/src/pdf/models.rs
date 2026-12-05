use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfPage {
    pub index: usize,
    pub path: String,
    pub width: u32,
    pub height: u32,
}

/// One image extracted from a Markdown-mode import, not yet written to
/// disk — `import_pdf_markdown` has no note to write a `.assets/` sidecar
/// into (see the design spec's Background), so the frontend writes this via
/// the existing `write_note_asset` and substitutes `placeholder` in the
/// returned Markdown for the real path it gets back.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingImage {
    pub placeholder: String,
    pub mime: String,
    pub data: Vec<u8>,
}

/// An image on a slide, a candidate for conversion to a diagram. `placeholder`
/// names the `PendingImage` holding its bytes; the box is in PDF points.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlideFigure {
    pub slide: usize,
    pub placeholder: String,
    pub left: f32,
    pub bottom: f32,
    pub right: f32,
    pub top: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMarkdownImport {
    pub markdown: String,
    pub images: Vec<PendingImage>,
    /// 1-based slide numbers with no usable text layer (only filled when the
    /// import asks for slide anchors).
    pub flagged_slides: Vec<usize>,
    /// The images of each slide (only filled when the import asks for slide
    /// anchors).
    pub figures: Vec<SlideFigure>,
}
