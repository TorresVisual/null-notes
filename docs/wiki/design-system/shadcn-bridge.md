# shadcn/ui token bridge

## Summary

The app shell (sidebar, tabs, dialogs, command palette, context menus) uses shadcn/ui components for focus trapping, Escape handling and keyboard navigation. They look like Terminal Precision because a bridge block maps shadcn's semantic colour names onto the app's own tokens. A new shadcn component picks up the app's colours without any restyling.

## Where

- [index.css](../../../src/index.css): the bridge block in `:root`, the `@theme inline` block that exposes it to Tailwind, and the `@layer base` section.
- [dialog.tsx](../../../src/components/ui/dialog.tsx): one of the generated shadcn components in `src/components/ui/` (also `button`, `dropdown-menu`, `popover`, `tooltip`, `command`, `context-menu`). These are owned by the repo and edited directly.
- [utils.ts](../../../src/lib/utils.ts): `cn()`, which merges class names with tailwind-merge.

## How it works

The bridge sets shadcn names such as `--background`, `--primary`, `--muted-foreground`, `--destructive` and `--ring` to the app tokens (`--bg-base`, `--accent`, `--text-secondary`, `--danger`, `--accent`). The full list is in [design-tokens.md](../../../docs/design-tokens.md#the-shadcnui-token-bridge-p10). `@theme inline` registers the names as Tailwind utilities, so `bg-primary` and `text-foreground` resolve to the app's colours.

Brand green rides shadcn's `--primary`, because that is what the default `Button` variant and `--ring` use. The hover and highlight pair goes through `--menu-highlight-bg` and `--menu-highlight-fg`, not `--accent`, so the two meanings of "accent" do not overwrite each other.

## Invariants and gotchas

- Never use shadcn's `--accent` for the brand colour. Both would be declared in the same `:root`, and the later one wins silently.
- Tailwind utilities live in `@layer utilities`. An older, unlayered selector such as `.sidebar button` or `.context-menu button` beats a same-property utility whatever its specificity. When a shadcn component lands inside an old container, either scope the old selector or point the component's `className` at the existing class so the old CSS wins on purpose.
- Do not hard-code a colour in a shadcn component. Use a semantic class.
- The app is always dark. There is no `.dark` variant block and none should be added.

## Why

The shell moved to shadcn for real focus-trap, Escape and keyboard behaviour that the hand-rolled overlays lacked. It was not a visual change, so the bridge keeps the existing palette. Re-skinning through tokens means a future retune of the palette still reaches the shadcn components. The decision is recorded in the bridge section of [design-tokens.md](../../../docs/design-tokens.md#the-shadcnui-token-bridge-p10).

## Tests

No unit test covers the cascade. Check a new shadcn component in the running app with the `ui-preview` skill, and grep [index.css](../../../src/index.css) for any unlayered selector that matches its container. `npm run typecheck` covers the TSX.
