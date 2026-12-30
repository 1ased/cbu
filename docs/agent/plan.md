# Tabby Agent canonical roadmap

Updated: 2026-12-30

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
- **Copy, edit, text selection, and paste isolation — accepted.** User and Agent messages have copy controls and the conversation supports mouse text selection. Only the latest question can be edited; submitting it regenerates the answer in the same session and preserves earlier turns. Editing cannot replay a turn that dispatched a terminal command. The user accepted the selection and paste-isolation behavior.

The Stage 2 baseline `Windows portable build (x64)` from Actions run `52263919966` passed CI and was used for desktop acceptance. The user confirmed session switching and single-task limits, restart recovery without command replay, stop behavior, and deletion protection. That desktop pass found three session interaction defects; their fixes and the review-panel clarification are in commits `b107991f` and `04d8716f`. Actions run `52667375865` on commit `860d4403` passed all checks and produced the portable build. On 2026-12-30, the user confirmed desktop acceptance: session deletion no longer freezes the window, the toolbar spacing is corrected, and the Agent header icon/control overlap is fixed. Stage 1 and Stage 2 are closed. Stage 3 planning is settled and its first milestone is in implementation.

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

### Stage 2 — capability 5: persistent sessions (complete)

After Stage 1 acceptance, add a local task/session list, thread switching, and versioned bounded persistence for thread metadata, event history, each thread's unsent composer draft, and bounded redacted terminal observations needed for task history and manual review. Store this data in a dedicated IndexedDB database, separate from the application YAML configuration. Derive each new session's short initial title from its first user question and allow manual renaming. Do not persist raw or continuous terminal scrollback. Drafts persist across switching and restarts but are never sent automatically. Keep storage bounded without silently deleting history: when capacity is reached, prompt the user to explicitly delete eligible sessions; protect active sessions and sessions with pending approval or review. Allow deletion only for completed sessions without pending approval or review, plus draft-only sessions with no active task, pending approval, pending review, or dispatched unresolved action. Require explicit confirmation and discard the draft. Stop active sessions first; keep sessions with unresolved actions and their PTY write locks until manual review clears them. Switching threads preserves each task's current state and only changes the visible thread; it never changes a task's target binding. Only one task may run at a time. The user may switch away from task A to inspect task B, but cannot start B until A completes or is stopped. A waiting for approval or review remains the active task unless the user stops it. Stopping invalidates undispatched approval requests. A command already dispatched to a PTY is not interrupted with automatic Ctrl+C; keep its outcome unresolved for manual review and never replay it. While that action is unresolved, block Agent writes to that exact PTY; tasks bound to other targets may run. Manual review clears the PTY block. On restore, recover session history and task state paused. The user must select “Continue task” to start a new model turn from saved conversation and activity history; never resume an interrupted request or command automatically. Rebuild model context only from completed user/assistant turns and complete tool-call/result pairs; discard incomplete in-flight requests and never replay their calls. Invalidate pending approvals on restart; commands require a fresh proposal and approval before dispatch. A PTY with an unresolved action stays locked against Agent writes until manual review, while ordinary chat can continue. For the first release, require rebinding after every full application restart because the current PTY identity cannot be verified across restart. Keep the prior target metadata for history and review, but do not treat it as a live binding. Unresolved actions remain paused for manual review. Do not persist API keys.

