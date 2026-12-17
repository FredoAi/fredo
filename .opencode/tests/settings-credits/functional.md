# settings-credits — Functional

> Durable functional suite for **Settings → Credits** (Spec #3206): the in-app third-party
> notice surface, Fredo's own dual licence, the design-reference credit, the DOOM trademark
> notice, and the ONE OS-handoff link primitive.
>
> **Verification policy: live.** F-1..F-6, F-11, F-13 and F-15 assert a user-observable runtime
> behaviour (a rendered pane, an OS handoff, a window that stays put) and need a live webview
> receipt (`tauri_webview_dom_snapshot` / `tauri_webview_execute_js` / `tauri_webview_screenshot`
> + `upload-evidence` URLs). F-7..F-10, F-12, F-14, F-16 are generator/suite/build receipts —
> their evidence is an exit code plus the run's own printed lines.
>
> **Where the content authority lives.** Every string the pane shows originates in
> `apps/ui/src/applications/settings-app/credits/credits.generated.ts`, which
> `scripts/generate-credits.mjs` produces from `docs/THIRD_PARTY_NOTICES.md` §1–§4/§7 +
> `LICENSE-MIT` + `LICENSE-APACHE-2.0`. Rows therefore bind three-way —
> **DOM == artifact == doc/file** — never to a hand-copied expectation: read the expected value
> from the artifact (or the doc) at test time and compare. A row that hard-codes a sentence a
> doc edit can change is a suite defect.
>
> **Execution order matters (G-446).** F-8 mutates the committed artifact and F-9 mutates the
> doc + rebuilds the served bundle. Both run **LAST**, after every row that reads the artifact
> or `apps/tauri/dist/**`, and both restore from a copy under `.opencode/tmp/3206/drift/` and
> verify restoration by SHA-256. Do not reorder.
>
> **Exit codes.** Every command assertion goes through the committed wrapper:
> `powershell -NoProfile -File .opencode/scripts/run-exitcode.ps1 -Command "<cmd>"`; read the
> literal `EXITCODE=<n>` line. A bare chained command cannot produce an assertable exit code in
> this sandbox.
>
> **Driving the licence triggers on the live pane — read this before F-4a–F-4c / F-17b.**
> The triggers are Chakra v3 `Accordion.ItemTrigger` (`CreditsSettings.tsx:218`) → Zag machine
> buttons. Zag accepts `TRIGGER.CLICK` only while its machine is in the `focused` state, and a
> bridge `.click()` is an **untrusted** event that does not focus first — so a bare `.click()`
> looks inert (`aria-expanded` stays `"false"`, the panel stays `hidden`) on a pane that works
> fine for a human. **A pane that ignores a bare `.click()` is NOT broken — the drive is.**
> 1. Preferred: `tauri_webview_interact` (a real pointer press focuses natively, then clicks).
> 2. Fallback — send focus BEFORE the click:
>    ```js
>    const t = document.querySelector('[data-testid="credits-body-fredo-mit"]');
>    t.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
>    t.focus();
>    t.click();
>    t.getAttribute('aria-expanded');   // must read "true"
>    ```
> 3. Re-read `aria-expanded` (and the panel's `hidden`) to confirm the drive took. A recipe that
>    leaves `aria-expanded === "false"` is a **FAILED DRIVE** — re-drive with the other method
>    and record which one worked; never report it as a product FAIL. This applies to every live
>    expansion in this suite (F-4a, F-4b, F-4c, F-17b) and to `exploratory.md` E-2.

## F-1 (AC-1 · R-1.2) — the Credits nav item exists, is labelled `Credits`, and is LAST in the static group

- [ ] **F-1a (unit).** Run the shell wiring test ST-3 authors,
      `pnpm --filter @fredo/ui test:run src/applications/settings-app/components/__tests__/SettingsSurface.credits.test.tsx`
      (via `run-exitcode.ps1`). It renders `SettingsSurface` with **zero** registered features.
  - **Expected:** `EXITCODE=0`. `screen.getByTestId('settings-nav-credits')` has text content
    `Credits`; clicking it renders `[data-testid="credits-settings"]` **synchronously** (no
    `await waitFor`, no `findBy*` — proving the section has no async gate) and
    `[data-testid="companion-settings"]` is gone.
  - **Expected (UI/UX U-1, copy C-1):** inside `credits-settings` the first heading is an `h2`
    whose text equals the nav label `Credits`; exactly FOUR `h3` render, in order
    `Third-party components`, `Fredo's own licence`, `Design references`, `Trademarks`; exactly
    SIX `h4` entry names render in doc order (`llama.cpp`, `Vulkan`, `ggml`, `neurodoom`,
    `DOOM1.WAD`, `Posable Doomguy`) — heading levels never skipped.
  - **Fails on the pre-change tree:** the testid does not exist, so `getByTestId` throws → RED.
  - **Control (G-469):** the ordering assertion must name the reference item too — capture the
    ordered list of every element matching `[data-testid^="settings-nav-"]` in document order and
    assert its LAST entry is `settings-nav-credits` AND that `settings-nav-installed-apps` is
    present and precedes it. Two non-empty readings naming the same subject; an empty list is a
    failure, never a pass.
  - **Edge:** a Credits item inserted before `installed-apps` fails the "last" assertion (that is
    the discriminating mutation — a placement-insensitive assertion is a FAIL of this row).
  - **Edge:** the pane's group order is a SEPARATE assertion (U-2): five `credits-entry-*` with
    `section <= 4`, then `credits-fredo-licence`, then `credits-entry-posable-doomguy`, then
    `credits-doom-trademark`, then the canonical-source footer — assert it with
    `compareDocumentPosition` pairs, not by document text order.
- [ ] **F-1b (live).** Boot the isolated dev env, open the launcher (`Ctrl+Space`, or click the
      notch `div[role="button"][aria-label="Fredo launcher"]`), then **prove the tile before
      clicking it**:
      `document.querySelectorAll('#fredo-launcher-grid [role="button"][aria-label="Settings"]').length`
      must be exactly **1**. The shipped tile is a `div[role="button"]` inside
      `div#fredo-launcher-grid[role="grid"][aria-label="Applications"]`
      (`LauncherAppGrid.tsx:52-56` and `:93-104`; same tile as
      `.opencode/tests/launcher/smoke.md` S-13). The `div[role="group"][aria-label="Settings"]`
      this row used to name is the **window the tile opens**, not a node in the launcher — so a
      selector aimed at it returns 0 and the drive stalls silently. **A count of 0 is a FAILED
      DRIVE**, never a PASS: re-open the launcher and re-count before reporting anything.
      Record the count, the grid's `aria-label` and the tile's parent chain.
  - Then click that one tile, wait for the Settings window
      `div[role="group"][aria-label="Settings"]` to exist, then
      `tauri_webview_execute_js(script="document.querySelector('[data-testid=\"settings-nav-credits\"]').click()")`,
      then `tauri_webview_dom_snapshot(type="structure")` + `tauri_webview_screenshot`.
  - **Expected:** `settings-nav-credits` existed **before** the click (a DOM snapshot of the
    Settings surface names it); after the click the snapshot contains `credits-settings`, the
    pane's `h2` reads `Credits`, and the screenshot shows the Credits pane inside the Settings
    window (nav visible on the left).
  - **Fails on the pre-change tree:** no such element → the `execute_js` returns
    `TypeError: Cannot read properties of null` and the snapshot has no `credits-settings`.
  - **Edge:** with ≥1 feature exposing settings (the normal shipped app) the item is still the
    last `settings-nav-*`; a `credits` item that only appears when the registry is empty is a
    FAIL of F-1a.

## F-2 (AC-1 · R-1.1) — the four third-party classes render with licence identifier, distribution form and one upstream link

- [ ] **F-2a (live, DOM).** On the Credits section, `tauri_webview_execute_js` returning a JSON
      array of, per entry: the `credits-entry-<id>` root's text, its `credits-entry-name-<id>`
      text, each field's `dt` testid + label + the `dd` next-sibling text, the licence triggers'
      text, and any `[href]` / `[target]` node inside the entry.
  - **Expected — the entry set (UI/UX §1, group A):** exactly these FIVE entry roots are in
    group A, in doc order: `llama-cpp`, `vulkan`, `ggml`, `neurodoom`, `doom1-wad` — the five
    components recorded in §1, §2 (two rows), §3, §4, covering all FOUR classes (sections
    `1, 2, 2, 3, 4`). `posable-doomguy` is NOT in this group (it is §7's card, F-5), and the
    group's membership comes from `CREDIT_ENTRIES.filter(e => e.section <= 4)` — never a
    hardcoded count.
  - **Expected — per entry:** the `credits-entry-name-<id>` text equals that entry's `name` in
    `CREDIT_ENTRIES`; every field the artifact carries for that entry renders as a **definition
    list pair** — the `dt` carrying `credits-field-<id>-<fieldSlug>` and its
    `nextElementSibling` (`dd`) carrying the value, which must equal the artifact's value
    **character for character**; the `dt` whose label is `Distribution form` exists (the
    generator requires the field, so its absence is also a build failure); the licence
    identifier renders as the label of a licence trigger (`credits-body-<id>-<licenceSlug>`)
    whose text is `<doc identifier> licence text` (e.g. `MIT licence text`,
    `Apache-2.0 licence text`, `BSD-3-Clause licence text`, `id Software shareware licence
    text`) — the identifiers are `MIT`+`Apache-2.0` (llama-cpp), `Apache-2.0` (vulkan), `MIT`
    (ggml), `BSD-3-Clause` (neurodoom), `id Software shareware` (doom1-wad); exactly ONE
    `credits-link-<id>` exists.
  - **Expected — the five upstream URLs of these entries (read them from the artifact, do not
    retype):** `llama-cpp` → `https://github.com/ggml-org/llama.cpp`;
    `vulkan` → `https://www.vulkan.org/` (**the FIRST https URL in the §2 cell** — the cell also
    carries `https://github.com/KhronosGroup/Vulkan-Loader`; the second must NOT be the link);
    `ggml` → `https://github.com/ggml-org/ggml`;
    `neurodoom` → `https://codeberg.org/olanod/NeuroDoom`;
    `doom1-wad` → `https://www.doomworld.com/idgames/?id=7043`. (§7's
    `posable-doomguy` URL is F-5's.)
  - **Fails on the pre-change tree:** no `credits-entry-*` element exists.
  - **Control:** the four section values `{1,2,3,4}` must all appear among the five entries'
    `section` fields (a dropped class → RED); a four-entry set that repeats one class fails.
  - **Edge:** §2's licence column label is `License / terms` (American spelling, slash) while
    §1/§3 use `License` and §7.1 uses `Licence` (British). The identifier must still be
    recognised for both spellings; a pane that drops §2's identifiers because the label differs
    is a FAIL.
  - **Edge:** the §1 `Distribution form` value is ~700 characters and contains inline markdown
    emphasis. The rendered value must equal the artifact's value (markdown markers stripped by
    the generator, never rendered raw) — a raw `**` in the DOM is a FAIL.
- [ ] **F-2b (unit — DOM == artifact).** In `CreditsSettings.test.tsx`, render the component and
      assert for EVERY entry and EVERY field in `CREDIT_ENTRIES` that the field's `dd` value equals
      the artifact's value (the `dt` testid is `credits-field-<id>-<fieldSlug>`; the value is its
      `nextElementSibling` — the UI/UX section states this once, so no row guesses), and that
      `CREDIT_ENTRIES.length === 6`.
  - **Expected (copy C-13):** the pane footer's text equals
    `Canonical source: <CREDITS_SOURCE.docPath> — this list is generated from that file.` built
    from the artifact's own `docPath` — the footer names the doc the content came from.
  - **Expected:** zero mismatches; the test imports the artifact (not a fixture), so a
    doc→artifact change moves the assertion with it.
  - **Edge:** a component with a hand-copied literal instead of the artifact fails the moment a
    value in the artifact differs — that is the defect this row exists for (AC-4).

## F-3 (AC-2 · R-2.1) — Fredo's own dual MIT / Apache-2.0 statement

- [ ] **F-3.** On the Credits section, read `[data-testid="credits-fredo-licence"]` text and the
      two body triggers `credits-body-fredo-mit` / `credits-body-fredo-apache-2-0`.
  - **Expected:** the block's whitespace-normalised text EQUALS `FREDO_LICENCE.statement` from
    the artifact; that statement contains BOTH `MIT` and `Apache-2.0` (the dual licensing);
    both body triggers exist.
  - **Expected (content authority, AC-4):** `FREDO_LICENCE.statement`, whitespace-normalised,
    occurs verbatim in `docs/THIRD_PARTY_NOTICES.md` (the preamble paragraph at `:3-6`) — no
    app-only sentence.
  - **Fails on the pre-change tree:** no `credits-fredo-licence` element.
  - **Edge (disclose, do not adjudicate here):** if the implementation prints the SPDX
    expression `MIT OR Apache-2.0` verbatim, that exact string must ALSO exist in the doc
    (the doc preamble currently says "the MIT and Apache-2.0 licenses"). Record which form is
    shipped; an in-app-only SPDX expression is an AC-4 FAIL. See the QA plan's discussion point.

## F-4 (AC-2 · R-2.2) — both full licence texts are readable in-app, untruncated and not linkified

- [ ] **F-4a (live, MIT).** Expand `credits-body-fredo-mit` — `tauri_webview_interact`, or the
      header's focus-then-click recipe (a bare `execute_js` `.click()` alone is a failed drive:
      Zag needs the `focusin` first) — confirm `aria-expanded === "true"`, then
      read `[data-testid="credits-text-fredo-mit"]`.
  - **Expected:** the element's normalised text (CRLF→LF, trailing whitespace per line trimmed)
    EQUALS `LICENSE-MIT`'s normalised text; it starts with `MIT License`; it ends with
    `SOFTWARE.`; `querySelectorAll('a').length === 0`.
  - **Fails on the pre-change tree:** no such trigger/text.
  - **Control:** the assertion is full-text equality against the file — a first-N-lines stub, a
    "see the repository" placeholder, or a `…` elision fails on length and on the last anchor.
- [ ] **F-4b (live, Apache-2.0).** Expand `credits-body-fredo-apache-2-0` **without collapsing
      MIT**, then read `credits-text-fredo-apache-2-0`.
  - **Expected:** normalised text EQUALS `LICENSE-APACHE-2.0`'s normalised text; it contains
    BOTH `END OF TERMS AND CONDITIONS` (near the top third) and
    `APPENDIX: How to apply the Apache License to your work.` (near the end); it contains the
    literal `http://www.apache.org/licenses/` **as text**; `querySelectorAll('a').length === 0`
    (the `http://` URL inside the licence body must NOT become an anchor — an `http` link would
    both violate the https-only rule and navigate away from Credits).
  - **Expected:** MIT's text is still present while Apache is open (a `multiple` accordion; a
    single-open accordion that closes MIT is a FAIL of "both … readable").
  - **Edge:** a virtualized/collapsed body that omits the tail of the 202-line Apache text is a
    FAIL even if the heading renders.
  - **Edge:** the rendered body must be selectable plain text (`white-space: pre-wrap`), not an
    `<iframe>`, a `<pre>` with `overflow: hidden` + fixed height, or an image. The UI/UX
    contract renders it as `<Box as="pre" … userSelect="text">` with NO `overflow`, NO
    `maxHeight` and NO `tabIndex` — assert the body element's computed `overflow` is `visible`
    and it has no `tabindex` attribute (a focusable scroll box would trap Tab inside the pane).
