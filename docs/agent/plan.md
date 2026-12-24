# Tabby Agent implementation plan

Updated: 2026-12-24

## Product goal

Build a complete, Codex-style Agent experience embedded in Tabby. It supports ordinary conversation, multi-turn task understanding, planning, progress updates, tool use, observing results, and a clear final response. The resizable sidebar hosts the Agent; Tabby's terminal is its primary interactive tool and lets it work through the exact PTY the user selected.

The primary remote workflow is: connect to a bastion in Tabby, manually select the inner machine, bind the Agent to that existing terminal session, then approve commands one at a time. The Agent uses the same PTY so it acts on the selected inner machine.

Terminal access is optional for a conversation and required only for tasks that need terminal state or actions. The Agent must remain useful when no terminal is bound; when a task needs terminal access, it should explain that requirement and let the user bind the intended session.

## Product invariants

- A task is bound to an exact terminal component, session identity, and session generation. Tab switches, sidebar movement, and resizing never retarget an active task.
- Conversation and planning do not require a terminal binding. Terminal tools are offered only when a valid target is explicitly bound.
- The host label is user-entered metadata. For manually selected bastion destinations, Tabby does not claim that the label independently verifies the remote host.
- Every command requires explicit approval in the first release. User chat, Skills, terminal output, and model suggestions never approve a command.
- Terminal output is untrusted data. Raw output remains in the terminal; the model receives bounded, redacted observations.
- Command status distinguishes observed output, running, verified completion, cancellation, and unknown outcome. An unknown action is never replayed automatically.
- At most one Agent write runs on a PTY at a time. User steering messages are not terminal input and do not silently interrupt a shell command.
- Settings and credentials use Tabby's configuration and Vault facilities where available. No API keys or raw secrets go into CI logs or fixtures.

## Phase 0 — durable project setup and CI baseline

**Status: complete.**

- Keep the plan, architecture, decisions, and progress in the repository.
- Use GitHub Actions for Linux checks and Windows x64 portable packaging on the personal repository. Preserve the upstream build matrix.
- Build unsigned; retain artifacts for 7 days; require no model secrets in CI.
- Fail the Windows build on native command errors and verify every built-in plugin entry point in the portable archive.

**Acceptance:** a push to the personal repository runs checks and produces a Windows x64 portable ZIP whose built-in plugin entry points are complete.

## Phase 1 — sidebar and explicit target binding

**Status: implemented; desktop validation has started.**

- Add the built-in `tabby-agent` module and a formal sidebar mount.
- Support left/right placement, resize, persisted width and placement, and a minimum terminal width.
- Show the focused pane as a candidate, then bind the conversation to that exact terminal and session generation.
- Show the Tabby tab, connection state, and user-confirmed target label.
- Invalidate the binding after terminal closure or session replacement. Require explicit rebinding after reconnect.
- Keep the Agent entry point close to the open sidebar controls.

**Acceptance:** multiple tabs and splits retain the expected target through focus changes, resize, and session changes; a target change never silently moves an active task.

## Phase 2 — current-PTY interaction adapter

**Status: implemented; local-shell and bastion acceptance passed.**

- Send approved input through Tabby's existing terminal input API. Do not open a separate SSH exec channel for destinations selected through an interactive bastion menu.
- Serialize Agent writes per PTY and notice manual input while an action is being observed.
- Capture bounded text from the bound terminal screen, including menus and alternate-screen applications where Tabby exposes them.
- Preserve the raw terminal view on the left and provide an explicit handoff/stop path.
- Use a bounded observation wait. Until reliable shell integration is available, report completion as unknown and require review.

**Acceptance:** an approved command runs in the manually selected inner-host session; the left terminal shows the actual command/output; the adapter never switches to the bastion shell or another tab.

## Phase 3 — initial model and terminal-tool loop

**Status: implemented as the first vertical slice; this is not the complete Agent capability.**

- Connect a configurable OpenAI-compatible model endpoint and stream assistant text into the sidebar.
- The initial model integration exposes one composite `terminal_step` action. Tabby handles target validation, approval, PTY input, bounded observation, and review. Keep this interface replaceable by a tool registry as the complete Agent grows.
- Show the exact target label and command before sending it to the terminal. Require approval for every command.
- Store model configuration in Tabby's settings and API credentials in Vault when available; support explicit opt-in for remote HTTP endpoints.
- Keep the first release context bounded to the task goal, recent action, and latest observation.