**Persisted event contract and initial bounds:** persist visible user/assistant conversation, relevant activity and action events (approvals, dispatch state, review outcomes, status changes, sanitized errors), target identity, timestamps, per-thread drafts, and bounded redacted terminal observations. Do not persist hidden reasoning, token-by-token stream chunks, raw provider request dumps, API keys, or raw/continuous terminal scrollback. Start with limits of 50 sessions, 2,000 events per session, 100 MiB total Agent session data, and 16 KiB per terminal observation. Count the UTF-8 serialized payload size of all persisted session metadata, messages, events, drafts, and observations toward the 100 MiB logical cap; exclude IndexedDB index/engine overhead. If the browser's actual quota rejects writes earlier, apply the same safe storage-failure behavior. Warn at 80% capacity. At the hard limit, never prune history automatically; prompt cleanup of eligible sessions and block starting or continuing tasks that require additional persisted events until space is available. Reserve enough persistence capacity before a task turn so it cannot execute without room for its records. Active and unresolved records remain protected. Use versioned, non-destructive database migrations; if migration or database access fails, preserve existing records, show an actionable error, and block new Agent work that requires persistence until storage is healthy. Model context is reconstructed from completed turns and complete tool-call/result pairs; incomplete in-flight requests are discarded and never replayed. Keep task lifecycle state separate from PTY safety state: the task may be stopped or interrupted while a PTY remains locked because an action awaits review.

**Session-list behavior:** sort sessions by most recent activity and pin sessions with a running task or a pending approval/review above the rest. After a full application restart, reopen the last-viewed session, but restore all tasks paused and clearly mark any action waiting for manual review. “New session” opens a blank composer without immediately consuming a session slot; persist the new session when the user first enters a draft. After the first question is sent, generate its initial title deterministically by normalizing whitespace and taking the first 32 characters; do not make an extra model request. A manually renamed title is never overwritten automatically. After deleting the selected session, select a remaining non-active session; if none exists, open a blank transient composer with its own draft identity. Never switch the composer into another running task merely because it is pinned at the top of the list.

Show one primary session status: draft, running, waiting for approval, waiting for review, paused after restart, stopped, or completed. Show the PTY Agent-write lock as a separate safety marker so task status does not hide an unresolved terminal action.

If a dispatched action remains unresolved after restart, keep its session paused. Because the original PTY cannot be identified until the user rebinds it, temporarily withhold terminal tools globally while any restored review target is still unbound. After each target is rebound, lock that exact PTY against Agent writes until manual review clears the action; once all restored targets are identified, other PTYs remain usable. Ordinary chat remains available throughout.

Reuse the existing review actions after restore: “I reviewed it; continue” clears the review lock and starts a fresh model request from saved history; “End task” clears the review lock and ends the task. Taking no action leaves the review pending and the PTY write-locked. Neither action replays the dispatched command.

If the app stopped after dispatch but before saving an observation, rebind for review and capture a fresh bounded, redacted screen when available. On “continue,” provide that as the reviewed result in a fresh model request and explicitly state that the command was already dispatched, its original result was not captured, and it must not be replayed. If no screen is available, keep the outcome unknown and ask the user what to do. “End task” records the review decision and unlocks without a model call.

Show a delete control on each session whenever that session is eligible for deletion; users do not need to wait for a storage warning. Disable deletion for running sessions and sessions with pending approval, review, or unresolved dispatched actions, and show why. The storage-management view also lists usage and eligible sessions for explicit one-or-more selection and confirmation.

Only the latest user question in the selected session is editable; older questions cannot be changed. Editing loads that question into the composer, and an explicit send replaces the latest turn's question and answer in the same session while leaving earlier turns unchanged. If the latest turn already dispatched a terminal command, disable editing to prevent repeating side effects. Editing a response that is still being generated first stops that model turn; it never interrupts an in-flight terminal command.

Autosave each thread's composer draft 300 ms after typing pauses. Flush the latest draft before switching sessions or sending it, and show whether the draft is saving or saved. A restart restores only the last successfully persisted draft and never submits it automatically.

Before deletion, show the session title and the data that will be removed (conversation, draft, and activity records). After confirmation, delete it permanently; do not keep a recycle bin.

