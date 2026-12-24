# Tabby Agent architecture

## Responsibilities

- **Sidebar UI:** multi-turn conversation, model selection, optional target display, plans/progress, approval cards, compact observations, stop/handoff controls, and history.
- **Agent coordinator:** owns the conversation and task loop: understand the latest user message in thread context, choose whether to answer/ask/plan/use a tool, stream user-facing updates, handle tool results, and produce a final response. It does not treat a tool proposal as the answer.
- **Tool registry/router:** advertises only tools available for the current thread and target. Each tool has a narrow implementation adapter and an explicit approval, evidence, and unknown-result contract.
- **Target binding:** holds the exact `BaseTerminalTabComponent` plus the session object/generation captured at task start. It never resolves a target from the currently active tab after binding.
- **Terminal interaction adapter:** the only Agent component allowed to write to a terminal. It serializes writes, tracks output and session lifecycle, captures bounded observations, and rejects stale target handles.
- **Model adapter:** handles the configured model protocol, streaming, cancellation, and bounded conversation context independently of any specific tool.
- **Persistence:** stores conversation turns, task events, and action IDs locally. It stores a user-confirmed host label as display metadata, not as proof of inner-host identity.

## Target and execution flow

1. Start or continue a conversation thread with no terminal binding required.
2. The coordinator uses the thread history to answer, ask a question, plan, or request an available tool. It exposes terminal actions only when that thread has a valid binding.
3. For a bastion workflow, the user signs in and chooses the inner machine in the terminal. The user binds the Agent to that session and confirms a target label; the Agent does not infer the menu choice from the outer SSH profile.
4. The model proposes one terminal command. The sidebar renders the target and exact command and waits for approval.
5. After approval, the coordinator rechecks the terminal and session generation, acquires PTY input ownership, writes the command, and releases or retains ownership according to observed process state.
6. The adapter returns a bounded output delta or screen snapshot. It reports a verified exit status only if shell integration supplies one.
7. The coordinator adds the result to the thread, lets the Agent interpret it, and either continues the task or returns a clear final chat response.

## Session state

`unbound → bound → awaiting_approval → submitting → observing → awaiting_approval | completed | running | unknown | cancelled`

- Tab focus changes do not alter `bound`.
- A session object change, tab close, or SSH reconnect invalidates the binding.
- An uncertain write is `unknown`; it is never automatically repeated.
- Only one Agent write may be active per PTY. Manual input ownership is visible and can be returned to the user.

## Output and context

The terminal remains the source of truth for raw output. The adapter stores a bounded local observation buffer and exposes a compact delta/snapshot to the sidebar and model. Screens with frequent redraws use the active xterm buffer, including the alternate buffer, rather than treating ANSI byte chunks as a readable transcript. Output is untrusted and secret redaction occurs before model submission. Thread history preserves user and assistant turns, tool calls/results, and task events. Context compaction preserves the current goal, confirmed target (when present), completed steps, user steering, approvals, action IDs, latest observations, and uncertain actions.

The initial implementation can advertise only `terminal_step`; coordinator and model APIs must not assume that terminal execution is the only way to answer. A new capability is added through the tool registry with its own authorization, approval, evidence, timeout, and recovery rules.

## Execution limits to validate

Tabby's public terminal API exposes PTY input/output and session changes, but does not currently provide Zap-style command blocks with universally reliable command boundaries and exit codes. Phase 2 must establish which local shells and SSH sessions can provide prompt/completion evidence. When evidence is absent, report a snapshot or unknown result instead of claiming success. A shell that runs an interactive bastion menu may not expose the inner host identity; the user confirmation and the currently bound PTY remain the target scope.

## Phase 2 adapter contract

- The terminal exposes a monotonically increasing session generation. A binding captures the terminal object, session object, and generation; a later rebind, reconnect, close, or destruction makes it stale.
- Screen observations come from the active xterm buffer and include the alternate screen. The frontend hard-caps snapshots at 80 lines and 12,000 characters.
- The adapter accepts one approved command line, rejects control characters and multiline input, and caps commands at 4,096 characters. It writes to the bound terminal's existing PTY.
- The adapter holds a per-session lock and watches the bound terminal's user input during observation. It never sends Ctrl+C on handoff.
- Tabby does not yet provide reliable command completion for every shell and interactive bastion menu. An action therefore reports completion as `unknown`, blocks another action for that session, and requires explicit review before the task can continue. The adapter never retries the action.

## Phase 3 model and approval flow

- The model API uses an OpenAI-compatible Chat Completions endpoint and exposes only one function, `terminal_step`, per model request.
- A task captures the confirmed terminal binding and host label once. A proposal stores that exact binding and the full command shown in the approval card.
- Approval sends one command to the existing PTY. After the bounded observation wait, the task pauses for review because completion may be unknown. The user can inspect the real terminal, then continue or end the task.
- The next model request includes the original task goal and only the latest assistant action/result pair. Terminal screen text is redacted and hard-bounded before it enters model context; the raw screen remains in the terminal.
- Endpoint and model name are stored in Tabby configuration. API keys can be stored in Vault, or remain in memory for the app session if Vault is disabled. Keys are sent only in the HTTP authorization header.

## CI boundary

GitHub Actions runs Linux checks and Windows x64 packaging. The personal repository skips upstream-only macOS/Linux package matrices, code signing, and Sentry uploads. Runtime model credentials are entered by the user in Tabby and are never Actions secrets.
