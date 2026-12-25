# Tabby Agent project notes

These files are the durable project record for the embedded Tabby Agent. The roadmap in plan.md is the only authoritative development route. Do not maintain a parallel phase plan.

## Read first

1. plan.md — approved scope, current phase status, next step, and acceptance criteria.
2. progress.md — latest factual checkpoint and handoff.
3. architecture.md — component boundaries and safety contracts.
4. decisions.md — settled product and implementation decisions.

## Session handoff

At the end of each work session, update progress.md with the current phase, branch and commit when known, completed behavior, validation results, unresolved issues, and the single next task. Keep roadmap decisions in plan.md and settled tradeoffs in decisions.md. Do not duplicate a second roadmap in the progress checkpoint.

At the start of a session, read plan.md and progress.md, then inspect the relevant code and git diff. Treat the repository as the source of truth and preserve unrelated worktree changes.

## Build and validation

The repository workflow runs Linux checks and builds the Windows x64 development package on GitHub-hosted runners. The personal repository skips upstream-only macOS and Linux package jobs, signing, Sentry release work, and Dependabot-triggered builds. Unsigned development builds require no Actions secrets.

Use the Windows portable artifact from a successful Actions run for desktop acceptance. Artifacts are retained for 7 days. Keep only the latest downloaded portable package in the local dist directory; remove older local downloads only after the newer package has been downloaded and verified.
