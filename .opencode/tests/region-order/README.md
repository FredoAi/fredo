# region-order — the AC2 measured equivalence record (C4)

> **Verification policy: `live`.** AC2 is a genuine runtime comparison: *"the same order given by typing the
> equivalent target reaches the same outcome"* — **measured**, not asserted. The record
> (`equivalence.json`) is filled by a LIVE run; it is **never** hand-authored (G-511).

## What is recorded

| Field | Meaning | Source |
|---|---|---|
| `schemaVersion` | the record shape (v1) | — |
| `ac` | always `"AC2"` | — |
| `runIdentity.commit` | the spec-branch tip the tested tree was **served at** | `git rev-parse HEAD` |
| `runIdentity.capturedAt` | when the two turns were captured | the run |
| `runIdentity.appId` | the target application | the placement |
| **`regionTurn`** | `{actionId, args, fingerprint, outcome, regionScope}` — the region-acquired turn | the turn's `companion.injection` span + dispatch record |
| **`typedTurn`** | the same shape — the typed turn naming the **same** target | the turn's `companion.injection` span + dispatch record |
| `equivalent.sameActionId` | **DERIVED** — both turns resolved the same action | `regionTurn.actionId === typedTurn.actionId` |
| `equivalent.sameArgs` | **DERIVED** — same args (canonically, order-independent) | the two `args` |
| `equivalent.sameFingerprint` | **DERIVED** — same `OrderInvocation.fingerprint` | `orderActions.ts` recipe |
| `equivalent.sameOutcome` | **DERIVED** — same outcome token | the two `outcome`s |

`regionTurn.regionScope` **MUST** be `"region"`; `typedTurn.regionScope` **MUST** be `"app"`. The region is
**not** an order argument (R-2.1), so the two turns reach ONE `fingerprint`; the *scope* is what discriminates
that the two acquisitions were genuinely different (a region read vs the whole-app read) while their
invocation identity is equal. `equivalent` all-true **IS** AC2.

The record's `runIdentity` is exactly `{ commit, capturedAt, appId }` — the Architect's binding shape. The two
`telemetry_spans` span ids the readings came from are **capture-level provenance** (see the capture template),
printed by the writer and quoted in the `## Tests Runs` verdict; they are not written into the record.

## The path

```
.opencode/tests/region-order/equivalence.json                <- the record (committed POST-CAPTURE)
.opencode/tests/region-order/build-equivalence-record.mjs    <- the writer (this directory)
.opencode/tests/region-order/capture.template.json           <- the capture's SHAPE (not a measurement)
```

**The record is produced by the run, in the correct order (G-357):**

1. **All suite edits commit BEFORE the live capture** (`functional.md` … this README and the writer). At this
   point `equivalence.json` does **not** exist — a placeholder is not a measurement.
2. Run **two independent turn acquisitions** of the same order:
   - **region turn** — place over Wireframe, commit a region over a named shape, submit the order (or drive
     the armed `FREDO_ORDER_SKILL_LEVER`);
   - **typed turn** — in a **fresh placement** (distinct `placementId`), reset the document to the **same**
     starting state, type the **equivalent** order naming the **same** target, submit.
   Read each turn's `companion.injection` span (`span_id`, `regionScope`, and the dispatch record
   `actionId` / `args` / `fingerprint` / `outcome`). The two runs are kept independent: distinct placements,
   distinct span ids, the document reset between runs (G-532).
3. Assemble a **capture** in the shape of `capture.template.json` (both readings + the run identity + the two
   span ids), then write the record:

   ```powershell
   node .opencode/tests/region-order/build-equivalence-record.mjs --capture <capture.json>
   ```

   The writer **refuses** a capture with a missing reading, an ill-scoped turn, an empty
   `runIdentity.commit`, or **both turns attributed to one span** (the acquisitions were not independent). A
   record that cannot name its measured commit, or is hand-filled, is refused — never written.
4. **The tester commits the derived `equivalence.json` — the ONE record-only commit** — with
   `git add` / `git commit` / `git push origin HEAD:spec/*`, then the Orchestrator **re-serves** at the new
   tip. The record-only commit is **behaviour-neutral**: the product subtree (`apps/**`) is unchanged across
   the two endpoints, so the re-serve's product-subtree diff over `apps/**` is empty. If that diff is **not**
   empty, the record commit is not record-only and the row must be re-cut.

The writer's `--self-check` proves the format, the derivations and the refusal guards deterministically (no
live app):

```powershell
node .opencode/tests/region-order/build-equivalence-record.mjs --self-check
```

It covers: a matched pair → all four flags true; arg key-order does **not** change `sameArgs`; a **corrupted**
pair (a different `actionId` / `fingerprint` / `args` / `outcome`) → the corresponding flag **false** (the
comparator's own control, G-520); an empty commit refused; one span for both turns refused; a missing reading
refused; an ill-scoped turn refused; a region turn without `regionRect` refused; a typed turn carrying
`regionRect` refused.

> **What the self-check does NOT prove.** It makes a fake **visible**, not **impossible** (G-511). The
> guarantee that the committed record came from a real run is the run's own span table, quoted in the verdict.

## The deterministic invocation against real spans

```sql
SELECT span_id, session_id, attributes_json
  FROM telemetry_spans
 WHERE span_name = 'companion.injection'
 ORDER BY start_time_ns DESC
 LIMIT 4;
```

Take the two rows that belong to the two turns (attribute them by `session_id` / `span_id` and the
`regionScope` attribute), read `regionScope` / `regionRect` / `placementId` (+ the dispatch record for
`actionId` / `args` / `fingerprint` / `outcome`), and fill the capture. Never average, never fabricate.
