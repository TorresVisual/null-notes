# Dialogs

## Summary

Every modal in the app (Settings, Task view, template picker, shortcuts, the graph view, the error log, the export and import dialogs) has the same frame: a centred card over a dimmed backdrop, a header with a title and a close button, a scrollable body and an optional footer. The frame is shared, so a new dialog looks like the others and needs no new styling.

## Where

- [dialog.tsx](../../../src/components/ui/dialog.tsx): `Dialog` and `DialogContent`, which supply the overlay, centring and focus trap.
- [index.css](../../../src/index.css): `.settings-panel` and its parts (`.settings-panel-header`, `-body`, `-footer`, `-close`, `--lg`), and the `surface-in` keyframes.
- Examples: [ErrorLogDialog.tsx](../../../src/components/ErrorLogDialog.tsx), [ExportPdfDialog.tsx](../../../src/components/ExportPdfDialog.tsx), [CloneWorkspaceDialog.tsx](../../../src/components/CloneWorkspaceDialog.tsx).

## How it works

`DialogContent` from the shadcn bridge renders the overlay, positions the card and handles Escape and focus. Its children are plain markup that uses the `.settings-panel` classes for the card chrome. The card's background, border and `--shadow-modal` come from those classes, not from Tailwind utilities.

`surface-in` animates each dialog's outer class on entrance. A dialog's outer class has to be listed in that keyframe selector list, or it appears without the animation.

Inside the card, rows and lists add only the CSS they need. The chrome is reused, not reinvented.

## Invariants and gotchas

- A class name with no rule in [index.css](../../../src/index.css) renders as unstyled text, with no error. Grep `index.css` for every class a new dialog uses before calling it done.
- Register a new dialog's outer class in the `surface-in` selector list.
- Padding and gaps on new rows are the usual miss. Check them against an existing row by screenshot, not by whether the class exists.
- On mobile the header title needs `flex: 1` under `[data-shell='mobile']`. Several dialogs have one of these overrides, so copy it when a new dialog shows on a phone.
- Do not add a second card chrome. Use `.settings-panel` or one of its size variants.

## Why

Before the shadcn shell, each dialog had its own chrome and drifted apart. Keeping one card style means a palette or shadow change reaches every dialog at once. The Radix dialog supplies the focus trap and Escape behaviour that the older overlays did not have. The original reasoning is in the bridge section of [design-tokens.md](../../../docs/design-tokens.md#the-shadcnui-token-bridge-p10) and in [visual-design-system-design](../../../docs/specs/visual-design-system-design.md).

## Tests

Dialogs have unit tests, for example [ErrorLogDialog.test.tsx](../../../src/components/ErrorLogDialog.test.tsx) and [ExportPdfDialog.test.tsx](../../../src/components/ExportPdfDialog.test.tsx). These check behaviour, not styling. Run `npm test`. For the look, use the `ui-preview` skill and compare against an existing dialog.
