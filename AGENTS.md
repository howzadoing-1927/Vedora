# Agent rules

## Graphify updates go to the friend's Matheo copy

When Matheo Graphify files change, commit only those files and publish them to remote `matheomycopy` (`https://github.com/howzadoing-1927/matheomycopy`). Open a branch and a pull request into that repo's `main`. Do not push `main` directly.

Files that belong in that commit:

- `.gitattributes`, `.gitignore` (Graphify ignore lines only), `.graphifyignore`
- `docs/GRAPHIFY.md`, `scripts/setup-graphify.sh`, `AGENTS.md`
- `graphify-out/graph.json`, `graphify-out/GRAPH_REPORT.md`, `graphify-out/manifest.json`

Do not include English/Hindi marking work, teacher-classroom edits, or any other dirty files. Do not push `wip/publish-solve-mcq-options` for a Graphify update. Do not send Matheo Graphify updates to Markassist.

After `git pull` on that copy:

```bash
graphify update .
graphify global add graphify-out/graph.json --as matheo
```
