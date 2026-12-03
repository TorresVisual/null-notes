# Onboarding and sign-in on phones

Covers the first-run screens on a phone: GitHub device-flow sign-in, the repo picker, the token fallback, and where the token is kept.

## Summary

The first time a phone opens, it asks you to join a workspace. The easy path signs you in with GitHub: the app shows a short code, you enter it at github.com/login/device, and the app picks up the sign-in. It then lists your repos to pick one to clone. If you do not want GitHub sign-in, a form takes a Git HTTPS URL and a personal access token instead. A stored token is reused on later launches, so you sign in once.

## Where

- [`MobileOnboarding.tsx`](../../../src/components/MobileOnboarding.tsx): the first-run flow and its screen order.
- [`DeviceCodeScreen.tsx`](../../../src/components/DeviceCodeScreen.tsx): shows the code and polls for approval.
- [`RepoPickerScreen.tsx`](../../../src/components/RepoPickerScreen.tsx): lists the signed-in user's repos.
- [`OnboardingRecents.tsx`](../../../src/components/OnboardingRecents.tsx), [`OnboardingTopBar.tsx`](../../../src/components/OnboardingTopBar.tsx): recent workspaces and the top bar.
- [`mobileOnboarding.ts`](../../../src/store/mobileOnboarding.ts): the screen state.
- [`useStoredSignIn.ts`](../../../src/hooks/useStoredSignIn.ts): skips straight to the stored token on later launches.
- [`github_auth.rs`](../../../src-tauri/src/commands/github_auth.rs): `github_device_start`, `github_device_poll`, and the repo list. Only the public client ID is in the code, never a secret.
- [`git_credentials.rs`](../../../src-tauri/src/commands/git_credentials.rs): stores the token in the platform credential store.

## How it works

Sign-in uses GitHub's OAuth device flow. `github_device_start` returns a user code and a device code. The frontend shows the user code, and `github_device_poll` is called until GitHub approves, denies or the code expires. `authorization_pending` and `slow_down` both mean keep polling. The returned token is stored in the Keychain on iOS or the Keystore on Android under one fixed key.

The repo list comes from the GitHub API using the stored token, not the `gh` CLI, which phones cannot run. The chosen repo's HTTPS URL and the token are passed to `clone_repo` in `git_mobile.rs`.

The manual path takes a URL and a personal access token in a form. It stores the same way.

## Invariants and gotchas

- The token never goes into `settings.json` or the workspace folder. It is only in the platform credential store.
- Device-flow polling is the only place the token is received. Do not log it.
- The app ships only the public client ID. Never add a client secret to the app.
- There is no "start from scratch" path on a phone. Onboarding always joins an existing Git repo.
- Only one token is stored under one fixed key.
- `gh` is not available on phones. Do not reintroduce `list_own_github_repos` for mobile.

## Why

Pasting a personal access token is error-prone on a phone, and a device code is easier to enter. The device flow needs no secret in the app, so it fits a public client. A single stored token is enough for one personal remote, and SSH key setup was judged too heavy for a phone.

Sources: [mobile-app-design.md](../../specs/mobile-app-design.md) (Credentials, Onboarding flow), [mobile-credentials-onboarding.md](../../plans/mobile-credentials-onboarding.md), [android-parity-credentials.md](../../plans/android-parity-credentials.md).

## Tests

- `npx vitest run src/components/MobileOnboarding.test.tsx src/store/mobileOnboarding.test.ts` covers the screen flow.
- `cargo test github_auth` covers the device-poll interpretation (pending, slow down, token, errors).
- A real sign-in needs a GitHub account and is checked by hand on a device or emulator.
