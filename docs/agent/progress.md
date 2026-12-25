# Tabby Agent progress checkpoint

Updated: 2026-12-25

## Latest checkpoint

- The active route is the built-in Tabby Agent. The Codex App Server idea remains a backup option and is not being implemented in parallel.
- The user's selected scope is recorded in plan.md: capabilities 1–4 are the current required work; persistent sessions are next; Skills, inspectable context summaries, and Settings migration with language override follow persistent sessions. Runtime steering is excluded. Shell completion remains unknown plus manual review.
- Phase 1 target binding and Phase 2 current-PTY operation are complete and desktop-accepted, including local-shell and manually selected bastion use.
- Phase 3 is complete as an initial vertical slice: ordinary conversation, model streaming, and the approved terminal_step loop are present.
- Phase 4 typed thread/event contracts and the first timeline slice passed CI. The latest response and chronological question/answer changes passed Actions run 51584233202, including SSH checks, unit tests, typings, lint, Windows x64 packaging, and all 13 built-in plugin-entry checks.
- The earlier report of missing replies and terminal-side paste came from a pre-rebuild package. The user has now confirmed on the current portable build that model replies display and Agent paste no longer also reaches the terminal.
- Current source work consolidates streaming and completed replies into one chronological message list and one Markdown display path, adds a readable fallback if Markdown conversion fails, enables text selection throughout the conversation, and stops Agent Ctrl+V/Cmd+V keydown propagation so Tabby's terminal paste hotkey cannot receive it. Native paste in Agent fields remains allowed.
- The current source is on `main` at commit `07229806`, synchronized with `origin/main`; duplicate earlier fixes were not replayed.
- Actions run `51755476257` passed SSH checks, unit tests, typings, lint, Windows x64 packaging, and verification of all 13 built-in plugin entries. Its `Windows portable build (x64)` artifact is available through 2027-01-01. Desktop acceptance is partially complete: visible model replies and Agent paste isolation passed per user confirmation.
- Continued Stage 1 capabilities 1 and 4 in the working tree: generic tool definition/invocation contracts now live separately from routing; the kernel returns provider-neutral tool requests, and the coordinator asks the router to resolve them before the existing exact-target check, approval, PTY execution, review, and next-step loop. Rejecting a proposed command now closes the turn with a visible assistant reply that confirms no terminal input was sent. The sidebar continues to use thread events as its sole rendered conversation/activity source. These changes have not been built or validated by Actions.

## Single next task

Run one GitHub Actions validation and Windows x64 portable build for this coherent Stage 1 source batch, then verify the remaining Gate 0 desktop checks on that artifact. Do not start persistent sessions until all Stage 1 acceptance criteria are met.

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
- Commit `07229806` passed Actions run 51755476257, including Windows x64 packaging and portable plugin-entry verification. The user confirmed visible replies and paste isolation on its portable build. The newer uncommitted tool-router changes still need CI and a portable build; remaining desktop checks are listed in plan.md.

## User-confirmed constraints

- Batch related changes into one coherent milestone, then run Actions and desktop acceptance once for that build rather than packaging every small edit.
- Conversation, approvals, and summaries stay in the sidebar; the terminal remains a terminal.
- A thread binds to one selected pane/session and never silently retargets.
- The user manually selects inner bastion hosts; Agent commands use that existing PTY.
- Every terminal command requires explicit approval. Unknown outcomes are never automatically replayed.
- Build and validate through GitHub Actions; do not require installing the development toolchain on the user's Windows workstation.
