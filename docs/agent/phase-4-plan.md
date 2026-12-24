# Phase 4 detailed implementation plan

Updated: 2026-12-24

Status: Phase 4.0 accepted. Phase 4.1.1 source and the first Phase 4.3 sidebar timeline slice passed CI. Desktop acceptance for unbound chat and multi-turn replies remains open; the latest build adds provider error detail and chronological conversation rendering. Persistent multi-thread history, session switching, live terminal observations, and steering remain open.

## Goal

Give Tabby a complete, Codex-style Agent experience: multi-turn conversation, distinct tasks, a readable event timeline, live terminal observations, and queued user steering while work is in progress. The terminal is an optional tool for chat and the primary execution tool when target interaction is needed; its PTY and approval rules remain the execution boundary.

## Current baseline and prerequisites

- The model loop currently exposes one `terminal_step` action and requires approval before each write.
- General chat works without a bound terminal, and completed threads accept bounded follow-up messages. Persistent thread/session switching is not implemented yet.
- `TerminalAdapterService` sends one line, waits for a bounded interval, captures one screen snapshot, and reports completion as `unknown`.
- `BaseTerminalTabComponent` exposes `output$` and `getBufferSnapshot()`. Output chunks can signal updates; the xterm snapshot remains the readable-screen source.
- The latest portable build makes the review buttons reachable in a short sidebar. The user verified binding, command approval, Continue/End review actions, and local-shell use with no issues.
- Bastion SSH binding and the approved `hostname` command are verified, including continuing after review without replaying the command.

Phase 4 contract and coordinator work may proceed. Milestone 4.0 is accepted; continue UI and session work against the tested portable baseline.

## Invariants

- A task stays bound to its captured terminal component, session identity, and session generation.
- Switching a tab or Agent thread never changes a task's target.
- User messages are Agent steering, never bytes sent to the PTY.
- A PTY command already approved and sent is immutable. Steering received during execution waits for the review checkpoint.
- New steering received while an approval card is pending makes that proposal stale; it must be re-evaluated before approval.
- The terminal remains the source of truth for raw output. The Agent timeline receives bounded, redacted observations.
- Unknown outcomes remain paused and are never automatically retried.
- The first release continues to require explicit approval for every terminal command.
- No terminal tool is advertised to the model unless the thread has a currently valid terminal binding.
- Every tool result returns to the conversation loop for interpretation; the Agent must provide a user-facing answer or a clear next step.

## Milestones

### 4.0 — close the current acceptance gaps

- Verify that the next portable build keeps the review actions reachable in a short sidebar with a long screen snapshot.
- Confirm that reviewing the successful `hostname` output releases the pending state and permits the next model step without replaying the command.
- Complete the local-shell acceptance path.

**Gate:** accepted by the user. Continue/End cleared the review state, no command was replayed, and the local-shell path worked.

### 4.1 — define the task state and event contracts

Add typed models and capture the coordinator lifecycle before expanding UI behavior.

- `Thread`: stable ID, created/updated timestamps, title, target reference, status, and last event ID.
- `Turn`: a user goal or queued steering message, its source, and the events generated while processing it.
- `Event`: append-only typed records such as user message, plan update, assistant text delta, approval requested/approved/rejected, terminal input sent, output observation, review result, state change, and error.
- Keep `actionId` separate from `threadId` and `turnId` so a command can never be mistaken for a different action after refresh or recovery.
- Define explicit states: `idle`, `planning`, `streaming`, `waitingApproval`, `executing`, `observing`, `waitingReview`, `pausedDisconnected`, `completed`, `failed`, and `cancelled`.
- Represent `idle` as no active thread; lifecycle status values belong to task threads.
- Centralize transitions in the coordinator/session store; UI components render state and do not independently infer command status.
- The coordinator now records the goal, assistant responses, approval decisions, command submission, bounded/redacted screen observations, review decisions, errors, and lifecycle transitions on the active thread.
- Reused action IDs are rejected from the task event history. Stop remains a model-response cancellation and does nothing while a PTY command is in flight; it never sends Ctrl+C.

**Gate:** passed in Actions run `51362610705`; unit coverage exercises lifecycle transitions, the approved-command review cycle, the disconnected pause transition, and action-history lookup. PTY serialization remains enforced by the adapter.

### 4.1.1 — make the Agent conversation-first

- Allow user and assistant conversation without a bound terminal or host label. Require a valid binding only when a terminal action is requested.
- Build model requests from the active thread's bounded multi-turn history instead of only the original goal and most recent terminal action.
- Omit `terminal_step` from model requests when no valid terminal is bound; include it only after explicit binding.
- Keep the model/tool loop responsible for returning the terminal result to the Agent, and keep the post-review chat summary as the user-visible completion of a terminal task.
- Add explicit progress/plan events for user-visible work. Do not surface hidden chain-of-thought.

**Gate:** an unbound informational request returns a normal chat answer; a target-state request explains that a terminal must be bound; with a bound target, `hostname` reaches only the approved PTY and the observed hostname is returned in chat after review. No user prose is sent to the terminal.

### 4.2 — task/session manager

- Add a session list showing each task's title, target tab/label, current status, and last activity.
- Support creating a task from the focused terminal, switching among existing Agent threads, renaming, and archiving.
- Persist thread metadata and compact event history with a versioned schema. Store only bounded/redacted terminal observations; do not persist API keys or raw PTY scrollback.
- Bind a thread to its original session generation. If that target disconnects or is replaced, mark the thread paused and require explicit rebinding.
- Keep persistence and cross-restart recovery conservative: restoring a thread never replays pending or unknown actions.

