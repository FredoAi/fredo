# detachable-architecture — Smoke

Short sanity checks for the detachable architecture record: the document is present and readable,
the docs-validation gate is live, and the diff instrument sees the spec branch change. Runs first
on every testing phase that touches this feature's surface.

> **The webview app-boot boilerplate (DOM snapshot / console read / screenshot) is deliberately
> NOT part of this suite.** This slice's verification policy is `static`: there is no runtime
> behaviour a user can observe and a `tauri_*` call cannot discriminate a documentation predicate
> (G-408). That omission is an explicit disposition (see S-4), not a silent gap.

> **Tree condition (G-443).** Every row reads the **spec/3510 tip** tree (spec PR head SHA recorded
> verbatim in the posted `## Tests Runs`). Commands exit-asserted through
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "<cmd>"`.

- [ ] **S-1: the record renders as a document — `Test-Path <DOC>` → True and `Read <DOC>` returns a
  non-empty document with a title heading.** Record the line count and the title line.
  **Edge:** a 0-byte file or a file with no `#` heading is a FAIL.
- [ ] **S-2: the docs-validation gate runs green —**
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1"`
  prints `EXITCODE=0`, `Scanned files: N` with N > 0, the
  `HITS: <T> (0 not covered by the evidence allowlist)` line — the PROPERTY is the second number
  (`0 not covered by the evidence allowlist`); `<T>` includes allowlisted hits, so `<T>` may be > 0
  on a clean tree — and a `RESULT: CLEAN (...)` line. (The posted plan's Q-6 literal `HITS: 0 (...)`
  is a known plan-literal erratum; the shipped script's contract above is the grade — see
  `functional.md` F-6 and G-466/G-419.)
  **Edge:** a guard that cannot run (exit 2) is a FAILED DRIVE, never a PASS; a non-zero
  `not covered` count, `RESULT: FAIL`, or exit 1 is a FAIL.
- [ ] **S-3: the diff instrument is live — `git diff --name-only origin/main` prints a non-empty
  list that includes `<DOC>`** (proves the spec-branch change is visible against the integration
  base; paste the list).
- [ ] **S-4: smoke disposition — no app boot, no webview, no screenshot.** The standard webview
  boilerplate (`tauri_webview_dom_snapshot`, `tauri_read_logs`, `tauri_webview_screenshot`) is
  **N/A** for this slice: verification policy is `static` and the subject is committed prose. Record
  this disposition in the posted `## Tests Runs`; it is a PASS of the disposition, not an omitted
  check.
- [ ] **S-5: the durable suite exists — `Test-Path` each of
  `.opencode/tests/detachable-architecture/functional.md`, `regression.md`, `exploratory.md`,
  `smoke.md` → all four `True`.**
