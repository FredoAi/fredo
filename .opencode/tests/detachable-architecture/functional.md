# detachable-architecture — Functional

Durable functional suite for the **detachable frontend/backend architecture record**
(issue #3510, slice 1 of 12 — documentation only). Rows map 1:1 to the QA Plan's `## QA Expert`
table in the plan for #3510, keyed to the Architect's EARS ids `R-1`…`R-5` (AC1…AC5).

Row-id mapping to the QA Plan (the UI/UX copy contract binds to the QA row ids):

| QA row | Suite row | Subject |
|---|---|---|
| `Q-1` | `F-2` | AC1 ownership-model census |
| `Q-2` | `F-3` | AC2 connection-contract census |
| `Q-3` | `F-4` | AC3 security/trust census |
| `Q-4` | `F-5` | AC4 product/rollout census |
| `Q-5` | `F-1` | document exists and is linked |
| `Q-6` | `F-6` | docs validation gates |
| `Q-7` | `F-7` | changed-path allowlist |
| `Q-8` | `F-8` | product-roots absence predicate |
| `Q-9` | `F-9` | additive diff shape |
| `Q-10` | `F-10` | heading/requirement contract conformance |
| `Q-11` | `F-11` | copy: internal services not exposed |
| `Q-12` | `F-12` | copy: browser on the same trust |
| `Q-13` | `F-13` | copy: phone is not a companion backup |
| `Q-14` | `F-14` | copy: no mobile redesign in v1 |
| `Q-15` | `F-15` | copy: locked target, not shipped |

> **Verification policy: `static` — every row.** Every AC in this slice is a predicate over
> **committed documentation prose and the spec-branch diff**: a document exists at a chosen path,
> contains named requirements, is linked from another doc, the repo docs-validation gates pass, and
> no product file changed. There is no runtime behaviour a user can observe, so **no `tauri_*` call
> belongs anywhere in this suite** (G-408): a screenshot or DOM read cannot discriminate a
> documentation predicate. The receipt for every exit code is the committed wrapper
> `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "<cmd>"`, whose printed
> `EXITCODE=<n>` line is the evidence.

> **Tree condition (G-443).** Every row reads the **spec branch tip tree** (`spec/3510` checked out
> at the spec PR head SHA, recorded verbatim in the posted `## Tests Runs` comment — `git diff
> --name-only origin/main` is the diff base). No row is taken in a detached pristine checkout; none
> needs a build.

> **Evidence durability (G-415).** Every evidence artifact named below is a **NON-DRAFT, durable
> record** — the POSTED `## Tests Runs` comment on the feature issue, or a committed path. **Never**
> a `.opencode/tmp/3510/` draft (the triage plan, a dev summary, the tests-runs draft): those are
> consumed by the transition.

> **Shell discipline.** The tester's bash is deny-by-default and forbids chaining (`;`, `|`, `&&`,
> `..` ranges). One command per shell call. `git diff --name-only origin/main` (no `..`) is the
> diff form this suite uses; `Test-Path`, `Read` and `Grep` are the absence/presence instruments.

