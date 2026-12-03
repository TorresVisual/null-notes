# Overlays, toasts and loading states

## Summary

Only one modal overlay is open at a time, and Escape always closes it. Actions you wait on (importing a PDF, creating a note from a template) confirm with a short toast. Opening a workspace or a note shows that it is loading.

## Where

- [useOverlayManager.ts](../../../src/hooks/useOverlayManager.ts): the single `activeOverlay` value and the one Escape listener.
- [toast.ts](../../../src/store/toast.ts), [ToastStack.tsx](../../../src/components/ToastStack.tsx).
- `folderLoading` in [workspace.ts](../../../src/store/workspace.ts), and the `.spin` class in [index.css](../../../src/index.css).
- Dialog chrome: [dialogs.md](dialogs.md).

## How it works

`useOverlayManager` holds `activeOverlay: OverlayKind | null`, a closed union of the nine backdrop-style modals (search, switcher, settings, shortcuts, template, graph, task, review, formula sheet). Opening one replaces the active one, so stacking cannot happen. One `window` keydown listener handles Escape.

`showToast(message)` pushes onto a store list and each entry sets its own removal timer at push time. `ToastStack` is always mounted and reads the store, the same way the prompt dialog does. `folderLoading` disables the open-workspace buttons and shows "Opening…" while a workspace loads, copying the import button's "Importing…" convention. Note opening shows a spinner next to its text.

## Invariants and gotchas

- Do not recompute toast timers in a component effect. A new toast would reset every existing timer.
- Toasts join the existing `surface-in` animation list rather than adding a second entrance. The blanket reduced-motion rule covers them and the spinner.
- The prompt dialog, docked panels (terminal, outline) and inline banners are not in `OverlayKind`. They are exclusive already, not modal, or not backdrop dialogs, and folding them in would create two sources of truth.
- A component-level Escape handler on a modal is dead weight once the hook owns Escape. Remove it, do not leave a second path.
- Git auto-commit deliberately has no toast. It already shows the tab-bar chip, and it is a background action you did not just click.

## Why

Settings had no Escape handling, and pressing `?` right after stacked the shortcuts overlay on top of it, because nine independent booleans had no shared rule. One value makes exclusivity true by construction instead of something to remember. Import and template creation were the two actions with no acknowledgment at all. Workspace open had no loading signal. The shared Button, Dialog and Input extraction the audit flagged was kept out as separate work.

Sources: [product-completion-pass-design.md](../../specs/product-completion-pass-design.md) (WS1, WS2), [overlay-exclusivity.md](../../plans/overlay-exclusivity.md), [toast-acknowledgment-layer.md](../../plans/toast-acknowledgment-layer.md).

## Tests

- `npx vitest run src/hooks/useOverlayManager.test.ts src/store/toast.test.ts src/components/ToastStack.test.tsx src/components/OverlayHardening.test.tsx`.
