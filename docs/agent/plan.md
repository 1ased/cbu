# Tabby Agent canonical roadmap

Updated: 2026-12-28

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
- **Phase 4, Stage 1 — complete.** Capabilities 1–4 passed Actions run `51769189970` and desktop acceptance on commit `a9c5bfbd`. The user confirmed ordinary chat, the bound-terminal hostname/review flow, and visible handling of a rejected command with no terminal input. The Stage 1 kernel/tool boundary and thread-event conversation rendering are included in this build.
- **Copy, edit, text selection, and paste isolation — accepted.** User and Agent messages have copy controls; an earlier prompt can be loaded into the composer as a new task; the conversation supports mouse text selection. The user accepted these interactions and confirmed Agent paste does not also reach the terminal.

The current accepted portable artifact is `Windows portable build (x64)` from Actions run `51769189970`. Stage 1 is closed. Stage 2 scope and acceptance decisions are recorded below and in decisions.md; Stage 2 implementation is underway and has not yet been validated.

## One development route

### Stage planning and decision process

Before starting each development stage, proactively list the product and technical decisions that need discussion, offer concrete options and recommendations, and settle scope and acceptance criteria with the user. Record decisions in this canonical plan and the decision log before implementation. If implementation reveals a new product decision, pause that scope and discuss it before proceeding.

### Stage 1 — capabilities 1–4: accepted

Actions run `51769189970` passed repository checks, Windows x64 packaging, and portable plugin-entry verification. On this build, the user accepted ordinary chat, approved bound-terminal execution and review, rejected-command handling without terminal input, and the conversation interaction checks. The screenshot of a rejected command showed a clear “not run” response and `0 commands run`.

### Stage 1 — complete capabilities 1–4

1. **Event-driven Agent kernel.** Use the existing thread, turn, event, and status contracts as the basis for one conversation loop. The loop can answer, ask, plan, call a tool, interpret its result, and produce a final user-facing response. Tool calls are steps, not final answers. Keep lifecycle status separate from user-visible progress.
2. **Consistent streaming and final rendering.** Use one message rendering behavior for streaming and completed replies. Preserve readable Markdown, chronological turns, visible provider failures, and clear handling when a response contains no displayable text.
3. **Separate conversation from activity.** Keep user messages and Agent answers in the conversation in chronological order. Put elapsed time and actual progress, approvals, dispatched commands, bounded terminal observations, review results, and errors in a collapsible activity section. Do not add generic task-start, streaming, or completion cards there.
4. **Tool boundary, approval, and evidence.** Decouple tool declarations and routing from the model protocol. The first and only registered tool in this stage is terminal_step. Advertise it only for a valid bound target. Preserve exact target checks, per-command approval, PTY serialization, bounded redacted observations, provenance, and unknown-result review. Return tool results to the Agent so it can continue or answer in chat.

Copy, edit, selection, and paste isolation are regression acceptance items for this stage. Improve them only if desktop validation finds a defect.

**Stage 1 acceptance:** ordinary chat works without a terminal; terminal-dependent tasks request a binding; approved commands execute only in the captured PTY; stale bindings cannot execute; unknown actions pause and never replay; tool results are interpreted in chat; user and assistant turns remain paired and selectable; activity contains real actions rather than lifecycle noise.

### Stage 2 — capability 5: persistent sessions (implementation underway; not yet validated)

After Stage 1 acceptance, add a local task/session list, thread switching, and versioned bounded persistence for thread metadata, event history, each thread's unsent composer draft, and bounded redacted terminal observations needed for task history and manual review. Store this data in a dedicated IndexedDB database, separate from the application YAML configuration. Derive each new session's short initial title from its first user question and allow manual renaming. Do not persist raw or continuous terminal scrollback. Drafts persist across switching and restarts but are never sent automatically. Keep storage bounded without silently deleting history: when capacity is reached, prompt the user to explicitly delete eligible sessions; protect active sessions and sessions with pending approval or review. Allow deletion only for completed sessions without pending approval or review, plus draft-only sessions with no active task, pending approval, pending review, or dispatched unresolved action. Require explicit confirmation and discard the draft. Stop active sessions first; keep sessions with unresolved actions and their PTY write locks until manual review clears them. Switching threads preserves each task's current state and only changes the visible thread; it never changes a task's target binding. Only one task may run at a time. The user may switch away from task A to inspect task B, but cannot start B until A completes or is stopped. A waiting for approval or review remains the active task unless the user stops it. Stopping invalidates undispatched approval requests. A command already dispatched to a PTY is not interrupted with automatic Ctrl+C; keep its outcome unresolved for manual review and never replay it. While that action is unresolved, block Agent writes to that exact PTY; tasks bound to other targets may run. Manual review clears the PTY block. On restore, recover session history and task state paused. The user must select “Continue task” to start a new model turn from saved conversation and activity history; never resume an interrupted request or command automatically. Rebuild model context only from completed user/assistant turns and complete tool-call/result pairs; discard incomplete in-flight requests and never replay their calls. Invalidate pending approvals on restart; commands require a fresh proposal and approval before dispatch. A PTY with an unresolved action stays locked against Agent writes until manual review, while ordinary chat can continue. For the first release, require rebinding after every full application restart because the current PTY identity cannot be verified across restart. Keep the prior target metadata for history and review, but do not treat it as a live binding. Unresolved actions remain paused for manual review. Do not persist API keys.

