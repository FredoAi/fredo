# Sampler chain order spike — Gemma-4 (Spec #3238)

**Question.** A community thread claims the sampler chain `temp → top_p → top_k →
dist` beats llama.cpp's default `temp → top_k → top_p → dist` for Gemma-4.
**Answer: the default stays.** This record is the measurement behind that
decision; the order is now pinned at the BUILT chain, so the question is closed by
a test as well as by this file.

> **Read this first: the instrument was SATURATED and this record must not be
> read as "the claim is false".** The harness scores a *structural* pass/fail per
> fixture and the committed baseline is already **6/6**; all three arms scored
> **6/6 in all five runs**, so the metric **could not discriminate** the arms. What
> the run does establish, repeatably and with a measured noise floor, is that the
> reordered chain produced **no quality difference this instrument can see**, and
> a small, non-overlapping **decode-cost** difference (see "What was observed
> besides the pass counts"). Whether the claim is *true* about generation quality
> in some finer sense is **not** what was measured and is **not** what this record
> concludes.

## Provenance — the low confidence this decision is made under (AC5)

1. The claim comes from an **unverified community thread**. No work was done here
   to validate its methodology, its model, or its settings.
2. **No vendor statement endorses it.** Nothing from the model's publisher or from
   llama.cpp's maintainers recommends this order.
3. **The vendor's standardized sampling config does not mention chain order.** That
   config pins the *values* (temperature, top-p, top-k, and so on); it is silent on
   the order they are applied in, so it is neither an endorsement nor a refutation.
4. **"Keep the default" is the expected, complete outcome** of this spike, and it
   is what the pre-registered rule returns.

**The narrow claim.** At the vendor temperature the temperature member is
llama.cpp's **identity** sampler — `temp(1.0)` returns a no-op sampler named
`?temp` (pinned-crate source read: `llama-sampler.cpp`, `llama_sampler_temp`).
The temperature position is therefore a **no-op wherever it sits**, so the only
order genuinely under test is `top_k → top_p` versus `top_p → top_k`. **This
record does not claim the temperature position was measured.**

## Environment

| Item | Value |
|---|---|
| Harness | `fredo companion score` (this binary's own in-process engine) |
| Invocation | `.opencode/tmp/3238/target/debug/fredo.exe companion score --pg-port 62730 --baseline .opencode/tests/companion/score-baseline.json --report .opencode/tmp/3238/ab/<arm>-<n>.json` |
| Branch / base tip | `spec/3238` at `7e2f4e3` (the ST-1 + ST-2 commit; the arm-B / arm-A′ runs differ from it ONLY by the order patch below) |
| Model trio | `gemma-4-e2b-it-qat/gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`, `…/mmproj-BF16.gguf`, `…/MTP/mtp-gemma-4-E2B-it-Q4_0.gguf` under `~/fredo-models` (the default tree — `FREDO_COMPANION_MODELS_DIR` was NOT set, so this reading and any `probe` reading name the same tree) |
| Backend | Vulkan GPU (no `FREDO_COMPANION_FORCE_CPU`); the app's own engine was running on CPU so the GPU was free |
| Fixtures / seeds | the committed six (`text-chat` 101, `skill-open-app` 202, `schema-doom-plan` 303, `vision-screen-text` 404, `vision-dense-text` 606, `audio-clip` 505) — **unchanged**, no fixture added, no seed changed |
| Baseline | `.opencode/tests/companion/score-baseline.json` (6/6), byte-unchanged |
| Store | isolated env `spec3238`, `127.0.0.1:62730`; every run persisted 6 `companion.score` spans |
| Observed `SamplingSettings` per run | `settings: temp=1.0 top_p=0.95 top_k=64 ctx=131072` — echoed by the process that then started the engine, in **all 15** runs (from each run's stderr and its report `detail`) |

### The three arms

| Arm | Order built | Tree condition | Commit |
|---|---|---|---|
| **A** | `temp → top_k → top_p → dist` (llama.cpp's default) | clean tree at `7e2f4e3` | `7e2f4e3` |
| **B** | `temp → top_p → top_k → dist` (the claim) | `7e2f4e3` + `arm-b-sampler-order.patch` applied (1 file, 1 line) | `7e2f4e3` + patch |
| **A′** | `temp → top_k → top_p → dist` again, from a SEPARATE build | `git apply -R` of the same patch; `git status --porcelain` **empty** | `7e2f4e3` |

The A/B edit is `.opencode/tests/companion/arm-b-sampler-order.patch` — **one
hunk, order only** (`SAMPLER_CHAIN_ORDER` becomes `["temp", "top_p", "top_k",
"dist"]`). It is one hunk rather than the plan's two **because ST-1 landed**: the
construction is now driven BY that constant, so the constant *is* the
construction and there is no second literal to swap. No `SamplingSettings` field,
no numeric literal, no signature, no value changes. `git apply --check` succeeds
on the arm-A tree.

## Saturation pre-check (ST-3's mandatory first step)

One arm-A run on the tested tip, before spending the repeats: **6/6 passed**,
matching the committed baseline exactly, and its 6 spans were read back out of
`telemetry_spans` in a separate process before any further run was spent (the
persistence gate: 6 rows, all `OK`, `span_id = companion-score.<run_id>.<fixture>`).

**State: SATURATED.** Both arms pass every fixture by construction, so the
structural metric cannot discriminate them; clause 2a can only be satisfied by a
fixture-level *flip*, and none occurred. The fixture set was deliberately **not**
grown to force one (that would be tuning the instrument to the desired answer,
and it is forbidden by the plan's scope boundary).

## The runs

All 15 exits were `0` (no regression named, every fixture passed). `P_X(r)` =
passing fixtures of 6.

### Arm A — shipped order (5 runs)

| Run | Commit / tree | `P_A(r)` | per-fixture pass/fail | completionTokens | prefillMicros (Σ) | decodeMicros (Σ) | report | exit |
|---|---|---|---|---|---|---|---|---|
| A-1 | `7e2f4e3` clean | 6 | text-chat P, skill-open-app P, schema-doom-plan P, vision-screen-text P, vision-dense-text P, audio-clip P | 146 | 3 795 629 | 38 107 020 | `.opencode/tmp/3238/ab/A-1.json` | 0 |
| A-2 | `7e2f4e3` clean | 6 | all six P | 146 | 3 865 591 | 37 708 017 | `…/A-2.json` | 0 |
| A-3 | `7e2f4e3` clean | 6 | all six P | 146 | 3 804 893 | 37 910 527 | `…/A-3.json` | 0 |
| A-4 | `7e2f4e3` clean | 6 | all six P | 146 | 3 878 654 | 37 853 385 | `…/A-4.json` | 0 |
| A-5 | `7e2f4e3` clean | 6 | all six P | 146 | 3 842 447 | 38 102 590 | `…/A-5.json` | 0 |

### Arm B — claimed order (5 runs)

| Run | Commit / tree | `P_B(r)` | per-fixture pass/fail | completionTokens | prefillMicros (Σ) | decodeMicros (Σ) | report | exit |
|---|---|---|---|---|---|---|---|---|
| B-1 | `7e2f4e3` + arm patch | 6 | text-chat P, skill-open-app P, schema-doom-plan P, vision-screen-text P, vision-dense-text P, audio-clip P | 146 | 3 774 394 | 39 653 921 | `.opencode/tmp/3238/ab/B-1.json` | 0 |
| B-2 | `7e2f4e3` + arm patch | 6 | all six P | 146 | 3 727 181 | 39 926 944 | `…/B-2.json` | 0 |
| B-3 | `7e2f4e3` + arm patch | 6 | all six P | 146 | 3 680 027 | 39 516 620 | `…/B-3.json` | 0 |
| B-4 | `7e2f4e3` + arm patch | 6 | all six P | 146 | 3 665 452 | 39 835 402 | `…/B-4.json` | 0 |
| B-5 | `7e2f4e3` + arm patch | 6 | all six P | 146 | 3 640 767 | 39 512 256 | `…/B-5.json` | 0 |

### Arm A′ — revert proof and noise floor (5 runs)

| Run | Commit / tree | `P_A′(r)` | per-fixture pass/fail | completionTokens | prefillMicros (Σ) | decodeMicros (Σ) | report | exit |
|---|---|---|---|---|---|---|---|---|
| A′-1 | `7e2f4e3` clean (residual diff EMPTY) | 6 | text-chat P, skill-open-app P, schema-doom-plan P, vision-screen-text P, vision-dense-text P, audio-clip P | 146 | 3 885 180 | 37 736 713 | `.opencode/tmp/3238/ab/Aprime-1.json` | 0 |
| A′-2 | same | 6 | all six P | 146 | 3 855 437 | 37 946 019 | `…/Aprime-2.json` | 0 |
| A′-3 | same | 6 | all six P | 146 | 3 566 696 | 37 745 437 | `…/Aprime-3.json` | 0 |
| A′-4 | same | 6 | all six P | 146 | 3 678 434 | 37 532 712 | `…/Aprime-4.json` | 0 |
| A′-5 | same | 6 | all six P | 146 | 3 649 297 | 37 749 210 | `…/Aprime-5.json` | 0 |

Per-fixture values (not just the sums above) are in each run's `--report` JSON and
in the persisted spans; `completionTokens` are identical per fixture across all
15 runs (18 / 15 / 38 / 15 / 16 / 44), which is what a fixed seed plus a passing
structural expectation looks like.

## Aggregates and the pre-registered rule (applied verbatim, §API-3)

| Arm | `μ_X` (mean of `P_X(r)`) | `range_X` |
|---|---|---|
| A | **6.0** | [6, 6] |
| B | **6.0** | [6, 6] |
| A′ | **6.0** | [6, 6] |

`noiseBand = max(|μ_A − μ_A′|, 1.0) = max(0.0, 1.0) = **1.0**`.

| Clause | Requirement | Computed | Result |
|---|---|---|---|
| **Validity gate** | every run prints the four values | all 15 runs echoed `settings: temp=1.0 top_p=0.95 top_k=64 ctx=131072` | **PASS** |
| **2a Margin** | `μ_B − μ_A ≥ 1.0` | `6.0 − 6.0 = 0.0` | **FALSE** |
| **2b Significance** | `μ_B − μ_A > 2 × noiseBand` | `0.0 > 2.0` | **FALSE** |
| **2c Repeatability** | `P_B(r) ≥ max_r(P_A(r))` in ≥4 of 5 | `6 ≥ 6` in **5 of 5** | **TRUE** |
| **2d No per-fixture regression** | no fixture passing 5/5 in A fails in ≥3/5 in B | every fixture passes 5/5 in A **and** 5/5 in B | **TRUE** |

**Rule 4 applies:** `|μ_B − μ_A| = 0.0 ≤ noiseBand (1.0)` ⇒ **there is no
measurable difference** between the arms on this instrument, even though 2c
happens to hold.

**Decision: NO CHANGE — the chain stays llama.cpp's default
`temp → top_k → top_p → dist`.** Ship required ALL of 2a–2d; 2a and 2b are false.
This is the expected, complete outcome (AC5), and it is a PASS, not a failed
experiment. The result is **bounded**, not vacuous: the noise floor was measured
(two independent builds of the same order differed by 0.0 fixture-passes), and
no fixture regressed in either direction.

## What was observed besides the pass counts (recorded, never a criterion)

Latency is **not** a ship criterion here (the claim under test is a quality
claim), but it was measured and the reading is consistent and non-overlapping:

- Decode time per run: **A** 37.71–38.11 M µs (mean ≈ 37.94 M), **A′**
  37.53–37.95 M µs (mean ≈ 37.74 M), **B** 39.51–39.93 M µs (mean ≈ 39.69 M).
- Every B run is slower than every A and every A′ run, by roughly **+4.6 %**. The
  rebuild itself is not the cause — A′ was also rebuilt and sits with A.
- A plausible mechanism is that `top_p` applied **before** `top_k` runs the
  nucleus filter over the whole vocabulary, while `top_k` first truncates to 64
  candidates and makes the following `top_p` cheap. That is a *mechanism-level
  explanation*, not something this harness measures; it is offered as a
  hypothesis for a future perf spec, and **it does not make the reordered chain a
  win** — a variant that passes the same fixtures and decodes slower ships
  nothing.

Prefill sums were flat across arms (3.57–3.89 M µs, no arm-separated pattern).

## The pin that keeps this answer (AC4)

`the_built_truncator_chain_is_the_declared_order`
(`apps/tauri/src-tauri/src/applications/llm_server/engine/sampling.rs`) reads the
samplers the builder actually hands to `chain_simple` and asserts their
llama.cpp **names**, in order: `["?temp", "top-k", "top-p", "dist"]` — a different
spelling from the constant's tokens (`temp`/`top_k`/`top_p`/`dist`) on purpose, so
no single edit can satisfy both. `truncators()` is DRIVEN BY `SAMPLER_CHAIN_ORDER`,
so the construction cannot drift from the declaration at all; the constant's own
tokens are pinned separately. The pin also asserts `assemble(None, …).chain_n() == 4`
and rejects a deliberately reordered vec.

**Failability receipt — the pin RED on the arm-B build (verbatim):**

```
thread 'applications::llm_server::engine::sampling::tests::the_built_truncator_chain_is_the_declared_order' (1252) panicked at src\applications\llm_server\engine\sampling.rs:461:65:
the built truncator chain is ["?temp", "top-p", "top-k", "dist"], but the declared order is ["?temp", "top-k", "top-p", "dist"]

thread 'applications::llm_server::engine::sampling::tests::the_sampler_chain_order_matches_the_retired_server' (17484) panicked at src\applications\llm_server\engine\sampling.rs:405:9:
assertion `left == right` failed
  left: ["temp", "top_p", "top_k", "dist"]
 right: ["temp", "top_k", "top_p", "dist"]

test result: FAILED. 8 passed; 2 failed; 0 ignored; 0 measured; 2053 filtered out
```

**GREEN again on arm A′ (same command, reverted tree):**

```
running 10 tests
…
test result: ok. 10 passed; 0 failed; 0 ignored; 0 measured; 2053 filtered out
```

So the pin has been demonstrated to fail on a real order drift — not merely
observed passing — and the revert is proven at both levels: `git status
--porcelain` was **empty** before the arm-A′ build (no residual arm-B diff) and
both pins were green on it.

## Reproduce

```bash
# arm A (or A′ after the revert)
fredo companion score --pg-port <port> \
  --baseline .opencode/tests/companion/score-baseline.json \
  --report .opencode/tmp/3238/ab/A-<n>.json
# arm B
git apply .opencode/tests/companion/arm-b-sampler-order.patch
cargo build --locked --target-dir .opencode/tmp/3238/target --bin fredo
fredo companion score … --report …/B-<n>.json
# revert
git apply -R .opencode/tests/companion/arm-b-sampler-order.patch   # residual diff must be empty
```

Read the records back with the `telemetry-query` skill:

```sql
SELECT span_id, status_code, attributes_json FROM telemetry_spans
WHERE event_type = 'companion.score' ORDER BY start_time_ns;
```

16 run ids × 6 rows were persisted by this spike (1 pre-check + 15 arm runs);
`attributes_json` carries each fixture's record verbatim (verified against
`B-1.json`'s `audio-clip` row: `latencyMs 15847`, `prefillMicros 553829`,
`decodeMicros 14371933`).

*Authored by Developer*