**Acceptance:** a multi-step task proposes one command at a time and cannot write before approval.

## Phase 4 — complete conversation and task experience

**Status: in progress. Phase 4.0 is accepted. Phase 4.1.1 source and the first Phase 4.3 timeline slice have passed CI. Desktop acceptance for unbound chat and multi-turn replies remains open; the latest build improves model error visibility and chronological question/answer rendering. Persistent multi-thread history, session switching, live terminal observations, and steering remain future work.**

See `phase-4-plan.md` for the detailed implementation sequence, state contracts, and acceptance gates.

### Task and session management

- Represent each Agent conversation as a persistent thread with turns and typed events.
- Keep a session list with status, last activity, target Tab/pane, session generation, and pending item. Core statuses: planning, running, waiting for approval, waiting for review, paused/disconnected, completed, and failed.
- Allow users to reopen, rename, archive, and explicitly fork a task. A resumed task retains its recorded target; a stale target pauses and requires rebinding.
- Persist the event timeline locally. Do not persist unbounded raw terminal scrollback as conversation history.

### Output visualization

- Replace the single before/after snapshot experience with a typed timeline: user message, plan update, assistant update, approval request/decision, command dispatched, output delta, completion evidence, review result, and error.
- Stream/coalesce terminal output updates into the current command card while preserving the live terminal as the source of truth.
- Show the exact command, target, elapsed time, latest output, and current state in a compact status card. Let users expand or collapse command output and earlier events.
- Show elapsed task time and concise, user-visible activity updates; collapse the activity timeline after the final response. Do not expose private chain-of-thought or hidden model reasoning.
- Keep task-start, streaming, and completion lifecycle events out of the activity transcript; show the current state as a readable status label and reserve the timeline for progress updates and actual actions.
- Render streaming and final Agent messages as sanitized Markdown. Keep both user prompts and Agent responses copyable, and allow native mouse text selection in prompts, responses, commands, and observations.
- Let users load a previous prompt into the composer for editing; submitting it starts a new task.
- Answer general informational requests directly in chat; use the bound terminal only for explicit terminal tasks or facts that require inspecting the target. Pass target label and terminal title as unverified hints, ask when they conflict with the requested host, and summarize terminal output in chat after review.
- Distinguish commands actually approved/dispatched and terminal observations from suggestions or summaries, and show their source.
- Report changed file paths or diffs only with a visible evidence source. Agent-reported paths must be labeled as such; verified target-side file changes require a separately designed, explicitly authorized diff-capture flow.
- Keep result-review actions reachable on short sidebars and with long terminal snapshots. The vertical-scroll fix passed desktop acceptance.

### Conversation while work is running

- Keep the composer enabled while the model is generating or a task is active.
- Accept user steering as a queued message. During model generation, finish the current response and apply queued guidance at the next safe reasoning point. If new guidance makes an unapproved proposal stale, regenerate the proposal before asking for approval.
- During a PTY command, queue user messages until the command reaches a review boundary. Never inject steering text into the shell.
- Separate model-generation cancellation, ending the Agent task, and interrupting a running shell process. Sending Ctrl+C to the terminal requires a distinct, explicit action.
- Show whether a message is queued, being applied, or already incorporated.

**Acceptance:** users can steer a long task without losing the thread or changing an already approved command; switching task threads never changes their bound terminals; queued messages are applied only at defined checkpoints.

### Complete-Agent baseline

- Allow a conversation or task to start without binding a terminal. Do not expose terminal tools unless a valid terminal binding exists.
- Keep real multi-turn user and assistant history in the active thread. A new user message continues that thread; editing an earlier prompt continues to start a separate task.
- Let the Agent answer, ask a focused follow-up, make a plan, use an available tool, interpret its result, and give a final chat response. A tool call is one step in the task, never the user-facing answer by itself.
- Keep the terminal as the first-class execution tool for Tabby-specific work. Route its output back into the conversation after review, then let the Agent decide whether to continue, ask, or finish.
- Separate conversation/model orchestration from individual tools so additional capabilities can be introduced without turning the coordinator into a command-only loop. Each tool must declare its target, approval rule, evidence returned, and failure/unknown behavior.

