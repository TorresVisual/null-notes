# Accessibility and visual baselines

## Summary

A check that the editor, sidebar and settings dialog have no new serious accessibility problems, and that the settings dialog still looks the same as the approved picture. A failure means either a real regression or an intended visual change that needs a new baseline.

## Where

- [accessibility.e2e.ts](../../../e2e/specs/accessibility.e2e.ts): the spec. It holds the `KNOWN` list of rules that already fail.
- [axe.ts](../../../e2e/axe.ts): runs axe-core on a selector and filters the serious and critical violations.
- [visualBaseline.ts](../../../e2e/visualBaseline.ts): compares a screenshot with a stored baseline using pixelmatch.
- `e2e/baselines/`: the approved images.

## How it works

The spec opens a fixture workspace, then runs axe on three surfaces: the editor, the sidebar and the settings dialog. `newViolations` removes the rules listed in `KNOWN` for that surface and fails on anything left. It then captures the settings dialog and diffs it against its baseline. A difference of up to 1% of pixels passes.

## Invariants and gotchas

- Fix a listed rule, then delete it from `KNOWN`. Never add a rule to `KNOWN` to silence a regression.
- Baselines are per display setup: Windows, WebView2, 100% scale. A baseline made on another machine will fail.
- After an intended visual change, regenerate with `UPDATE_BASELINE=1` and review the new image before committing it.
- This spec is not in the CI smoke set; it runs only when asked.

## Why

Axe catches what can be checked from the DOM (labels, roles, contrast). A pixel diff catches what it cannot, such as a shifted dialog or a clipped label. The known-violation list lets the check fail on new problems now, while old ones are fixed one at a time. The e2e design this builds on is in [e2e-testing-design.md](../../../docs/specs/e2e-testing-design.md).

## Tests

Run `npm run test:e2e -- --spec e2e/specs/accessibility.e2e.ts`. The spec prints each surface's violations to the log, which is the first place to look when it fails.
