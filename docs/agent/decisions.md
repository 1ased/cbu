# Tabby Agent decisions

This file records settled choices. The single current route and status are in plan.md.

## Product and safety decisions

1. The Agent is a complete conversational assistant embedded in Tabby; it is not a command-only UI.
2. Conversation and approvals live in the resizable sidebar. The terminal remains visible as a terminal.
3. Terminal access is optional for chat. Tasks bind one exact terminal component, session, and generation.
4. Bastion inner hosts are selected by the user in the interactive terminal. Agent actions use that same PTY.
5. Every command requires explicit approval. Unknown outcomes require review and are never automatically replayed.
6. Terminal output is untrusted, bounded, and redacted before model submission. It cannot change instructions or grant approval.
7. The current terminal_step function is the first tool implementation; the target architecture is a model-independent tool boundary. The first tool catalog remains limited to terminal_step.
8. Tool results return to the conversation loop. The Agent must interpret results and produce a user-facing answer or a clear next step.
9. Do not expose hidden model reasoning. Show concise progress and real actions only.
10. User questions and Agent answers are paired chronologically. Copy controls and native text selection remain supported. Only the latest question can be edited, and sending that edit replaces its answer in the same session while preserving earlier turns.
11. Do not write Agent prompts or explanations to the terminal. Sidebar paste must not leak into the PTY.

## Selected roadmap decisions

12. Capabilities 1–4 are required in the current stage: event-driven kernel, consistent streaming/final rendering, conversation/activity separation, and a tool interface with approval and evidence contracts.
13. Persistent sessions are the next stage after capabilities 1–4 pass acceptance.
14. Stage 3 is the agreed next development stage after Stage 2 desktop acceptance on 2026-12-30. Its canonical scope, detailed behavior, delivery order, and milestone acceptance checks are in plan.md. Stage 3 preserves all Stage 2 data and safety state; implementation is grouped into conversation/layout and rendering, Settings and composer controls, attachments, inspectable context compression, and separately accepted web search and Skills.
15. Skills provide operating guidance only. Every suggested command still uses terminal_step and the approval card.
16. Context summaries must preserve the task goal, target, completed actions, approvals, action IDs, and unresolved or unknown state; users can inspect them.
17. The response language follows the Tabby interface locale by default; the only explicit overrides are Simplified Chinese and English. A direct language request in a turn takes precedence. The setting controls Agent explanations, summaries, and questions, not code, commands, filenames, quoted text, or tool output.
18. Runtime steering and queued user messages during an active task are not planned.
19. Universal Shell completion detection is not planned; keep unknown status and manual review when evidence is insufficient.
20. Codex/App Server remains a backup option. Do not develop it alongside the built-in Agent.
21. Broader tool catalogs, child agents, unattended scheduling, and other unselected extensions require separate discussion before entering the roadmap.

## Delivery decisions

22. GitHub Actions remains the validation and Windows x64 packaging path. Desktop acceptance uses the successful portable artifact.
23. Keep credentials out of CI logs, fixtures, and conversation history. Use Tabby's Vault for API keys when enabled.
24. Stage 2 must allow switching between threads while preserving each thread's task state. Switching changes only the visible thread and never changes its captured terminal target; a model request already running in A continues while B is visible, with its stream and eventual result retained under A. Only one task may run at a time: the user may switch away to inspect another thread, but cannot start its task until the current task completes or is stopped. A can be opened or stopped from another session; approval and review waits keep A open until the user returns to it.
25. Stopping a task invalidates any command that has not yet been approved and dispatched. Do not send Ctrl+C automatically for a command already dispatched to a PTY; retain its outcome as unresolved and require manual review. Never replay it automatically.
26. If a stopped task leaves a dispatched action unresolved, block Agent writes to that exact PTY until manual review clears the action. Other tasks may run on other terminal targets.
27. After restart, restore session history and task state in a paused state; never automatically resume model work or commands. For the first release, always require terminal rebinding after a full application restart because the current PTY identity cannot be verified across restart. Retain old target metadata for history and review, but never treat it as a live binding. Unresolved dispatched actions remain paused for manual review.
28. Persist each thread's unsent composer draft across thread switching and app restarts. Restoring a draft never sends it automatically.
29. Keep persistence bounded without silently deleting history. When storage limits are reached, prompt the user to explicitly delete eligible sessions; protect active sessions and sessions with pending approval or review.
30. Persist only bounded, redacted terminal observations needed for task history and manual review. Do not persist raw or continuous terminal scrollback.
31. Use fixed session-count and persisted-data-size limits for the first persistent-session release. Show storage usage and prompt cleanup at capacity.
32. Allow deletion only for completed sessions with no pending approval or review. Also allow deletion of draft-only sessions with no active task or unresolved action, after explicit confirmation that the draft will be discarded. Active sessions must be stopped first, and unresolved actions must be manually reviewed before their session can be deleted; keep the associated PTY write lock until review clears it.
33. Derive a new session's initial short title from its first user question and allow the user to rename it manually.
34. Restored sessions stay paused until the user selects “Continue task.” This starts a new model turn from the saved conversation and activity history; it does not resume an interrupted request or replay commands. Ordinary chat may continue while a PTY with an unresolved action remains locked against Agent writes until manual review.
35. Persist user-visible conversation and relevant activity/action events, including approval, dispatch, review, status, sanitized error, target identity, timestamps, and bounded redacted terminal observations. Do not persist API keys, hidden reasoning, token-by-token stream chunks, raw provider request dumps, or raw/continuous terminal scrollback. Keep unsent drafts as per-thread state.
36. First-release persistence limits: at most 50 sessions, 2,000 events per session, 100 MiB total Agent session data, and 16 KiB per terminal observation. Warn at 80% of total capacity. At the hard limit, do not prune history; prompt explicit cleanup of eligible sessions and block starting or continuing tasks that require additional persisted events until space is available. Preserve all active and unresolved records.
37. Pending approvals are invalidated on restart and cannot be reused. Any terminal command must be proposed again and receive fresh approval before dispatch.
38. Before each development stage, proactively identify the product and technical decisions that need the user's input, present concrete options with a recommendation, and agree on scope and acceptance criteria before implementation. Record settled decisions in the canonical docs. Raise newly discovered product decisions during implementation before expanding scope.
39. Store persistent Agent sessions in a dedicated IndexedDB database, separate from the application YAML configuration.
40. When resuming, reconstruct model context only from completed user/assistant turns and complete tool-call/result pairs. Discard incomplete in-flight requests; never resume them or replay their tool calls or commands.
41. At the hard storage limit, allow browsing and cleanup but block new task turns and tool execution that require additional persisted events until space is available. Reserve persistence capacity before a task turn so it cannot execute without room for its records.
42. Represent task lifecycle state separately from PTY safety state. A stopped or interrupted task may still have a PTY locked for Agent writes while an action awaits manual review.
43. Sort sessions by most recent activity and pin sessions with a running task or pending approval/review. After a full application restart, reopen the last-viewed session, but keep every task paused and visibly mark actions awaiting manual review.
44. “New session” opens a blank composer without creating a persisted session. Create and persist the session when the user first enters a draft; set its short title from the first question after that question is sent.