**Persisted event contract and initial bounds:** persist visible user/assistant conversation, relevant activity and action events (approvals, dispatch state, review outcomes, status changes, sanitized errors), target identity, timestamps, per-thread drafts, and bounded redacted terminal observations. Do not persist hidden reasoning, token-by-token stream chunks, raw provider request dumps, API keys, or raw/continuous terminal scrollback. Start with limits of 50 sessions, 2,000 events per session, 100 MiB total Agent session data, and 16 KiB per terminal observation. Count the UTF-8 serialized payload size of all persisted session metadata, messages, events, drafts, and observations toward the 100 MiB logical cap; exclude IndexedDB index/engine overhead. If the browser's actual quota rejects writes earlier, apply the same safe storage-failure behavior. Warn at 80% capacity. At the hard limit, never prune history automatically; prompt cleanup of eligible sessions and block starting or continuing tasks that require additional persisted events until space is available. Reserve enough persistence capacity before a task turn so it cannot execute without room for its records. Active and unresolved records remain protected. Use versioned, non-destructive database migrations; if migration or database access fails, preserve existing records, show an actionable error, and block new Agent work that requires persistence until storage is healthy. Model context is reconstructed from completed turns and complete tool-call/result pairs; incomplete in-flight requests are discarded and never replayed. Keep task lifecycle state separate from PTY safety state: the task may be stopped or interrupted while a PTY remains locked because an action awaits review.

**Session-list behavior:** sort sessions by most recent activity and pin sessions with a running task or a pending approval/review above the rest. After a full application restart, reopen the last-viewed session, but restore all tasks paused and clearly mark any action waiting for manual review. “New session” opens a blank composer without immediately consuming a session slot; persist the new session when the user first enters a draft. After the first question is sent, generate its initial title deterministically by normalizing whitespace and taking the first 32 characters; do not make an extra model request. A manually renamed title is never overwritten automatically.

Show one primary session status: draft, running, waiting for approval, waiting for review, paused after restart, stopped, or completed. Show the PTY Agent-write lock as a separate safety marker so task status does not hide an unresolved terminal action.

If a dispatched action remains unresolved after restart, keep its session paused. Because the original PTY cannot be identified until the user rebinds it, temporarily withhold terminal tools globally while any restored review target is still unbound. After each target is rebound, lock that exact PTY against Agent writes until manual review clears the action; once all restored targets are identified, other PTYs remain usable. Ordinary chat remains available throughout.

Reuse the existing review actions after restore: “I reviewed it; continue” clears the review lock and starts a fresh model request from saved history; “End task” clears the review lock and ends the task. Taking no action leaves the review pending and the PTY write-locked. Neither action replays the dispatched command.

If the app stopped after dispatch but before saving an observation, rebind for review and capture a fresh bounded, redacted screen when available. On “continue,” provide that as the reviewed result in a fresh model request and explicitly state that the command was already dispatched, its original result was not captured, and it must not be replayed. If no screen is available, keep the outcome unknown and ask the user what to do. “End task” records the review decision and unlocks without a model call.

Show a delete control on each session whenever that session is eligible for deletion; users do not need to wait for a storage warning. Disable deletion for running sessions and sessions with pending approval, review, or unresolved dispatched actions, and show why. The storage-management view also lists usage and eligible sessions for explicit one-or-more selection and confirmation.

Editing an earlier user question creates a new session with that text as its draft. Keep the original session unchanged and never send the edited prompt automatically.

Autosave each thread's composer draft 300 ms after typing pauses. Flush the latest draft before switching sessions or sending it, and show whether the draft is saving or saved. A restart restores only the last successfully persisted draft and never submits it automatically.