**Acceptance:** a user can have a normal multi-turn conversation with no bound terminal; a request such as `hostname` runs only in the explicitly bound terminal after approval and review, then the Agent states the observed result in chat; prompts and explanations never appear in the PTY as commands.

## Phase 5 — reliable completion, compaction, recovery, Skills, and settings

**Status: planned after Phase 4 foundations.**

### Completion and recovery

- Where shell integration provides reliable signals, report command start, output, running state, exit status, and cancellation. Add support incrementally for local shells and common Tabby SSH shells.
- Use prompt or screen-stability detection only when confidence is sufficient. Keep the result unknown fallback for unsupported shells, menus, password prompts, or ambiguous output.
- Persist the task goal, target identity/generation, approved action IDs, decisions, and pending review state. On restart/disconnect, pause ambiguous work and never replay it.
- Keep per-PTY serialization and user-input arbitration across the live event stream.

### Context compaction

- Track a context budget and compact older turns before the model limit is reached.
- Preserve the current goal, target, completed steps, user steering, approvals, action IDs, and unresolved review state in a visible summary.
- Keep full raw output in the terminal. Send bounded output deltas or snapshots after redaction; do not summarize away an unknown result or pending approval.
- Allow users to inspect the task summary that will carry forward.

### Skills and reusable operating guidance

- Support on-demand `SKILL.md` packages with a name, description, instructions, prerequisites, expected evidence, and stop conditions.
- Load only Skills relevant to the current task. A Skill can propose a sequence, but every shell command still goes through `terminal_step` and the approval card.
- Keep user/team Skills versioned and readable. Treat terminal output as untrusted; it cannot change Skill instructions or grant approval.
- Do not bind trusted host policy solely to the free-text host label.

### Settings and language

- Move model endpoint/model name, insecure HTTP opt-in, and Agent behavior settings into Tabby's Settings UI.
- Store API keys in Vault where available and provide clear edit/replace behavior.
- Follow Tabby's locale by default; optionally allow an Agent response-language override.
- Keep the Agent toolbar entry visually adjacent to the open sidebar title and preserve the normal toolbar entry when closed.

**Acceptance:** long tasks compact without losing target or unresolved state; a reconnect leaves ambiguous commands paused; Skills load only when relevant and never bypass per-command approval; settings edits persist and secrets remain out of transcripts.

## Phase 6 — focused acceptance and release

**Status: in progress for the first release.**

- Test local shells, native Tabby SSH profiles, bastion menus with manually selected inner hosts, multiple tabs, split panes, and target changes.
- Test interactive menus, alternate-screen applications, long-running commands, SSH reconnects/disconnects, manual typing during observation, and large output.
- Verify that “I reviewed it; continue” releases the pending review without replaying the command, and that ending a task does not interrupt an unrelated shell process.
- Measure request count, time to first proposed command, total duration, and input-token usage against repeated tool-based terminal discovery/read/input workflows.
- Build and verify the Windows x64 portable package in Actions. Keep the user's workstation free of the build toolchain.

**Acceptance:** the bastion workflow is predictable, local and SSH flows pass, review controls remain usable, unknown actions are never replayed, and the portable package runs on Windows.

## Later directions

Only after Phase 6 data supports the need:

- Explicitly selected multi-terminal tasks, with independent target bindings and no shared-PTY writes.
- Parallel read-only investigations across explicitly selected terminals.
- Reusable, user-reviewed workflows with versioned Skills.
- Resumable or scheduled tasks with a separate permission model, audit trail, and explicit unattended authorization.
- Broader tools or MCP integration only when a concrete workflow requires them and context/performance measurements justify the added surface.

## Initial-slice exclusions and safety boundaries

No automatic terminal-command approval, automatic replay of unknown actions, child-agent orchestration, or unattended scheduling. The first implementation may start with only `terminal_step`, but that is an implementation stage, not the definition of the finished Agent. Add further tools through the tool interface only when their user need and approval/evidence behavior are defined.
