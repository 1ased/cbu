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
10. User questions and Agent answers are paired chronologically. Copy controls, prompt editing into a new task, and native text selection are existing behaviors to preserve and verify.
11. Do not write Agent prompts or explanations to the terminal. Sidebar paste must not leak into the PTY.

## Selected roadmap decisions

12. Capabilities 1–4 are required in the current stage: event-driven kernel, consistent streaming/final rendering, conversation/activity separation, and a tool interface with approval and evidence contracts.
13. Persistent sessions are the next stage after capabilities 1–4 pass acceptance.
14. Skills, inspectable context summaries, and moving model/Agent settings to Tabby Settings follow persistent sessions.
15. Skills provide operating guidance only. Every suggested command still uses terminal_step and the approval card.
16. Context summaries must preserve the task goal, target, completed actions, approvals, action IDs, and unresolved or unknown state; users can inspect them.
17. The response language follows the Tabby interface locale by default. After persistent sessions, users can set an optional language override in Settings.
18. Runtime steering and queued user messages during an active task are not planned.
19. Universal Shell completion detection is not planned; keep unknown status and manual review when evidence is insufficient.
20. Codex/App Server remains a backup option. Do not develop it alongside the built-in Agent.
21. Broader tool catalogs, child agents, unattended scheduling, and other unselected extensions require separate discussion before entering the roadmap.

## Delivery decisions

22. GitHub Actions remains the validation and Windows x64 packaging path. Desktop acceptance uses the successful portable artifact.
23. Keep credentials out of CI logs, fixtures, and conversation history. Use Tabby's Vault for API keys when enabled.
