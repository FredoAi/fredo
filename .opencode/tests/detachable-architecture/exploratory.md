# detachable-architecture — Exploratory

Unscripted probes for the detachable architecture record, beyond the scripted `F-*` rows. A
CONFIRMED finding promotes to `functional.md` as a new row (keep the origin note). Nothing here is
an AC; a FAIL here is reported, not fatal, unless it exposes a misleading statement or a broken
link that would let a reader drift from the locked decisions.

Verification policy: **`static`** (see `functional.md`). Read-only probes over committed prose and
the spec-branch diff. **No `tauri_*` call belongs here** (G-408).

> **Probe discipline.** Every probe is read-only: `Read`/`Grep`/`Test-Path`/`git diff`. Never edit
> `docs/`, `.opencode/tests/**` or the spec branch to produce a condition — a probe that edits its
> subject is a falsified record. Name the literal line you read each result from.

## Prompts

- **E-1 — link resolution from `docs/`.** Does every relative markdown link in `<DOC>` (and the new
  link lines in `docs/ARCHITECTURE.md` / `docs/README.md`) resolve when resolved relative to
  `docs/`? `Test-Path` each target. A filename-case mismatch passes on win32 but breaks the POSIX
  relative link — record the target's byte case against the on-disk name.
- **E-2 — the docs index row.** Does the `docs/README.md` Documentation Catalog table stay
  well-formed (pipe count, link text, relative target) around the added row? `Read` the edited
  catalog region.
- **E-3 — current-state vs target consistency.** Does `<DOC>` contradict `docs/ARCHITECTURE.md`
  or `docs/SECURITY.md` without marking the difference as target-vs-today? Read the opening of
  `<DOC>` and compare any sentence that touches ports, TLS, serve or the single-process model
  against the existing docs; quote both sides.
- **E-4 — terminology consistency.** Are the locked terms spelled consistently across the record
  and the plan (`fredo`, `--shell`, `hello` handshake, `Settings → Devices`, the four phases, the
  host / shell / frontend vocabulary)? A term that drifts (e.g. "client" vs "frontend") is reported
  with the lines.
- **E-5 — requirement id uniqueness and anchors.** Are the document's requirement ids (or heading
  slugs) unique and consistent across the four AC groups, and do any internal anchors point to a
  heading that exists? `Grep` the headings and cross-reference.

## Do not run

- Never edit `docs/`, `.opencode/tests/**`, the guard scripts or `.gitignore` to make a probe pass.
- Never boot the app or open a webview: there is no runtime surface in this slice, and a screenshot
  cannot discriminate a prose predicate (G-408).
- Never re-run a failed instrument read until it looks plausible — report it with its cause (G-180).
