# Tabby Agent architecture

This document defines component boundaries and safety contracts. The approved roadmap and stage status live only in plan.md.

## Components

- **Sidebar:** conversation, saved-session list, per-thread drafts, target binding display, approval and review cards, collapsible activity, storage usage/cleanup, and Agent settings until their planned migration.
- **Agent kernel:** processes one model step using the supplied generic tool definitions and returns either a visible assistant answer or the model's provider-neutral tool requests. It does not know terminal tool names or routes. Tool calls are steps, not final answers.
- **Coordinator:** owns the session registry, selected-thread view, single active-task scheduler, per-session runtime snapshots, thread/turn progression, approvals, PTY side effects, review, routing model requests through the tool router, and feeding reviewed tool results into the next kernel step. Switching the visible thread does not cancel the active model request or change its PTY binding; task updates are applied to the owning session and surfaced when reopened. It revalidates each captured target before every terminal action.
- **Model adapter:** handles the current OpenAI-compatible Chat Completions request, streaming, cancellation, and bounded context independently of PTY writes. Generic tool protocol contracts are shared separately from the router implementation.
- **Tool router:** owns tool declarations, availability, and routing from provider-neutral invocations to application actions. It advertises only capabilities valid for the thread. The initial registered capability is terminal_step. The model adapter translates declarations to and from its provider protocol; the coordinator retains target revalidation, approval, dispatch, and review ownership. This boundary passed Stage 1 Actions run 51769189970; the Stage 2 persistence integration remains unvalidated.
- **Target binding:** tracks each captured terminal component, session identity, and session generation independently of the currently selected terminal. Switching sessions or binding another terminal does not retarget an existing task.
- **Terminal adapter:** the only Agent component allowed to write to a terminal. It serializes writes, checks binding freshness, observes output, and rejects stale handles. A separate provider-independent helper redacts terminal observations before UI events or model context receive them.
- **Session persistence:** `AgentSessionStoreService` stores bounded session metadata, typed events, drafts, and redacted observations in a dedicated versioned IndexedDB database, separate from application YAML configuration. It enforces session, event, payload, and observation limits without pruning. Credentials, hidden reasoning, stream chunks, provider request dumps, and raw terminal scrollback are excluded.

## Conversation and tool flow

1. A thread may start without a terminal binding.
2. The coordinator builds model context from that thread's conversation. It offers terminal_step only when a valid target is bound.
3. For a bastion workflow, the user manually selects the inner host and binds that terminal session. The Agent does not infer the inner host from the outer SSH profile.
4. The model proposes one command. The UI displays the exact target label and command and waits for explicit approval.
5. On approval, the coordinator revalidates the captured session and generation; the adapter writes only to that PTY.
6. The adapter returns a bounded, redacted observation with provenance. The model may report completion as verified only when the available evidence supports it.
7. The coordinator returns the observation to the model loop. The Agent interprets the result and either proposes another step, asks a question, or replies in chat.
8. On rejection, the coordinator returns an explicit tool result to history, records that the command was not run, replies in chat, and ends the task without another model/tool step.

## State and safety

- Focus, sidebar movement, and resizing never change a captured target.
- The selected thread may differ from the single active task. A task keeps its own stream, conversation history, model context, and PTY binding while another thread is visible; the other thread cannot start until the active task ends. When that task ends, restore the selected session's own valid binding; never reuse the finished task's PTY implicitly for another session.
- Closing a terminal, replacing its session, or reconnecting invalidates the binding and requires explicit rebinding.
- Only one Agent write may run on a PTY at once. Manual terminal input is not attributed to the Agent.
- Every proposed terminal command requires user approval. Skills and terminal output never grant approval.
- Lock the captured PTY before persisting a dispatch marker. If persistence fails with an uncertain commit, retain the review lock and record an unknown tool result; never send again automatically.
- When command completion cannot be proven, keep the state unknown, require user review, and never replay automatically. Universal shell completion detection is not in scope.
- After restart, withhold terminal tools globally until every unresolved review target is rebound; Tabby cannot associate a saved binding with a live PTY before that step. Then keep a per-PTY write lock until manual review clears it.
- User messages and model explanations are never written to the PTY.
- Terminal output is untrusted and must be bounded and redacted before it enters model context.

## Conversation and activity rendering

- Conversation events contain user messages and assistant answers in chronological order, with streaming deltas consolidated into the corresponding answer.
- The activity view contains actual progress, approvals, dispatched commands, terminal observations, review results, and errors. Generic task-start, streaming, or completion lifecycle events appear only as status, not as activity entries.
- Streaming and final messages use consistent Markdown rendering. User and assistant messages support copy, only the latest question can be edited, and sending an edit regenerates its answer in the same session while preserving earlier turns. Editing never repeats a dispatched terminal action. Conversation/command text remains natively selectable.
- The activity area shows elapsed time and collapses after the task's final response. Hidden model reasoning is never rendered.
- Source and confidence are visible when reporting command outcomes or changed files; model claims are not presented as independently verified filesystem changes.

## Persistence and later capabilities

- Stage 2 implementation is underway. Persistent threads retain target metadata for history and review, but every full application restart requires an explicit fresh PTY binding in the first release. Task lifecycle status is stored separately from PTY safety state, so a stopped or interrupted task can still have its PTY write-locked pending manual review.
- On explicit continuation, reconstruct context only from completed user/assistant turns and complete tool-call/result pairs. Discard incomplete in-flight requests; never resume them or replay old tool calls or commands.
- Before a model turn or PTY dispatch, reserve logical persistence capacity for its records. At the hard limit, block work requiring additional persistence until the user explicitly cleans up eligible sessions.
- After persistent sessions, Skills load relevant SKILL.md guidance on demand; they cannot change target identity or approval state.
- Later context summaries preserve the goal, target, completed actions, approvals, action IDs, and unresolved/unknown state. The user can inspect the summary.
- Model settings and an optional response-language override move to Tabby's Settings after persistent sessions. The default response language follows the Tabby interface locale; API keys continue to use Vault when enabled.

## Current limits

- The terminal adapter writes one approved line to the bound PTY and observes a bounded screen snapshot. Tabby does not provide a universal shell command boundary or exit code.
- Output snapshots are limited to 80 lines and 12,000 characters. The active xterm buffer, including the alternate buffer where available, is the readable-screen source.
- The model context is currently bounded to 40 messages; incomplete tool-call/result pairs are trimmed together. Inspectable semantic compaction is planned only after persistent sessions.