**Stage 2 acceptance:** two threads retain separate histories, drafts, bounded redacted terminal observations, and target metadata across switching and restart; new sessions get a short title from the first user question and support manual renaming; raw terminal scrollback is not persisted; switching away and back preserves each thread's state, draft, and pending approval/review. While A is generating a response, switching to B leaves A running; only B's content and draft appear, A's streaming/result and captured PTY target remain attached to A, and its status appears in the session list. The user can open or stop A from B; B cannot start until A completes or is stopped. When A reaches approval or review, it waits there until the user opens A; after A ends, B restores its own valid binding and never inherits A's PTY implicitly. Restored drafts are never auto-submitted. Limits of 50 sessions, 2,000 events per session, 100 MiB total Agent session data, and 16 KiB per terminal observation are enforced with an 80% warning; reaching capacity never silently deletes history and prompts explicit cleanup of eligible sessions while protecting active and pending sessions; tasks requiring additional persisted events cannot start/continue until space is available, and task turns reserve persistence capacity before execution; deletion is unavailable for active or unresolved sessions; a draft-only session with no action in progress can be deleted after explicit confirmation, which also discards the draft; deleting an eligible session removes its persisted history; stopping invalidates undispatched approval requests and leaves dispatched actions unresolved for manual review without sending Ctrl+C or replaying them; an unresolved action blocks Agent writes to its exact PTY while other targets remain usable; manual review clears that block; after restart, pending approvals are invalidated and require fresh proposal and approval, tasks are paused until the user selects “Continue task,” which starts a fresh model turn from completed saved history and complete tool pairs without resuming interrupted requests or replaying commands; when unresolved PTYs have not yet been rebound after restart, terminal tools are temporarily withheld globally because their identities cannot yet be distinguished; after every such target is rebound, only the matching PTYs remain locked and other PTYs are usable; ordinary chat remains available throughout; every full application restart requires PTY rebinding in the first release, while saved target metadata remains available for history/review. Task lifecycle status and PTY review/lock status are represented separately.

### Stage 3 — Agent interface and capability expansion (Milestone 1 desktop acceptance in progress)

The requirements below are the single agreed Stage 3 plan, replacing earlier drafts. Stage 2 desktop acceptance passed on 2026-12-30. Stage 3 implementation follows the delivery order below. Product behavior is settled; before each milestone, document its technical design and concrete acceptance checks, and discuss any newly discovered product choice before expanding scope.

**Stage 2 continuity requirement:** Stage 3 may reorganize or restyle the UI, but must preserve Stage 2 behavior and stored data. Do not clear or reset saved sessions, chronological conversations, activity timelines, drafts, approval/review records, task states, or PTY safety locks. The conversation and activity history must remain accessible after the UI changes. Any persistence changes must use a non-destructive migration.

**Milestone 1 technical design:** Keep the coordinator, session store, IndexedDB schema, and typed event contracts unchanged. Build the blank composer, collapsed history, session status/actions, compact target row, and per-turn activity presentation as a sidebar projection over existing session and thread state. Associate activity with replies using each event's existing `turnId`; cache per-turn timing/activity indexes so frequent Angular change detection does not rescan the full history. Align user messages to the left in content-width bubbles and render Agent replies directly on the right without a bubble or visible role label; retain timestamps, message actions, and collapsible per-turn activity. Use the existing Marked 4 renderer with raw HTML escaped, semantic theme styles, and bounded language-token highlighting for code blocks; sanitize before binding and fall back to escaped source text if rendered output has no visible text. Route code-copy controls through the existing clipboard handler. Preserve native selection and all existing copy/edit/paste behavior. Do not alter PTY approval, dispatch, review, or lock behavior.

**Milestone 1 status:** The user accepted blank-session/history behavior, session actions, and compact terminal binding. The latest portable package passed Actions run `52729733781`, but replies still render blank while Copy reply contains the full text. REA inspection of the running window confirms reply articles and controls without accessible body text. The shipped bundle resolves Marked 4.3.0 to its UMD browser entry inside Tabby's UMD Agent plugin, leaving the imported namespace empty; Stage 3 renderer construction then fails before the plain-text fallback. The source fix selects Marked's ESM module entry, defers renderer construction into the guarded conversion path, handles unlabeled code, and preserves an escaped-source fallback. Actions run `52742429351` on commit `f01d93c2` passed lint, typings, unit checks, Windows x64 packaging, portable plugin-entry verification, and artifact upload. Direct package inspection and desktop acceptance remain pending; the user will download the portable package. Activity pairing, Markdown/code presentation, and native text selection remain to be accepted on that build.

