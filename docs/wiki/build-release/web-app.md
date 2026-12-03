# Web app

## Summary

The frontend can run in a plain browser with the Tauri calls replaced by shims (`npm run dev:web`, `npm run build:web`). That is a development and embedding aid today. A full browser app, one that joins a Git-backed workspace with no server holding note content, was designed but its Git, search and relay parts are not built.

## Where

- [src/web/core.ts](../../../src/web/core.ts): shims for each `@tauri-apps/*` module the frontend imports.
- [vite.web.config.ts](../../../vite.web.config.ts): aliases the Tauri modules to those shims.
- [platform.ts](../../../src/lib/platform.ts): the platform checks that gate features.

## How it works

The designed browser app is static and client-only. Git would be `isomorphic-git` on an IndexedDB filesystem, with the same operation surface as the desktop and phone Git code. The search index would be `sql.js` running the same SQL as `reindex_note`, persisted to IndexedDB. A maintainer-owned Cloudflare Worker would relay Git over HTTPS only to add CORS headers, without logging or storing bodies. Credentials would be a token in IndexedDB.

## Invariants and gotchas

- Importing a Tauri module that is not aliased to a shim breaks `build:web`. Add the shim in the same change.
- The design cuts the same features as the phone: Run, Open in IDE and the terminal, because a browser cannot spawn a process. PDF import is cut too, because pdfium has no browser equivalent and reimplementing the text-layer reconstruction on pdf.js is separate work.
- A token in IndexedDB is a lower security bar than the OS credential stores. The design says so openly instead of implying parity.
- Three risks were meant to be spiked before building: `isomorphic-git` coverage of fast-forward and rebase, the relay under real pack sizes, and `sql.js` size and persistence timing.
- No `gitWeb.ts` exists in `src/lib/` yet. A web end-to-end harness is also new work, because `e2e-verify` drives the compiled Windows app.

## Why

The web app had been cut with mobile on a one-line "desktop-only" assumption and was reopened without re-scoping, so this was the scoping pass. It keeps the project's stance of no accounts, no server and no sync protocol, so the only server-shaped piece is a relay that cannot read or hold data. Re-running the same SQL on `sql.js` avoids a second index with its own bugs. A reader-only app was rejected in favour of editing parity, and starting a workspace from scratch on the web was left out, as on mobile.

Sources: [web-app-design.md](../../specs/web-app-design.md).

## Tests

- `npx vitest run src/web/core.test.ts` covers the shims.
- `npm run build:web` must succeed after any change to a Tauri import. The designed Git and index tests do not exist yet.
