# Flash attention — decision record (Spec #3236)

> **THIS IS A RECORD, NOT A TEMPLATE.** Every number below was produced by a run on this host in
> this round; the raw reports, the engine stderr and the instrument outputs live under
> `.opencode/tmp/3236/proof/`. No angle-bracket placeholder and no template fill-in marker
> survives in this file.
>
> **The rule this record applies is the PRE-WRITTEN rule** (the plan's REQ-4 ADDED clause, written
> before any number existed): ship enabled only if (i) the fixture score does not regress in any
> configuration pair, AND (ii) at least one of prefill tok/s or decode tok/s improves beyond the
> larger of the two configurations' own repeat spread, AND (iii) engine-start memory does not
> increase beyond that spread. The rule was not moved after the numbers were seen.

## 1. Scope disclosure — what this record does and does NOT prove

The engine status reports the flash-attention state its **constructed** context parameters carry
(`LlamaContextParams::flash_attn_type()`), NOT a backend echo. The binding exposes no
backend-level read-back, and llama.cpp under a forced `Enabled` skips its own support probe, so an
unsupported Vulkan shape can fall back to the CPU implementation of `FLASH_ATTN_EXT` **silently**.
Therefore:

- The status value in this record proves **what the engine asked for and constructed**, not what
  the backend used.
- The only instrument in this round that could **observe** a silent fallback is the AC3
  throughput delta (§3). If the numbers show no gain, that is the honest reading — recorded below
  as "no measurable gain", not as noise.

## 2. Provenance of this record

