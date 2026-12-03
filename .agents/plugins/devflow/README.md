# Devflow for Codex

This local plugin package ports the Devflow skills and lifecycle hooks to Codex. The original Claude Code plugin remains at `plugins/devflow`.

## Included

- Ten workflow skills plus `devflow-verifier`, converted from the Claude plugin's verifier agent.
- Session start context, Bash guard, format-on-patch, and stop-gate hooks. Each hook is inactive unless the current repository has `.devflow.json`.
- A Codex-aware initializer that writes `AGENTS.md`, `.agents/` state, and the vendored `scripts/devflow/` utilities.

Codex reviews and trusts bundled hooks separately from plugin installation. Review and enable the hook definitions from plugin settings.

## Install locally

The marketplace catalog is `../marketplace.json`. In the Codex desktop app, add this repository as a local marketplace source, then install **Devflow** from that source. Restart Codex after package changes and review the hooks when prompted.

Invoke skills such as `$devflow-dev-loop`, `$devflow-init`, and `$devflow-ship`. In a project that has not been initialized, run `$devflow-init` first.




