# Design tokens

## Summary

The app's look is "Terminal Precision": a near-black, high-contrast surface with one signal-green accent and monospace accents for code and chrome. Every colour, spacing step, type size, shadow and motion curve comes from a named CSS custom property, so a new surface picks up the same palette instead of a copied hex value. The app is dark only.

## Where

- [index.css](../../../src/index.css): the `:root` token block at the top, plus the named shadows and motion tokens.
- [design-tokens.md](../../../docs/design-tokens.md): the reference catalogue (surfaces, interactive states, motion, categorical hues).
- [utils.ts](../../../src/lib/utils.ts): `cn()`, the class merger used with these tokens in the app shell.

## How it works

Tokens are grouped into colour (backgrounds, borders, text, accent, danger), spacing (`--space-xs` to `--space-2xl`), type scale, elevation (`--shadow-popover`, `--shadow-modal`, `--shadow-context-menu`) and motion (`--duration-*`, `--ease-*`). The shadcn bridge reads the same tokens and maps them onto shadcn's semantic names, see [shadcn-bridge](shadcn-bridge.md).

Surfaces are a fixed mapping from role to tokens. The sidebar and modals use `--bg-raised`, the editor and app background use `--bg-base`, and hover uses `--bg-hover`. The full table is in [design-tokens.md](../../../docs/design-tokens.md#surface-catalogue).

## Invariants and gotchas

- Use the token, never a hex literal, in new CSS. The callout tip colour is the only palette change from the original set (teal, not green), because green now means the accent.
- `--accent` is the brand green. shadcn's own `--accent` means "hover background", so the bridge does not use that name, see [shadcn-bridge](shadcn-bridge.md).
- The `.block-handle-menu` shadow is a fourth, smaller shadow that no token covers. It is a known gap, not drift that was silently fixed.
- Light mode is out of scope. Do not add a `.dark` toggle.

## Why

The earlier app used ad hoc hex values and emoji or text buttons, so every new surface drifted. Named tokens give one place to retune the palette. Headings use the system sans rather than monospace, because a note app shows hundreds of headings a day and monospace hurts scanning. The design choices and the rejected alternatives are in [visual-design-system-design](../../../docs/specs/visual-design-system-design.md). The build steps are in [visual-design-system](../../../docs/plans/visual-design-system.md).

## Tests

CSS has no unit test. Check a token change by eye with the `ui-preview` skill, then run `npm run typecheck` and `npm run lint` if TSX changed. The link check runs in `npm test` through [wiki.test.ts](../../../src/lib/wiki.test.ts).