| Field | Value |
|---|---|
| Produced by | `fredo companion score` with `--report` (the CLI scoring harness, one process per run) plus `measure-engine-memory.ps1` (engine-start working set) |
| Host | `DESKTOP-GDGRMDN` (as printed by the instrument's `host=` line) |
| Spec tip commit | `f1f60da1cfa7e61f0b091c437be232d7097e9ed2` (tree at the round's suite commit `1dfceee`, which changes only `.opencode/tests/companion/**`) |
| Pre-change worktree commit | `66ceaa03c26dee1a8a8ffea4d4455a358acee004` (detached worktree `.opencode/tmp/3236/base`) |
| `enabled` binary | `.opencode/tmp/3236/proof/bin/tip/fredo.exe`, sha256 `7bc18f5bd765fc613fffa1598926da7843f6d1508895c82fa67c2d9e7f2a27da`, 47 989 760 B, `cargo build --release --locked` |
| `auto` binary | `.opencode/tmp/3236/proof/bin/pre/fredo.exe`, sha256 `12e47d7113b90c7c4e13a0aa3671e3485e3dcffff43d440230b6eb3a7f7d8670`, 48 009 216 B, `cargo build --release --locked` |
| **Shipped (reverted) binary** | `.opencode/tmp/3236/proof/bin/reverted/fredo.exe`, sha256 `dfc99c9c98679a477c2beb814202d5a77a010eef4c757a1465a54e07bfec672d`, 47 989 760 B, `cargo build --release --locked` at `d0851ca` — **the tree that actually ships** (`COMPANION_FLASH_ATTENTION = LlamaFlashAttnType::Auto`) |
| Model pair | the documented default `~/fredo-models/gemma-4-e2b-it-qat/`, three files, sizes per `docs/SETUP.md`; resolved `modelId = gemma-4-E2B-it-qat-UD-Q4_K_XL` on `Vulkan0` (NVIDIA GeForce RTX 3060, 12 927 893 504 B total / 10 612 592 640 B free) |
| Fixture set + seeds | six fixtures — `text-chat`/101, `skill-open-app`/202, `schema-doom-plan`/303, `vision-screen-text`/404, `vision-dense-text`/606, `audio-clip`/505 (`engine/score/fixtures.rs`); every report's per-fixture `seed` matches |
| Baseline file | `.opencode/tests/companion/score-baseline.json` — READ ONLY, byte-identical this round; `provenance.commit` = `c5321dae9e4d32d56907121e72676bea384a8d4f` |
| Store endpoint | **NONE SUPPLIED** — every run reports `persistence skipped (no store endpoint; pass --pg-port or --manifest)`, which is the method the #3235 A/B recorded on this host. This is disclosed, not hidden: the record's provenance is the `--report` JSON files, and no `companion.score` span rows were produced by these runs |
| Report JSON | `.opencode/tmp/3236/proof/` — reports for `auto-run1`, `auto-run2`, `auto-run3`, `enabled-run1`, `enabled-run2`, `reverted-run1`. **Captured `stdout`/`stderr` files exist for `auto-run3`, `enabled-run1`, `enabled-run2` and `reverted-run1` ONLY.** `auto-run1` has no logs (its stderr died with the `run-exitcode` temp file, and its exit code is `not-measured` — see the §3 footnote); `auto-run2` has no logs either (that run predates the redirect-to-file runner, so its stderr went to the console and was not retained — its recorded exit `0` therefore has no retained receipt, and its evidence is the report's own `status:"scored"`). |
| Memory instrument output | `.opencode/tmp/3236/proof/mem-auto.txt`, `.opencode/tmp/3236/proof/mem-enabled.txt` |

**Derivation (the harness prints COUNTERS, not rates):**
`prefill_tok_s = Σ promptTokens / (Σ prefillMicros / 1e6)` and
`decode_tok_s = Σ completionTokens / (Σ decodeMicros / 1e6)`, over the six fixtures, per run.
A rate whose numerator or denominator is `0` is recorded as `not-measured`, never as a number —
**no denominator in this record is zero** (every one of the five runs has non-zero ΣprefillMicros
and ΣdecodeMicros, and non-zero token sums).

## 3. The measurements

Prefill/decode are the pooled six-fixture derivation above. The raw counter pair sits beside every
rate. "engine-start memory" is the §4 whole-process figure at engine-ready.

| Configuration | Run | prefill tok/s | raw ΣpromptTokens / ΣprefillMicros | decode tok/s | raw ΣcompletionTokens / ΣdecodeMicros | engine-start memory (MiB) | fixture score | Exit |
|---|---|---|---|---|---|---|---|---|
| `auto` (pre-change, `66ceaa03`) | 1 | **567.6067** | 1893 / 3 335 056 | **4.0221** | 146 / 36 299 406 | 1797.95 | 6/6 | `not-measured`¹ |
| `auto` (pre-change, `66ceaa03`) | 2 | **545.3285** | 1893 / 3 471 302 | **3.9768** | 146 / 36 712 575 | (same reading, §4) | 6/6 | 0 |
| `auto` (pre-change, `66ceaa03`) | 3 | **526.5663** | 1893 / 3 594 989 | **3.9373** | 146 / 37 081 504 | (same reading, §4) | 6/6 | 0 |
| `enabled` (post-change, `f1f60da`) | 1 | **532.9510** | 1893 / 3 551 921 | **4.0033** | 146 / 36 469 813 | 1804.10 | 6/6 | 0 |
| `enabled` (post-change, `f1f60da`) | 2 | **524.7225** | 1893 / 3 607 621 | **3.9166** | 146 / 37 276 788 | (same reading, §4) | 6/6 | 0 |
| **`auto` (SHIPPED, reverted, `d0851ca`)** | 1 | **511.3636** | 1893 / 3 701 867 | **3.9579** | 146 / 36 887 860 | (not re-sampled — see §7) | 6/6 | 0 |

¹ **Run 1's exit code is `not-measured`, and this is a tool defect, not a result.** `fredo.exe` is
built for the Windows GUI subsystem, so PowerShell's `&` operator does not wait for it and
`$LASTEXITCODE` is never set; routed through `run-exitcode.ps1`, the wrapper's trailer then fell
back to `exit 0` **while the run was still going**. That attempt's report is genuine and is used
above; its exit code and its stderr were not captured, so they are recorded as `not-measured`
rather than back-filled. Runs 2-5 were driven by a runner that waits with
`Start-Process -Wait -PassThru` and report the child's own code. The later `auto` run (run 3) is
the same command with retained stderr and a real exit code — **no run was discarded**.

**Spreads (the noise rule):** `spread_auto(prefill) = 567.6067 − 526.5663 = 41.0404`,
`spread_enabled(prefill) = 532.9510 − 524.7225 = 8.2285`,
`spread_auto(decode) = 4.0221 − 3.9373 = 0.0848`,
`spread_enabled(decode) = 4.0033 − 3.9166 = 0.0867`.
A delta counts only when it exceeds `max(spread_auto, spread_enabled)` for that metric —
**prefill: 41.0404**, **decode: 0.0867**.

**Deltas (`enabled` − `auto`, mean of each configuration's runs):**

| Metric | `auto` (3 runs) | `enabled` (2 runs) | Δ | Larger spread | Δ beyond the spread? |
|---|---|---|---|---|---|
| prefill tok/s | 546.5005 (526.5663 / 545.3285 / 567.6067) | 528.8368 (524.7225 / 532.9510) | **−17.66** (−3.2 %) | 41.0404 | **no** |
| decode tok/s | 3.9787 (3.9373 / 3.9768 / 4.0221) | 3.9600 (3.9166 / 4.0033) | **−0.0188** (−0.47 %) | 0.0867 | **no** |

The two configurations' ranges OVERLAP on both metrics (`auto` prefill 526.5663-567.6067 vs
`enabled` 524.7225-532.9510; `auto` decode 3.9373-4.0221 vs `enabled` 3.9166-4.0033). Not one run
of `enabled` beat the best `auto` run, and the mean delta is negative on both metrics while
remaining smaller than the larger spread.

**Memory limitation (carry verbatim):** the engine-start memory figure is a **whole-process
working set** (webview + PG client + model loader + any KV cache), read from outside the app at
engine-ready **before the first turn**. It is meaningful ONLY as a before/after delta on one host.
It is not an engine-memory figure, and no product field is invented to make it one.

Two disclosures a reader must carry with this leg:

- **One reading per configuration, by design** (the QA plan's F-229 asks for exactly one each), so
  there is **no memory repeat spread** to compare a memory delta against. The two readings were
  also taken at different offsets from their process start (`enabled` 43 s, `auto` 15 s), which is
  a confound the sampling point cannot remove.
- **The F-229 pairing premise is contradicted by this tree (drift, G-536).** F-229 requires the
  paired `get_llama_server_status` to show `mtpStats` **ABSENT** at the sampling moment, on the
  stated rule "absent until a turn has run". On BOTH builds a freshly loaded engine already
  publishes `mtpStats` with all three counters zero —
  `{"draftCalls":0,"draftsAccepted":0,"draftsProposed":0}` — because `EngineState::snapshot()`
  sets `mtp_stats: Some(self.mtp_stats)` as soon as a context exists. Zero-turns-served is
  therefore carried by the **all-zero counters plus the fact that no turn was ever requested on
  either boot**, not by key absence. Neither reading was taken after a turn; neither is discarded,
  and the criterion is recorded as drifted rather than silently reinterpreted.

## 4. The decision (REQ-4's rule, answered with the §3 numbers)

| Clause | Question | Answer with numbers |
|---|---|---|
| (i) | Did the fixture score regress in any configuration pair? | **NO.** `auto` 6/6 and `enabled` 6/6 on every run; `regressions: []` and `newlyPassing: []` in all five reports; the seeds are the committed `101/202/303/404/606/505`; `score-baseline.json` (6/6 passing, `provenance.commit` `c5321dae…`) is byte-identical and agrees. Clause (i) **PASSES**. |
| (ii) | Did at least one of prefill tok/s or decode tok/s improve beyond the larger of the two configurations' own repeat spread? | **NO.** prefill Δ = **−17.66** tok/s against a larger spread of **41.0404**; decode Δ = **−0.0188** tok/s against a larger spread of **0.0867**. Both deltas point DOWN and neither exceeds its spread; the ranges overlap. Clause (ii) **FAILS**. |
| (iii) | Did engine-start memory increase beyond that spread? | **NOT SATISFIED / NOT MEASURABLE.** `auto` 1797.95 MiB → `enabled` 1804.10 MiB = **+6.15 MiB (+0.34 %)**, a real increase in the sample; but with one reading per configuration there is no memory spread to test it against (§3), so the clause can be neither cleared nor broken with this instrument. It is **not** what decided the outcome. |

**VERDICT:** `do not ship`

**Reason (required when the verdict is "do not ship"):**
**no measurable gain** — **clause (ii) is the clause that failed.** Forcing `Enabled` did not make
prefill or decode faster than the pre-change `auto` build beyond the run-to-run noise; the mean
moved slightly DOWN on both metrics and the two configurations' ranges overlap.

The engine's own log explains WHY, and it is the finding this record exists to capture: on this
host **the crate default was already choosing flash attention**. In the `auto` run llama.cpp
echoed `llama_context: flash_attn            = auto` yet still emitted `FLASH_ATTN_EXT` nodes for
every layer, and its support probe logged **no** "not supported, set to disabled" line (0 matches
in 16 699 stderr lines). The `enabled` run echoed
`llama_context: flash_attn            = enabled` with the same `FLASH_ATTN_EXT` nodes. So the
change moves the *requested* value, not the work the backend does — which is exactly why the
throughput delta is inside the noise band. (Counts: 3 253 `flash_attn`-matching lines in the
`auto` stderr, 2 906 in `enabled`; both runs reserve `Vulkan0 compute buffer size = 3478.10 MiB`
and `Vulkan_Host compute buffer size = 1142.13 MiB`.)

**If the verdict is "do not ship", the SHIPPED value of `COMPANION_FLASH_ATTENTION` and the
reverted-tree leg are required:**

| Field | Value |
|---|---|
| Shipped constant value | `engine/thread.rs` at `d0851ca`: `pub const COMPANION_FLASH_ATTENTION: LlamaFlashAttnType = LlamaFlashAttnType::Auto;` — **the tree ships `Auto`**, i.e. the pre-change behaviour, and the reverted binary at `.opencode/tmp/3236/proof/bin/reverted/fredo.exe` (sha256 `dfc99c9c98…`) was built from exactly that tree. |
| Reverted-tree score run | **DONE.** `.opencode/tmp/3236/proof/reverted-run1.json` — **6 of 6 fixtures passed, `failed: 0`, `regressions: []`, exit `0`**, wall 60.97 s; derived over the six fixtures `prefill_tok_s = 1893 / 3.701867 s = 511.3636` and `decode_tok_s = 146 / 36.88786 s = 3.9579`. The reverted binary's own engine log echoes `llama_context: flash_attn            = auto` on all 17 context constructions, so the shipped artefact really does request `Auto`. |
| Disclosure | The §3 `enabled` numbers (`tip` binary sha256 `7bc18f5b…`) describe the **NON-SHIPPED** `Enabled` artefact; the `auto` numbers describe the `66ceaa03` pre-change binary (`12e47d71…`); the **shipped** artefact is the reverted `d0851ca` binary (`dfc99c9c…`), whose one run is the last row of §3. The shipped value is `Auto` and the §3 `enabled` rows are NOT a description of what ships. |

## 5. What this decision explicitly does NOT rely on

- The vendor's MTP example passing `-fa on`, and the llama.cpp `-fa` CLI flag, are **hypotheses
  about the pinned artifact, not evidence**. Neither is cited as a justification above (G-515).
- `FREDO_COMPANION_FORCE_CPU` is **not** zero-offload evidence: it coerces the reported device set
  AFTER the model was loaded with the mode's layer count, so it does not produce a CPU-inference
  run. The AC5 leg uses backend mode `cpu` (`requested_offload_layers(Cpu) == 0`).
- The vision projector (`MtmdContextParams`) is deliberately left at `AUTO` — an explicit non-goal
  of this slice; the encoder's attention is a separate graph.

## 6. AC5's honest bound — the NAMED RESIDUAL (QA row F-233 requires it in this record)

This host **has a GPU** (Vulkan0, NVIDIA GeForce RTX 3060). A literal "CPU-only host" is **NOT
reproduced** by this round, so nothing in this record is a measurement on a machine with no GPU at
all. What the AC5 leg proves is the thing AC5 is about — forcing an unsupported attention mode is
never a hard failure that removes the CPU path (backend mode `cpu` requests zero offloaded layers
and the engine still starts and answers). What it does **not** prove is identical behaviour on a
machine whose enumeration shows no usable GPU; that projection rests on the pure pins
`auto_mode_falls_back_to_cpu_without_a_gpu` and
`engine_constructs_twice_full_offload_then_zero_offload`, which are unit-level and are **not** a
substitute for a live GPU-less host. The coerced-enumeration seam is never used as evidence
(F-235).

## 7. The limits and gaps THIS record carries (stated so no later reader has to re-derive them)

1. **The `Enabled` configuration is NOT what ships.** AC3's `enabled` rows measure an artefact
   (`tip` binary `7bc18f5b…`) that the decision deliberately did not ship. The shipped artefact is
   the reverted `Auto` binary (`dfc99c9c…`, §3 last row). Read §3's `enabled` columns as "what
   forcing it would have bought" — which was nothing measurable.
2. **F-229's `mtpStats`-ABSENT pairing premise is DRIFTED, not satisfied.** The QA row requires the
   paired `get_llama_server_status` to carry NO `mtpStats` key at the sampling moment, on the rule
   "absent until a turn has run". On BOTH builds a freshly loaded engine publishes
   `{"draftCalls":0,"draftsAccepted":0,"draftsProposed":0}` because `EngineState::snapshot()` sets
   `mtp_stats: Some(...)` as soon as a context exists. Zero-turns-served is therefore established by
   the all-zero counters plus the fact that **no turn was requested on either boot** — never by key
   absence. Neither reading was taken after a turn. Recorded as drift (G-536: the tree wins over the
   row's premise), not silently reinterpreted as a pass.
3. **Engine-start memory is a ONE-SAMPLE-PER-CONFIGURATION reading.** F-229 specifies exactly one
   reading each, so there is **no memory repeat spread** and the decision rule's clause (iii) has no
   noise band to test its +6.15 MiB against. The two readings were also taken at different offsets
   from process start (`enabled` 43 s, `auto` 15 s). The figures are a whole-process working set
   (webview + PG client + model loader), meaningful only as a same-host before/after delta.
4. **The score runs persisted NOTHING — there are no `companion.score` span rows from them.** Every
   run reports `persistence skipped (no store endpoint; pass --pg-port or --manifest)`, which is the
   method the #3235 A/B recorded on this host (the CLI's store password is keychain-only and not
   reachable from the tester's sandbox). **QA row F-234's "one `companion.score` row per fixture per
   configuration run" is therefore NOT satisfied by this round's CLI evidence**; it is a named gap
   on the live-evidence channel, carried to the `## Tests Runs` verdict. This record's provenance is
   the `--report` JSON files above, not store rows.
5. **`Auto` makes the deletion control value-invisible, and a static pin now carries it.** With the
   shipped value equal to the pinned crate's default, "explicitly request `Auto`" and "delete the
   builder call" construct identical params, so no read-back assertion can see a deletion. The
   control is carried instead by `tests/flash_attention_call_sites.rs` (2 static pins over the
   shipped sources); deleting the draft's setter reddens its second test (`1 passed / 1 failed`).
6. **Prefill is recorded for completeness and is NOT what AC3's decision turns on beyond clause
   (ii).** The pooled prefill denominator includes the media fixtures' image/audio tokens; the
   decode rate is the throughput number that matters for the attention path.

## 8. Round 2 — the AC5 receipt taken AT the condition the clause names (audit restart, evidence-completeness)

The audit restart (`technique`, class evidence-completeness) found that this record's CPU-mode leg was
driven at the **reverted** `Auto` tip, so AC5's forcing clause — "forcing an unsupported attention
mode is never a hard failure that removes the CPU path" — had no receipt in the condition it names.
Round 2 adds that leg. **Nothing above changes**: the §3 measurements, the §4 decision (do not ship /
clause (ii)) and the shipped value all stand, and Phase-1 was NOT re-run.

**The shipped value is, and remains, `Auto`.**
`engine/thread.rs:745` at the round-2 tip (`0b6b748`) still declares
`pub const COMPANION_FLASH_ATTENTION: LlamaFlashAttnType = LlamaFlashAttnType::Auto;`. The build below
is a **scratch build of the NON-SHIPPED variant** — it is not a product change and it was never
pushed anywhere.

### 8.1 The scratch forced-`Enabled` build (recorded so it can be re-derived)

| Field | Value |
|---|---|
| Worktree | `.opencode/tmp/3236/forced` (detached), created from `0b6b7480bf495e7481c78de1328c64e830a2f6e1` |
| Scratch commit | `24f90753298a6c39f0a2a357a4d01c56a2a3e95f` — **local only, on a detached HEAD, never pushed; the spec branch and `main` are untouched** |
| The one-line change | `-pub const COMPANION_FLASH_ATTENTION: LlamaFlashAttnType = LlamaFlashAttnType::Auto;` → `+pub const COMPANION_FLASH_ATTENTION: LlamaFlashAttnType = LlamaFlashAttnType::Enabled;` (1 insertion / 1 deletion, `engine/thread.rs`) |
| Binary actually served | `apps/tauri/src-tauri/target/debug/fredo.exe`, sha256 `7d8946497a8693215777976ee52c0602d8cde93ab4927c59845ce313de6538c3`, 81 008 640 B, built 19:11:01Z |
| How it was driven | `dev-env.ps1 -Action Up -Spec 3236 -EnvId r2forced -EnvSlot 2 -RequireIsolation -ServingCheckout .opencode/tmp/3236/forced` |

**A tooling note worth keeping:** an UNCOMMITTED const edit in a `-ServingCheckout` worktree cannot
survive an Up — the launcher's `Restore-ProductTree` runs `git checkout -f HEAD -- apps` in the
serving checkout whenever `apps/` is dirty, so the scratch change must be a **local commit** in that
worktree (which is also what gives this receipt a sha). A first attempt at an uncommitted edit was
silently reverted and served `Auto` (`"flashAttention":"auto"`), which is why the value is
re-verified below rather than assumed.

### 8.2 The receipt at genuine zero offload, with the engine forced to `Enabled`

Status payload, verbatim, at `backend` mode `cpu`:

```json
{"backend":"cpu","backendMode":"cpu","configPath":"","devices":[{"description":"NVIDIA GeForce RTX 3060","deviceType":"gpu","memoryFreeBytes":12107403264,"memoryTotalBytes":12927893504,"name":"Vulkan0"}],"flashAttention":"enabled","healthy":true,"lastError":null,"logPath":"","modelId":"gemma-4-E2B-it-qat-UD-Q4_K_XL","mtpStats":{"draftCalls":0,"draftsAccepted":0,"draftsProposed":0},"pid":null,"port":null,"running":true,"starting":false}
```

`backend:"cpu"` + **`flashAttention:"enabled"`** + `running/healthy` + no `lastErrorCode`. Zero offload
is proven by the engine's OWN log, and the contrast on the SAME build is what makes it non-vacuous:

| Boot | `load_tensors` lines |
|---|---|
| GPU/`auto` (the same scratch build) | `offloaded 36/36 layers to GPU` and `offloaded 5/5 layers to GPU` |
| **CPU mode (this leg)** | **`offloaded 0/36 layers to GPU`** (target) and **`offloaded 0/5 layers to GPU`** (MTP drafter) |

and `llama_context: flash_attn            = enabled` appears on **all ten** context constructions
across both boots (target, drafter and the start-time proof context each time). The genuine
zero-offload lever is backend mode `cpu` (`requested_offload_layers(Cpu) == 0` ⇒ `model_params(0)`);
`FREDO_COMPANION_FORCE_CPU` was **not** used and is still banned as evidence.

**The engine starts AND settles a turn at that configuration.** A text turn sent from the launcher
command bar (`Reply with exactly: Hi there!`) returned a non-empty settled reply **`Hi there!`** on the
reply surface, with `backend:"cpu"` and `flashAttention:"enabled"` unchanged — i.e. forcing
`Enabled` at zero offload is not a hard failure and does not remove the CPU path.

### 8.3 AC2's `enabled` condition, driven rendered (not only cited)

On the SAME scratch build, at `flashAttention:"enabled"`: the text turn above settled, and a
TicTacToe **vision** turn completed — Fredo's `O` landed in a legal empty cell (right-middle) with the
status returning to `Your turn (X)`, and the turn advanced `mtpStats`
(`draftsProposed 12 / draftsAccepted 11 / draftCalls 6`), so it was a real rendered media turn and not
a canned reply. Round 1's rendered legs (shipped `Auto`) remain as shipped-tree corroboration, and
AC2's structural media evidence remains the two enabled CLI runs (6/6, both vision fixtures
`passed:true`).

### 8.4 Two honest observations from round 2 (no conclusion drawn)

1. **A vision turn at `Enabled` + zero offload did NOT settle within ~2 minutes.** On the CPU-mode
   boot the TicTacToe move stayed on `Companion is thinking…` with `mtpStats` static for >120 s and no
   error in the log; the TEXT turn at the same configuration settled normally. The media leg was
   therefore taken on the same build at GPU. **Causation is NOT attributed**: the plausible
   alternative explanation is the multimodal encoder running on CPU, which this round did not
   isolate. Recorded rather than smoothed over — a pending placeholder is exactly the class F-224
   calls a FAIL, and a follow-up should isolate CPU-mode vision.
2. **Frame census (corrects a citation).** The three Settings frames of round 1 show:
   `settings-backend-cpu` = **CPU selected**, "Running on GPU" (selected, not yet applied);
   `settings-cpu-running` = **CPU selected**, "Running on CPU" (applied);
   `settings-backend-restored` = **Automatic selected**, "Running on CPU" (restored; applies next
   start). The audit's finding 2 states that `settings-cpu-running` shows *Automatic*; re-opening all
   three frames shows it does **not** — the Automatic frame is `settings-backend-restored`. The
   claim under test (the Settings surface drove the CPU backend) is corroborated by
   `settings-backend-cpu` → `settings-cpu-running`, so the finding is recorded as not reproducible
   from the artefacts, with the census above so any reader can check it in one look.

*Authored by Tester*
