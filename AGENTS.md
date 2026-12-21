# Contributor notes for Tabby Agent work

- Read `HACKING.md` before changing Tabby's build, plugin, or terminal code.
- For the Tabby Agent feature, start with `docs/agent/README.md`, then read the plan, architecture, decisions, and progress files linked there.
- Keep each change within one planned phase and update `docs/agent/progress.md` when a phase reaches an acceptance point.
- Preserve the target terminal session identity across tab switches. Revalidate it after session changes or SSH reconnects.
- Do not silently retry a terminal action whose result is unknown. Do not send model credentials or raw secrets into build logs, conversation history, or test fixtures.
- Keep agent UI, PTY interaction, model orchestration, and persistence behind separate responsibilities. Add a dependency only when the phase requires it.
- Use the repository's GitHub Actions workflow for Linux checks and Windows x64 packaging; the developer workstation does not need the build toolchain.