> **Bound path.** Below, `<DOC>` is the new architecture document at
> **`docs/detachable-architecture.md`** (the Architect's grounded lower-kebab path). Every row reads
> `<DOC>` as that one bound path; if a later plan names another path, that constant is re-cut at
> convergence — never silently.

---

## CENSUS-C1 — AC1 clause keys (the ownership-model census for F-2)

- **C1-1** — the host is the resident main process (always running), owning state, routing,
  lifecycle and communication.
- **C1-2** — the host owns the tray with Open and Quit.
- **C1-3** — frontends (desktop shell, Android shell, browser) hold **no authoritative state** and
  may crash and reconnect freely.
- **C1-4** — one active backend per frontend; several frontends can coexist attached to the same
  host, all showing the same host state adapted through their platform surfaces.
- **C1-5** — one `fredo` binary with roles: the default runs the host; a shell role (`--shell`)
  launches the desktop shell process.
- **C1-6** — tray Open is idempotent (launches the desktop shell if none, else focuses the existing
  shell).
- **C1-7** — tray Quit cleanly stops attached shells, then shuts the host down.
- **C1-8** — the local desktop shell auto-pairs with the local host using a keychain credential
  (same handshake/protocol as remote, minus the pairing ceremony).
- **C1-9** — the CLI keeps talking to the always-running host.
- **C1-10** — chat/LLM streams are request-scoped (no global broadcast shared across clients).

## CENSUS-C2 — AC2 clause keys (the connection-contract census for F-3)

- **C2-1** — versioned `hello` handshake: the frontend reports shell kind, renderable surfaces,
  owned tool/hardware capability providers, implemented shell commands, and bounded metadata.
- **C2-2** — the host replies with principal, scopes, feature profile and what it accepted.
- **C2-3** — advertised never exceeds granted.
- **C2-4** — providers are live only while the frontend is attached: disconnect makes them typed
  `unavailable`; reconnect re-registers.
- **C2-5** — metadata is bounded, namespaced, validated, and treated as untrusted description —
  never authority or instructions.
- **C2-6** — the companion/agent's available-tool view is a live projection of connected frontends'
  providers plus host capabilities under consent.
- **C2-7** — device hardware capability calls are routed via the host, which checks
  declaration/consent/scope and then routes the call to the owning frontend.
- **C2-8** — the uniform provider model is how phone hardware (microphone, keyboard/text input) is
  reached.

## CENSUS-C3 — AC3 clause keys (the security/trust census for F-4)

- **C3-1** — opt-in "Serve to devices", off by default, on its own listener.
- **C3-2** — the serve listener never exposes PostgreSQL, the OTLP ports, or the dev MCP bridge
  over the network.
- **C3-3** — transport is TLS 1.3 (rustls).
- **C3-4** — host identity key generated at first serve enable, stored in the OS keychain; host
  certificate derived from the identity; pinned on the phone at pairing.
- **C3-5** — device keypair in Android Keystore; challenge-response bound to the TLS connection; no
  long-lived bearer tokens in URLs.
- **C3-6** — pairing: one-time QR/token with expiry, explicit host-side user approval, single-use
  hashed token, rate limiting.
- **C3-7** — scopes exist as optional per-device narrowing, not a default cage.
- **C3-8** — per-device revocation in Settings → Devices drops live connections.
- **C3-9** — host-side audit of connection/pairing/approval/revocation/command-allowed-denied
  events, without keys, tokens or payload bodies.
- **C3-10** — the remote command allowlist is derived from the command manifest; local-only
  commands are absent remotely.
- **C3-11** — tunnel-first connectivity (loopback bind + user tunnel); direct LAN opt-in requiring
  TLS + pairing.
- **C3-12** — paired frontends are full ecosystem members (companion, orders, apps work like
  local), subject to the existing order-confirmation gate for changing/destructive actions
  (confirmation on the frontend the user is using) with host audit.
- **C3-13** — the browser frontend is supported on the same pairing/TLS/scopes/revocation trust,
  with strict CSP/CORS and tokens out of URLs (security first; no unauthenticated API).

## CENSUS-C4 — AC4 clause keys (the product/rollout census for F-5)

- **C4-1** — open-app, window and navigation actions are shell commands resolved by the attached
  frontend, not host-hardcoded.
- **C4-2** — installed-app windows are hosted by the shell (webviews/windows); the host keeps
  authority, consent and verification.
- **C4-3** — phone first run is onboarding sync: pair → "Syncing your Fredo apps..." → catalog +
  data; permission requests happen in the same setup step.
- **C4-4** — phone v1 directly reuses the current desktop UI (no mobile redesign yet); device
  capabilities limited to microphone input and keyboard/text input.
- **C4-5** — declining permissions leaves the app usable with voice honestly off (Android caveat:
  mic is a runtime prompt; keyboard needs no permission).
- **C4-6** — app catalog trust: the host signs the synced catalog with its paired key; the phone
  accepts only what the paired host signed, and verifies blobs before install and at serve.
- **C4-7** — phone updates via GitHub Releases; user confirms the Android install; a setting turns
  updates off, default ON.
- **C4-8** — companion stays host-side for now (phone-as-backup is not built).
- **C4-9** — the four-phase migration order: (1) transport seam refactor in the UI; (2) host
  command dispatch table keyed by command+principal + loopback host protocol while the host is
  still embedded; (3) split into host process + desktop shell; (4) remote trust + other shells,
  installed-app sync, APK updater.
- **C4-10** — repo-side Android enablement items: `pnpm tauri android init` (committed
  gen/android Gradle project); `android` added to the capability platforms (all five capability
  JSONs today list linux/macOS/windows only); an Android dev script passing `tauri.dev.conf.json`;
  a small mobile entry-point glue; MCP bridge on device via `adb forward` documented.
- **C4-11** — explicit non-goals: no mobile UI redesign in v1; no phone-as-companion-backup; no
  second command path; no unauthenticated API; no exposure of internal services
  (Postgres/OTLP/MCP) over the network.

---

## F-1 (R-5 / AC5) — the record exists at the bound path and is linked from ARCHITECTURE.md and the docs index

- [ ] **F-1 — `Test-Path <DOC>`; `Grep` for the document's filename in `docs/ARCHITECTURE.md` and
  `docs/README.md`; `Read` each link line.**
  **Expected:** (a) `Test-Path <DOC>` → **True**; (b) `docs/ARCHITECTURE.md` carries at least one
  markdown link whose target resolves to `<DOC>` — quote the line; (c) `docs/README.md` carries a
  Documentation Catalog table row linking it — quote the line; (d) each link's target path resolves
  on disk with byte-matching case (`Test-Path` the target).
  **`fails if:`** `Test-Path <DOC>` → False, OR grep of `docs/ARCHITECTURE.md` for the filename
  yields **0** matching lines (the doc exists unlinked), OR `docs/README.md` has no catalog row
  linking it, OR a link's target does not resolve (dead link / wrong case).
  **Edge:** (a) A filename-case mismatch passes on win32 but breaks the POSIX relative link —
  assert the target's byte case matches the file on disk. (b) More than one link is acceptable as
  long as at least one per file resolves. (c) **Status honesty edge** — the link sentence must not
  present the detachable architecture as already shipped (F-15).
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-2 (R-1 / AC1) — the record states every AC1 ownership decision as a checkable requirement

- [ ] **F-2 — `Read <DOC>`; run the CENSUS-C1 clause census (C1-1…C1-10).** For each key, quote the
  sentence(s) that state it and check it is carried as a requirement in the document's own
  requirement structure (not a stray aside).
  **Expected:** **10/10** CENSUS-C1 keys matched, quoted verbatim, each as a stated requirement; no
  key is present only as a non-goal. **Polarity:** no sentence states or implies a frontend holds
  authoritative state; the local desktop shell connects with no credential at all or must complete
  the remote QR pairing ceremony; tray Quit stops the host before attached shells.
  **`fails if:`** any key has **no** matching sentence (defect world: the record omits the `--shell`
  role, or the request-scoped streams, or tray Open's idempotency), OR a sentence states the
  inverted restatement above ("frontends hold authoritative state", "the host renders the UI",
  "Quit stops the host first").
  **Edge:** (a) Synonym wording is acceptable only where the locked behaviour is unchanged
  ("resident main process" ↔ "always-running host"); a clause present only as a non-goal is a FAIL
  for a positive AC1 decision. (b) A clause stated in the intro but never as a requirement is a
  FAIL (it is a claim, not a requirement). (c) Quote by clause id in the receipt.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-3 (R-2 / AC2) — the record states every AC2 connection-contract decision as a checkable requirement

- [ ] **F-3 — `Read <DOC>`; run the CENSUS-C2 clause census (C2-1…C2-8).**
  **Expected:** **8/8** keys matched, quoted verbatim, each stated as a requirement.
  **Polarity:** no sentence states or implies advertised capability providers are granted
  automatically; a disconnected frontend's providers stay usable; `hello` metadata is authority or
  an instruction channel.
  **`fails if:`** any key has no matching sentence (defect world: metadata not called untrusted, or
  disconnect not making providers typed `unavailable`), OR a sentence states the inverted
  restatement above (e.g. "granted may exceed advertised").
  **Edge:** (a) "bounded metadata" must carry all three adjectives — bounded, namespaced, validated;
  a partial list is a FAIL. (b) The host reply's four fields (principal, scopes, feature profile,
  accepted items) must all appear.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-4 (R-3 / AC3) — the record states every AC3 security/trust decision as a checkable requirement

- [ ] **F-4 — `Read <DOC>`; run the CENSUS-C3 clause census (C3-1…C3-13).**
  **Expected:** **13/13** keys matched, quoted verbatim, each stated as a requirement.
  **Polarity:** no sentence states or implies remote serve is on by default; enabling remote serve
  exposes PostgreSQL, the OTLP receivers or the dev MCP bridge over the network; the browser
  frontend is trusted without pairing/TLS; a long-lived bearer token may travel in a URL.
  **`fails if:`** any key has no matching sentence (defect world: the record omits the audit's "no
  keys/tokens/payload bodies" clause, or omits per-device revocation dropping live connections), OR
  a sentence states the inverted restatement above (e.g. "serve is on by default", "PostgreSQL is
  exposed on the serve listener", "browser needs no pairing").
  **Edge:** (a) The serve listener's non-exposure of PostgreSQL/OTLP/MCP is a *requirement* (C3-2)
  and also has a copy row (F-11). (b) `Settings → Devices` must be the named revocation surface.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-5 (R-4 / AC4) — the record states every AC4 product/rollout decision as a checkable requirement

- [ ] **F-5 — `Read <DOC>`; run the CENSUS-C4 clause census (C4-1…C4-11).**
  **Expected:** **11/11** keys matched, quoted verbatim, each stated as a requirement.
  **Polarity:** no sentence states or implies the phone is the companion or a companion backup;
  phone v1 ships a mobile UI redesign or capabilities beyond microphone and keyboard/text input;
  the app is unusable when permissions are declined.
  **`fails if:`** any key has no matching sentence (defect world: the four migration phases are
  reordered or one is missing; the Android enablement items are omitted; a non-goal is missing), OR
  a sentence states the inverted restatement above.
  **Edge:** (a) The four phases must appear in the locked order 1→4. (b) C4-11's five non-goals must
  all appear. (c) Phone/repo-side items are stated as requirements of the record, not as work this
  slice performs (this slice changes no product code).
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-6 (R-5 / AC5) — repo docs validation passes (the CI `docs-validate` leg's commands)

- [ ] **F-6 — run each command from the repo root through `run-exitcode.ps1` on the spec/3510 tip
  tree; paste each command + its `EXITCODE=` line and its full output:**
  1. `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1"`
  2. `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-navigation-prose-retired.ps1 -SelfTest"`
  3. `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-ports-seam.ps1"`
  4. `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-ports-seam.ps1 -SelfTest"`
  5. `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "powershell -NoProfile -File .opencode/scripts/check-ui-structure-retained.ps1 -SelfTest"`
  6. `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "node .opencode/tests/installable-apps/fixtures/theme-parity/build-theme-fixtures.mjs --check"`

  **Expected — the SHIPPED scripts' own output contract (read from the tree). The posted plan's
  Q-6 literal `HITS: 0 (...)` is a known plan-literal erratum: THIS durable row governs the expected
  text and the PROPERTY is the grade (G-466/G-419 — the tester records the stale plan literal beside
  the property it drove).**

  - **all six** print `EXITCODE=0`.
  - **1 — navigation-prose guard (plain run):** prints `Scanned files: N` with **N > 0**,
    `Ignore filter: X path(s) excluded (git check-ignore)`, the token-class count lines, then
    `HITS: <T> (0 not covered by the evidence allowlist)` — the **PROPERTY is the second number:
    `0 not covered by the evidence allowlist`**. `<T>` is the TOTAL hit count **including hits inside
    the evidence allowlist**, so **`<T>` may be > 0 on a clean tree** (the allowlisted suites and
    the guard's own 45 tokens are counted in it; e.g. `HITS: 372 (0 not covered by the evidence
    allowlist)` is a CLEAN reading) — a non-zero `<T>` is **not** a failure. Then the clean verdict
    line `RESULT: CLEAN (...)` (either `RESULT: CLEAN (zero deleted-navigation references in the
    scanned prose roots)` or `RESULT: CLEAN (<T> hit(s), all covered by the evidence allowlist)`).
    Paste the exact `HITS:` line and the exact `RESULT:` line.
  - **2 — navigation-prose guard (`-SelfTest`):** prints all **seven** control headings
    `CONTROL 1 - POSITIVE ...` through `CONTROL 7 - ALLOWLIST AUDIT ...` and the final line
    `SELFTEST: PASS (all seven controls passed; <tokens> tokens / <legs> legs)`.
  - **3 — ports-seam guard (plain run):** its output contract has **no `Scanned files:` line** (the
    script does not print one). The clean receipt is the line
    `PORTS SEAM: OK - the mock is an adapter, is reachable as a trait implementation, and no raw spawn escapes the seam`
    (preceded by the `MOCK REACHABILITY: OK` block) and exit 0.
  - **4 — ports-seam guard (`-SelfTest`):** prints all **seven** per-control lines
    `CONTROL <n> (...)` ending ` - PASS` and the final line
    `SELFTEST: PASS (all seven controls passed)`.
  - **5 — UI-structure-retention (`-SelfTest`):** prints **ten** per-control lines
    `CONTROL <n> (<label>) PASS` and the final line `RESULT: CLEAN (10 controls)`.
  - **6 — theme-parity drift gate (`--check`):** prints
    `DRIFT OK: <P> packages match the theme contract and this generator` and exits 0 (the in-script
    self-check runs first — a `SELF-CHECK FAILED:` block exits 1; drift prints
    `DRIFT: the committed theme fixtures are stale — <list>` and exits 1; a bad argument prints
    `ERROR: ...` and exits 2).

  Tree condition written verbatim: `spec/3510 tip` + the head SHA.

  **`fails if:`** any `EXITCODE` is non-zero; OR command 1 prints a `HITS:` line whose
  `not covered by the evidence allowlist` count is **> 0**, or `RESULT: FAIL (...)` (defect: the
  new document or this suite teaches a deleted keyboard-navigation vocabulary — the guard scans
  `docs/` and `.opencode/tests/` as raw text, fences included); OR command 1 omits `Scanned files:`,
  prints `Scanned files: 0`, or omits the `RESULT: CLEAN` line; OR command 2 omits any of the seven
  `CONTROL <n>` headings or the `SELFTEST: PASS (all seven controls passed` line; OR command 3 does
  not print the `PORTS SEAM: OK` line; OR command 4 does not print all seven `CONTROL <n>` lines
  and `SELFTEST: PASS (all seven controls passed)`; OR command 5 does not print all ten
  `CONTROL <n> ... PASS` lines and `RESULT: CLEAN (10 controls)`; OR command 6 does not print
  `DRIFT OK:`; OR any command cannot run / is absent (exit 2 or missing script — record as a FAILED
  DRIVE, never a PASS).

  **Edge:** (a) The Windows host uses `powershell`; CI runs the same scripts via `pwsh` on ubuntu —
  the scripts are the same files. (b) A skipped/unrun gate is not a PASS (G-279). (c) **Corroboration
  only (not the binding receipt):** `gh pr checks <PR>` shows `docs-validate` SUCCESS (not skipped)
  on the spec PR head; if CI is unavailable, record the local six-command receipt as binding.
  (d) Re-run command 1 twice on the same tree — identical `Scanned files:` / `HITS:` / `RESULT:`
  lines (determinism). (e) Do **not** grade a clean tree as a FAIL because `HITS:`'s first number is
  non-zero — the allowlisted hits are counted there; the property is the second number (`0 not
  covered by the evidence allowlist`), `RESULT: CLEAN`, and exit 0. (f) Both `HITS: <T> (0 not
  covered by the evidence allowlist)` and `HITS: 0 (0 not covered by the evidence allowlist)` are
  clean readings (exit 0 + `RESULT: CLEAN`).
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-7 (R-5 / AC5) — the changed-path set is confined to the allowlist

- [ ] **F-7 — `git diff --name-only origin/main` on the spec/3510 tip tree; paste the full list and
  its count** (this is the spec branch diff against the integration base; the command contains no
  `..` range).
  **Expected:** the changed-path set is a subset of the allowlist **exactly**:
  `<DOC>`, `docs/ARCHITECTURE.md`, `docs/README.md` (index row) — count = N paths, every one named;
  every expected path present (`<DOC>` created, `docs/ARCHITECTURE.md` modified, `docs/README.md`
  modified if the index row is added).
  **`fails if:`** any changed path is outside the allowlist (defect world: an `apps/` file, a
  `crates/` file, `packages/`, `.opencode/scripts/`, a capability JSON, `Cargo.toml`, a lockfile),
  OR `<DOC>` is absent from the list, OR the list is empty/unreadable (failed instrument).
  **Edge:** (a) The durable suite under `.opencode/tests/detachable-architecture/` is persisted to
  `main` by `tests-commit` (not authored on the spec branch); if any `.opencode/tests/` path appears
  in the branch diff, disclose it — it is not a product path but it is outside this allowlist.
  (b) The base must be `origin/main` (fetch first if stale: `git fetch origin` is allowed).
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-8 (R-5 / AC5) — absence predicate: no product/runtime file changed (with a non-vacuity control)

- [ ] **F-8 — absence:** `git diff --name-only origin/main -- apps packages crates .opencode/scripts`
  → **zero lines** and exit 0. **Control (non-vacuity):** on the SAME tree,
  `git diff --name-only origin/main` → a non-empty list that includes `<DOC>`.
  **Expected:** the pathspec-scoped command prints **nothing**; the pathless control prints ≥1 path.
  **`fails if:`** the scoped command prints any line (name it — a product/runtime path changed), OR
  the control prints nothing (wrong base / failed instrument — an empty absence reading is not a
  PASS without the non-empty control).
  **Edge:** (a) A whitespace-only product change still lands here (a FAIL). (b) The control proves
  the instrument reports paths when they exist; a zero from a broken diff base is not a reading.
  (c) This row's assertion is the product-roots absence; F-7 is the full allowlist.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-9 (R-5 / AC5) — the diff is additive: no deletions, and existing docs are not rewritten

- [ ] **F-9 — `git diff --name-status origin/main`; `git diff origin/main -- docs/ARCHITECTURE.md`;
  `git diff origin/main -- docs/README.md`.**
  **Expected:** (a) the status list carries only `A` for `<DOC>` and `M` for `docs/ARCHITECTURE.md`
  (and `M` for `docs/README.md` if present); **zero `D` entries**; (b) the `docs/ARCHITECTURE.md`
  diff has **no `-` content lines** other than the `---` file header (the change is an added
  link/pointer, not a rewrite of the current-state description); (c) the `docs/README.md` diff adds
  the catalog row and rewrites no existing row.
  **`fails if:`** any deletion (a doc or line removed), OR an existing sentence of
  `docs/ARCHITECTURE.md` deleted/rewritten (defect: the slice rewrote the current single-process
  description), OR an unrelated doc appears in the diff.
  **Edge:** (a) Adding a new `##` section or a pointer paragraph is additive and passes. (b) A proof
  of "byte-identical" alone is a control, not the assertion (G-585) — this row asserts no
  `-` content lines. (c) If the developer needs to qualify the current-state doc, the qualifier
  must be an addition, not a deletion of existing text.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-10 (R-5 / AC5) — the document conforms to the Architect's published heading/requirement contract

- [ ] **F-10 — `Read` the plan's `### API Contracts & Data Models` section (the Architect's contract
  inventory); `Grep` `^#{1,3} ` over `<DOC>`; compare set-equal.**
  **Expected:** the heading set of `<DOC>` equals the contract's published heading set (each required
  heading present, no required heading renamed/dropped); the requirement ids/inventory the contract
  publishes are present and each AC group's clauses are addressable in the document.
  **`fails if:`** a contract heading is missing from `<DOC>`, OR the document has no checkable
  requirement structure (prose only, no requirement ids/headings), OR an extra top-level section
  contradicts the contract's scope.
  **Edge:** (a) If the contract says N/A, record that disposition and assert only the AC coverage
  rows F-2…F-5. (b) Sub-headings beyond the contract are acceptable if they do not rename or
  remove a contract heading; record any extra heading with its disposition.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-11 (R-3 / AC3, copy) — the record never claims internal services are exposed over the network

- [ ] **F-11 — `Read <DOC>`; `Grep` for `PostgreSQL`, `OTLP`, `MCP`, `bridge`, `port`; judge the
  polarity of every matching sentence** (the negative false claim of the copy contract).
  **Expected:** at least one sentence states the serve listener **never exposes** PostgreSQL, the
  OTLP ports or the dev MCP bridge over the network (quote it); **zero** sentences state or imply
  they are exposed/reachable over the network.
  **`fails if:`** a sentence says or implies PostgreSQL/OTLP/MCP is reachable over the network (the
  defect sentence the copy contract forbids), OR the non-exposure requirement is absent.
  **Edge:** (a) A sentence that quotes the prohibition ("never expose PostgreSQL, OTLP ports, or the
  dev MCP bridge over the network") is the correct reading; (b) a sentence mentioning a loopback
  bind (`127.0.0.1`) is not exposure — judge the sentence's polarity, quote it.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-12 (R-3 / AC3, copy) — the browser is on the same trust, not trusted without pairing

- [ ] **F-12 — `Read <DOC>`; `Grep` for `browser`, `unauthenticated`, `pairing`, `CSP`, `CORS`,
  `token`; judge every matching sentence.**
  **Expected:** the record states the browser frontend uses the **same** pairing/TLS/scopes/
  revocation trust as any client, with strict CSP/CORS and tokens out of URLs (quote); **zero**
  sentences claim an unauthenticated API or a browser frontend trusted without pairing.
  **`fails if:`** any sentence states the browser skips pairing/trust or that the API is
  unauthenticated, OR the browser is omitted from the trust model, OR the CSP/CORS/tokens-out-of-URLs
  clause is absent.
  **Edge:** "no unauthenticated API" as a non-goal is the correct polarity — quote it; do not fail a
  correct prohibition sentence.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-13 (R-4 / AC4, copy) — the phone is NOT a companion backup; companion stays host-side

- [ ] **F-13 — `Read <DOC>`; `Grep` for `companion`, `backup`, `host-side`, `phone`; judge every
  matching sentence.**
  **Expected:** the record states the companion stays host-side for now and phone-as-backup is not
  built (as a non-goal; quote both); **zero** sentences describe phone-as-companion-backup as in
  scope or built.
  **`fails if:`** any sentence claims the phone becomes a companion backup or that phone-as-backup
  is built in this initiative, OR the host-side companion clause is absent.
  **Edge:** the non-goal "no phone-as-companion-backup" is the correct polarity.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-14 (R-4 / AC4, copy) — phone v1 reuses the desktop UI; no mobile redesign

- [ ] **F-14 — `Read <DOC>`; `Grep` for `mobile`, `redesign`, `v1`, `reuses`, `desktop UI`; judge
  every matching sentence.**
  **Expected:** the record states phone v1 directly reuses the current desktop UI (no mobile
  redesign yet) and lists "no mobile UI redesign in v1" as a non-goal (quote both); **zero**
  sentences claim phone v1 ships a mobile/Android redesign or a native mobile UI.
  **`fails if:`** any sentence says v1 ships a mobile redesign/native mobile UI, OR the desktop-UI
  reuse clause is absent, OR the v1 non-goal is absent.
  **Edge:** a later phase may mention future redesign as out of scope — the defect is a sentence
  claiming v1 ships one.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

## F-15 (R-5 / AC5, copy) — the record is the locked architecture target, not a claim that it already ships

- [ ] **F-15 — `Read` the opening/status lines of `<DOC>`; `Grep` for present-tense "is"/"runs as"
  claims about the split host/shell or remote serve.**
  **Expected:** the opening states the document's status as the **locked architecture record/target**
  (not a description of the shipped single-process app) — quote the status sentence; the document
  does not assert that the split host/shell, remote serve, or other shells are already implemented.
  **`fails if:`** the record carries no status statement and reads as a description of the current
  product, OR a sentence asserts the detachable architecture / remote serve / Android shell is
  already implemented/shipped.
  **Edge:** (a) A sentence framed as the target ("Phase 3 will split...", "the record requires...")
  is correct polarity. (b) This is the reader-trust copy row: the current-state doc
  (`docs/ARCHITECTURE.md`) describes the single-process app today, and the new record must not
  contradict it as shipped.
  **Tree:** spec/3510 tip. **Class:** structural. **Sub-task:** ST-1.

---

## Test data

- **T1 — the spec/3510 tip tree** (spec PR head). Every row F-1…F-15 reads T1.
- **`<DOC>`** — the new architecture document, deliverable of **ST-1** (bound path in the plan's
  Architect contract).
- The link lines in `docs/ARCHITECTURE.md` and `docs/README.md` — deliverable of **ST-1**.
- The pre-existing committed instruments (no sub-task; already on `main`):
  `run-exitcode.ps1`, `check-navigation-prose-retired.ps1`, `check-ports-seam.ps1`,
  `check-ui-structure-retained.ps1`, `.opencode/tests/installable-apps/fixtures/theme-parity/build-theme-fixtures.mjs`.
- **No fixtures, no mocks, no telemetry lease, no live environment, no screenshots.** Every artifact
  is in-repo and committed (G-172 satisfied).

## Pass/fail criteria

PASS = every observation holds, read from the printed line / the quoted read line / the `Test-Path`
boolean, and the evidence record is a durable non-draft artifact (G-415). FAIL = any observation
absent, contradictory, or sourced from a consumed `.opencode/tmp/3510/` draft. A row may not be
marked PASS on a "looks right" reading: each expected value names the literal it is read from
(`EXITCODE=`, `HITS:`, `Scanned files:`, a `Test-Path` boolean, a quoted document sentence, a
`git diff --name-only` list). A row that cannot be driven as written is a plan defect returned in
the same pass — never a tester FAIL and never a live substitution (G-316/G-440).
