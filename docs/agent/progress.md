# Tabby Agent progress checkpoint

Updated: 2026-12-25

## Latest checkpoint

- The active route is the built-in Tabby Agent. The Codex App Server idea remains a backup option and is not being implemented in parallel.
- The user's selected scope is recorded in plan.md: capabilities 1–4 are the current required work; persistent sessions are next; Skills, inspectable context summaries, and Settings migration with language override follow persistent sessions. Runtime steering is excluded. Shell completion remains unknown plus manual review.
- Phase 1 target binding and Phase 2 current-PTY operation are complete and desktop-accepted, including local-shell and manually selected bastion use.
- Phase 3 is complete as an initial vertical slice: ordinary conversation, model streaming, and the approved terminal_step loop are present.
- Phase 4 typed thread/event contracts and the first timeline slice passed CI. The latest response and chronological question/answer changes passed Actions run 51584233202, including SSH checks, unit tests, typings, lint, Windows x64 packaging, and all 13 built-in plugin-entry checks.
- **Actions run 51584233202 is an earlier build, not an acceptance artifact for the current source.** The user clarified that the latest observations of missing replies, terminal-side paste, and selection were made before rebuilding. Keep those items open; do not attribute the old binary's behavior to this source revision.
- Current source work consolidates streaming and completed replies into one chronological message list and one Markdown display path, adds a readable fallback if Markdown conversion fails, enables text selection throughout the conversation, and stops Agent Ctrl+V/Cmd+V keydown propagation so Tabby's terminal paste hotkey cannot receive it. Native paste in Agent fields remains allowed.
- Remote `main` was fetched at `437c1408`. The local branch had diverged with duplicate earlier fixes, so the current rendering, paste/selection, and single-roadmap changes are being applied on top of the remote head without replaying those duplicates.
- No Actions run, build, or runtime acceptance exists yet for the combined source. The first HTTPS attempt exposed blocked credential access in the sandbox; an authenticated push reached GitHub, which rejected the stale local history. The histories are now being reconciled with a normal fast-forward push planned.

## Single next task

Push the reconciled source to `main` and use its Actions run to produce a new Windows x64 portable artifact. The user downloads that artifact and repeats the open-chat, three-turn, visible-error, bound-PTY, selection/copy/edit, and paste-isolation checks. Do not start persistent sessions until this new build passes.

## After that gate

1. Complete capabilities 1–4 as specified in plan.md, preserving existing source work and exact-PTY safety.
2. After that stage is accepted, implement persistent sessions.
3. Only after persistent sessions, implement Skills, inspectable context summaries, and Settings migration with optional language override.

## Validation record

- Phase 1 Actions run 50832885567 passed checks, lint, Windows packaging, and portable artifact validation.
- Phase 2 Actions run 50839677052 passed SSH tests, unit tests, typings, lint, Windows packaging, and artifact upload.
- Phase 3 Actions run 50847840177 passed SSH tests, unit tests, typings, lint, Windows packaging, and artifact upload.
- Phase 4.1 event/session contracts passed Actions run 51362610705.
- Initial timeline slice passed Actions run 51372402945; the user verified the initial command and status cards.
- Latest response and chronological conversation build passed Actions run 51584233202. Desktop acceptance remains pending.

## User-confirmed constraints

- Conversation, approvals, and summaries stay in the sidebar; the terminal remains a terminal.
- A thread binds to one selected pane/session and never silently retargets.
- The user manually selects inner bastion hosts; Agent commands use that existing PTY.
- Every terminal command requires explicit approval. Unknown outcomes are never automatically replayed.
- Build and validate through GitHub Actions; do not require installing the development toolchain on the user's Windows workstation.
