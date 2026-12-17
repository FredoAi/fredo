# detachable-architecture — Regression

The "must NOT change" baseline for the **detachable frontend/backend architecture record**
(issue #3510, slice 1 of 12 — docs-only). This slice changes **no product behaviour, no protocol,
no capability and no runtime**; a regression FAIL here is as serious as an AC FAIL: a docs-only
landing that dirties `apps/**`, rewrites the current-state architecture description, edits a
validation instrument or touches a human-owned file has left its scope.

> **Verification policy: `static`, every row** (see `functional.md`). Rows are proved from the
> committed tree + `git diff` + `Test-Path` + the committed gate scripts. **No `tauri_*` call
> belongs in this suite** (G-408). Tree condition for every row: **spec/3510 tip** (spec PR head
> SHA written into the posted `## Tests Runs`).

> **Gate wrapper.** Command exit codes are asserted through
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "<cmd>"`; the printed
> `EXITCODE=<n>` line is the receipt. The tester's bash denies chaining and `..` ranges — one
> command per shell call; diff against `origin/main` (no `..`).

> **Evidence durability (G-415).** Every evidence artifact is the POSTED `## Tests Runs` comment or
> a committed path — never a `.opencode/tmp/3510/` draft.

- [ ] **RP-1 — the current-state description in `docs/ARCHITECTURE.md` is not rewritten.**
  `git diff origin/main -- docs/ARCHITECTURE.md`.
  **Expected:** the diff is **additions only** — no `-` content lines other than the `---` header;
  the existing single-process description (title, "What Fredo Is", module map, event flow) is
  byte-present; the added content is the link/pointer to `<DOC>` (the only new lines).
  **Edge:** (a) A pointer paragraph or a new section is additive and passes. (b) Deleting or
  re-writing an existing sentence to "mention the new architecture" is a FAIL — the new record is
  the target, the existing doc is today's shipped description. (c) A "byte-identical" assertion is
  a control; the assertion is the diff shape (additions only).
- [ ] **RP-2 — the docs index keeps its existing catalog rows.**
  `git diff origin/main -- docs/README.md`.
  **Expected:** the existing Documentation Catalog rows are byte-present (no row deleted/rewritten);
  the diff adds the new record's catalog row (and nothing else).
  **Edge:** a re-worded existing row (e.g. the Architecture row) is a FAIL unless the change is a
  pure addition; if the index was not edited at all, record that disposition and fail nothing here
  (F-1 carries the AC5 link row).
- [ ] **RP-3 — no other `docs/**` file is changed.** `git diff --name-only origin/main` (paste the
  full list).
  **Expected:** the `docs/` entries in the changed list are exactly `<DOC>`, `docs/ARCHITECTURE.md`
  and (if edited) `docs/README.md`; zero other `docs/**` paths; in particular
  `docs/ENGINEERING_RULES.md`, `docs/SECURITY.md`, `docs/CLI_GUIDE.md`, `docs/SETUP.md`,
  `docs/FAQ.md`, `docs/NAVIGATION_ENGINE.md` and `docs/adr/**` are **absent** from the diff.
  **Edge:** a doc the slice was not asked to change appearing in the diff is scope creep — FAIL,
  even when the edit is an improvement.
- [ ] **RP-4 — no product, protocol or runtime file changed.**
  `git diff --name-only origin/main -- apps packages crates .opencode/scripts`.
  **Expected:** output is **empty** (zero lines, exit 0). **Non-vacuity control:** the pathless
  `git diff --name-only origin/main` on the same tree is non-empty and includes `<DOC>`.
  **Edge:** (a) A whitespace-only product change still fails. (b) A zero without the non-empty
  control is a failed instrument, not a PASS.
- [ ] **RP-5 — the validation instruments and CI workflow are unchanged, and still green.**
  `git diff --name-only origin/main -- .opencode/scripts .github/workflows`; then the plain runs
  from `functional.md` F-6 (navigation-prose guard, ports-seam guard) — or, at minimum, the
  navigation-prose guard plain run.
  **Expected:** the diff over `.opencode/scripts` and `.github/workflows` is empty; the plain
  navigation-prose guard prints `EXITCODE=0`, a `HITS: <T> (0 not covered by the evidence
  allowlist)` line (property: the not-covered count is 0; `<T>` includes allowlisted hits and may
  be > 0 — the posted plan's Q-6 `HITS: 0 (...)` literal is a known erratum) and `RESULT: CLEAN
  (...)` on the spec/3510 tip (see `functional.md` F-6 for the shipped output contract).
  **Edge:** (a) Widening/changing a guard or a workflow to "make the new doc pass" is a FAIL.
  (b) A green guard proves the new doc and this suite did not introduce a banned token.
- [ ] **RP-6 — no existing durable suite is modified by this spec.**
  `git diff --name-only origin/main -- .opencode/tests`.
  **Expected:** **empty** — the only suite work is the new `.opencode/tests/detachable-architecture/`
  folder, persisted to `main` by `tests-commit` (not authored on the spec branch). If any
  `.opencode/tests/` path appears in the spec-branch diff, disclose it and name it.
  **Edge:** a prior suite edited to accommodate the new record is a FAIL (scope).
- [ ] **RP-7 — the human-owned touchpoints are untouched.**
  `git diff --name-only origin/main -- AGENTS.md opencode.json`.
  **Expected:** **empty** (zero lines, exit 0).
  **Edge:** either file appearing in the diff is a FAIL, not a warning
  (`docs/ENGINEERING_RULES.md` → Human-owned touchpoints). References to them may exist in prose.
- [ ] **RP-8 — overlapping prior suites are referenced, not modified or weakened.**
  `Test-Path` each of `.opencode/tests/resident-shell/functional.md`,
  `.opencode/tests/resident-ingest/functional.md`, `.opencode/tests/settings/functional.md`
  (the suites whose surfaces the record's resident-host / Settings → Devices claims touch).
  **Expected:** all three `True`; none appears in the spec-branch diff (RP-6); this slice adds no
  product behaviour, so those suites are not re-planned or edited here.
  **Edge:** the new record states requirements for FUTURE slices; those slices own their suites.
  Do not "pre-update" a resident-shell/settings row in this slice.