- [ ] **F-4c (entry licence bodies — plan contract (b), not an AC clause).** Expand each of the
      entry-level triggers (`credits-body-llama-cpp-mit`, `-apache-2-0`, `-vulkan-apache-2-0`,
      `-ggml-mit`, `-neurodoom-bsd-3-clause`, `-doom1-wad-shareware`,
      `-posable-doomguy-cc-by-4-0`) and read each `credits-text-<id>-<licenceSlug>`.
  - **Expected:** every body is NON-EMPTY; for the three complete texts the body equals its
    source — MIT → `LICENSE-MIT`, Apache-2.0 → `LICENSE-APACHE-2.0`, BSD-3-Clause → the doc's
    `### BSD 3-Clause License` block (`docs/THIRD_PARTY_NOTICES.md:92-120`) after EOL
    normalisation. The `shareware` and `cc-by-4-0` bodies are doc excerpts (§4's redistribution
    note / §7 prose) and are asserted **non-empty and source-matching**, never "complete" —
    the trigger copy deliberately says `licence text`, not `Full text` (2 of the 9 panels are a
    summary; a `Full text` label would be a false claim).
  - **Edge:** nine panels in total (7 entry bodies + 2 Fredo bodies) and all are independently
    expandable (`multiple`) — expanding one never collapses another.

## F-5 (AC-3 · R-3.1) — the Fjaru / CC BY 4.0 design-reference credit

