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
- Packaging fix commit `4005c7c5` was pushed. Actions run `51120344852` passed and now checks build exit codes and every built-in plugin entry point in the portable ZIP. The corrected portable ZIP was downloaded to `dist/staging-51120344852`; all 13 plugin entries are present.
- Runtime acceptance on the corrected portable reached the Welcome screen, and the user confirmed the Agent sidebar bound to the selected bastion SSH terminal. The approved `hostname` command ran successfully and its output appeared in the terminal. PTY completion remains conservatively `unknown` until the user reviews it.
- The review buttons were clipped on a short sidebar because the panel root used `overflow: hidden`. Commit `5e3aeffe` makes the panel vertically scrollable and lets chat content shrink. Actions run `51343975286` passed, including the portable entry-point check. The portable was extracted to `dist/windows-portable-x64-latest`, verified to contain all 13 plugin entry points, and is now the only item retained in `dist`; no installer was downloaded. The user confirmed the review button is visible; clicking it to verify the pending-state transition remains open.
- Phase 4 milestone 4.1 started with typed task-thread/event/status contracts in `tabby-agent/src/task-session.model.ts`; focused tests cover creation, append/idempotency, action lookup, and lifecycle transitions. The coordinator wiring is now in progress; the sidebar timeline and session list remain for the next slice.
- Phase 4 coordinator integration now attaches an in-memory thread to coordinator state and records assistant replies, approval decisions, command submission, redacted terminal observations, review decisions, errors, and lifecycle transitions. Reused action IDs are rejected from the thread event history. Stop does not send Ctrl+C and is ignored during an in-flight PTY action so the review checkpoint cannot be lost. Model and coordinator changes are awaiting the focused local test and GitHub Actions checks.

## User-confirmed constraints

- Agent conversation, approvals, and summaries live in a side panel; the terminal stays a terminal.
- Sidebar can move left/right and resize.
- The user may keep several tabs open. A task binds one selected pane/session and must not retarget on focus changes.
- Bastion use is interactive: the user manually selects the inner machine. The Agent uses that existing PTY. Approved commands and raw output may appear in the left terminal; conversation and approval remain in the sidebar.
- First release requires a per-command approval. No automatic replay when an action result is unknown.
- First release must build and validate through GitHub Actions; no developer toolchain installation on the user's Windows workstation.

## Immediate next work

1. Confirm that clicking the visible review button after `hostname` clears the pending state and permits the next approved step.
2. Verify the current coordinator/event slice with focused tests, CI typings, lint, and portable build.
3. Build the event timeline and session list on coordinator events; preserve exact target bindings when switching threads.
4. Add queued steering at safe checkpoints, then complete local-shell acceptance.

## Local validation for the current change

- `node --check scripts/vars.mjs`: passed.
- JSON parsing for the new Agent package manifests: passed.
- `git diff --check`: passed.
- Phase 1 TypeScript, Angular template compilation, Linux checks, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50832885567`.
- Phase 2 PTY TypeScript, Angular compilation, SSH tests, unit tests, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50839677052`.
- Phase 3 OpenAI model and approval code, Linux checks, typings, lint, Windows packaging, and artifact upload: passed in GitHub Actions run `50847840177`.
- The endpoint policy test passes locally under Node's built-in TypeScript stripping. A ZIP smoke check against run `51105854860` correctly detects the 10 missing plugin entry points.
- Eight task-session model tests pass locally under Node's built-in TypeScript stripping; they cover turns, event ordering/ID checks, full approval-review transitions, and the disconnected pause transition.
- Desktop acceptance verified that the corrected portable reaches the Agent sidebar, binds to the manually selected bastion SSH terminal, and runs `hostname`. The updated build includes the scroll fix and the user confirmed the review button is visible; continue-after-review and local-shell acceptance remain pending.
