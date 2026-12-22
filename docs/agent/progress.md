# Tabby Agent progress checkpoint

Updated: 2026-12-23

## Current state

- Source baseline: Tabby upstream checkout at `4f0654da`; current development branch is `agent/project-context`.
- Plan and UX decisions are recorded in `plan.md`, `architecture.md`, and `decisions.md`.
- Phase 1 implementation is committed and pushed in `8702cac6`: the built-in `tabby-agent` package, core sidebar mount, placement/resize persistence, and focused terminal-session binding are added.
- The Agent panel identifies the currently focused terminal pane as a candidate. Binding captures that exact terminal component and session object; focus changes, sidebar hiding, and moving the panel do not retarget it. Session change or terminal destruction invalidates the binding. The host label is user-entered metadata.
- Phase 2 PTY adapter code is committed and CI-validated; live local/SSH/bastion interaction is still pending desktop acceptance.
- Phase 3 approval UI, OpenAI-compatible streaming model loop, bounded latest-step context, and optional Vault-backed credential handling are committed in `d42b4fa7` with lint fixes in `39250b36`.
- `1ased/cbu/main` is at `39250b36`. Actions are enabled; unsigned development builds need no Secrets.
- Phase 3 run `50846718213` passed SSH tests, unit tests, and typings, then failed lint on style checks in the model parser/coordinator. The fixes are in `39250b36`.
- The public push initially exposed Tabby's daily Dependabot configuration. It caused 171 workflow runs (159 Dependabot-related) and 53 auto-generated PRs. The personal configuration is now monthly with a one-PR limit per ecosystem; Dependabot build jobs are skipped. Twelve active/queued Dependabot runs were cancelled, and all 53 PRs were closed.
- The first main build failed because the personal repo has no tags while Tabby's scripts call `git describe --tags`. The workflow now makes a run-scoped local tag for personal Linux/Windows jobs and skips upstream-only Docs deployment.
- `Package-Build` run `50822038090` succeeded: Linux SSH tests, unit tests, typings, lint, Windows x64 build, unsigned packaging, and artifact upload all passed. Linux/macOS package jobs were skipped for `cbu`.
- Phase 1 run `50832182475` passed SSH tests, unit tests, and typings, then failed lint because the required empty Angular module class was flagged. The repository-standard lint exemption was added in `8702cac6`.
- Phase 1 rerun `50832885567` succeeded: SSH tests, unit tests, typings, lint, Windows x64 build, unsigned package creation, and portable artifact upload all passed. The Actions artifact is retained through 2026-12-28.
- Phase 2 run `50838980303` passed SSH tests, unit tests, and typings, then failed lint on redundant `WeakSet<object>` type arguments. The redundant arguments were removed in `543fdef2`.
- Phase 2 rerun `50839677052` succeeded: SSH tests, unit tests, typings, lint, Windows x64 build, unsigned package creation, and portable artifact upload all passed. The artifact is retained through 2026-12-28.
- Phase 3 run `50846718213` passed tests and typings, then failed lint on repository style checks; the fixes are in `39250b36`.
- Phase 3 rerun `50847840177` succeeded: SSH tests, unit tests, typings, lint, Windows x64 build, unsigned package creation, and portable artifact upload all passed. The artifact is retained through 2026-12-28.
- Windows portable artifact `tabby-0.0.1-nightly.0-portable-x64.zip` (186,407,977 bytes) was downloaded to `dist/github-actions-50822038090/`; GitHub retains it for 7 days.
- Phase 1 portable artifact `tabby-0.0.1-nightly.0-portable-x64.zip` (186,445,952 bytes) is downloaded to `dist/github-actions-50832885567/` for desktop acceptance. The GitHub artifact archive is 185,864,321 bytes.
- Phase 2 portable artifact is available from run `50839677052`; GitHub's artifact archive is 185,870,637 bytes.
- Phase 3 portable artifact `tabby-0.0.1-nightly.0-portable-x64.zip` (186,483,857 bytes) is downloaded to `dist/github-actions-50847840177/`; the GitHub artifact archive is 185,899,587 bytes.
- Runtime launch of the Phase 3 artifact stalled at the splash screen. Reproduction with an isolated temporary profile captured Angular error `NG0204` during bootstrap. The Agent toolbar provider injects `SidebarService` but lacked `@Injectable`; the annotation has been added and needs a new CI build and isolated launch verification.
- Desktop acceptance found that the terminal binding button gave no visible feedback and did not focus the host-label input. The sidebar now reports bind/unbind/session errors, preserves the label on repeated binding to the same terminal, and focuses the host-label field after a successful bind. Actions run `51086248347` passed; live retest is pending.
- Follow-up desktop acceptance found the task composer disabled itself until a prompt existed, preventing prompt entry. The composer now remains editable while idle; task submission still checks binding, host label, model endpoint/name, API key, and prompt, with a hint for the first unmet requirement. Actions run `51092567722` passed; runtime retest is pending.
- Remote HTTP model endpoints are now available through an explicit opt-in that defaults off and warns about unencrypted API keys and prompts. A URL-policy unit test covers HTTPS, loopback HTTP, opt-in remote HTTP, and credential/query rejection. The test passed in run `51105854860`; its portable artifact was incomplete due to the packaging regression recorded below.
- Windows portable run `51105854860` appeared green but produced an incomplete package. Runtime DevTools showed the renderer could not load `tabby-local/dist/index.js`; the ZIP contains only 3 of 13 built-in plugin entry points. The Actions log identifies the earlier build failure: TypeScript TS2691 from compiling `tabby-agent/test/endpointPolicy.test.ts` as plugin source. The Windows PowerShell step did not check native command exit codes and continued to package the incomplete output.
- The packaging regression is fixed by excluding `tabby-agent/test` from its plugin tsconfig. Windows CI now checks each native build/install exit code and verifies all built-in plugin entry points both before packaging and inside the portable ZIP. A corrected Actions build and runtime launch remain pending.

## User-confirmed constraints

- Agent conversation, approvals, and summaries live in a side panel; the terminal stays a terminal.
- Sidebar can move left/right and resize.
- The user may keep several tabs open. A task binds one selected pane/session and must not retarget on focus changes.
- Bastion use is interactive: the user manually selects the inner machine. The Agent uses that existing PTY. Approved commands and raw output may appear in the left terminal; conversation and approval remain in the sidebar.
- First release requires a per-command approval. No automatic replay when an action result is unknown.
- First release must build and validate through GitHub Actions; no developer toolchain installation on the user's Windows workstation.

## Immediate next work

1. Push the packaging fix and rerun Actions; confirm all 13 plugin entry points are in the portable ZIP.
2. Launch the corrected portable build with an isolated profile and verify that Tabby reaches its main window without touching the user's existing settings.
3. After startup succeeds, test model setup, approved local commands, SSH, and the manually selected bastion host. Verify unknown-result review and tab-target locking.

## Local validation for the current change

- `node --check scripts/vars.mjs`: passed.
- JSON parsing for the new Agent package manifests: passed.
- `git diff --check`: passed.
- Phase 1 TypeScript, Angular template compilation, Linux checks, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50832885567`.
- Phase 2 PTY TypeScript, Angular compilation, SSH tests, unit tests, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50839677052`.
- Phase 3 OpenAI model and approval code, Linux checks, typings, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50847840177`.
- The endpoint policy test passes locally under Node's built-in TypeScript stripping. A ZIP smoke check against run `51105854860` correctly detects the 10 missing plugin entry points.
- GUI testing on the Windows desktop, live model provider behavior, and PTY/bastion runtime behavior: not yet performed.
