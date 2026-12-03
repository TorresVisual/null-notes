# Phone shell and navigation

Covers the bottom tab bar, the full-screen editor screen, full-screen overlays, the More sheet and the Android Back button.

## Summary

On a phone the app has four tabs at the bottom: Home, Notes, Search and More. Opening a note takes over the screen with a back arrow in the top bar, and the tab bar goes away. Overlays such as Search, Settings and Tasks fill the screen with a back arrow instead of floating as a centred dialog. Back pops one level at a time: overlay, then editor, then a non-Home tab, then exit.

## Where

- [`MobileShell.tsx`](../../../src/components/MobileShell.tsx): the view. Owns the active tab and whether the editor screen is open.
- [`MobileTabBar.tsx`](../../../src/components/MobileTabBar.tsx): the four tabs and their workspace gating.
- [`MoreSheet.tsx`](../../../src/components/MoreSheet.tsx): the bottom sheet for Tasks, Graph, Deck, Settings and the other less-used views.
- [`MobileNotes.tsx`](../../../src/components/MobileNotes.tsx), [`MobileHome.tsx`](../../../src/components/MobileHome.tsx): the Notes and Home tabs.
- [`useBackButton.ts`](../../../src/hooks/useBackButton.ts): the single Back handler and its order.
- [`Layout.tsx`](../../../src/components/Layout.tsx): when `isMobile()` is true it returns `<MobileShell />` instead of the desktop JSX.
- [`platform.ts`](../../../src/lib/platform.ts): `isMobile()`, the gate for every mobile branch.

## How it works

`Layout` stays the controller. It owns the close-requested flush, git polling, workspace startup, overlays and note buffers, and passes the overlay openers, sync and git bars into `MobileShell` as props. `MobileShell` only decides what is on screen.

The tab set is `home | notes | search | more`. Review is not a tab: it is opened from the More sheet, and the quick switcher and command palette sit in the editor top bar. Each tab has a `needsWorkspace` flag in `MobileTabBar.tsx`.

The editor screen replaces the tab bar with a top bar (back arrow, note title, save status), the git bars and the formatting toolbar pinned above the keyboard. Keeping the caret visible above the keyboard is handled by [`useKeepCaretVisible.ts`](../../../src/editor/useKeepCaretVisible.ts).

Safe areas come from `env(safe-area-inset-*)` padding on the top and tab bars, with `viewport-fit=cover` in `index.html`.

## Invariants and gotchas

- Desktop renders the same JSX as before. Every mobile branch is behind `isMobile()`.
- Back order is fixed: overlay, editor, non-Home tab, exit. Do not add a second Back listener.
- Every tappable target is at least 44 px.
- There is no open-notes list and no tab switcher on phones. Moving between notes uses history in the editor top bar, the quick switcher and the Notes and Search tabs.
- The drawer is gone: there is no `mobileSidebar` store. Sidebar, titlebar and rail are desktop-only.
- Overlays use the existing `useOverlayManager`. Do not give a phone overlay its own open state.

## Why

The first mobile pass kept the desktop shell with the sidebar turned into a drawer. That kept navigation, safe areas, the keyboard and Back behaving like a squeezed desktop, so the shell was replaced with a tab bar and a full-screen editor. A tab switcher was rejected: it would have added a second list of "open" notes to keep in sync with the buffers and editor-group layout, for a phone workflow that rarely holds more than one note open.

Sources: [mobile-native-shell-design.md](../../specs/mobile-native-shell-design.md), [mobile-native-shell.md](../../plans/mobile-native-shell.md), [mobile-app-shell-reflow.md](../../plans/mobile-app-shell-reflow.md), [mobile-jot-and-review-design.md](../../specs/mobile-jot-and-review-design.md) (the four-tab set).

## Tests

- `npx vitest run src/components/MobileShell.test.tsx` covers tab switching, editor open and back transitions, and the More sheet, with `isMobile()` mocked.
- `src/components/Layout.test.tsx` keeps the desktop path unchanged.
- Visual checks on the Android emulator: compare against a reference element, not only the classNames. Each new className is grepped in `src/index.css` first.
