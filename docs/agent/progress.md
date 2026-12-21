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
- Commit `e71b305a` was pushed to `1ased/cbu/main`; GitHub recognizes the workflows, but no Actions run appeared for the empty-repository bootstrap push.
- A local commit adds `workflow_dispatch` to `Package-Build`. It is not on the remote: two Git HTTPS pushes ended with a connection reset, and the subsequent GitHub API request to create a tree object was rejected, so no further remote write was attempted.
- Root cause found: the initial public push included Tabby's upstream Dependabot configuration (12 npm ecosystems, daily schedule, up to 20 open PRs each). GitHub reports 171 workflow runs, 159 Dependabot-related runs, 53 open Dependabot PRs, and 52 Dependabot `Package-Build` runs queued or in progress.
- Local mitigation is prepared: monthly checks, at most one update PR per ecosystem, and a personal-repository CI guard that skips Dependabot build jobs. It has not been pushed. The queue and PRs remain on GitHub.

## User-confirmed constraints

- Agent conversation, approvals, and summaries live in a side panel; the terminal stays a terminal.
- Sidebar can move left/right and resize.
- The user may keep several tabs open. A task binds one selected pane/session and must not retarget on focus changes.
- Bastion use is interactive: the user manually selects the inner machine. The Agent uses that existing PTY. Approved commands and raw output may appear in the left terminal; conversation and approval remain in the sidebar.
- First release requires a per-command approval. No automatic replay when an action result is unknown.
- First release must build and validate through GitHub Actions; no developer toolchain installation on the user's Windows workstation.

## Immediate next work

1. After remote-write authorization is restored, push the local manual-trigger and Dependabot mitigation commits, cancel queued Dependabot builds, and close the auto-generated PRs from the bootstrap scan.
2. Run `Package-Build` on `main`; fix workflow failures before starting Phase 1 UI work.
