## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

### Mandatory Graphify workflow

Graphify access and state maintenance are required for every agent working on this project, including subagents.

1. **Before exploring or changing the codebase**, query the graph with `graphify query "<task>"` or a focused `def`, `outline`, `callers`, or `importers` command. Do not replace this step with raw search.
2. **If the graph is missing**, build it locally before exploration:
   ```bash
   graphify extract . --code-only --max-workers 2 --no-cluster
   graphify cluster-only . --no-label
   ```
3. **After each completed batch of source, dependency, or configuration changes**, run `graphify update .` from the project root. Refresh before handing work to another agent and before the final response. After documentation-only changes, also run the update; code-only extraction does not semantically index prose, so do not claim that it does.
4. **Keep generated views synchronized** after updating:
   ```bash
   graphify cluster-only . --no-label
   graphify tree --label Ephirum
   ```
5. **Verify the refresh**, checking successful command exits and running a focused graph query for changed symbols/files. For documentation-only changes, verify the update completes; new prose will not appear in this code-only graph.
6. **Report graph state** in the handoff/final response: refreshed successfully, or blocked with the actual error and remaining stale outputs. Never claim a refresh succeeded without running it.
7. **If Graphify fails**, attempt a local code-only rebuild. If still blocked, explicitly report the blocker before falling back to source inspection; do not silently skip graph access or fabricate graph results.

Do not enable hosted/semantic LLM extraction, upload source, or start a persistent watcher merely to satisfy this workflow. The local commands above are sufficient. An explicit user instruction to skip Graphify overrides this project workflow.

Additional navigation rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
