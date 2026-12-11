# Graphify — Ephirum

Graphify is configured at the repository root with `.graphifyrc` (query defaults), `.graphifyignore` (dependency/generated-file/secret exclusions), and `AGENTS.md` (agent navigation instructions).

## Browse

Open `graphify-out/graph.html` for the interactive dependency graph, or `graphify-out/GRAPH_TREE.html` for a collapsible source tree. `graphify-out/GRAPH_REPORT.md` summarizes the communities.

```bash
graphify def EphirumClient
graphify callers EphirumClient
graphify query "How does player vision reach the game session?"
graphify outline app/src/lib/ephirum.ts
```

## Refresh

From the project root, after changing source:

```bash
graphify update .
```

To rebuild explicitly without any LLM API calls:

```bash
graphify extract . --code-only --max-workers 2 --no-cluster
graphify cluster-only . --no-label
graphify tree --label Ephirum
```

Optional continuous local refresh: `graphify watch .`.

This setup indexes code using local AST extraction. Documents, images and semantic LLM extraction are not included. Community labels are deliberately generated without an LLM. The graph tracks the current Ephirum source. Solidity indexing requires the optional Solidity parser; refresh warnings disclose any missing coverage.

The Graphify installer also created `.codex/hooks.json`. No Git hooks were installed: this project directory is not currently a Git repository. Nothing was installed globally or sent to a hosted Graphify service.
