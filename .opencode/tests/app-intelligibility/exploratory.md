# App Intelligibility — Exploratory

> Unscripted probes beyond the script — error/failure states and "what-if" sequences for the
> description contract and the per-turn injected pair (#3244). A confirmed finding **promotes** to
> `functional.md` as a new `F-` row (keep the origin note).

## Probes to attempt (invent beyond these)

- [ ] **E-1.** An app declares a description at the **280-char cap** (the installed-manifest
      `maxLength`) — does the pair-injection budget still hold, and does the description survive
      un-truncated into the turn?
- [ ] **E-2.** An app whose screen is **empty** / renders only the root element — what does the
      "simplified HTML" leg carry? Is the pair still actionable, or does the model receive an empty
      representation (a silent gap)?
- [ ] **E-3.** An untaught app **closes** mid-turn (window destroyed) — does the injection record
      reflect the absence rather than a stale capture?
- [ ] **E-4.** Two different untaught apps open in sequence — do their turn records carry the correct
      `appId` + description (no cross-bleed), with no per-app code added?
- [ ] **E-5.** A very **dense** screen (hundreds of DOM nodes) — where does the simplified-HTML leg
      hit the budget, and what is the observable degradation (refusal vs silent truncation)?
- [ ] **E-6.** A description that is declared but **whitespace-only** — does it take the AC-1b typed
      failure or leak as an empty string?
- [ ] **E-7.** A **rapid** sequence of turns with no screen change — does the capture time advance each
      turn (fresh) or is a cached snapshot reused (stale)?

> Prompt: probe the boundary between "the pair is fresh and bounded" and "the pair is silently stale,
> empty, or over-budget" — reported behaviour that looks fine but is a silent gap is the highest-value
> finding here.

## #3289 probes (the conformance check + the seam)

- [ ] **E-8.** A **duplicate-registered** app (the #2826 double-registration) — does the check's
      denominator dedupe to one, or count the duplicate (a silently inflated denominator)?
- [ ] **E-9.** An app whose snapshot is **obtained but empty** (registers a snapshot with zero named
      components) — does it read `snapshotObtained:false` (the R-5 path), or is an empty snapshot counted
      as coverage?
- [ ] **E-10.** The **installed tier** present at run time (a fixture installed app) — does `denominator`
      track the larger registry while `scopedAgainst` stays 8, or do the two figures collapse?
- [ ] **E-11.** A **second `@ui-sdk/*` import** added to an in-scope app via a **dynamic** `import(…)` or a
      **type-only** import — does the census red it, or only a static value import?
- [ ] **E-12.** The seam under a **bump** — change the pinned version and the interface's expected version
      independently: does the build guard fail on the mismatch (R-11), or silently accept the drift?
- [ ] **E-13.** A **per-app fallback** on the read path (an `if (appId === …)` branch) that still returns a
      snapshot — does R-14's sweep red it even though R-1 stays green (a second source that the happy path
      cannot see)?

> Prompt: probe the line between "the contract is universal" and "an in-scope app is silently covered by a
> second source" — a green conformance report over a per-app fallback is the highest-value finding.

## #3345 probes (live state + cross-webview reachability)

- [ ] **E-14.** The sampled app's own `app-wireframe` window is opened **before** the main-webview
      check runs — does the host gather still enumerate it (the expected hosting set is derived, not
      observed), or does a race drop it to a silent absence?
- [ ] **E-15.** The installed `qa3244-untaught` window **closes** between the gather's enumeration and
      its read — does its `(appId, hostingId)` row read not-obtained (a named gap), or does the gather
      stall/time out?
- [ ] **E-16.** Two windows report the SAME identity because a hosting-id cache is keyed on the wrong
      value — does the distinctness assertion redden (F-29), or does a stale cached identity mask it?
- [ ] **E-17.** An `app-<appId>` window for a **non-`showable`** id (e.g. `theming`) — is it rendered
      at all (the `app-window-unknown` fallback), and does the gather treat it as a non-hosting rather
      than a failed read?
- [ ] **E-18.** The sampled app is re-opened (store persists at module scope) — is the freshly opened
      window's first snapshot populated (R-1b) or does the RE-open path re-derive after a commit?
- [ ] **E-19.** An installed document whose projected DOM has **zero named nodes** — does its hosting
      row read `snapshotObtained:false` (a named failure), or is an empty snapshot counted as coverage?

> Prompt: probe the boundary between "every expected hosting is read" and "a missing webview reads as
> a present-but-empty one" — an absent hosting that presents as coverage is the highest-value finding.
