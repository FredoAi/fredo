# Security: the chain-deny ordering fix (agent shell permissions)

**Audit record, 2026-11-27.** This exists because the fix was carried as uncommitted working-tree changes for
several hours, and its only recovery copies lived under `.opencode/tmp/` — **which is gitignored**. A backup in an
ignored directory is not a backup; it is scratch that survives only until someone cleans the tree. That is
G-521's shape (a delivered artefact whose container looks present while the consumer cannot read it), and it is
recorded here rather than quietly fixed.

## The defect

**Compound-command smuggling was live in eleven agent blocks.** A rule set that allowed `cargo*` also allowed

```
cargo build && git push origin main
```

because the chain-deny family (`* && *`, `*&*`, `*;*`, `*|*`, …) had been appended **before** later `allow`
rules, and under **last-match-wins** the trailing allow won the whole command string. Six blocks were reported
exposed at the time of the finding; the mechanism was general to any block whose allow list grew after the deny
family, so the fix was applied uniformly and **all eleven blocks are now verified ordered**.

**Why it is a security defect rather than a hygiene one:** the sandbox's job is to bound what an agent may
execute. A chained command defeats **every** prefix-style allow rule at once — the allow matches the visible
prefix, and the deny that was supposed to catch the join is shadowed. An agent that could run arbitrary
`<allowed thing> && <arbitrary thing>` has no meaningful bound.

## The fix — the deny family is re-emitted LAST, per block

Each agent's `permissions` array now ends with the chain-deny family, so last-match-wins resolves to **deny** for
any command containing a join operator. The change is **pure reordering plus the six grants that prompted the
audit**; `git diff` touches **no** `model`, `description`, `mode`, `instructions` or MCP line.

**Verified by an action-scoped scan** (`verify-chain-order.cjs`, run 2026-11-27) over all eleven blocks:

| Agent | shell rules | last shell allow | last chain-deny |
|---|---|---|---|
| product-owner | 23 | 13 | 22 |
| software-architect | 18 | 8 | 17 |
| ui-ux-expert | 16 | 6 | 15 |
| qa-expert | 16 | 6 | 15 |
| developer | 109 | 99 | 108 |
| tester | 85 | 75 | 84 |
| machinist | 26 | 16 | 25 |
| toolsmith | 28 | 18 | 27 |
| curator | 24 | 14 | 23 |
| auditor | 24 | 14 | 23 |
| orchestrator | 90 | 80 | 89 |

**In every block the last shell allow precedes the chain-deny family.** The scan opens by filtering
`action === 'shell'` — see the correction below for why that is the whole point.

## The durable half — `set-permission` heals, so this cannot silently recur

Reordering one file is a one-time repair. The mechanism is now:

- **`set-permission` re-emits the chain-deny family last on every write**, so a later grant cannot re-expose an
  array, including blocks it did not touch.
- **It HEALS an already-exposed array.** A reorder-only write reports `CHAIN-DENY ORDER REPAIRED` rather than
  no-opping — **because a NO-OP would preserve the hole forever**: the rules are all already present, so a naive
  idempotency check sees nothing to do and the ordering defect survives its own repair.
- **Three pins** in `test-scripts.ps1` hold it: an append leaves a compound command denied; the family is last
  for **every** agent; and a synthetic pre-exposed array is repaired — with the ordinary-grant control beside it
  (G-522: the repair must not break the case that already worked).

## A SECOND bug, found while testing the heal — and it pointed the opposite way

**`set-permission --decision remove` returned `NO-OP` before `chain_denies_last()` ran.** So the one leg whose
caller explicitly asks to take a rule **away** was the one leg that could not heal an exposed array — a removal
is exactly when an array is most likely to be left in a bad order, and it was the one path that skipped the
repair. Fixed, with a pin, and the receipt was corrected to `PERMISSION UNCHANGED` instead of claiming a removal
that had not happened.

Found by the Machinist while testing the fix above. It is recorded here because it is the more valuable finding
of the two, and because it demonstrates the shape this pipeline keeps meeting: **the repair path had a blind
spot precisely where its caller's intent was most explicit.**

## A CORRECTION, attributed — an un-distinguishing scan produced a false alarm

A scan reported a **product-owner** block as still exposed. **It was wrong, and the refutation is instructive.**

Line 46 of that block is `{ "action": "subagent", "resource": "orchestrator", "effect": "allow" }` — a
**`subagent`** allow, not a `shell` one. A `subagent` allow can never match a shell command string. The last
**shell** allow in that block is line 35 (`git remote*`), and the chain-deny family is 36–44, i.e. **after** it.

**The scan compared "the last allow of ANY action" against "the last chain-deny"** — an un-distinguishing reading
that cannot tell which action's allows are being ordered. That is the exact class this run has caught repeatedly
in the product (G-520: an assertion the defect also satisfies; G-523: a measurement collapsed into a semantic
state), **committed here by the orchestrator while warning others about it.**

**The rule, stated so it is checkable: a permission-ordering scan must filter by `action` BEFORE comparing
positions.** The corrected scan does exactly that, and it opens by asserting it scanned a non-zero number of
blocks — because a scan that finds nothing must fail, not pass.

## Integrity

**`opencode.json` SHA-256 at the time of this record:**
`E7C4DE21ACF790E90EA42DF71CDDFCDF10138BC0FEB9BC6FA36AAEAF38886582`

Re-verify with `bun .opencode/tmp/hash-check.cjs` (prints a digest per path in the readiness list) or any SHA-256
tool. **If the live file's digest differs from the one above, the fix has moved and this record is stale** — check
before trusting it.