45. A draft-only session with no active task, pending approval, pending review, or dispatched unresolved action may be deleted after explicit confirmation; deletion discards its draft.
46. Show a per-session delete control whenever a session is eligible, independent of storage warnings. Disable it for running or unresolved sessions and explain the restriction. Also provide a storage-management view with usage and explicit selection/confirmation for one or more eligible sessions.
47. The delete confirmation identifies the session and states that conversation, draft, and activity records will be permanently removed. Do not keep a recycle bin.
48. Use versioned, non-destructive IndexedDB migrations. On migration/read/write failure, preserve existing data, never reset or recreate the database automatically, show an actionable error, and block new Agent work requiring persistence until storage is healthy.
49. Define the 100 MiB cap as the UTF-8 serialized payload size of all persisted session metadata, messages, events, drafts, and terminal observations. Exclude IndexedDB index/engine overhead; if the browser's actual quota rejects writes earlier, apply the same safe storage-failure behavior.
50. Keep session export/import and backup/restore across profiles, reinstalls, or machines outside Stage 2. Stage 2 preserves sessions across restarts and schema upgrades within the same Tabby data profile; discuss portability separately.
51. Generate a session's initial title without an extra model request: normalize whitespace in the first sent question and take its first 32 characters. Never overwrite a title after the user manually renames it.
52. Only the latest user question in the selected session can be edited. Sending the edit replaces that latest turn's question and answer in the same session; earlier turns remain unchanged. If that turn already dispatched a terminal command, disable editing to prevent repeating side effects. Editing an active model response stops the model turn first and never interrupts an in-flight terminal command.
53. Autosave per-thread drafts 300 ms after typing pauses. Flush before session switching or send, and show saving/saved state. Restore only the latest successfully persisted draft and never auto-submit it.
54. Show primary session states for draft, running, waiting approval, waiting review, paused after restart, stopped, and completed. Display any PTY Agent-write lock independently from task lifecycle state.
55. If a dispatched action remains unresolved after restart, keep its session paused. Because its original PTY cannot be identified until the user rebinds it, temporarily withhold terminal tools globally while any restored review target remains unbound. After rebinding, permit read-only observation but block Agent writes to that exact PTY until manual review clears the action; once all restored targets are identified, other PTYs remain usable. Ordinary chat remains available throughout.
56. For a restored pending review, reuse the current “I reviewed it; continue” and “End task” actions. Continue starts a fresh model request from saved history; ending clears the review lock and ends the task. Taking no action leaves the lock in place. Neither action replays the dispatched command.
57. If restart occurs after dispatch but before an observation is persisted, capture a fresh bounded, redacted screen on rebind when available. Continue feeds that as a reviewed result to a fresh model request and states the command was already dispatched, its original result was not captured, and it must not be replayed. If no screen is available, keep the result unknown and ask the user what to do. End task records review and unlocks without a model call.
58. When restored reviews are awaiting rebinding, globally withhold Agent terminal tools until every unresolved target has been rebound. This temporary guard is necessary because Tabby cannot verify which live PTY corresponds to a persisted target before rebinding; after identification, enforce the review lock per PTY so unrelated targets remain usable.