Before deletion, show the session title and the data that will be removed (conversation, draft, and activity records). After confirmation, delete it permanently; do not keep a recycle bin.

**Stage 2 acceptance:** two threads retain separate histories, drafts, bounded redacted terminal observations, and target metadata across switching and restart; new sessions get a short title from the first user question and support manual renaming; raw terminal scrollback is not persisted; switching away and back preserves each thread's state, draft, and pending approval/review. While A is generating a response, switching to B leaves A running; only B's content and draft appear, A's streaming/result and captured PTY target remain attached to A, and its status appears in the session list. The user can open or stop A from B; B cannot start until A completes or is stopped. When A reaches approval or review, it waits there until the user opens A; after A ends, B restores its own valid binding and never inherits A's PTY implicitly. Restored drafts are never auto-submitted. Limits of 50 sessions, 2,000 events per session, 100 MiB total Agent session data, and 16 KiB per terminal observation are enforced with an 80% warning; reaching capacity never silently deletes history and prompts explicit cleanup of eligible sessions while protecting active and pending sessions; tasks requiring additional persisted events cannot start/continue until space is available, and task turns reserve persistence capacity before execution; deletion is unavailable for active or unresolved sessions; a draft-only session with no action in progress can be deleted after explicit confirmation, which also discards the draft; deleting an eligible session removes its persisted history; stopping invalidates undispatched approval requests and leaves dispatched actions unresolved for manual review without sending Ctrl+C or replaying them; an unresolved action blocks Agent writes to its exact PTY while other targets remain usable; manual review clears that block; after restart, pending approvals are invalidated and require fresh proposal and approval, tasks are paused until the user selects “Continue task,” which starts a fresh model turn from completed saved history and complete tool pairs without resuming interrupted requests or replaying commands; when unresolved PTYs have not yet been rebound after restart, terminal tools are temporarily withheld globally because their identities cannot yet be distinguished; after every such target is rebound, only the matching PTYs remain locked and other PTYs are usable; ordinary chat remains available throughout; every full application restart requires PTY rebinding in the first release, while saved target metadata remains available for history/review. Task lifecycle status and PTY review/lock status are represented separately.

### Stage 3 — selected work after persistent sessions

Only after Stage 2 acceptance:

- **Skills:** load relevant SKILL.md guidance on demand. Skills may guide a sequence but cannot grant approval, retarget the terminal, or bypass terminal_step.
- **Inspectable context summaries:** compact older context into a user-visible summary while preserving the goal, target, completed work, approvals, action IDs, and unresolved or unknown state. Keep the summary inspectable.
- **Settings and language:** move model connection and Agent behavior settings into Tabby's Settings UI. Default the response language to Tabby's interface locale and offer an optional user-selected language override. Continue using Vault for API keys when enabled.

**Session-list and recovery acceptance:** sort by recent activity, pin running and approval/review sessions, and reopen the last-viewed session after restart with all tasks paused. Verify the distinct session statuses and PTY lock marker; blank new sessions remain transient until draft input; titles use normalized first-question text (32 characters) and are not overwritten after manual rename; editing an old prompt creates a new unsent session; drafts autosave after 300 ms and flush on switch/send; eligible sessions can be deleted at any time with a confirmation that names the session and removed data, while protected sessions explain why deletion is unavailable; storage management supports explicit multi-selection; database failures preserve data and block work needing persistence; restored unresolved actions keep the PTY write-locked until review, with the existing continue/end choices and no command replay.

## Explicitly not in the active route

- Runtime steering, queued messages during an active task, and new interruption behavior are not planned.
- Session export/import and backup/restore across profiles, reinstalls, or machines are outside Stage 2; discuss them separately. Stage 2 persistence covers restarts and schema upgrades within the same Tabby data profile.
- Shell completion detection is not planned for now. Keep bounded observation, unknown status, and manual review where completion cannot be proven.
- Codex/App Server integration is a backup option only; the built-in Agent remains the active route.
- Multi-agent orchestration, broad plugin catalogs, unattended scheduling, and other unselected extensions are not part of this roadmap. Discuss them separately before adding scope.

## Release validation

Batch related changes into a coherent stage milestone and use one GitHub Actions run for repository checks and Windows x64 packaging, rather than building for each small edit. Use that portable artifact to complete desktop acceptance for the milestone. Desktop acceptance must cover local shells, native Tabby SSH, manually selected bastion destinations, multiple tabs and panes, stale targets, approval and review, large or redraw-heavy output, and sidebar usability. Keep all uncertain actions non-replayable.
