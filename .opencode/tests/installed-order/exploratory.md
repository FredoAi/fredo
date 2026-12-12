# installed-order — Exploratory

> **Spec #3291 (slice 1).** Unscripted probes beyond the script: shapes the declaration contract, the
> reply and the census do not spell out. A confirmed finding PROMOTES into `functional.md` as a new
> `F-` row (keeping the origin note); a probe that stays a judgement is recorded here with its reading.
>
> These probes are cheap: every one is a source/fixture reading, no launch is needed.
>
> **Value refresh (pre-testing, spec #3291):** the one pinned literal these probes quote (E-8's
> comparison count) was re-derived at `fac7cef523ce989fb37630468375675d52466280` — the built-in
> declared population is **6**, not 5 (#3421's `terminal.read_output` is in this branch's base). No
> probe's SUBJECT changed.

- [ ] **E-1 — `"orderActions": []` versus the key being ABSENT.**
  Probe: a package whose manifest carries an EMPTY array, and one whose manifest omits the key.
  Question: do both serialize a reply with NO `orders` key, and does either register a surface?
  A reading where the empty array produces `"orders": []` is a finding (the absent-key rule is about
  "nothing declared", and an empty array is nothing declared).

- [ ] **E-2 — two installed packages declaring the SAME action id.**
  Probe: app `a` and app `b` both declare `notes.create`. Ids are unique PER PACKAGE, so this is
  legal. Question: does the census key by `appId` + `actionId` (no cross-app orphan, no collision in
  the executor census)?
  A reading where one app's executor census shadows the other's is a finding.

- [ ] **E-3 — an installed package whose id collides with an exemption id.**
  Probe: install a package with `id: "doom"`. Question: is it refused by the reserved-id rule before
  it can ever be counted as an exempt surface (so the exemption cannot be reached by installing an
  app named like one)? A reading where an installed `doom` becomes a declared surface inside an exempt
  id is a finding — and a gate hole, not a nuance.

- [ ] **E-4 — a manifest that changes under a registered surface.**
  Probe: register declarations from a reply, then rewrite the on-disk manifest, then re-observe.
  Question: does the second observation read the new set (per-call, no cache) and does the FIRST
  surface stay registered until replaced? A reading where the stale set survives is a finding.

- [ ] **E-5 — a large declaration set (20 rows).**
  Probe: an installed package declaring 20 actions with mixed risk. Question: does the census report
  20 with `orphans === []` and no truncation, and does the reply stay under whatever bound the
  transport imposes? A truncation or a silent cap is a finding worth an `F-` row.

- [ ] **E-6 — a declaration row whose `args` carries a reserved-looking name.**
  Probe: an arg named `confirmed`, or `__proto__`. Question: is it accepted as an ordinary typed arg
  (no consent-shaped key is read anywhere, so it must be inert) and does it stay inert through
  registration? A reading where a key name changes a gate decision is a finding.

- [ ] **E-7 — the census when ONLY an installed app declares and no built-in is mounted.**
  Probe: reset the registries, observe one installed app, then assert. Question: does the report read
  `apps` = the installed id, `declared` = its count, `installedPopulation: 'observed'` — and does the
  shipped "zero population is a failed drive" rule fire only when the app list is genuinely empty?
  A reading where an installed-only registry is treated as empty is a finding.

- [ ] **E-8 — an app that declares an action and then goes away.**
  Probe: observe an app, then remove its package from the install root, then re-observe. Question:
  does the new observation report the app in `installedFailures` (a failed read is never a zero) or
  remove it from the population with the marker still `'observed'` — and is that distinction visible
  in the printed counts? A reading where the two are indistinguishable is a finding (it is the same
  trap as the unobserved/observed **6**: both print the same declared count, so only the
  `installedPopulation` marker separates them — `[re-derived]` at `fac7cef`, where the built-in
  population is 6).