**Gate:** two tasks bound to different tabs can be switched without retargeting either task; a stale or disconnected task cannot submit a command.

### 4.3 — event timeline and live output

- Render assistant updates, plan/status changes, approval cards, terminal actions, output observations, and review decisions as a chronological timeline.
- The sidebar renders the coordinator's typed thread events as timeline cards. Terminal snapshots are redacted before recording and collapsed in the timeline; the original terminal remains visible on the left. The first timeline slice passed Actions run `51372402945` and the user verified its command proposal/status cards.
- Subscribe to `output$` for activity signals. Coalesce high-rate chunks and capture bounded xterm snapshots instead of rendering raw ANSI/control sequences as chat text.
- Show the command, target, elapsed time, recent output, and state in a compact command card. Keep long output collapsed/scrollable and provide a clear link or cue to inspect the left terminal.
- Show task elapsed time and concise user-visible activity updates, then collapse the activity timeline when the final response arrives. Never present hidden model reasoning as progress.
- Keep task-start, streaming, and completion lifecycle events out of the activity transcript; show the current state as a readable status label and reserve the timeline for progress updates and actual actions.
- Render streaming and final Agent messages as sanitized Markdown. Keep both user prompts and Agent responses copyable, and allow native mouse text selection in prompts, responses, commands, and observations.
- Let users load a previous prompt into the composer for editing; submitting it starts a new task.
- Answer general informational requests directly in chat; use the bound terminal only for explicit terminal tasks or facts that require inspecting the target. Pass target label and terminal title as unverified hints, ask when they conflict with the requested host, and summarize terminal output in chat after review.
- Present executed commands and terminal observations as evidence-backed events, distinct from model suggestions.
- If the model reports changed files, label the report source. Treat file paths/diffs as verified only when backed by target-side evidence; designing an explicitly authorized diff-capture mechanism is required before claiming verified changes.
- Handle redraw-heavy output, ANSI formatting, login banners, and alternate-screen applications without copying unbounded history into the model context.
- Keep the active terminal view authoritative when side-panel summaries differ from the visible screen.

**Gate:** timeline projection and initial UI slice passed run `51372402945`. Follow-up usability acceptance must confirm readable Markdown streaming/final output, direct chat answers without terminal commands for informational questions, safe target matching before commands, a chat summary after reviewed terminal output, selectable user and Agent text, copy controls for both roles, prompt editing through the composer, and a timeline without generic lifecycle cards. Live output coalescing, redraw/alternate-screen behavior, output truncation, and redaction stress coverage remain open; command/observation provenance and evidence-labeled file-change reporting remain required.

### 4.4 — steering while a task is running

- Keep the composer editable while the model is thinking or the task is active.
- During model generation, accept a steering message into a visible queue without cancelling the active request. Apply it at the next safe model checkpoint.
- If the current response proposes a command and queued steering arrived before approval, mark that proposal stale and regenerate the proposal with the new instruction. Do not expose the stale proposal for approval.
- During PTY execution, queue steering and label it as waiting. Do not alter the approved command or send the message to the shell.
- At `waitingReview`, preserve the review gate. The user must resolve the command result before another terminal step begins.
- Distinguish `Stop response`, `End task`, and `Interrupt terminal command`. The first two never send Ctrl+C. Terminal interruption is a separate explicit action and must show the bound target and process risk.
- Show whether queued steering is waiting, being applied, or incorporated into the latest model request.

**Gate:** a steering message during model generation does not cancel the request; a message during PTY execution does not write to the shell; stale proposals cannot be approved; no second PTY action starts before the current review is resolved.

### 4.5 — integration and usability pass

- Verify thread switching, resizing, sidebar left/right placement, long timelines, short window heights, and nested terminal-snapshot scrolling.
- Test user typing in the terminal while output is streaming; surface the handoff and avoid attributing manual output to an Agent command.
- Verify that archived or disconnected threads do not capture a newly focused terminal implicitly.
- Add focused coordinator, session-store, event-reducer, and queue tests before producing a Windows portable build.

**Phase 4 acceptance:** a user can keep multiple Agent threads, watch bounded live progress, steer a running task without interrupting it, and safely resume only the exact still-valid terminal target.

## Deferred to Phase 5

- Shell integration and reliable prompt/exit-status signals for supported local and SSH shells. Unsupported shells, menus, password prompts, and ambiguous results keep the `unknown` fallback.
- Automatic context compaction that preserves the goal, target, decisions, action IDs, and unresolved review state.
- On-demand `SKILL.md` workflows with prerequisites, expected evidence, and stop conditions. Skills still use the same terminal action and approval flow.
- Move model and Agent settings to Tabby Settings, store keys in Vault where available, and follow Tabby's locale with an optional language override.
- Complete cross-restart/disconnect recovery and audit retention policy.

## Deferred beyond Phase 5

- Explicit multi-terminal tasks and parallel read-only investigations, each with a distinct target binding.
- Reusable team workflows, resumable jobs, or scheduled automation with separate unattended permissions and audit controls.
- Broader MCP/tool catalogues or child-agent orchestration only when measured workflows require them.
