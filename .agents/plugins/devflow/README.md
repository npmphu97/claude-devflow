# Devflow for Codex

This local plugin package ports the Devflow skills and lifecycle hooks to Codex. The original Claude Code plugin remains at `plugins/devflow`.

## Included

- Ten workflow skills plus `devflow-verifier`, converted from the Claude plugin's verifier agent.
- Session start context, Bash guard, format-on-patch, and stop-gate hooks. Each hook is inactive unless the current repository has `.devflow.json`.
- A Codex-aware initializer that writes `AGENTS.md`, `.agents/` state, and the vendored `scripts/devflow/` utilities.

Codex reviews and trusts bundled hooks separately from plugin installation. Review and enable the hook definitions from plugin settings.

## Install locally

The marketplace catalog is `../marketplace.json`. In the Codex desktop app, add this repository as a local marketplace source, then install **Devflow** from that source. If your marketplace points to a different checkout, update that source first. Refresh the installed plugin after package changes, open a new session, and review updated hooks when prompted.

Select skills such as `devflow-dev-loop`, `devflow-init`, and `devflow-ship` from the Codex skill picker. In a project that has not been initialized, run `devflow-init` first.