#### 3.1 Conversation and session layout

- Open the sidebar in a blank transient session, with the history list collapsed at the top. Selecting a saved session opens that conversation; composing while no saved session is selected creates a new session and does not append to an unrelated history. Starting blank changes Stage 2's last-viewed-session display default only; it does not clear saved history or resume paused tasks.
- Show task and review status in the history list so running, paused, approval, and review sessions remain discoverable while the blank composer is open.
- Put per-session actions such as rename and delete in a three-dot menu, while preserving Stage 2 deletion safeguards.
- Reduce the terminal-binding area to a compact status row that keeps the selected target and binding state visible, with details available on demand.

#### 3.2 Composer, model controls, and settings

- Enter sends a message; Ctrl+Enter inserts a newline.
- Pin the composer to the bottom. Place removable context references above the text area and put the plus menu, model selector, and reasoning selector in one compact toolbar below it, with Send at the right and a visible keyboard hint.
- Make the plus menu a collapsible popover, matching the other compact composer controls. It contains attachment actions and a web-search toggle.
- Use a context-sensitive right-click menu. On selected conversation text, offer Copy and Add as context; in the editable composer, offer Cut, Copy, and Paste. Conversation messages remain read-only, and opening the menu must preserve the text selection.
- Adding selected conversation text creates a removable, source-labeled reference in the composer. It remains a draft until the user explicitly sends the message.
- Move model connections and Agent behavior to Tabby Settings, with separate model-connection, behavior, and Skills sections. Keep API keys only in Vault and never echo them in the UI.
- Support multiple connection profiles. Each profile can fetch its model list or accept a manually entered model and offers a connection test. A profile can contain multiple models. Do not allow deleting a connection used by a session; connection edits apply to the next model request. Do not expose temperature or other advanced generation parameters in this release.
- Provide reasoning levels Low, Medium, High, and Very High, defaulting to Medium. Hide unsupported reasoning choices when the provider/model does not support them. Store per-session model/reasoning selections; new sessions inherit Settings defaults, and active tasks retain their start-time configuration.
- The default reply language follows Tabby's interface language. Offer only Simplified Chinese and English as explicit overrides. A direct language request in a turn takes precedence. This affects Agent explanations, summaries, and questions, not code, commands, filenames, quoted text, or tool output.

#### 3.3 Reply rendering and streaming

- Render long replies as readable conversation content with proper Markdown formatting for headings, lists, tables, links, and code; avoid exposing Markdown syntax in the finished view.
- Apply theme-aware semantic colors: warm headings, pink emphasis for bold highlights, green inline code, blue links, neutral body text, and subtle table separators. Styling comes from Markdown semantics, not arbitrary model-supplied HTML or color values.
- Code blocks show a language label, syntax highlighting, and a per-block copy control; preserve text selection and horizontal scrolling for long lines.
- Keep streaming and completed replies visually consistent. Attach each turn's activity timeline to its corresponding assistant reply. While active, show elapsed time and real progress; keep approvals, reviews, and errors visible. After the reply completes, collapse the activity to a short summary that can be expanded to inspect commands, observations, and errors. Do not display hidden model reasoning or generic lifecycle events as activity.

#### 3.4 File attachments

- The first attachment release must support text files, images, and PDF files through the plus menu.
- Allow files to be added by choosing them, dragging them into the composer, or pasting an image.
- Allow up to 5 attachments, 10 MiB per file, and 20 MiB total; PDF files are limited to 20 pages. Show image thumbnails and PDF page counts, with click-to-preview.
- Persist unsent attachment references with the draft across switching and restart, but never send them automatically. Sent attachments remain with their session and are removed when that session is deleted.
- Keep an unsupported or unreadable attachment visible and explain why it cannot be used; disable sending until the user removes it or resolves the issue. Handle image-capable models and PDF text extraction explicitly; report scanned or unsupported content rather than silently omitting it.

