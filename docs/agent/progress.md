# Tabby Agent progress checkpoint

Updated: 2026-12-21

## Current state

- Source baseline: Tabby upstream checkout, branch `master`, starting commit `4f0654da`.
- Plan and UX decisions are recorded in `plan.md`, `architecture.md`, and `decisions.md`.
- No Agent implementation code has been started.
- The existing GitHub Actions workflow is specialized so the official repository keeps its current matrix, while `1ased/cbu` will run Linux checks and Windows x64 packaging only. Personal-repository artifacts are retained for 7 days; signing and Sentry upload are skipped there.
- GitHub repository `1ased/cbu` is public and empty, has `main` as its default branch, has Actions enabled with all actions allowed, and the authenticated account has push permission.
- No Actions Secrets are needed for unsigned development builds. Personal-repository jobs skip macOS/Linux package matrices, signing, and Sentry uploads; Windows portable and installer artifacts expire after 7 days.
- YAML will receive its first full workflow validation on GitHub Actions; the local environment has no Actions-aware YAML linter installed.

## User-confirmed constraints

- Agent conversation, approvals, and summaries live in a side panel; the terminal stays a terminal.
- Sidebar can move left/right and resize.
- The user may keep several tabs open. A task binds one selected pane/session and must not retarget on focus changes.
- Bastion use is interactive: the user manually selects the inner machine. The Agent uses that existing PTY. Approved commands and raw output may appear in the left terminal; conversation and approval remain in the sidebar.
- First release requires a per-command approval. No automatic replay when an action result is unknown.
- First release must build and validate through GitHub Actions; no developer toolchain installation on the user's Windows workstation.

## Immediate next work

1. Commit the project record and workflow changes, then push them as the first `main` commit in `1ased/cbu`.
2. Inspect the Linux checks and Windows x64 packaging run; fix failures before starting Phase 1 UI work.
