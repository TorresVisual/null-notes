# Spike #285: lecture-note quality on three lecture PDFs

`node run.mjs [model] [first] [last]` (default `haiku 1 20`). Per slide: `pdftotext` text → note section (Haiku, `claude -p --tools ""`, recipe from #284) → second Haiku call lists claims the slide does not support. Output in `out/`: `<pdf>.haiku.md` (the notes, for you to rate) and `<pdf>.haiku.fidelity.json` (slide text, note, check result per slide).

PDFs (slides 1-20 each, from `notes/lecture_slides/`): `WTH2` (German, maths), `con2026_02_Number_Representation` (English, diagrams), `lac_02_slides` (English, logic).

## Run 1 (Haiku, text only)

| PDF | slides | noted | skipped | flagged | errors | cost |
|---|---|---|---|---|---|---|
| WTH2 | 20 | 17 | 3 | 2 | 0 | $0.050 |
| con2026 Number Representation | 20 | 16 | 4 | 5 | 0 | $0.054 |
| lac_02 | 20 | 18 | 2 | 1 | 0 | $0.049 |

About $0.0025 per slide for note plus check. German stayed German, LaTeX maths came through.

## Error categories seen (my reading, before your rating)

- **Padding, not errors:** a restated "Kernaussagen" block after the content, a `# Title` heading repeated under the section heading, "Offene Frage" notes on slides that only pose a question. Prompt fix, not a model-tier issue.
- **Mild invention:** a gloss the slide never states ("Ziehen ohne Zurücklegen: die Urne ändert sich"), terms like "Ergebnisraum" added for Ω. Real but small; the checker caught both.
- **Diagram slides lose the diagram:** con2026 slides 16-18 are two's-complement ring figures. Text alone gives "+0 to +7, ?" and the note and checker both guess around it (5 of 6 con2026 flags). These need the slide image (#284: stream-json image input works).
- **Checker noise:** flags like "slide doesn't say what ∧ means" are pedantic. Some real catches, some false alarms, so the comparison needs a severity field or a pass that drops "omitted" findings.

## Verdict (pending your ratings)

Haiku is good enough for text-heavy slides, German included, at negligible cost. Go on the fidelity comparison with the slide image attached for slides whose text is short or figure-heavy. No-go on text-only for diagram slides. Rate the three `.md` files and say if a stronger tier is needed.

## Run 2 (Haiku, slide images in, grouped, language fixed)

Changes after your feedback: slides with the same title are one block (max 6 slides, one call each); slide PNGs go in beside the text and figures are redrawn as Mermaid or a table; the language is detected once per PDF and stated in the prompt. The German switch in run 1 was on the sparse con2026 slides 16-18, where the prompt gave no language.

| PDF | language | slides | blocks | flagged | cost |
|---|---|---|---|---|---|
| WTH2 | German | 20 | 6 | 0 | $0.024 |
| con2026 | English | 20 | 19 | 11 | $0.072 |
| lac_02 | English | 20 | 6 | 3 | $0.024 |

Open: lac slides 3-5 ("Learning Outcomes") were skipped as agenda though they carry content; "Slide 3" became a heading; ring figures come out as a linear Mermaid chain, not a circle; con2026 slide 20 is flagged for wrong/distorted content.
