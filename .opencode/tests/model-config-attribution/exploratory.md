# model-config-attribution - Exploratory

Unscripted probes. A confirmed finding **promotes** to `functional.md` as a new `F-` row (keep the
origin note). Nothing here is a required gate; it is where the tester probes beyond the script.

## Prompt lines

- **The digest's blast radius.** What else in the file moves the version that the projection is not
  supposed to cover? Reformat the file (indent, key order, trailing newline) and re-read; add a
  top-level key the derivation ignores (`mcp`, `instructions`, `name`, `capabilities`) and re-read.
  A version that moves on either is a projection gap, not a canonicalisation win.
- **Variant resolution.** Point the fixture's agent at a model string carrying a `#variant` whose
  `variants[]` entry overrides `reasoningEffort`, then at the same string with no `variants[]`
  entry. Which value wins? Does the version differ between the two (it must — `variant` is a
  projection field)?
- **Both config containers.** The legacy `agent` (singular) + per-agent `reasoningEffort` shape and
  the current `agents` + provider-`settings` shape must both resolve. Probe a file carrying BOTH
  containers with different values — which wins, and is that stated anywhere?
- **The seam's edge cases.** A path that is a DIRECTORY; a path that is a valid JSON file but an
  ARRAY; a file that is readable but has a BOM; a relative path with a different `process.cwd()`.
  Each must OMIT, never throw and never fabricate.
- **Concurrency.** Two Terminal sessions opened in quick succession across a content swap — does
  either read a half-written active file? (The seam is read at init; a torn read would be a real
  finding worth promoting.)
- **Population honesty in the read.** Run the AC4 SELECT over a window that includes turns from
  BEFORE this spec (no version key). Do they collapse into one `(unresolved)` group, and is that
  legible to a maintainer — or does it read as a broken query?
- **The recipe's LIMIT interaction.** `telemetry-query.ps1` appends `LIMIT` unless the query has
  one. Confirm the shipped recipe has no trailing semicolon and no `LIMIT`, so the wrapper's append
  stays valid.
- **Docs drift.** Grep the repo for other places that describe `fredo.llm`'s attributes (skills,
  playbooks, `docs/`). Does any of them now contradict the three new keys?
- **A second agent role.** Drive a turn under an agent the fixture declares with a DIFFERENT model
  ref. Does the AC4 read separate the two roles cleanly, and do their versions differ (they must,
  since `model` is a projection field)?
