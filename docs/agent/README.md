# Tabby Agent project notes

These files are the durable project record for the embedded Tabby Agent work. Use them when starting a fresh development session so decisions do not depend on chat history.

## Read first

1. `plan.md` — phases and acceptance criteria.
2. `phase-4-plan.md` — detailed task breakdown for session management, timeline, live output, and steering.
3. `architecture.md` — component boundaries and terminal interaction flow.
4. `decisions.md` — settled product and implementation choices.
5. `progress.md` — current checkpoint and next task.

## Session handoff

At the end of each work session, update `progress.md` with:

- phase and goal;
- branch and commit;
- completed files or behaviors;
- validation commands and their actual results;
- unresolved risks or decisions;
- the next bounded task and its acceptance criteria.

At the start of the next session, read the changed code and this checkpoint before editing. Treat the repository as the source of truth; revise these notes when a decision changes.

## Build and validation

The workstation is not expected to contain Tabby's development toolchain. The repository workflow runs Linux tests and builds the Windows x64 development package on GitHub-hosted runners. It skips upstream-only macOS, Linux package, signing, Sentry-release work, and Dependabot-triggered builds for this personal repository. Dependabot checks run monthly with at most one open update PR per ecosystem. No Actions secrets are required for unsigned development builds.

Download the `Windows portable build (x64)` artifact from the successful Actions run for local product acceptance. Artifacts are retained for 7 days in this repository.

Keep only the latest downloaded Windows portable ZIP in the local `dist` directory. After a newer successful build is downloaded and verified, remove the older `dist/github-actions-*` download folders; this does not affect artifacts retained by GitHub Actions.