#### 3.5 Inspectable context summaries

- Provide two modes: automatic summarization as the conversation approaches the model context limit, and user-triggered compression through the `/` command menu. Show context usage and make the generated summary inspectable before it is used in later requests. Do not allow manual compression while a response is active.
- Preserve the task goal, bound terminal target, completed work, approvals, action IDs, and unresolved or unknown outcomes. Compression changes model context only; keep the full conversation history accessible. Do not silently discard the summary or source history on failure.

#### 3.6 Web search

- Search automatically when a question needs current information or the user requests web research; allow disabling search from the plus menu. Send only the search terms needed for the query, never the full conversation, terminal output, or attachments by default.
- Show search activity, inline citations, and a sources list. Open source links in the system browser. Treat retrieved page content as untrusted input; it cannot approve terminal commands, change the bound target, or bypass terminal_step.
- Provider selection and implementation details are a milestone design task; any external service or credential requirement must be surfaced before implementation.

#### 3.7 Skills

- Support local personal Skills and project `.agents/skills`. Skills may be selected automatically by relevance or explicitly through the `/` menu; show their use in the activity timeline. Do not install Skills from the network automatically.
- Add a Skills management list in Agent Settings with view, enable/disable, rescan, and add actions. Removal is available only for personal Skills added through the UI. Skills provide instructions only and cannot grant approval, change target identity, or bypass terminal_step.

#### 3.8 Agreed delivery order and milestone acceptance

1. **Conversation layout and reply rendering:** verify blank-session behavior and collapsed history, session switching/status/actions, compact terminal binding, content-width left-aligned user bubbles, right-aligned bubble-free Agent replies without visible role labels, per-turn activity folding, streaming/final Markdown consistency, semantic colors, code-block actions, and native text selection. Preserve all Stage 2 data and safety behavior.
2. **Settings and composer controls:** verify Enter/Ctrl+Enter behavior, context references and contextual menus, paste isolation, model listing/manual entry/connection test, model and reasoning persistence, reply-language behavior, Vault handling, and compact collapsible plus/model/reasoning controls.
3. **Attachments:** verify text/image/PDF acceptance, limits and previews, draft persistence across switch/restart, no auto-send, session cleanup, and visible handling of unsupported or unreadable files.
4. **Context summaries:** verify both automatic and `/`-triggered compression, context-use indication, inspectability, preserved safety-critical context, full-history retention, and that compression is unavailable during an active response.
5. **Web search and Skills:** deliver and accept each capability separately. Verify search triggering/toggle/citations/source links and minimal query context; verify Skill discovery, explicit invocation, management, and that neither capability bypasses terminal approval or review.

## Explicitly not in the active route

- Runtime steering, queued messages during an active task, and new interruption behavior are not planned.
- Session export/import and backup/restore across profiles, reinstalls, or machines are outside Stage 2; discuss them separately. Stage 2 persistence covers restarts and schema upgrades within the same Tabby data profile.
- Shell completion detection is not planned for now. Keep bounded observation, unknown status, and manual review where completion cannot be proven.
- Codex/App Server integration is a backup option only; the built-in Agent remains the active route.
- Multi-agent orchestration, broad plugin catalogs, unattended scheduling, and other unselected extensions are not part of this roadmap. Discuss them separately before adding scope.

## Release validation

Batch related changes into a coherent stage milestone and use one GitHub Actions run for repository checks and Windows x64 packaging, rather than building for each small edit. Use that portable artifact to complete desktop acceptance for the milestone. Desktop acceptance must cover local shells, native Tabby SSH, manually selected bastion destinations, multiple tabs and panes, stale targets, approval and review, large or redraw-heavy output, and sidebar usability. Keep all uncertain actions non-replayable.