- [ ] **F-5 (live + doc cross-check).** Read `[data-testid="credits-entry-posable-doomguy"]`
      (group C — the design-reference card; it renders AFTER the Fredo licence block, not beside
      the §1–§4 cards).
  - **Expected:** the `credits-entry-name-posable-doomguy` text contains `Posable Doomguy`; the
    licence trigger `credits-body-posable-doomguy-cc-by-4-0` exists and its text starts with
    `CC BY 4.0 licence text`; the `dt` `credits-field-posable-doomguy-source` exists and its
    `dd` carries `https://www.thingiverse.com/thing:4873090` (equal to the artifact's
    `upstreamUrl` and to `credits-link-posable-doomguy`'s URL); the `dd` of the
    `Distribution form` field CONTAINS the exact characters
    `Reference only — no geometry shipped` — **capital R, em dash U+2014, no trailing period
    before the dash** (the UI/UX section freezes this casing, and the value is a longer
    generated sentence that BEGINS with the phrase, so the assertion is containment of the
    exact string, never equality of the whole cell).
  - **Expected (content authority):** the same exact string occurs in
    `docs/THIRD_PARTY_NOTICES.md` §7.1 (ST-1's added `Distribution form` row) — grep the doc and
    record the match.
  - **Expected:** the §7 card's `Licence URL` row
    (`https://creativecommons.org/licenses/by/4.0/`) renders as PLAIN TEXT and is NOT
    activatable — one activatable link per entry (R-1.1), and the pane has zero `[href]` nodes
    (F-11b). Do not assert an `href` on it.
  - **Expected (content authority):** the same phrase occurs in `docs/THIRD_PARTY_NOTICES.md`
    §7.1 (ST-1's added `Distribution form` row) — grep the doc and record the match.
  - **Fails on the pre-change tree:** no entry; also fails if the pane shows only the §7.1
    pre-existing `Redistributed` wording (`No. Reference only.`) without the AC's phrase.
  - **Edge:** asserting `Reference only` alone is a FAIL of this row — the AC's phrase is
    "reference only — no geometry shipped" and a seven-word prefix is a different claim.

## F-6 (AC-3 · R-3.2) — the DOOM trademark + non-affiliation notice, verbatim from §4

- [ ] **F-6 (live + doc cross-check).** Read `[data-testid="credits-doom-trademark"]` text.
  - **Expected:** after normalising whitespace and removing `**` emphasis markers, the text
    EQUALS the `**Trademarks.**` paragraph of §4 (`docs/THIRD_PARTY_NOTICES.md:150-152`):
    `DOOM and the DOOM logo are trademarks of id Software LLC / ZeniMax Media Inc. Fredo is not
    affiliated with, endorsed by, or sponsored by id Software; the DOOM name is used only to
    identify the bundled shareware game data.`
  - **Expected:** the exact substring `not affiliated with, endorsed by, or sponsored by id
    Software` is present (not merely "not affiliated").
  - **Fails on the pre-change tree:** no `credits-doom-trademark` element.
  - **Control:** the doc carries a SECOND `**Trademarks.**` paragraph in §7 (`:215-219`) whose
    wording differs (it discusses the avatar). Record which paragraph the app's text matches;
    matching §7's text instead of §4's is a FAIL (R-3.2 pins §4).
  - **Edge:** an assertion that only checks "contains `not affiliated`" is a FAIL of this row —
    the requirement is the notice "with the same meaning", and a paraphrase is not equality.

## F-7 (AC-4 · R-4.1) — the committed artifact equals a fresh generation, and content is equal in BOTH directions

- [ ] **F-7a (regeneration is a no-op).** Record `Get-FileHash` of
      `apps/ui/src/applications/settings-app/credits/credits.generated.ts`; run
      `run-exitcode.ps1 -Command "pnpm credits:generate"`; re-hash.
  - **Expected:** `EXITCODE=0` and the two hashes are EQUAL.
  - **Precondition (stated, not assumed):** this leg is only meaningful **after** F-9 has proved
    the generator actually writes (a doc edit changes the artifact bytes). Without that control,
    an unchanged hash is equally consistent with a generator that does nothing — the G-476
    vacuity. If F-9 was not run, this row is `UNVERIFIED`, never PASS.
- [ ] **F-7b (doc hash stamped in the artifact).** Read line 1 of the artifact; extract the
      `sha256:<hex>` value; compute `Get-FileHash docs/THIRD_PARTY_NOTICES.md -Algorithm SHA256`.
  - **Expected:** the hex values are equal (EOL-normalised input, per the generator contract).
  - **Fails on the pre-change tree:** the artifact file does not exist → RED.
- [ ] **F-7c (the gate suite is green on the committed tree).**
      `run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run src/applications/settings-app/credits/__tests__/creditsGenerator.test.ts"`.
  - **Expected:** `EXITCODE=0`, a non-zero number of tests run (`Tests  N passed` with N ≥ 5),
    and the file is named in the output (guard against a "no test files found" false green —
    that prints `EXITCODE=1` and 0 tests, which is `UNVERIFIED`, not PASS).
- [ ] **F-7d (app → doc: nothing exists only in the app).** For each value read from the
      artifact — the six names (`llama.cpp`, `Vulkan`, `ggml`, `neurodoom`, `DOOM1.WAD`,
      `Posable Doomguy`), the five licence identifiers (`MIT`, `Apache-2.0`, `BSD-3-Clause`,
      `CC BY 4.0`, `id Software shareware`) and the six `upstreamUrl` values (`F-2a`'s list plus
      `https://www.thingiverse.com/thing:4873090`) — run
      `Select-String -Path docs/THIRD_PARTY_NOTICES.md -Pattern "<value>" -SimpleMatch`.
  - **Expected:** every one returns ≥1 match. A zero is an app-only entry ⇒ AC-4 FAIL, naming
    the value.
  - **Control (G-430):** the scan target is the DOC file only; the suite's own text is not
    scanned, so the row cannot count itself. Prove the scanner works by also searching for a
    string known to be absent (`zzz-not-present-3206`) and requiring 0 matches.
- [ ] **F-7e (doc → app: nothing exists only in the doc, inside the include set).** Read the doc
      and enumerate every component row in §1, §2 (the two table rows), §3, §4 and §7.1; compare
      the count with `CREDIT_ENTRIES.length`.
  - **Expected:** 6 == 6, and each doc component's name appears in the artifact (the exact six
    ids are asserted by F-7c's suite). A doc entry with no matching artifact entry is a FAIL
    (it would ship silently omitted).
  - **Expected (§5/§6 excluded, R-4.3):** the artifact contains NEITHER `RESTful-DOOM` NOR
    `Removed out-of-process companion runtime` (scan the artifact file only — these tokens are
    written here deliberately and must not be scanned as part of this row's own text).
  - **Edge:** §2's table has two component rows in ONE section; a generator that takes only the
    first row per section would fail this row (ggml missing).

## F-8 (AC-4, G-476) — a stale artifact FAILS the test suite (the gate must be able to go red)

- [ ] **F-8a (precondition: nothing regenerates behind the gate).** Read the root `package.json`
      and `apps/ui/package.json` scripts.
  - **Expected:** neither defines `prebuild`, `pretest`, `pretest:run`, `prepare` or any hook
    that invokes `scripts/generate-credits.mjs` / `credits:generate`. If such a hook exists, the
    same suite that must fail is fed a freshly regenerated file, the mutation below is repaired
    before the read, and this row is a FAILED DRIVE (record it as a plan-level defect — G-447).
- [ ] **F-8b (leg 1 — a mutated ARTIFACT reddens the suite).** Copy the artifact to
      `.opencode/tmp/3206/drift/credits.generated.ts.bak` (and record its SHA-256). Apply a
      minimal in-place value mutation that keeps the file valid TypeScript (e.g. change the
      `posable-doomguy` entry's `name` from `Posable Doomguy` to `Posable Doomguyx`). Then run
      the F-7c command.
  - **Expected:** `EXITCODE` is NOT 0; the output contains the drift message naming
    `credits.generated.ts` and the `credits:generate` command (the generator contract's
    "the doc drifted — run `pnpm credits:generate` and commit the artifact" wording, or a
    superset of it). A green run here is a FAIL of this row (the gate is vacuous → the AC-4
    clause is unproven).
- [ ] **F-8c (leg 2 — a mutated DOC reddens the same suite with the ARTIFACT untouched).**
      Restore the artifact from the `.bak` (verify SHA-256 equality), then edit
      `docs/THIRD_PARTY_NOTICES.md` in place — change one field VALUE (e.g. §1's
      `| Use in Fredo | …` cell) — and re-run the F-7c command.
  - **Expected:** `EXITCODE` is NOT 0 with the same drift message. This is the AC's literal
    "editing the doc … a stale generated artifact fails the test suite".
  - **Control:** the two mutations are independent (artifact-only, then doc-only); a run that
    reddens only when both are changed has not proved the comparison is content-bound.
- [ ] **F-8d (restore and re-verify).** Restore the doc (copy the `.bak` equivalent taken in
      F-8c) and the artifact; re-run F-7c and F-7a.
  - **Expected:** suite `EXITCODE=0`; artifact SHA-256 equals the baseline recorded in F-8b;
      doc SHA-256 equals the value recorded before the F-8c edit. A file left dirty after this
      row is a process FAIL — report it, do not proceed to a verdict.

## F-9 (AC-4) — editing the doc and rebuilding CHANGES the app's content (round trip with a marker only the edit can produce)

> Runs AFTER every row that reads the artifact or `apps/tauri/dist/**` (G-446). Marker:
> `QA-DRIFT-3206-MARKER` — a plain token that survives the generator's markdown stripping and
> exists nowhere in the repo, so its presence in the built bundle is producible by this edit
> only. The scan targets are the generated artifact and the **built bundle**; this suite's own
> text is not scanned (G-430).

- [ ] **F-9a (baseline).** Record: SHA-256 of `docs/THIRD_PARTY_NOTICES.md`, of the artifact, and
      of the credits-bearing asset in `apps/tauri/dist/assets/` (the `*.js` file whose text
      contains `llama.cpp` and `Vulkan`). Copy the doc to
      `.opencode/tmp/3206/drift/THIRD_PARTY_NOTICES.md.bak`. Assert
      `Select-String -Path apps/tauri/dist/assets/*.js -Pattern 'QA-DRIFT-3206-MARKER' -SimpleMatch` returns
      **0** matches (the negative control — the marker must not pre-exist).
  - **Precondition:** `apps/tauri/dist/` exists (produced by `pnpm --filter @fredo/tauri
    build:webview`). If it does not, run that build first and record its `EXITCODE=0`.
- [ ] **F-9b (edit → regenerate → rebuild).** Insert ` QA-DRIFT-3206-MARKER` at the END of §1's
      `| Use in Fredo |` cell value (before the closing ` |`). Then:
      `run-exitcode.ps1 -Command "pnpm credits:generate"` → `EXITCODE=0`;
      assert the artifact now contains the marker exactly once;
      assert the artifact's SHA-256 DIFFERS from F-9a's;
      `run-exitcode.ps1 -Command "pnpm --filter @fredo/ui test:run src/applications/settings-app/credits/__tests__/creditsGenerator.test.ts"`
      → `EXITCODE=0` (doc and artifact still agree — the gate compares content, not committed
      bytes); then
      `run-exitcode.ps1 -Command "pnpm --filter @fredo/tauri build:webview"` → `EXITCODE=0`;
      assert `Select-String -Path apps/tauri/dist/assets/*.js -Pattern 'QA-DRIFT-3206-MARKER' -SimpleMatch`
      returns **≥1** match, naming the asset file.
  - **Expected:** all four assertions hold. The bundle carrying the marker is the AC's
    "rebuilding changes the app's content".
  - **FAILED-DRIVE conditions (G-447):** the marker is absent from the artifact after
    regeneration, or present in the artifact but absent from the rebuilt bundle, or present in
    the bundle **before** the edit. Each means the observation does not follow from the edit —
    report it as a failed drive, never as a PASS.
- [ ] **F-9c (restore → regenerate → rebuild → back to baseline).** Copy the `.bak` over the doc;
      `pnpm credits:generate`; `pnpm --filter @fredo/tauri build:webview`; then assert: the doc's
      SHA-256 equals F-9a's; the artifact's SHA-256 equals F-9a's; the marker count in
      `apps/tauri/dist/assets/*.js` is **0**; the bundle again contains `llama.cpp` and
      `Vulkan`; and the credits asset's SHA-256 equals F-9a's.
  - **Expected:** every equality holds. The bundle hash mismatch after restore is recorded as
    `BUILD_NONDETERMINISM` with the residual claims (marker absent, credits strings present)
    standing — do not fail the AC on a content-hash difference alone, but do disclose it.
  - **Edge:** if any regenerated file differs from baseline, the round's tree is dirty — report
    it and re-run F-7a/F-7c before any verdict.

## F-10 (AC-4, offline) — no runtime fetch: the credits content is embedded in the shipped bundle

- [ ] **F-10a (bundle literals).** On the built served bundle
      (`apps/tauri/dist/assets/*.js`), search for each of the six upstream URLs (F-2a's list plus
      `https://www.thingiverse.com/thing:4873090`) and for the licence-body anchors
      `MIT License` and `APPENDIX: How to apply the Apache License to your work.`
  - **Expected:** every search returns ≥1 match — the content is INLINED in the shipped JS, so
    no network is needed to display it.
  - **Fails on the pre-change tree:** the strings are absent (no credits module in the bundle).
- [ ] **F-10b (source scan: zero network calls in the credits module).** Scan every file under
      `apps/ui/src/applications/settings-app/credits/` (including `__tests__` exclusion is
      unnecessary — include them, they carry no network call either) for `fetch(`,
      `XMLHttpRequest`, `axios`, `http.get` and `https.get`.
  - **Expected:** 0 matches.
  - **Control (G-430/G-476):** run the SAME pattern over
    `apps/ui/src/shared/utils/azdoApi.ts` and require ≥1 `fetch(` match — proving the scanner
    can see a network call (a scanner that always returns 0 is the defect this control catches).
- [ ] **F-10c (live: the pane is fully rendered with no network success needed).**
      With the dev env's Vite server up, open Credits and read the console
      (`tauri_read_logs(source="console", lines=50)`).
  - **Expected:** the pane shows all six entries; the console has no `Failed to fetch`,
    no CSP `connect-src` refusal and no `net::ERR` entry attributable to the Credits mount.
  - **Edge:** an unrelated pre-existing console error is disclosed, not attributed — the row
    asserts only absence of network-failure entries at the moment the pane mounts.

## F-11 (AC-5 · R-5.1) — activating an upstream link hands the URL to the OS and leaves the window on Credits

- [ ] **F-11a (instrument self-test, run first).** In the live webview,
      `execute_js` appends `<a id="__credits_probe" href="https://probe.invalid/x">x</a>` to
      `document.body`, counts `document.querySelectorAll('[href]').length` (must be ≥1), then
      removes the node and re-counts to the pre-probe value.
  - **Expected:** the count rises by exactly 1 while the probe exists. This proves the selector
    the absence assertions below rely on can see a `href` at all (G-430's negative control) —
    including on a node inside a Chakra-rendered tree.
- [ ] **F-11b (no anchor anywhere in the pane, a real button).** On the Credits section, scoped
      to `[data-testid="credits-settings"]`:
      `querySelectorAll('[href]')` → length **0**; `querySelectorAll('[target]')` → **0**
      (UI/UX U-3: the pane renders zero `href` and zero `target` nodes at all — not merely zero
      `<a>`); and `document.querySelector('[data-testid="credits-link-llama-cpp"]')` is a
      `BUTTON` with `hasAttribute('href') === false`,
      `aria-label === 'Open llama.cpp upstream page in your browser'`, and visible text
      containing `llama.cpp upstream page` (the visible label is a substring of the accessible
      name — WCAG 2.5.3 Label in Name).
  - **Expected:** all hold for EVERY `credits-link-<id>` (loop the six ids and report each).
  - **Expected:** the link button is NOT disabled and shows no spinner in any state (success has
    no in-app feedback; the button stays enabled so a legitimate retry works).
  - **Fails on the pre-change tree:** the element does not exist. Fails on an `<a href>`
    implementation — which is the mechanism the AC forbids, because a same-tab `href` would
    replace the Settings document (`default-src 'self'` does not restrict top-level navigation).
- [ ] **F-11c (activation: OS handoff, no navigation, no new window).** Record `location.href`,
      `document.title` and `tauri_manage_window action="list"`; record the wall-clock t0;
      click `credits-link-llama-cpp`; wait ~2 s; re-read all three plus
      `tauri_webview_dom_snapshot(type="structure")`.
  - **Expected:** `credits-settings` is still present; `location.href`, `document.title` and the
    window list are **identical** to the pre-click readings; `credits-link-error` is absent (the
    invoke resolved); the console shows no navigation/CSP entry.
  - **Expected (the OS handoff has a real target):** read
    `HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice` →
    `ProgId` is non-empty (a default `https` handler is registered), and the invoke resolved Ok.
  - **Corroboration (never a FAIL gate, G-470):** a browser process whose `StartTime` is after t0
    may appear. **Zero new processes is NOT a failure** — the default browser commonly reuses a
    running instance and opens a tab. Record which of the two happened; the gate is
    (handler registered + invoke Ok + Credits still shown), and the visible browser window is an
    operator-review-window observation.
  - **Edge:** activating a SECOND entry (`credits-link-neurodoom`) leaves the window on Credits
    too, and the two links pass distinct URLs (F-14 covers the exact payload).

## F-12 (AC-5 · R-5.2) — a bad URL is refused with a pinned code and ZERO process launches

> The product path can never produce a bad URL (the generator refuses one at build time), so
> this row binds to the **injected-recorder unit seam** — the only place a refusal can be
> observed end-to-end (G-275/G-300). ST-4 owns these tests; the receipt required here is the
> run's OWN printed line per input, so the matrix is visible in the log instead of inferred
> from a green summary.

- [ ] **F-12a (run the seam's unit matrix — MODULE filter, with a pinned test count).**
      `run-exitcode.ps1 -Command "cargo test --manifest-path apps/tauri/src-tauri/Cargo.toml --locked --lib applications::settings::credits::tests -- --nocapture"`.
  - **Why the module path and not the command name — a 0-test filter is a FAILED DRIVE, never a
    PASS:** the tests are module-qualified
    (`applications::settings::credits::tests::<fn>`, `credits.rs:364-631`), so the old filter
    `open_external_link` matches no test NAME and prints `running 0 tests` /
    `test result: ok. 0 passed` — a green-looking run that proves nothing. `--lib` keeps the
    integration targets (`apps/tauri/src-tauri/tests/*.rs`) out of the run so their own
    `running 0 tests` blocks cannot be mistaken for this one.
  - **Expected — the run provably SELECTED the tests:** the `Running unittests src/lib.rs` block
    reports **7** tests (`running 7 tests`, `test result: ok. 7 passed; 0 failed`) and lists these
    seven module-qualified names, each `... ok`:
    `refusal_codes_are_the_closed_five`,
    `wire_messages_are_pinned`,
    `refusal_matrix_prints_every_input_and_launches_nothing`,
    `accepted_urls_launch_exactly_once_with_the_exact_string`,
    `the_length_bound_is_inclusive_at_the_maximum`,
    `an_opener_failure_is_the_failed_family_after_one_attempt`,
    `the_module_spawns_no_process_of_its_own`.
    `running 0 tests`, a count below 7, or ANY of the seven names missing is a **FAILED DRIVE**
    (wrong filter / wrong manifest) — record it as such, never as a PASS and never as a product
    FAIL. The matrix test closes with `refusal matrix: 34 inputs, every launch count 0`; the
    shipped matrix is LARGER than the sample table below, so a 34-vs-15 counts mismatch is
    expected — do not hunt for `REFUSED` lines the shipped matrix never prints, and do not treat
    the sample table as the complete matrix.
  - **Precondition (from the plan's own dependency step):** promoting `open` from a transitive
    crate to a direct dependency ALSO edits the `fredo` package's `dependencies` list in
    `Cargo.lock:1905-…` even though no new crate is resolved — so `--locked` fails until that
    lockfile update is committed. If `--locked` fails with "the lock file needs to be updated",
    that is a developer defect whose fix is committing the lock update, **never** dropping
    `--locked` from the row.
  - **Expected:** `EXITCODE=0`; the output contains, for every input in the table below, one line
    of the form `REFUSED <input> code=<code> launches=0` (the printed input is Rust-`{:?}`-quoted,
    so it reads e.g. `REFUSED "http://example.com/x" code=not-https launches=0` — the quotes are
    the shipped form, not a defect), and for every accepted input `ACCEPTED <url> launches=1`.
    A table row whose printed line is MISSING, or whose printed code differs from the cell, is a
    product FAIL (the validator changed its decision). The log's closing
    `refusal matrix: 34 inputs, every launch count 0` line is the guard against a table that
    silently under-checks the matrix.
  - **Matrix — every row is a LITERAL cell of the shipped matrix with the code that matrix pins**
    (`credits.rs:426-468`; the shipped matrix prints 34 inputs in total and closes with
    `refusal matrix: 34 inputs, every launch count 0`, so the `REFUSED` lines outnumber this
    table — do not hunt for lines for inputs that are not written here, and do not treat this
    table as the complete matrix):

    | input | expected |
    |---|---|
    | `http://example.com/x` | `not-https` |
    | `HTTP://example.com/x` | `not-https` |
    | `ftp://example.com/x` | `not-https` |
    | `file:///C:/Windows/System32/calc.exe` | `not-https` |
    | `javascript:alert(1)` | `not-https` |
    | `data:text/html,<script>alert(1)</script>` | `not-https` |
    | `//evil.example/x` | `not-https` |
    | `fredo-credits://open?url=x` | `not-https` |
    | `https://` | `no-host` |
    | `https:///x` | `no-host` |
    | `https://user:pw@example.com/x` | `userinfo` |
    | `https://@example.com/x` | `userinfo` |
    | `https://localhost/x` | `loopback-host` |
    | `https://localhost:8443/x` | `loopback-host` |
    | `https://127.0.0.1/x` | `loopback-host` |
    | `https://[::1]/x` | `loopback-host` |
    | `https://0.0.0.0/x` | `loopback-host` |
    | `https://example.com./x` | `loopback-host` |
    | `https://exa mple.com/x` (a space) | `malformed` |
    | `https://example.com/?a=1&b=2` (an `&`) | `malformed` |
    | `https://example.com/%PATH%` (a `%`) | `malformed` |
    | `` https://example.com/`calc` `` (a backtick) | `malformed` |
    | `https://example.com/"calc"` (quotes) | `malformed` |
    | `https://example.com/x\..\y` (a backslash) | `malformed` |
    | `https://example.com:99999/x` (port out of range) | `malformed` |
    | the over-bound cell: `https://example.com/` followed by `MAX_EXTERNAL_URL_LEN` (2048) `a`s — total length is over the 2048 bound | `malformed` |
    | the empty input `""` | `malformed` |

    The two cells that are NOT simple strings to retype (the over-bound URL and the empty input)
    are still printable lines in the log — read them from the run, never reconstruct them. The
    bound's ACCEPTING side is a different test and prints NO line at all
    (`the_length_bound_is_inclusive_at_the_maximum` asserts silently: a URL at exactly
    `MAX_EXTERNAL_URL_LEN` is accepted, `+1` is `malformed`), so do not look for either a
    `REFUSED … launches=0` or an `ACCEPTED …` line for a URL of exactly 2048 bytes.

  - **Control (G-469 — without this the matrix is vacuous):** the `ACCEPTED … launches=1` lines
    must be present. The shipped accept test prints **four** (llama.cpp, doomworld, an upper-case
    `HTTPS://…` spelling, and a non-ASCII path), so ZERO `ACCEPTED` lines is a FAILED DRIVE (the
    matrix ran without its control) and any `launches` other than 1 on an accepted URL is a
    product FAIL. `launches=0` for every refused input is only meaningful because the same
    recorder was proven to fire on accept.
- [ ] **F-12b (no shell, one call site).** Count the product-source `open::that*` call sites:
      `powershell -NoProfile -Command "Get-ChildItem -Path apps/tauri/src-tauri/src -Recurse -File -Include *.rs | Select-String -Pattern 'open::that' -SimpleMatch | ForEach-Object { $_.Path + ':' + $_.LineNumber }"`
      → exactly ONE line, inside `applications/settings/credits.rs`'s `default_opener`; and the
      same walk for `std::process::Command` / `cmd /c` / `powershell` string construction scoped
      to that module → ZERO lines.
  - **Expected:** 1 hit, 0 command-spawning hits. The OS handoff therefore has exactly one
    mechanism and "refused ⇒ nothing launched" is structural (the refusal returns before
    `default_opener` is reachable).
  - **Edge (disclose):** if the pinned `open` 5.3.4 implementation itself shells out
    (`cmd /c start`), record it here — the refusal path is still I/O-free, and the exploratory
    accept-path leg (**E-1b**, the permitted-delimiter URL) is the only look at the accepted
    path's framing. **E-1a is the refusal half** (shell-metacharacter payloads → `malformed`,
    zero launches); it does NOT cover the accepted path — the earlier "E-1 covers the accepted
    path" note was wrong because the URL it used is refused by the shipped validator.
- [ ] **F-12c (fallback if the tester sandbox has no `cargo`).** Quote the `rust-validate` job's
      green run on the **tested commit** (the CI run of `.github/workflows/validate.yml`), plus
      its log lines for the matrix **and the same unittests block** — the CI log must also show
      `running 7 tests` for `applications::settings::credits::tests`; a CI log showing
      `running 0 tests` for that filter is a FAILED DRIVE, never a PASS. Record the substitution
      explicitly (precedent: `.opencode/tests/llama-setup/functional.md` cargo rows). A code-less
      "refused" claim for an unpinned input is acceptable; `launches=1` on ANY refused input is a
      FAIL; no run at all (local or CI) is `UNVERIFIED`, never PASS.

## F-13 (AC-5) — the live refusal seam through the dev debug bridge (`https` accepted, bad URL refused, nothing launched, no window change)

> Dev-only, inert in a release binary (`capabilities/mcp-bridge-dev.json` +
> `#[cfg(debug_assertions)]`). This is the round's own live receipt for the refusal half; F-12
> is the unit half.

- [ ] **F-13.** On the DEV instance, on the Credits section, run three `execute_js` invocations of
      the command (catch the rejection so the value comes back as a string):
      `window.__TAURI__.core.invoke('open_external_link', {url: '<u>'}).then(r=>'ACCEPTED', e=>String(e))`
      for `<u>` = `https://localhost/x`, `http://example.com/x`, and
      `https://github.com/ggml-org/llama.cpp`.
  - **Expected:** `https://localhost/x` → the string `external link refused: loopback-host`;
    `http://example.com/x` → `external link refused: not-https`; the github URL → `ACCEPTED`
    (control: the same seam accepts a well-formed https URL, so the refusals are the validator's
    decisions, not a broken bridge).
  - **Expected:** after each call, `tauri_manage_window action="list"` is unchanged,
    `credits-settings` is still present, and no `credits-link-error` appears (the pane was not
    driving).
  - **Precondition:** the instance must be the DEV build (`withGlobalTauri` is true only under
    `tauri.dev.conf.json`). If `window.__TAURI__` is undefined, use
    `window.__TAURI_INTERNALS__.invoke` and record which seam was used.
  - **Blocker discipline:** if neither handle exists (e.g. the round booted `dev:release`), the
    row is `UNVERIFIED` with that named blocker — never a PASS, and never a product FAIL.

## F-14 (AC-5 + AC-2/AC-3) — unit: button-not-anchor, one invoke with the entry's URL, refusal rendered, bodies never linkified

- [ ] **F-14.** In `CreditsSettings.test.tsx` (ST-3 authors it; mock
      `@/shared/utils/adapterBridge` with a recorder), assert:
  - **Expected:** every `credits-link-<id>` is a `BUTTON` whose `aria-label` is
    `Open <name> upstream page in your browser`; the rendered credits root contains ZERO
    `[href]` and ZERO `[target]` nodes.
  - **Expected (control):** the same query, run against a fixture `<a href="https://x/y">`
    rendered beside the component, finds exactly 1 — the selector is proven able to see a
    `href`, so the zero above is a reading and not a blind spot.
  - **Expected:** clicking `credits-link-llama-cpp` calls the bridge exactly once with
    `('open_external_link', { url: 'https://github.com/ggml-org/llama.cpp' })`; clicking
    `credits-link-vulkan` calls it with `https://www.vulkan.org/` (distinct payloads).
  - **Expected (re-entrancy, UI/UX U-4):** a SECOND click while the first invoke is still
    pending does NOT invoke again (the per-entry in-flight guard drops it) — and the button is
    never `disabled` (a disabled button loses focus).
  - **Expected (refusal render, R-5.2 + copy C-11):** when the mocked invoke rejects with
    `external link refused: loopback-host`,
    `[data-testid="credits-link-error"]` appears with `role="alert"`,
    `data-refusal-code="loopback-host"`, the sentence
    `Fredo couldn't open the llama.cpp upstream page in your browser. The address is listed
    above, if you want to open it yourself.`, and the raw refusal string
    `external link refused: loopback-host` in the specifics line; when it rejects with
    `external link refused: not-https`, the code attribute is `not-https`.
  - **Expected:** exactly ONE `credits-link-error` exists in the DOM at a time (the state is
    `{entryId, raw}`); triggering a failure on a different entry moves the block there and
    leaves none behind.
  - **Expected (bodies):** each licence body element contains ZERO `<a>`; the Apache body's
    text contains `http://www.apache.org/licenses/` as TEXT.
  - **Fails on the pre-change tree:** the component does not exist (RED).

## F-15 (AC-1 · R-1.3) — no truncation of long values and exactly one scroll container

- [ ] **F-15.** On the live Credits section, `execute_js` returning, for the §1 `Distribution
      form` VALUE element — `document.querySelector('[data-testid="credits-field-llama-cpp-distribution-form"]').nextElementSibling`
      (the `dt` carries the testid, the `dd` carries the value) — and for the Credits root:
      `{ text, textLen, expectedLen (from the artifact value), scrollWidth, clientWidth,
      scrollHeight, clientHeight, computedOverflowWrap, scrollers: [ancestors with computed
      overflow-y auto|scroll] }`.
  - **Expected:** `textLen === expectedLen` and the text's LAST 20 characters equal the
    artifact value's last 20 (no ellipsis, no clamp in the text); `scrollWidth <= clientWidth + 1`
    and `scrollHeight <= clientHeight + 1` for the value element (a `lineClamp`/fixed-height
    `overflow: hidden` reports `scrollHeight > clientHeight` even though the text is "in the
    DOM"); `computedOverflowWrap === 'anywhere'` (the documented mechanism by which a long URL
    or an unbreakable token breaks instead of overflowing); `scrollers` contains exactly ONE
    element between the Credits root and the viewport (the Settings content scroller).
  - **Fails on the pre-change tree:** the element does not exist.
  - **Edge:** repeat at the window minimum (900×600) — a value that clips only when narrow is a
    FAIL; the requirements say no truncation of an entry name, licence identifier or
    distribution-form value at any supported size.

## F-16 (non-functional · theming gate, G-403) — the new component joins the literal-colour audit

- [ ] **F-16.** List `apps/ui/src/applications/settings-app/credits/*.tsx` (directory listing,
      excluding `__tests__/`), then read `AUDITED_FILES` in
      `apps/ui/src/applications/settings-app/components/__tests__/SettingsSurface.theming.test.tsx`,
      then run `pnpm --filter @fredo/ui test:run src/applications/settings-app/components/__tests__/SettingsSurface.theming.test.tsx`.
  - **Expected:** EVERY listed `.tsx` file in the credits folder appears in `AUDITED_FILES`
    (a second component file that is not added is a FAIL — the Architect's G-403 note);
    `EXITCODE=0`.
  - **Fails on the pre-change tree:** the list has no credits entry (and the audit's
    `AUDITED_FILES` is a fixed list, so the new file is unaudited by construction).
  - **Edge:** a paint expressed as `var(--accent-primary)22` (alpha-append on a `var()`) is a
    literal-shape offender the audit already scans for — if the suite is green and that string
    is present in the component, the audit's file list or pattern is wrong: report it.

## F-17 (non-functional · accessibility) — expandable bodies and links are real, focusable controls

- [ ] **F-17a (unit, real activation semantics).** With `@testing-library/user-event`:
      initially every one of the NINE licence triggers has `aria-expanded="false"` and its panel
      is `hidden` (`defaultValue={[]}` — Credits opens fully collapsed on every mount);
      focus `credits-body-fredo-mit`, press `Enter` → `aria-expanded="true"`, panel not
      `hidden`, `credits-text-fredo-mit` non-empty; press `Space` on
      `credits-body-fredo-apache-2-0` → same for Apache AND the MIT panel is STILL open
      (`multiple`); each `credits-link-<id>` is focusable and `Enter` triggers the bridge call.
  - **Expected (UI/UX §5.2):** every trigger is a real `<button>` with NO `aria-label` (its
    accessible name is the visible `<identifier> licence text`; an `aria-label` would mask
    `aria-expanded`'s subject); NO `tabIndex` override anywhere in the pane.
  - **Expected (UI/UX §5.2, G-409 — ST-3 owns it):** if the shipped Zag version emits
    `aria-controls`, it resolves to an existing element (`document.getElementById(trigger.getAttribute('aria-controls'))`
    is non-null); if it does not, ST-3 must add an explicit `id` + `aria-controls` pair and
    assert it here. The UI/UX section records that no shipped test asserts `aria-controls`, so
    this row is where it becomes true.
- [ ] **F-17b (live spot-check).** `execute_js` returning, for each trigger and link,
      `{ tag, tabIndex, ariaExpanded, ariaLabel, ariaControlsResolves }`.
  - **Expected:** `tag === 'BUTTON'`, `tabIndex === 0`, `ariaLabel` EMPTY on the triggers and
    equal to `Open <name> upstream page in your browser` on the links; `aria-expanded` toggles
    `false` → `true` on activation; `ariaControlsResolves` is `true` wherever `aria-controls`
    is present.
  - **Expected (focus order, report the count):** tabbing from the pane's first control visits
    every link button followed by that entry's own triggers, each reachable exactly once, in DOM
    order. The design states **15 stops** (6 link buttons + 9 triggers) — record the observed
    count; a different count is a disclosure against the UI/UX contract, and a control reachable
    zero times or twice is a FAIL of this row.
  - A live keyboard drive is **not** required (the accordion is a native button; the unit row
    owns activation semantics) — do not improvise a `KeyboardEvent` dispatch, which does not
    activate buttons reliably.

---

## Required test data (all rows)

- **Isolated env:** `powershell -NoProfile -File .opencode/scripts/dev-env.ps1 -Action Up -Spec 3206 -EnvId <id> -EnvSlot <n> -RequireIsolation`, env id from
  `.opencode/state/env-leases/3206.json`, ports from `.opencode/tmp/envs/<id>/manifest.json`.
  Teardown on run-complete only: `-Action Down -EnvId <id>`.
- **Files read, never retyped:** `apps/ui/src/applications/settings-app/credits/credits.generated.ts`
  (the artifact), `docs/THIRD_PARTY_NOTICES.md`, `LICENSE-MIT`, `LICENSE-APACHE-2.0`,
  `apps/tauri/dist/assets/*.js` (the built served bundle).
- **Scratch (backs up only):** `.opencode/tmp/3206/drift/` for the artifact and doc backups.
- **Screenshots:** `.opencode/tmp/3206/e2e/`, uploaded with
  `rust-script .opencode/scripts/pipeline-state.rs --issue 3206 --agent tester --action upload-evidence --image <path>`;
  embed the returned `user-attachments` URL in the `## Tests Runs` comment (a non-draft record, G-415).
- **No fixture may be invented:** every expected string comes from the artifact or the doc at
  test time.

_Evidence convention: pass keeps `- [x]` + the observed value / file:line / exit code; fail
leaves `- [ ]` and marks `FAIL` with expected-vs-actual + repro; a row that cannot run is
`UNVERIFIED` with a named blocker — never a PASS._

---

### #3471 — About › Credits redesigned onto the shared section foundation

> Rows F-18 .. F-29. **Row ids PROVISIONAL (G-549):** reserved from the tail read at the spec tip
> `482422fcf` (F-17 was the last row read then; re-read before promoting). The foundation rows
> live in `.opencode/tests/settings/functional.md` (F-90 .. F-104). Each row states its evidence
> class: `live` = rendered built served tree at the spec tip after `align-root`; `seam` = the
> product's own unit seam (`adapterBridge.setInvoke` recorder / jsdom render); `structural` =
> committed source/test at the spec tip.

- [x] **F-18 (REQ-1.1 / ST-4, structural):** Read `CreditsSettings.tsx` and run
      `pnpm --filter @fredo/ui test:run src/applications/settings-app/credits/__tests__/CreditsSettings.test.tsx`
      via `run-exitcode.ps1`.
  - **Expected:** the pane's first heading is an `h2` with `data-testid="settings-section-title"`
    and text `Credits`; a description node `data-testid="settings-section-description"` follows;
    exactly four `h3` group headings render in order `Third-party components`, `Fredo's own
    licence`, `Design references`, `Trademarks`; the source imports `SettingsSectionHeader` and
    `SettingsSectionGroup` from `../components/SettingsSectionPrimitives` and contains no bespoke
    h2/h3 header/group markup; `EXITCODE=0` with the suite's `Tests N passed` count quoted.
  - **Fails if:** the h2 or four h3 groups render without the shared primitives (no
    `settings-section-title` testid or fewer than four `SettingsSectionGroup` usages), bespoke
    Heading-based header/group markup remains, or the suite is red.
- [x] **F-19 (REQ-1.2 / ST-4, live + unit):** On the built served tree open Settings → About ›
      Credits (click `settings-nav-credits`); read the DOM snapshot + screenshot; run
      `SettingsSurface.credits.test.tsx`.
  - **Expected:** `[data-testid="credits-settings"]` renders synchronously with all six
    `credits-entry-<id>` roots (`llama-cpp`, `vulkan`, `ggml`, `neurodoom`, `doom1-wad`,
    `posable-doomguy`), `credits-fredo-licence`, `credits-doom-trademark` and the canonical-source
    footer present in the same snapshot; ZERO `settings-loading-skeleton` and ZERO
    `settings-empty-state` nodes inside the pane; the unit test renders the pane on click without
    `await`/`findBy` and exits 0.
  - **Fails if:** any entry/footer node needs an async tick to appear, a loading skeleton or empty
    state renders in Credits, or the pane is blank between click and content.
- [x] **F-20 (REQ-1.3 / ST-4, seam):** In `CreditsSettings.test.tsx`, register an
      `adapterBridge.setInvoke` recorder that rejects `open_external_link` with `external link
      refused: loopback-host`; click `credits-link-llama-cpp`.
  - **Expected:** ONE `[data-testid="credits-link-error"]` renders inside the clicked
    `credits-entry-llama-cpp` card, with `role="alert"`, `data-refusal-code="loopback-host"`,
    the preserved `linkRefusalSentence('llama.cpp')` sentence and the verbatim wire string; the
    source renders `SettingsErrorState` with `testId="credits-link-error"` and a `dataAttributes`
    entry carrying `data-refusal-code`; no `LinkRefusalBlock` definition or import remains.
  - **Fails if:** the node lacks the testid / `role="alert"` / `data-refusal-code`, renders
    outside the activated entry card, or `LinkRefusalBlock` still exists. (The refusal can only be
    produced by this seam in this slice — the live webview cannot reject a generator-validated
    URL; see the plan's Required test data.)
- [x] **F-21 (REQ-1.4 / ST-2 + ST-4, structural):** Source-read `CreditsSettings.tsx` and the two
      shared modules.
  - **Expected:** both modules exist at their Names Block paths and export every Names Block
    symbol; `CreditsSettings.tsx` uses at least one `SettingsSectionHeader`, exactly four
    `SettingsSectionGroup` usages and `SettingsErrorState` on refusal; no bespoke header/group/
    refusal equivalent remains.
  - **Fails if:** a shared module is absent/missing an export, Credits has fewer than four
    `SettingsSectionGroup` usages or no `SettingsSectionHeader`, or a bespoke equivalent remains.
- [x] **F-22 (REQ-3.1 / ST-4, live):** On About › Credits in the built served tree read every
      heading inside `[data-testid="credits-settings"]`.
  - **Expected:** exactly one `h2` with text `Credits`; four `h3` in doc order `Third-party
    components`, `Fredo's own licence`, `Design references`, `Trademarks`; six `h4` entry names in
    doc order `llama.cpp`, `Vulkan`, `ggml`, `neurodoom`, `DOOM1.WAD`, `Posable Doomguy`; zero
    `h1`; no skipped level; the retained heading unit in `CreditsSettings.test.tsx` still green.
  - **Fails if:** a heading level is missing/added/skipped, the order differs, an `h1` renders, or
    the retained heading unit is deleted or weakened.
- [x] **F-23 (REQ-3.2 / ST-4, seam):** In `CreditsSettings.test.tsx` with the recorder, activate
      `credits-link-llama-cpp` and `credits-link-vulkan`; also drive a rejection and a success.
  - **Expected:** the invoke is called exactly once with `('open_external_link', { url:
    'https://github.com/ggml-org/llama.cpp' })` (and `https://www.vulkan.org/` for vulkan, read
    from the artifact, do not retype); on rejection exactly one `role="alert"`
    `credits-link-error` renders with `data-refusal-code` equal to `refusalCodeFrom(raw)` plus the
    sentence and verbatim wire string; on resolve no in-app feedback renders and
    `queryByRole('status')` is null.
  - **Fails if:** the payload is not the artifact `upstreamUrl`, a refusal renders zero or two
    error blocks or lacks `role="alert"` / the code, or success renders any status/feedback node.
- [x] **F-24 (REQ-3.2 / ST-4, live):** On About › Credits in the running built app click
      `credits-link-llama-cpp`; read DOM + `location.href` + `document.title` +
      `tauri_manage_window action="list"` before and after.
  - **Expected:** `credits-settings` stays present; zero `credits-link-error` nodes; zero
    `role="status"` nodes inside the pane; `location.href` and `document.title` unchanged; window
    list unchanged. A browser process appearing is corroboration only, never a gate (G-470).
  - **Fails if:** an error block or `role="status"` appears on success, the pane blanks/unmounts,
    the webview navigates, or a new Fredo window is created.
- [x] **F-25 (REQ-3.3 / ST-4, seam):** In `CreditsSettings.test.tsx` with a rejecting recorder,
      fail on `llama-cpp` then `vulkan`, then fail again on `vulkan`.
  - **Expected:** exactly ONE `credits-link-error` exists at a time, inside `credits-entry-vulkan`
    with none left in `credits-entry-llama-cpp`; the second failure on the same entry yields a
    newly mounted alert node (the `attempt`-keyed remount) so the alert re-announces; the pane
    never blanks and no unhandled rejection is logged.
  - **Fails if:** two error nodes coexist, the block stays in the previous entry, the repeat
    failure keeps the same mounted node with no remount, or an unhandled rejection appears.
- [x] **F-26 (REQ-3.4 / ST-4, seam):** In `CreditsSettings.test.tsx` with a pending invoke
      promise, click `credits-link-llama-cpp` twice; then settle and click again.
  - **Expected:** exactly ONE invoke for the double click; during pending the badge stays a
    `BUTTON`, not `disabled`, with its frozen visible label and `aria-label`, no spinner and no
    `aria-busy`; the click after settle invokes again.
  - **Fails if:** two invokes fire, the button becomes disabled or changes label while pending, or
    a spinner / `aria-busy` appears.
- [x] **F-27 (REQ-4.1 / ST-4, live):** On About › Credits read the DOM for every field, entry,
      trigger and panel; compare against the committed `credits.generated.ts` at the spec tip.
  - **Expected:** six `credits-entry-<id>` roots and `credits-entry-name-<id>` texts equal the
    artifact `name` values; every `credits-field-<id>-<fieldSlug>` `dt`'s `nextElementSibling`
    `dd` equals the artifact value character for character; nine licence triggers (7 entry bodies
    + 2 Fredo bodies) each have a `credits-body-<idPrefix>-<bodyId>` trigger and
    `credits-text-<idPrefix>-<bodyId>` `pre` body, expandable independently (`multiple`);
    `credits-fredo-licence` and `credits-doom-trademark` always visible; `canonicalSourceLine`
    footer present; zero mismatches.
  - **Fails if:** any datum differs from the artifact, a named testid/entry/trigger is missing, a
    body is missing/truncated, or a second source of notice literals exists.
- [x] **F-28 (REQ-4.3 / ST-4, structural):** Grep `apps/ui/src` for `LinkRefusalBlock`; read
      `CreditsSettings.tsx` exports and rendered testid patterns.
  - **Expected:** `LinkRefusalBlock` → 0 matches; all fifteen preserved exports are exported
    verbatim (`CREDITS_TITLE`, `CREDITS_SUBTITLE`, `GROUP_THIRD_PARTY`,
    `GROUP_THIRD_PARTY_INTRO`, `GROUP_FREDO_LICENCE`, `GROUP_DESIGN_REFERENCES`,
    `GROUP_DESIGN_REFERENCES_INTRO`, `GROUP_TRADEMARKS`, `LICENCE_TRIGGER_SUFFIX`,
    `linkVisibleLabel`, `linkAccessibleName`, `linkRefusalSentence`, `canonicalSourceLine`,
    `fieldSlug`, `refusalCodeFrom`); every preserved testid pattern still renders
    (`credits-settings`, six `credits-entry-<id>`, six `credits-entry-name-<id>`,
    `credits-field-<id>-<fieldSlug>`, six `credits-link-<id>`, nine `credits-body-*`, nine
    `credits-text-*`, `credits-fredo-licence`, `credits-doom-trademark`, `credits-link-error`);
    no dead duplicate header/group/refusal component or dead export remains.
  - **Fails if:** `LinkRefusalBlock` appears anywhere under `apps/ui/src`, a preserved export or
    testid pattern is dropped/renamed, or an unused duplicate remains.
- [x] **F-29 (REQ-5.2 + A11Y-FOCUS / A11Y-REDUCED-MOTION / A11Y-TARGET-SIZE + pin, live):**
      On About › Credits drive the preset select `select[aria-label="Theme presets"]` to classic
      (dark), `light-default` (light) and `cyberpunk` (distinct accent), restoring the original
      preset at the end; capture a screenshot per preset (attach to the posted `## Tests Runs`
      comment as `user-attachments` URLs) and read computed styles; then judge the three
      single-sourced a11y rows and the `settings-section-design-language` `[pin]` row of the plan.
  - **Expected:** surfaces resolve through `var(--card-bg)`, `var(--text-primary)`,
    `var(--border-color)` and `var(--accent-strong)`; link and focus-ring colours move with the
    preset and no surface keeps a previous preset's colour; the rendered About › Credits shows
    the direction traits (heading scale h2 `size="md"` / h3 `size="sm"` / h4 heading font, the
    24/16/12/8/4 spacing rhythm, `md`/`lg` radii with 1 px `border.subtle`, zero shadows and zero
    gradients, an inline `settings-error-state` refusal treatment with
    `tint('var(--status-error)', 10)` + `status.errorStrong` border/icon); every interactive
    control measures ≥24×24 CSS px (`getBoundingClientRect`); the loaded CSSOM carries the
    `prefers-reduced-motion: reduce` suppression and the ST-2 unit pin is green; `contrast:gate`
    and `composition:gate` exit 0.
  - **Fails if:** a preset has no screenshot, a computed colour is a literal or stale, a
    Chakra-default tell is rendered (default heading sizes, arbitrary spacing, default radius/
    shadow, untinted or colour-only error), an interactive control measures <24×24 CSS px, the
    reduce suppression is absent with no unit pin, or a gate is red.

### #3471 testing round 1 — result

> Env `spec3471` (slot 33, served commit `0efb2de96`); spec PR #3500. F-18..F-28 PASS; **F-29 FAIL** (focus-ring colour — see `.opencode/tmp/3471/tests-runs.md`).

- **F-18 PASS (structural).** `CreditsSettings.test.tsx` 34 tests passed `EXITCODE=0`; first heading `h2[data-testid="settings-section-title"]` `Credits` + `settings-section-description`; four ordered `h3`; source imports at `CreditsSettings.tsx:70-71` and zero `Heading`/`as="h2"`/`as="h3"`.
- **F-19 PASS (live + unit).** Live DOM snapshot (classic dark): `credits-settings` holds all six `credits-entry-<id>` roots, `credits-fredo-licence`, `credits-doom-trademark`, footer `Canonical source: docs/THIRD_PARTY_NOTICES.md — this list is generated from that file.`; 0 `settings-loading-skeleton`, 0 `settings-empty-state`. `SettingsSurface.credits.test.tsx` 6 tests passed `EXITCODE=0` (synchronous click + immediate `getByTestId`). Note: a same-task `evaluate_js` programmatic `.click()` read the new pane only after the event tick (previous pane swapped directly, never blank, no skeleton); the synchronous contract is pinned by the unit.
- **F-20 PASS (seam).** `CreditsSettings.test.tsx` with the `adapterBridge.setInvoke` rejecting recorder: one `credits-link-error` inside `credits-entry-llama-cpp`, `role="alert"`, `aria-live="assertive"`, `data-refusal-code="loopback-host"`, sentence + raw wire string; source renders `SettingsErrorState` (`testId="credits-link-error"`, `tone="inline"`, `dataAttributes` `data-refusal-code`); `LinkRefusalBlock` 0 matches under `apps/ui/src`.
- **F-21 PASS (structural).** Both shared modules exist with every Names Block export; `CreditsSettings.tsx` uses 1 `SettingsSectionHeader`, 4 `SettingsSectionGroup`, 1 `SettingsErrorState` (unit source counts); no bespoke equivalent.
- **F-22 PASS (live).** Headings inside `credits-settings`: one `h2` `Credits`, four `h3` in doc order (`Third-party components`, `Fredo's own licence`, `Design references`, `Trademarks`), six `h4` in doc order (`llama.cpp`, `Vulkan`, `ggml`, `neurodoom`, `DOOM1.WAD`, `Posable Doomguy`), zero `h1`, no skipped level; retained heading unit green.
- **F-23 PASS (seam).** `CreditsSettings.test.tsx` 34 tests: exact `open_external_link` `{ url }` payloads; rejection → one alert with code; success → no feedback/`role="status"`.
- **F-24 PASS (live).** Clicked `credits-link-llama-cpp` on the served tree: `credits-settings` present, 0 `credits-link-error`, 0 `role="status"`, 0 `role="alert"`, `location.href` `http://localhost:16320/` and `document.title` `Fredo` unchanged, `tauri_manage_window list` = 1 window (`main`) unchanged (its `focused` flag flipped true→false as the OS browser took foreground — corroboration of the handoff, not a gate).
- **F-25 PASS (seam).** `CreditsSettings.test.tsx`: one alert at a time, moves to the newly tried entry, repeat failure remounts (attempt key); pane never blanks; no unhandled rejection.
- **F-26 PASS (seam).** `CreditsSettings.test.tsx`: double click while pending → one invoke; button stays `BUTTON`, enabled, aria-label/text frozen, no `aria-busy`/spinner (one `svg`), click after settle invokes again.
- **F-27 PASS (live).** DOM read vs committed `credits.generated.ts`: six `credits-entry-<id>`/`credits-entry-name-<id>` texts equal artifact `name`; all 37 `credits-field-<id>-<fieldSlug>` `dt` → next-sibling `dd` values equal the artifact character for character; nine `credits-body-*` triggers + nine `credits-text-*` `<pre>` bodies; `credits-body-llama-cpp-mit` and `credits-body-llama-cpp-apache-2-0` expanded independently (both `aria-expanded="true"`, pre lengths 1063 / 11357 chars, both visible); `credits-fredo-licence`, `credits-doom-trademark` and the footer present; zero `[href]`/`[target]`; zero mismatches.
- **F-28 PASS (structural).** `LinkRefusalBlock` → 0 matches in `apps/ui/src/**/*.{ts,tsx}`; exact-set export test (15 preserved + `CreditsSettings`) green in `CreditsSettings.test.tsx`; every preserved testid rendered live (0 missing).
- **F-29 FAIL (live — focus ring colour).** Expected: About › Credits across classic (dark), `light-default` and `cyberpunk`; A11Y-FOCUS expected a visible `2px solid var(--accent-strong)` ring with 2 px offset on every link button and licence trigger; REQ-5.2 expected the focus-ring colour to move with the preset; `[pin]` fails if a Chakra-default outline/ring colour renders. **Actual:** focused `credits-link-llama-cpp` and `credits-body-llama-cpp-mit` compute `outline: 2px solid rgb(161, 161, 170)` (`#a1a1aa`) — `offset 2px`, `:focus-visible` true — in classic dark, `light-default` AND `cyberpunk`; `--chakra-colors-color-palette-focus-ring` resolves to `var(--chakra-colors-gray-focus-ring)` = `#a1a1aa` (Chakra default gray palette), while `--accent-strong` resolves to `color-mix(in srgb, rgb(147,51,234) 55%, #cccccc 45%)` (classic) / `color-mix(in srgb, #00d1d1 55%, #0c1117 45%)` (light-default) / `color-mix(in srgb, #ff2bc2 55%, #f5e6ff 45%)` (cyberpunk). The Chakra Button/Accordion recipe `:is(:focus-visible,[data-focus-visible])` rule sets `outline-color: var(--focus-ring-color)` and outranks the `@layer base` global `:focus-visible { outline: 2px solid var(--accent-strong) }`; the code adds no `_focusVisible` override. In `light-default` the `#a1a1aa` ring measures 2.41:1 against the card surface (`#f7f8fa`) — below the 3:1 UI floor (accent-strong on the same surface = 4.78:1). **Repro:** env `spec3471`, Settings → About › Credits, `document.querySelector('[data-testid="credits-link-llama-cpp"]').focus()`, read `getComputedStyle(el).outline`; repeat on `[data-testid="credits-body-llama-cpp-mit"]`, in presets `""` / `light-default` / `cyberpunk`. Screenshots: `e2e/a11y-focus-classic-dark-link.png`, `e2e/a11y-focus-light-default-link.png` (grey ring, not the preset accent).

### #3471 testing round 2 — result

> Env `spec3471` (slot 33, served commit `0fb80063`; spec PR #3500). Re-drive of the round-1 FAIL after fix `bf0a404` (`theme.recipes.button.base.focusRingColor: 'accent.focusRing'`, `theme.slotRecipes.accordion` itemTrigger focus colour; 4 new pins in `globalFocusVisible.test.ts`). **F-29 PASS**; F-18..F-28 re-confirmed green on the new tip.

- **F-29 PASS (live — focus ring colour).** Focused with `.focus()` + `:focus-visible` true, in **classic dark** (`--accent-strong` = `color-mix(in srgb, rgb(147,51,234) 55%, #cccccc 45%)`): all six `credits-link-<id>`, licence triggers `credits-body-llama-cpp-mit` / `credits-body-llama-cpp-apache-2-0`, and the shell-focused `settings-section-title` h2 compute `outline: 2px solid color(srgb 0.677059 0.47 0.864706)` (the resolved accent-strong mix), `outline-offset: 2px`, `outline-style: solid`, `outline-width: 2px`; Button `--focus-ring-color` = the accent-strong mix. In **`light-default`** (`--accent-strong` = `color-mix(in srgb, #00d1d1 55%, #0c1117 45%)`): the same controls compute `2px solid color(srgb 0.0211765 0.480784 0.491373)` — a distinct cyan mix, **4.80:1** against the card surface `rgb(247,248,250)` (≥3:1 UI floor). In **`cyberpunk`** (`--accent-strong` = `color-mix(in srgb, #ff2bc2 55%, #f5e6ff 45%)`): the same controls compute `2px solid color(srgb 0.982353 0.498627 0.868431)` — a distinct magenta mix. Never `rgb(161, 161, 170)` in any preset; focus-ring colour moves with the preset; token bridge present in CSSOM (`:where(html, .chakra-theme) { --chakra-colors-accent.focus-ring: var(--accent-strong) }`); global `:focus-visible { outline: 2px solid var(--accent-strong); outline-offset: 2px }` still in the loaded CSSOM. Presets driven via `select[aria-label="Theme presets"]` native `change` and restored to classic (`""`) at the end.
- **Button variant coverage (same Button recipe as the ST-2 primitives — live, all three presets).** The ST-2 `SettingsResetButton` trigger (`variant="ghost"`), dialog Cancel (`variant="outline"`) and Confirm (default) are not mounted by any shipped Settings section in this slice (their first production callers are sibling #3495–#3499), so the identical Button-recipe variants were measured on live shipped Settings controls in each preset: `settings-postgres-reset-cancel` (ghost, reset dialog opened then dismissed via Cancel — no mutation), `layout-new-button` / `installed-apps-install-development-button` (outline), `installed-apps-install-button` (default), `settings-postgres-reset` (solid) — every one computes `2px solid` + `outline-offset: 2px` + the preset's accent-strong mix in classic dark / `light-default` / `cyberpunk`, with `--focus-ring-color` = the preset's accent-strong mix. The `settings-advanced-trigger` `Collapsible.Trigger` is likewise not mounted in this slice; the non-recipe global rule it relies on is confirmed live each preset via the shell-focused `h2` (and the plain `desktop-background-option-aurora` button), and the collapsible recipe carries no outline rule. The merged-recipe unit pin (`globalFocusVisible.test.ts` 17 tests: 13 existing + 4 new) is green at the tip.
- **Observation (not a new row):** the theme-level fix changes focus rings app-wide on every Chakra Button — the Settings window-frame buttons (Minimize / Restore / Close) and other sections' Buttons now compute the accent-strong ring too; the sidebar nav rows keep their explicit `-2px` inset offset with the accent-strong colour. No regression measured.
- **Gates at the new tip:** `build`, `typecheck`, `test:run`, `contrast:gate` (4 files / 50 tests), `composition:gate` (4 files / 54 tests) all `EXITCODE=0`; scoped settings + globalFocusVisible run 24 files / 372 tests passed `EXITCODE=0`.
