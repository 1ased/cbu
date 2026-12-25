# Tabby Agent canonical roadmap

Updated: 2026-12-25

## Product goal

Build a complete conversational Agent inside Tabby. It answers ordinary questions, understands multi-turn tasks, plans, chooses tools when useful, interprets tool results, and gives a clear chat response. The terminal is an optional tool for conversation and the primary Tabby-specific tool for work on a selected machine.

For bastion workflows, the user manually selects the inner host in Tabby's terminal, binds the Agent to that exact session, and approves each command. The Agent operates through that same PTY.

## Product and safety rules

- A task remains bound to its captured terminal component, session identity, and session generation. Focus changes never retarget it; reconnects or session replacement invalidate the binding.
- Conversation does not require a terminal. The model receives a terminal tool only when a valid binding exists.
- The host label is user-confirmed display metadata, not independent proof of the remote host.
- Every terminal command requires explicit user approval. Skills and model output cannot approve commands.
- Terminal output is untrusted. The raw screen remains in the terminal; model observations are bounded and redacted.
- Report completion as verified only when reliable evidence exists. Otherwise keep the outcome unknown and require user review. Never automatically replay an uncertain action.
- Only one Agent write may be active per PTY. User chat is never sent to the terminal.
- Do not show hidden model reasoning. Show concise user-visible progress, decisions, and actions.

## Current project status

- **Phase 0 — project and CI baseline: complete.**
- **Phase 1 — sidebar and exact target binding: complete; desktop acceptance passed.**
- **Phase 2 — existing-PTY adapter: complete; local-shell and bastion acceptance passed.**
- **Phase 3 — first model and terminal-tool loop: complete as a vertical slice.** It supports configurable OpenAI-compatible streaming, ordinary chat, and the approved terminal_step flow. It is not the finished Agent kernel.
- **Phase 4 — complete Agent experience: in progress.** Typed thread/event contracts and the initial timeline passed CI. The user confirmed on the portable build for commit `07229806` that model replies display and pasting in Agent no longer sends content to the terminal. The current working tree advances Stage 1 capabilities 1 and 4 with a typed kernel step boundary, separate tool declarations/routing, and thread events as the sole rendered conversation/activity source. These changes have not yet passed CI or desktop acceptance.
- **Copy, edit, and text selection: existing behavior under verification.** User and Agent messages have copy controls; an earlier prompt can be loaded into the composer as a new task; the conversation explicitly enables text selection. Confirm copy, prompt editing, and mouse selection during desktop acceptance. Agent paste isolation is confirmed; native field paste remains enabled.

The portable build for commit `07229806` passed these two desktop checks. The current working-tree changes are not in that artifact. Finish the remaining Gate 0 checks on a build containing the source under review before marking the conversation slice accepted or starting persistent sessions.

## One development route

### Gate 0 — accept a portable build of the current source

Use the Windows x64 portable artifact from Actions run `51755476257` (source commit `07229806`). The user has confirmed the following on this build:

- Model replies are visible.
- Pasting in Agent does not also send the content to the terminal.

Still verify:

- Three consecutive turns render in order, with each question paired with its answer.
- Provider errors are visible and do not expose API keys.
- A bound local or bastion-selected target runs hostname only after approval and only through that same PTY; review returns the result to chat without replay.
- Copy, prompt editing, and native text selection work in the sidebar.

Do not mark the current conversation slice accepted until these pass.

### Stage 1 — complete capabilities 1–4

1. **Event-driven Agent kernel.** Use the existing thread, turn, event, and status contracts as the basis for one conversation loop. The loop can answer, ask, plan, call a tool, interpret its result, and produce a final user-facing response. Tool calls are steps, not final answers. Keep lifecycle status separate from user-visible progress.
2. **Consistent streaming and final rendering.** Use one message rendering behavior for streaming and completed replies. Preserve readable Markdown, chronological turns, visible provider failures, and clear handling when a response contains no displayable text.
3. **Separate conversation from activity.** Keep user messages and Agent answers in the conversation in chronological order. Put elapsed time and actual progress, approvals, dispatched commands, bounded terminal observations, review results, and errors in a collapsible activity section. Do not add generic task-start, streaming, or completion cards there.
4. **Tool boundary, approval, and evidence.** Decouple tool declarations and routing from the model protocol. The first and only registered tool in this stage is terminal_step. Advertise it only for a valid bound target. Preserve exact target checks, per-command approval, PTY serialization, bounded redacted observations, provenance, and unknown-result review. Return tool results to the Agent so it can continue or answer in chat.

Copy, edit, selection, and paste isolation are regression acceptance items for this stage. Improve them only if desktop validation finds a defect.

**Stage 1 acceptance:** ordinary chat works without a terminal; terminal-dependent tasks request a binding; approved commands execute only in the captured PTY; stale bindings cannot execute; unknown actions pause and never replay; tool results are interpreted in chat; user and assistant turns remain paired and selectable; activity contains real actions rather than lifecycle noise.

### Stage 2 — capability 5: persistent sessions

After Stage 1 acceptance, add a local task/session list, thread switching, and versioned bounded persistence for thread metadata and event history. Switching threads never changes their target binding. On restore, stale or disconnected targets and unresolved actions become paused and require user action; commands are never replayed automatically. Do not persist API keys or unbounded raw terminal scrollback.

**Stage 2 acceptance:** two threads retain separate histories and targets across switching and restart; stale sessions cannot submit commands; unresolved actions remain paused.

### Stage 3 — selected work after persistent sessions

Only after Stage 2 acceptance:

- **Skills:** load relevant SKILL.md guidance on demand. Skills may guide a sequence but cannot grant approval, retarget the terminal, or bypass terminal_step.
- **Inspectable context summaries:** compact older context into a user-visible summary while preserving the goal, target, completed work, approvals, action IDs, and unresolved or unknown state. Keep the summary inspectable.
- **Settings and language:** move model connection and Agent behavior settings into Tabby's Settings UI. Default the response language to Tabby's interface locale and offer an optional user-selected language override. Continue using Vault for API keys when enabled.

## Explicitly not in the active route

- Runtime steering, queued messages during an active task, and new interruption behavior are not planned.
- Shell completion detection is not planned for now. Keep bounded observation, unknown status, and manual review where completion cannot be proven.
- Codex/App Server integration is a backup option only; the built-in Agent remains the active route.
- Multi-agent orchestration, broad plugin catalogs, unattended scheduling, and other unselected extensions are not part of this roadmap. Discuss them separately before adding scope.

## Release validation

Batch related changes into a coherent stage milestone and use one GitHub Actions run for repository checks and Windows x64 packaging, rather than building for each small edit. Use that portable artifact to complete desktop acceptance for the milestone. Desktop acceptance must cover local shells, native Tabby SSH, manually selected bastion destinations, multiple tabs and panes, stale targets, approval and review, large or redraw-heavy output, and sidebar usability. Keep all uncertain actions non-replayable.
