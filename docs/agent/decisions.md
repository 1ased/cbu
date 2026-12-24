# Tabby Agent decisions

## D1 — Conversation UI stays in a sidebar

The Agent conversation, approval, and compact result view are separate from the terminal UI. The sidebar can move left/right and resize. Approved commands and raw shell output are visible in the bound terminal pane.

## D2 — Use the bound PTY for manually selected bastion destinations

When the user reaches an inner host through a bastion menu, command execution writes into that existing PTY. A standalone SSH `exec` channel cannot inherit a menu selection held only by the interactive shell. Direct exec can be a later optimized path for explicit Tabby SSH profiles.

## D3 — Bind one terminal session per task

New conversations bind the focused pane. The binding captures the terminal component and session generation. Tab switches do not retarget a running task; reconnects invalidate its binding.

## D4 — Approve every first-release command

The approval card shows the confirmed target and exact command. There is no auto-accept path in the first release. Tool outputs and shell screens never grant approval.

## D5 — One composite terminal tool

The model sees a single `terminal_step` capability. Tabby performs target validation, PTY input, bounded waiting, and result collection inside the coordinator, reducing repeated model/tool round trips.

## D6 — Preserve uncertainty

Output, process completion, verified exit code, cancellation, and unknown outcome are distinct states. An uncertain command is not replayed automatically.

## D7 — Bound model context

Full raw output stays in the terminal/local view. The model receives a bounded delta or snapshot, with older turns summarized after a measured threshold. Multi-tool catalogues and broad terminal discovery are outside the first release.

## D8 — GitHub Actions builds the Windows development package

Use the repository workflow and GitHub-hosted runners. The personal repository gets Linux tests and Windows x64 packaging, without signing or Sentry credentials; the upstream `Eugeny/tabby` matrix remains intact.

## D9 — Keep personal-repository dependency automation low-volume

The personal repository checks Dependabot once a month and limits each ecosystem to one open update PR. Dependabot events skip the personal repository's build job, so routine version updates do not consume Windows or Linux runner time. The upstream repository keeps its existing schedule and CI behavior.

## D10 — Supply a local CI version tag when the personal checkout has no tags

Tabby's dependency-install and package scripts call `git describe --tags`. The personal repository may have no tag refs, so Linux and Windows jobs create a run-scoped local tag in the runner checkout. The tag is not pushed and does not change upstream release versioning.

## D11 - Register sidebar panels through Tabby Core

The application shell exposes a sidebar panel registry token. The built-in Agent contributes its panel and toolbar toggle through that API, keeping the shell independent of Agent-specific UI. Sidebar side and width are saved in Tabby's configuration.

## D12 - Keep the Agent panel mounted while hidden or moved

Closing the sidebar hides its panel without destroying it. Moving it from left to right changes layout order without remounting it. This preserves the bound terminal target and in-progress UI state.

## D13 - Treat each PTY action as unknown until reliable completion evidence exists

The first PTY adapter writes a single approved line to the bound terminal session and observes the active screen for a bounded interval. Since Tabby has no reliable universal command boundary, the adapter does not infer success or replay an action. It blocks further actions until the user reviews the result.

## D14 - Give the model one OpenAI-compatible terminal action

The first model connection uses an OpenAI-compatible Chat Completions endpoint with only the `terminal_step` function. The coordinator handles target binding, approval, PTY writes, waiting, and observation internally. It does not expose a general-purpose tool catalogue or MCP client.

## D15 - Keep model context bounded to the current task and latest observation

Each model request includes the original task goal and, after an approved action, only that action and its latest redacted screen result. Full terminal history remains in the left terminal. The API key is stored in Vault when available or in app memory for the current session.

## D16 - Require explicit opt-in for remote HTTP model endpoints

HTTPS and loopback HTTP are allowed by default. Remote HTTP is disabled by default because the API key and prompts have no transport encryption; users may explicitly enable it for trusted networks. Credentials and tokens remain disallowed in endpoint URLs.

## D17 - Keep Agent progress user-visible and the conversation selectable

The activity timeline shows concise progress summaries and real command/terminal events; lifecycle transitions drive readable status labels instead of appearing as transcript cards. It never displays private model reasoning. Agent replies render sanitized Markdown, and both user prompts and Agent replies support copy controls and native text selection.

## D18 - Edit a prior prompt by starting a new task

The user may load a previous prompt into the composer and edit it. Submitting the edited prompt starts a new task rather than changing the completed task's recorded events.

## D19 - Treat terminal access as an optional tool

The Agent answers informational questions in chat without using the terminal. It proposes a terminal command only when the user requests target interaction or the answer depends on current target state. Before proposing a command, it compares the requested machine with the user-entered target label and Tabby's terminal title; these are hints, not verified identity. After the user reviews output and continues, the Agent summarizes it in chat.

## D20 - Build a complete conversational Agent with terminal as its primary tool

The product goal is a Codex-style Agent embedded in Tabby: it maintains multi-turn context, understands and plans tasks, answers or asks questions in chat, selects tools when needed, interprets their results, and returns a user-facing final answer. Terminal access is the primary Tabby-specific capability, but conversation does not require a bound terminal. `terminal_step` is the initial tool implementation, not a permanent command-only product boundary. Additional tools must use explicit target, approval, evidence, and recovery contracts.
