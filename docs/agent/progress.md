# Tabby Agent progress checkpoint

Updated: 2026-12-22

## Current state

- Source baseline: Tabby upstream checkout at `4f0654da`; current development branch is `agent/project-context`.
- Plan and UX decisions are recorded in `plan.md`, `architecture.md`, and `decisions.md`.
- Phase 1 implementation is committed and pushed in `8702cac6`: the built-in `tabby-agent` package, core sidebar mount, placement/resize persistence, and focused terminal-session binding are added.
- The Agent panel identifies the currently focused terminal pane as a candidate. Binding captures that exact terminal component and session object; focus changes, sidebar hiding, and moving the panel do not retarget it. Session change or terminal destruction invalidates the binding. The host label is user-entered metadata.
- Phase 2 PTY adapter code is committed and CI-validated; live local/SSH/bastion interaction is still pending desktop acceptance.
- Phase 3 approval UI, OpenAI-compatible model loop, bounded latest-step context, and Vault-backed credential handling are implemented in the working tree. CI validation is pending.
- The latest CI-validated checkpoint on `1ased/cbu/main` is `543fdef2`. Actions are enabled; unsigned development builds need no Secrets.
- Phase 3 run `50846718213` passed SSH tests, unit tests, and typings, then failed lint on style checks in the model parser/coordinator. Those lint findings have been fixed; the rerun is pending. Windows packaging did not start.
- The public push initially exposed Tabby's daily Dependabot configuration. It caused 171 workflow runs (159 Dependabot-related) and 53 auto-generated PRs. The personal configuration is now monthly with a one-PR limit per ecosystem; Dependabot build jobs are skipped. Twelve active/queued Dependabot runs were cancelled, and all 53 PRs were closed.
- The first main build failed because the personal repo has no tags while Tabby's scripts call `git describe --tags`. The workflow now makes a run-scoped local tag for personal Linux/Windows jobs and skips upstream-only Docs deployment.
- `Package-Build` run `50822038090` succeeded: Linux SSH tests, unit tests, typings, lint, Windows x64 build, unsigned packaging, and artifact upload all passed. Linux/macOS package jobs were skipped for `cbu`.
- Phase 1 run `50832182475` passed SSH tests, unit tests, and typings, then failed lint because the required empty Angular module class was flagged. The repository-standard lint exemption was added in `8702cac6`.
- Phase 1 rerun `50832885567` succeeded: SSH tests, unit tests, typings, lint, Windows x64 build, unsigned package creation, and portable artifact upload all passed. The Actions artifact is retained through 2026-12-28.
- Phase 2 run `50838980303` passed SSH tests, unit tests, and typings, then failed lint on redundant `WeakSet<object>` type arguments. The redundant arguments were removed in `543fdef2`.
- Phase 2 rerun `50839677052` succeeded: SSH tests, unit tests, typings, lint, Windows x64 build, unsigned package creation, and portable artifact upload all passed. The artifact is retained through 2026-12-28.
- Windows portable artifact `tabby-0.0.1-nightly.0-portable-x64.zip` (186,407,977 bytes) was downloaded to `dist/github-actions-50822038090/`; GitHub retains it for 7 days.
- Phase 1 portable artifact `tabby-0.0.1-nightly.0-portable-x64.zip` (186,445,952 bytes) is downloaded to `dist/github-actions-50832885567/` for desktop acceptance. The GitHub artifact archive is 185,864,321 bytes.
- Phase 2 portable artifact is available from run `50839677052`; GitHub's artifact archive is 185,870,637 bytes.

## User-confirmed constraints

- Agent conversation, approvals, and summaries live in a side panel; the terminal stays a terminal.
- Sidebar can move left/right and resize.
- The user may keep several tabs open. A task binds one selected pane/session and must not retarget on focus changes.
- Bastion use is interactive: the user manually selects the inner machine. The Agent uses that existing PTY. Approved commands and raw output may appear in the left terminal; conversation and approval remain in the sidebar.
- First release requires a per-command approval. No automatic replay when an action result is unknown.
- First release must build and validate through GitHub Actions; no developer toolchain installation on the user's Windows workstation.

## Immediate next work

1. Run Actions for the Phase 3 approval and model-loop changes; fix any build or lint issues.
2. Use the Windows artifact for desktop acceptance, then exercise the PTY against local shell, SSH, and the interactive bastion menu. CI cannot simulate those sessions.

## Local validation for the current change

- `node --check scripts/vars.mjs`: passed.
- JSON parsing for the new Agent package manifests: passed.
- `git diff --check`: passed.
- Phase 1 TypeScript, Angular template compilation, Linux checks, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50832885567`.
- Phase 2 PTY TypeScript, Angular compilation, SSH tests, unit tests, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50839677052`.
- GUI testing on the Windows desktop and PTY/bastion runtime behavior: not yet performed.
