# Tabby Agent implementation plan

## Product goal

Add a lightweight Agent to Tabby in a separate, resizable sidebar. The sidebar holds the conversation, command approval, and compact results. The selected terminal remains visible on the left. Approved commands and their actual shell output appear in that terminal.

The primary remote workflow is: connect to a bastion in Tabby, manually select the inner machine in its menu, then bind the Agent to that already-open terminal session. The Agent must use the same PTY so it acts on the selected inner machine.

## Phase 0 — durable project setup and CI baseline

- Keep this plan, architecture, decisions, and progress in the repository.
- Use the existing build workflow with personal-repository conditions: Linux checks plus a Windows x64 package; keep the original upstream matrix unchanged when running in `Eugeny/tabby`.
- Retain development artifacts for 7 days. Build unsigned; no signing, Sentry, or model API secrets in CI.

**Acceptance:** a push to the personal repository runs the checks and produces a downloadable Windows x64 portable ZIP without requiring workstation dependencies or Actions secrets.

## Phase 1 — sidebar and explicit target binding

- Add a built-in `tabby-agent` module and a formal sidebar mount in Tabby's application layout.
- Support left/right placement, drag-to-resize, persisted width/placement, and a minimum terminal width.
- Bind a new conversation to the focused terminal pane. Show the Tabby tab, session status, and user-confirmed inner host label.
- Freeze the binding for the active task. Switching tabs does not retarget it. A closed or reconnected session pauses the task and requires rebinding.

**Acceptance:** multiple tabs and splits keep the expected target through focus changes, reorder, resize, and session reconnect.

## Phase 2 — current-PTY interaction adapter

- Add an adapter around Tabby's terminal input, output, and session lifecycle APIs.
- Send approved input into the existing PTY. Do not open a separate SSH exec channel for a session that reached its destination through a bastion menu.
- Serialize Agent writes per PTY and arbitrate them with manual user input. Only submit when the interaction state is safe; expose a clear handoff/stop control.
- Capture a bounded, plain-text observation from the actual active terminal buffer, including alternate-screen programs and menus. Preserve the raw terminal view on the left.
- Detect session replacement, disconnect, shell prompts, and command completion only where the available shell integration gives reliable evidence.

**Acceptance:** after the user manually selects an inner bastion target, an approved command runs in that same session; the left terminal shows the real command and output, and the adapter never mistakes the bastion shell for the selected inner shell.

## Phase 3 — minimal Agent loop and approvals

- Connect a configurable model endpoint and stream assistant text into the sidebar.
- Give the model one composite `terminal_step` capability. Tabby binds the target, submits one approved command or observation request, waits for a bounded interval, and returns the resulting observation.
- Show the exact target and full command in an approval card before writing to the PTY. Require approval for each command in the first release.
- Make `Stop` cancel the model request and release Agent input ownership without sending an unrequested Ctrl+C to a process.

**Acceptance:** a multi-step task proceeds one approved terminal action at a time; the model does not need to enumerate tabs or issue repeated read/send/poll tool calls.

## Phase 4 — bounded context, recovery, and safety

- Keep full output visible in the terminal and locally inspectable; send only a bounded output delta or bounded screen snapshot to the model.
- Distinguish `output observed`, `still running`, `completed with verified status`, `cancelled`, and `result unknown`.
- Save conversation, target session generation, approvals, and action IDs. Never replay an action after restart or disconnect when its result is unknown.
- Treat terminal output as untrusted content and redact detected secrets before sending context to a model.
- Add a context budget and a simple summary for old turns. Keep the latest task steps and unresolved state intact.

**Acceptance:** large output has a fixed model-context ceiling, and reconnect/restart leaves ambiguous actions paused for user review.

## Phase 5 — focused acceptance and release

- Exercise local shells, native Tabby SSH profiles, bastion menus with a manually selected inner machine, split panes, multiple tabs, alternate-screen menus, long-running processes, disconnects, and large output.
- Compare the same model and task using request count, time to first proposed command, total duration, and input-token usage.
- Build the Windows x64 portable package in Actions and use it for desktop acceptance.

**Acceptance:** the interaction is predictable on the bastion workflow, the CI package runs on Windows, and measurements show the one-step Agent path avoids the repeated tab-discovery/read/input tool cycle.

## Later directions

Prioritize only after Phase 5 data supports the need: stronger shell prompt detection; controlled interaction with menus and long-running programs; explicitly selected multi-tab tasks; reusable verified workflows; then resumable or scheduled jobs with separate unattended permissions.

## First-release exclusions

No MCP catalog, broad filesystem tool suite, child-agent orchestration, unattended scheduling, or automatic command approval in the first release.
