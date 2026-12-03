# Icons

## Summary

Buttons in the app shell use line icons instead of text glyphs: tree chevrons, tab close, the sidebar actions and the callout types. They come from one icon library at a 2px stroke, so they look alike across the shell. Each button keeps its text label or `aria-label`, so the icon adds meaning without replacing it.

## Where

- [package.json](../../../package.json): the `lucide-react` dependency.
- [TreeNode.tsx](../../../src/components/TreeNode.tsx): folder chevron and row actions.
- [TabBar.tsx](../../../src/components/TabBar.tsx): tab close and pin.
- [Callout.tsx](../../../src/editor/extensions/Callout.tsx): one icon per callout type.
- Dialogs such as [ExportPdfDialog.tsx](../../../src/components/ExportPdfDialog.tsx) and the canvas and base toolbars also import from the set.

## How it works

Each component imports the icons it needs from `lucide-react` and places them beside the existing label. Callouts map each type to one icon: `Info` for note, `Lightbulb` for tip, `TriangleAlert` for warning, `CircleX` for danger and `Star` for important. The mapping lives in `CALLOUT_ICON` in [Callout.tsx](../../../src/editor/extensions/Callout.tsx).

## Invariants and gotchas

- Keep the text label or `aria-label` on the button. The icon is additive, so screen readers and existing tests see the same name.
- Do not add Unicode glyphs (`▸`, `×`, `↩`) to new buttons. Use an icon from the set.
- Pick icons with the same stroke style as their neighbours, so a row does not mix filled and outline icons.
- A callout's icon is part of its meaning. If a callout type changes, its icon changes with it.

## Why

Text glyphs rendered at different sizes and weights and made the shell look ad hoc. One icon library gives consistent metrics across the editor, the ink toolbar and the shell. The choice and the per-file plan are in [visual-design-system-design](../../../docs/specs/visual-design-system-design.md#icon-system), and the task breakdown is in [visual-design-system](../../../docs/plans/visual-design-system.md).

## Tests

No unit test asserts on icons. The spec found no existing test that checked the old button text, so the swap was safe. Check the result with `npm run typecheck` and `npm run lint`, then look at the screen with the `ui-preview` skill.
