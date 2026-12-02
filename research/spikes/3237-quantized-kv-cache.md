# #3237 — Is a quantized KV cache worth the memory it frees at a 131,072-token window?

**Status:** measurement spike, OPEN branch (the probe created all three candidates on the measured
host). **Runs made at** commit `525a3ca26a6bfad3518e89850637b597eb778608`; the evidence and this
record are committed on top of it, so `git log <provenance commit>` shows the exact tree that ran.
**Instrument:** `LlamaContext::memory_breakdown()`, the `context` axis, summed over every buffer
type, read immediately after a context is **created** at 131,072 tokens.
**Headline:** **`no change`.** Both quantized pairs clear the memory bar by a wide margin
(`q8_0` −46.60 %, `q4_0` −71.60 % of the `context` bytes at 131,072) and change **no** fixture
verdict (§ 4), but each fails the pre-committed throughput floor on **pooled prefill** — 0.355 ×
and 0.349 × of `f16`'s rate, against a required ≥ 0.90 × (§ 5). The long-prompt fixture alone,
where quantization matters most, prefills at 0.72 × / 0.70 × of `f16`. The shipped companion
configuration is unchanged.

## 1. The question, and the rule that decides it (fixed before the first run)

The shipped companion engine runs a **131,072-token** window (`SamplingSettings::default().ctx_size`,
`engine/sampling.rs`) with an `f16` KV cache and `flash_attn = COMPANION_FLASH_ATTENTION = Auto`.
The question is whether selecting a quantized cache type (`q8_0` or `q4_0`, K and V together) is
worth the cache bytes it removes at that window.

The outcome is **derived** from a rule pre-committed in the plan's § Deployment Notes — it is not a
judgement made after seeing the numbers:

* A candidate is **ELIGIBLE** iff (i) it is created at 131,072 on the measured host, (ii) **no
  fixture changes state** against `f16` (including `long-prompt-recall`), and (iii) its pooled
  prefill **and** decode tok/s are each **≥ 0.90 × `f16`'s**.
* **`q8_0` is named** iff it is eligible **and** its KV total is **≥ 25 % below** `f16`'s.
* **`q4_0` is named** iff it is eligible, its KV total is **≥ 25 % below** `f16`'s, it loses **no**
  fixture that `q8_0` passes, **and** its saving is **≥ 1.25 ×** `q8_0`'s (otherwise `q8_0` is the
  better choice).
* **Otherwise the outcome is `no change`** — a complete, successful answer that cites the numbers
  which refused each candidate.

Naming a cache type here **ships nothing**: this spec's deliverable is the decision. Selecting a
cache type in the shipped engine would be a **successor spec**.

## 2. Method — what was measured, where, at which length, and what the instrument cannot see

### 2.1 The instrument, and the one it deliberately is not

The number this record treats as AC1 is `LlamaContext::memory_breakdown()`'s **`context`** axis,
summed over **every** buffer type, read on a context **created** with `ctx_size = 131,072` and the
shipped sampling defaults. This is ggml's own accounting of the bytes it allocated for the KV and
rotation buffers of a **live** context (`llama-kv-cache.cpp:742-745`; for an SWA model it sums the
base **and** SWA sub-caches, `llama-kv-cache-iswa.cpp:152-153`). It is a read-out of an allocation
that really happened — never an `n_ctx × layers × heads × bytes` formula — which is why the three
candidates differ for a reason rather than by prediction.

**The committed whole-process script is named here and DECLINED**, not overlooked:
`.opencode/tests/companion/scripts/measure-engine-memory.ps1` reads the **whole `fredo` process's**
working set (webview + PostgreSQL client + model loader + any KV cache). It is not used for AC1, for
three reasons that are properties of the tool:

1. **It cannot be attributed to the cache.** A whole-process figure moves with the webview, the
   database client and the allocator, none of which a cache type touches.
2. **The only point its own contract admits is engine-ready**, before any turn — and at that moment
   the only context that has existed is the start-time proof context, created and dropped inside one
   scope (`engine/thread.rs:849-867`); generation contexts are created per turn. The allocation
   under test is therefore **not resident** at the sampling point, so the reading could only differ
   between candidates by allocator-retention accident.
3. **It is the wrong process.** These measurements are CLI runs of `fredo`; a concurrent app copy
   trips the script's own ambiguity refusal.

Trading process bytes for cache bytes is exactly the false claim this section exists to prevent.

### 2.2 What the instrument does NOT observe (NFR-7)

1. **Process RSS / working set.** No such figure is quoted anywhere in this record, and no product
   memory field exists (`LlamaServerStatus` carries none).
2. **Driver-side reservation and VRAM fragmentation.** A Vulkan allocation may reserve more than it
   reports; the record speaks only about the bytes ggml accounts for.
3. **Page-touch residency.** An allocated page is not necessarily a resident one.
4. **Multi-device splits.** One device was used here; the instrument says nothing about a
   `n_gpu_layers` split across several.
5. **The compute scratch's variability** (the separate `compute` axis) is reported but is not
   attributable to the cache type — and it *grows* slightly for the quantized candidates (§ 3.3).

And one property of the measurement itself, stated because it is easy to misread: **the cache is
sized at CREATION from `n_ctx_seq`, not by fill.** Context fill changes what the cache *holds*, not
what it *allocates*; the quality/throughput legs state their own fill.

### 2.3 The host (identity from the engine's own `devices[]`, plus the OS)

| Axis | Value |
|---|---|
| Engine `devices[]` (read before any context existed) | `Vulkan0` — device type `gpu` ("NVIDIA GeForce RTX 3060"), `memoryFreeBytes` **10 612 592 640**, `memoryTotalBytes` **12 927 893 504** |
| Backend reported by the engine | `gpu` (`backendMode: auto`) |
| OS | Microsoft Windows 10 Pro, version `10.0.19045`, 64-bit |
| CPU | AMD Ryzen 5 3600, 6 cores / 12 logical processors |
| GPU driver | `32.0.16.1047` (`Win32_VideoController.DriverVersion`) |
| Model | `gemma-4-E2B-it-qat-UD-Q4_K_XL`, `nCtxTrain` 131 072 |
| Model geometry (from the loaded model) | `nLayer` **35**, `nSwa` **512**, `nHead` **8**, `nHeadKv` **1**, `nEmbd` **1536**, derived head width `nEmbd / nHead` = **192** (the pinned crate has no `n_embd_head_*` getter, so this is **derived and labelled as derived**, never presented as a backend read-back) |
| Flash attention the contexts were CONSTRUCTED with | `"auto"` — the shipped `COMPANION_FLASH_ATTENTION`. The probe never re-points it. |

The engine's own log for these runs echoed `llama_context: flash_attn = auto` and emitted
`FLASH_ATTN_EXT` nodes, i.e. on this host `Auto` resolved to effective flash attention. That matters
because llama.cpp refuses a quantized V cache without it (`llama-context.cpp:4131-4137`), which is
why this spike is on its **OPEN** branch rather than its BLOCKED one.

### 2.4 The runs (exact commands; the reports are the evidence, this table is not)

**The memory probe** (`.opencode/tests/companion/kv-cache/probe.json`, beside its
`probe-command.txt`) — one context **created** per candidate at the shipped window:

```
cargo run --release --quiet --target-dir C:\Code\fredo\apps\tauri\src-tauri\target --manifest-path apps/tauri/src-tauri/Cargo.toml --bin fredo -- companion score --kv-cache-spike --report C:\Code\fredo\.worktrees\3237-b\.opencode\tests\companion\kv-cache\probe.json
```
→ `EXITCODE=0`, `"flashAttention": "auto"`, all three candidates `"outcome": "created"` at
`"nCtx": 131072`.

**The three score arms** — one arm per run, each report beside its own `command.txt` (the arm's env
value and full argv; *the report JSON carries no cache-type field*, so that file is the arm's only
identity):

```
FREDO_COMPANION_TEST_KV_CACHE=f16   → .opencode/tests/companion/kv-cache/run/f16/report.json
FREDO_COMPANION_TEST_KV_CACHE=q8_0  → .opencode/tests/companion/kv-cache/run/q8_0/report.json
FREDO_COMPANION_TEST_KV_CACHE=q4_0  → .opencode/tests/companion/kv-cache/run/q4_0/report.json
```
driven by `powershell -NoProfile -File .opencode/tests/companion/kv-cache/run-arms.ps1 -Arm <arm>`,
which runs `cargo run --release --bin fredo -- companion score --report <arm>/report.json --baseline
…/score-baseline.json` exactly once per arm, with the exit code asserted through
`.opencode/scripts/run-exitcode.ps1`.

## 3. AC1 — the memory the cache type actually changes

### 3.1 The table (one row per candidate; every figure from the probe run in § 2.4)

All three contexts were **created** at `nCtx = 131072` with `flashAttention: "auto"`, the shipped
sampling defaults, and the same loaded model. `context` is `memory_breakdown()`'s KV/recurrent axis,
**per buffer type**, and `total` is the sum over every buffer type.

| Candidate | `type_k`/`type_v` | Context created | `context` on `Vulkan0` (bytes) | `context` on `CPU_Mapped` | `context` on `Vulkan_Host` | `context` total (bytes) | Δ vs `f16` (bytes) | Δ % |
|---|---|---|---|---|---|---|---|---|
| **`f16` (CONTROL, shipped)** | `F16` / `F16` | **yes** | 2 415 919 104 (= 2 304.00 MiB) | 0 | 0 | **2 415 919 104** | — | — |
| `q8_0` | `Q8_0` / `Q8_0` | **yes** | 1 289 994 240 (= 1 230.22 MiB) | 0 | 0 | **1 289 994 240** | −1 125 924 864 | **−46.60 %** |
| `q4_0` | `Q4_0` / `Q4_0` | **yes** | 686 014 464 (= 654.23 MiB) | 0 | 0 | **686 014 464** | −1 729 904 640 | **−71.60 %** |

(The MiB figures are the **same `context` bytes**, converted once for readability — this record
never turns them into a statement about RAM, the process, or a device's free memory.)

The other two axes, for completeness: `model` bytes are identical in all three rows
(2 831 047 216), and `compute` **grows** by 73 400 320 bytes under either quantized pair
(4 844 658 752 → 4 918 059 072), because the quantized path allocates its attention-rotation
buffers. So the buffer-set total falls by 1 052 524 544 B (`q8_0`) and 1 656 504 320 B (`q4_0`) —
**less** than the `context` delta, which is why the AC1 figure is quoted from the `context` axis and
not from a total.

**The saving ratio the rule needs:** `q4_0`'s saving (1 729 904 640 B) is **1.536 ×** `q8_0`'s
(1 125 924 864 B) — above the rule's 1.25 × bar, so the memory clauses alone would have qualified
`q4_0` over `q8_0`. The decision in § 9 is therefore **not** a memory result.

## 4. AC2 — quality: three arms × seven fixtures = 21 verdicts, none changed

Every fixture was decided against its **own** structural expectation. The three arms observed
**identical** `promptTokens` for every fixture (the same-fill discriminator: a truncated or differed
prompt would have moved these) and the committed seeds exactly.

| Fixture | Seed | `promptTokens` (all three arms) | `f16` | `q8_0` | `q4_0` | Changed state? |
|---|---|---|---|---|---|---|
| `text-chat` | 101 | 34 | PASS | PASS | PASS | no |
| `skill-open-app` | 202 | 277 | PASS | PASS | PASS | no |
| `schema-doom-plan` | 303 | 328 | PASS | PASS | PASS | no |
| `vision-screen-text` | 404 | 360 | PASS | PASS | PASS | no |
| `vision-dense-text` | 606 | 844 | PASS | PASS | PASS | no |
| `audio-clip` | 505 | 50 | PASS | PASS | PASS | no |
| `long-prompt-recall` | 707 | **21 444** | PASS | PASS | PASS | no |

**Fixtures that changed state between candidates: NONE.** That statement is made *after enumerating
all seven* above (`text-chat`, `skill-open-app`, `schema-doom-plan`, `vision-screen-text`,
`vision-dense-text`, `audio-clip`, `long-prompt-recall`) — every one of the 21 verdicts is PASS, so
no candidate loses a fixture, and `q8_0` and `q4_0` are indistinguishable on quality here.

**The long-prompt fixture, and why its fill is meaningful.** `long-prompt-recall` observed
**21 444** prompt tokens — above `max(8192, 2 × n_swa)` = `max(8192, 1024)` = **8192** by 2.6 ×, and
above the model's `n_swa` of **512** by ~42 ×. Once the prompt exceeds `n_swa`, the sliding-window
sub-cache cannot hold the needle, so retrieval depends on the **full-attention** sub-cache — exactly
the cache whose cells quantization touches. Its expectation is a **VALUE** identity
(`Expectation::Call` on `app = "Mission Monitor"`), never field presence, so a recall loss would have
had to show up as a different (or absent) argument. It did not, in any arm.

`vision-dense-text` is **not** counted as the long-prompt case anywhere in this record: it is a
vision-density axis (many small visual tokens), not a large text prefill.

## 5. AC3's substrate — throughput, reproduced from the reports' own components

The reports carry **counters, not rates**. Every rate below is
`promptTokens / (prefillMicros / 1e6)` (prefill) and `completionTokens / (decodeMicros / 1e6)`
(decode) computed from the committed report of that arm. The pooled figure is the same derivation
over the summed components.

### 5.1 Per fixture (tok/s)

| Fixture | `f16` prefill | `q8_0` prefill | `q4_0` prefill | `f16` decode | `q8_0` decode | `q4_0` decode |
|---|---|---|---|---|---|---|
| `text-chat` | 78.74 | **2.95** | **3.01** | 3.634 | 3.573 | 3.568 |
| `skill-open-app` | 644.36 | **25.41** | **23.86** | 4.294 | 4.322 | 4.280 |
| `schema-doom-plan` | 814.79 | 671.37 | 801.05 | 4.563 | 4.574 | 4.563 |
| `vision-screen-text` | 644.43 | 654.30 | 623.79 | 4.709 | 4.794 | 4.831 |
| `vision-dense-text` | 926.47 | 888.45 | 938.03 | 4.704 | 4.703 | 4.709 |
| `audio-clip` | 102.21 | 91.97 | 96.87 | 3.285 | 3.470 | 3.334 |
| **`long-prompt-recall`** | **1 914.42** | **1 372.16** | **1 341.47** | 4.703 | 4.590 | 4.347 |

### 5.2 Pooled, with the raw components beside every rate

| Arm | Σ promptTokens | Σ prefillMicros (s) | **pooled prefill tok/s** | Σ completionTokens | Σ decodeMicros (s) | **pooled decode tok/s** |
|---|---|---|---|---|---|---|
| `f16` | 23 337 | 14 426 937 (14.4269) | **1 617.60** | 161 | 39 945 311 (39.9453) | **4.0305** |
| `q8_0` | 23 337 | 40 601 598 (40.6016) | **574.78** | 155 | 37 573 390 (37.5734) | **4.1252** |
| `q4_0` | 23 337 | 41 297 621 (41.2976) | **565.09** | 162 | 40 429 177 (40.4292) | **4.0069** |

**Two things the columns say, and one they do not.**

1. **Decode is at parity** (`q8_0` 1.023 ×, `q4_0` 0.994 × of `f16`) — the quantized cache costs
   nothing measurable per decoded token here.
2. **Prefill is not.** `q8_0` 0.355 × and `q4_0` 0.349 × of `f16`'s pooled rate. The gap is far
   outside run-to-run noise: the `f16` arm was run **twice** and its own pooled prefill moved
   1 629.06 → 1 617.60 tok/s (**0.7 %**), decode 4.0528 → 4.0305 (0.55 %).
3. **The gap is not only a start-up artefact.** The first two fixtures of *each* quantized arm pay
   ~11 s of prefill where `f16` pays ~0.4 s, and that pattern reproduces across both quantized arms,
   so it is a **first-use cost of the quantized path in a fresh process** — not noise. Setting it
   entirely aside, the **long-prompt fixture** — the one this spike exists for — still prefills at
   **1 372.16 / 1 914.42 = 0.717 ×** (`q8_0`) and **1 341.47 / 1 914.42 = 0.701 ×** (`q4_0`). A ~28-30 %
   prefill slowdown on the long prompt is therefore a **steady-state** finding on this host, not a
   warm-up warm-down.

This record does **not** claim a steady-state pooled rate it did not measure. The rule is applied to
the pooled figure the run produced (§ 9), and the per-fixture long-prompt comparison is given so a
reader can see the refusal is not an artefact of the first-use cost alone.

## 6. AC4 — the shared-KV / SWA interaction, stated correctly

### 6.1 The mechanism (this is the *measured* shape, not the backlog's original wording)

Gemma 4 does **not** use a "unified KV" here. The stale wording is disclosed and corrected: llama.cpp
*has* a `kv_unified` parameter, but its default is **`false`** and **Fredo never sets it**, so it is
not the mechanism. What the model actually has is **SHARED-KV + SWA layers**: layers from
`n_layer_kv_from_start` onward own **no cache at all** and read another layer's cells, and the
sliding-window layers reuse the base cache's cells on a window (`llama-model.cpp:3284-3288`). On this
model: `nLayer` **35**, `nSwa` **512**.

The consequence that makes this a *cache-width* question rather than a per-layer one:

* **ONE `type_k` / `type_v` pair feeds BOTH the full-attention and the SWA sub-caches.**
  `llama_kv_cache_iswa` constructs `kv_base` and `kv_swa` with the **same** type pair
  (`llama-kv-cache-iswa.cpp:95-105`), and its `memory_breakdown()` sums both
  (`:152-153`) — so the probe's single `context` figure already covers both halves, and there is no
  way to quantize "only the full-attention layers".
* **The MTP draft has no independent cache type.** Under `MTP_PAIRING_SHARED_TARGET_KV = true` the
  draft is built `with_ctx_other(target)` and its cells **are** the target's, so a draft-side cache
  type would be meaningless. This spike therefore never varies it.
* **Per-layer divisibility, per candidate.** The head width is 192 (`nEmbd 1536 / nHead 8`, derived —
  the pinned crate exposes no `n_embd_head_*` getter). ggml's block size for `Q8_0` and `Q4_0` is 32,
  and 192 % 32 = 0, so the K and V block-size gates are satisfied for both candidates — consistent
  with, and not evidence for, the fact that all three contexts were created.

### 6.2 This is a NUMERICS change, not a storage change

Quantizing the cache does not merely store cells in fewer bits. It also switches on llama.cpp's
**attention rotation** (a Hadamard/TurboQuant-style transform applied per cache): when a cache's type
is quantized and its head width is a multiple of 64, the rotation is enabled — and **V's rotation is
deliberately pinned at `n_rot = 64`** while K's is allowed to grow
(`llama-kv-cache.cpp:310-346`). On this model the head width is 192, so the growth loop stops
immediately (`192 % 128 ≠ 0`) and both sides run at `n_rot = 64`. **Derived, not measured**: this is
the pinned upstream rule applied to the model's published head width; the measurement is § 6.3.

So a quantized cache changes two things at once — the **bit width** and the **rotation applied to K
and V** — and the rotation buffers are why `compute` grows by 73 400 320 B (§ 3.1). A "no quality
change" reading must therefore be a reading about *this* pair of mechanisms, at *this* length.

### 6.3 The finding — form (b): it holds AT THIS FIXTURE LENGTH

| Question | Reading |
|---|---|
| Did the long-prompt recall survive? | **Yes, in both quantized arms** — `long-prompt-recall` (seed 707) PASSED under `q8_0` and `q4_0`, retrieving `app = "Mission Monitor"` from a prompt of **21 444 tokens** (≈ 42 × `n_swa`). |
| Did the short set survive? | **Yes** — the other six fixtures PASS in all three arms (§ 4). |
| So is there no interaction? | **No — that would overstate it.** What is measured is: *no recall loss at 21 444 prompt tokens on this host, with this model, at this fill.* A loss **beyond** this length is **not excluded** by this record: the SWA sub-cache is fixed at `min(n_ctx_seq, n_swa + n_ubatch) = 2048` cells while the full-attention cache grows with the window, so the fraction of the window that lives only in the quantized base cache rises with fill, and the record cannot speak for a 100 K-token conversation. |
| And the interaction it *did* find? | **Prefill throughput.** The long-prompt prefill runs at 0.717 × / 0.701 × of `f16` under quantization (§ 5.1) — the rotation-and-narrower-arithmetic cost is real and measurable, and it is what refuses both candidates (§ 9). |

**Form (b), stated as the plan requires:** the interaction is **not detected at this fixture length
(21 444 prompt tokens)**; a long-context recall loss beyond it is not excluded, and the risk of
shipping without that exclusion is exactly the silent-degradation path AC2 was written to catch.

## 7. The rollback leg (ST-4), and what it does and does not prove

Separate from the score suite, the spike observes the **rejected-draft rollback path**
(`engine/mtp.rs:786-788` pre-verify draft rollback; `:810-823` rejected-suffix target clear, the
refusal at `:814-819`, then `accept()` only after both clears) once per candidate:

| Candidate | Partial verification EXERCISED? | Same-seed repeat | Expectation |
|---|---|---|---|
| `f16` | **yes** — turn 1 proposed 20, accepted **9** of 20 (10 draft calls) | **identical**: 20 proposed / 9 accepted / 10 calls / 19 tokens, and the same reply text | PASS on both turns |
| `q8_0` | **yes** — turn 1 proposed 20, accepted **9** of 20 (10 draft calls) | **identical**: 20 / 9 / 10 / 19 tokens, same reply text | PASS on both turns |
| `q4_0` | **yes** — turn 1 proposed 20, accepted **8** of 20 (10 draft calls) | **identical**: 20 / 8 / 10 / 18 tokens, same reply text | PASS on both turns |

Every candidate shows `0 < accepted < proposed`, so the rejected-suffix branch ran in all three;
the repeat reproduced the counters and the reply byte-for-byte; and **no failure carrying
"refused a partial sequence removal" occurred in any candidate** (that path fails the gate, and the
gate passed: `exercised=["f16", "q8_0", "q4_0"] named_skip=[]`, `test result: ok. 1 passed`).

**Disclosure — the typed code on the refusal branch differs from the plan's literal.** The QA row for
this observation (Q-25) names `ContextCreateFailed`; the shipped code builds that failure with
`mtp_failure` (`engine/mtp.rs:190-198`), which maps to **`MtpInitFailed`**. The test therefore
discriminates on the **detail text** (`"refused a partial sequence removal"`) and says so in its own
doc comment. That is a disclosure, not a weakened row: the branch firing fails the gate.

**The disclosed limit.** A corruption that is **deterministic and structure-preserving** escapes both
the repeat-identity check and the structural expectation: two identical wrong answers are identical,
and a schema-shaped reply can carry a wrong value. The value-level detector is
`long-prompt-recall` (§ 4) — this leg bounds the ordering/rollback/determinism path, never "the cache
contents are correct".

## 8. The leg count (NFR-8), with BOTH run sets declared

| Leg | This round (the AUTHORING set, this developer) |
|---|---|
| Memory probe (AC1) | **1 probe run → 3 context builds** (one per candidate) at 131 072, read at creation. |
| Score runs (AC2/AC3) | **3 candidate arms × 7 fixtures = 21 fixture evaluations** — `f16`, `q8_0`, `q4_0`, one run each, at the single shipped depth (`MTP_N_DRAFT_MAX 2`, `MTP_N_RS_SEQ 4`). |
| `f16` reproduction run | **1 extra arm run = 7 evaluations, not committed** — re-run against the regenerated baseline to prove it reproduces (7/7, `regressions: []`, exit 0). It replaced the first `f16` report in place, so **28 evaluations were executed and 21 are committed**. |
| Rollback leg (ST-4) | **2 turns × 3 candidates = 6 turns**, its own gate; it does **not** re-run the score suite. |

**The second set — the tester's VERIFICATION set — has NOT run yet.** When it runs it is the same
script writing `.opencode/tests/companion/kv-cache/verify/<arm>/`, and it is a *second* full set of
the shape above. Per the plan's evidence convention, memory totals and fixture verdicts must agree
**exactly** across the two sets; throughput is the only tolerated axis (it is a rate).

**No leg was left OPEN** in this set. One bound is declared rather than left implicit: the AC4
"beyond 21 444 prompt tokens" question (§ 6.3) is **not measured**, and the experiment that would
settle it is the same comparison at a fill near the shipped window (a ~100 K-token prompt), which
this round did not run.

## 9. The decision — `no change`, derived from the pre-committed rule

The rule from § 1, applied to the numbers:

| Clause | `q8_0` | `q4_0` |
|---|---|---|
| (i) created at 131 072 on the measured host | **yes** | **yes** |
| (ii) no fixture changed state vs `f16` (incl. long-prompt) | **yes** (7/7 PASS) | **yes** (7/7 PASS) |
| (iii) pooled prefill tok/s ≥ 0.90 × `f16` (1 617.60) | **NO — 574.78 = 0.355 ×** | **NO — 565.09 = 0.349 ×** |
| (iii) pooled decode tok/s ≥ 0.90 × `f16` (4.0305) | yes — 4.1252 = 1.023 × | yes — 4.0069 = 0.994 × |
| memory ≥ 25 % below `f16` (reached only if eligible) | 46.60 % — would pass | 71.60 % — would pass |
| saving ≥ 1.25 × `q8_0`'s (reached only if eligible) | — | 1.536 × — would pass |
| **ELIGIBLE** | **no** (fails (iii) prefill) | **no** (fails (iii) prefill) |

**Decision: `no change`.**

Both candidates are refused by **clause (iii) on pooled prefill**, and the memory clauses are never
reached — which is why this is not a close call between `q8_0` and `q4_0`: neither is eligible. The
refusal survives the strongest counter-argument the numbers offer: removing the quantized path's
first-use cost entirely (the ~11 s the first two fixtures of each quantized arm pay) still leaves the
long-prompt prefill at 0.717 × / 0.701 × of `f16` (§ 5.2), below the 0.90 floor.

**What `no change` means, plainly and in the product's terms:**

* **There is no change to the companion's shipped configuration.** The engine still builds every
  context with `type_k = type_v = F16` and `flash_attn = COMPANION_FLASH_ATTENTION = Auto`; the
  `q8_0` / `q4_0` pairs exist only behind the test-only `FREDO_COMPANION_TEST_KV_CACHE` lever, which
  is inert when unset.
* **The 131,072-token window is unchanged.** Nothing in this spike recommends shrinking it: the
  measurement prices the cache *at that window*, it does not argue about the window.
* The memory numbers above describe `memory_breakdown().context` bytes for a context **created** at
  131,072 — not RAM, not the process, not the device's free memory.
* **Shipping a cache type would be a SUCCESSOR spec**, not this one. This spec's deliverable is the
  decision and the numbers behind it.

## 10. What this record does NOT claim

1. **Not** that the cache is "optimised", "compressed" or "improved" — nothing was changed.
2. **Not** that "quality is unaffected" in general. The bounded claim is: **no fixture in the
   committed seven changed state at a long-prompt fill of 21 444 tokens**, on this host, with this
   model. Beyond that length is unmeasured (§ 6.3).
3. **Not** a process-memory or VRAM statement of any kind (§ 2.2).
4. **Not** a steady-state throughput claim beyond the runs listed; the one-off first-use cost is
   named and quantified rather than smoothed away (§ 5.2).
5. **Not** a multi-GPU, multi-device or driver-fragmentation result: one `Vulkan0` device was used.

## 11. Provenance — the artifacts behind every figure

| Artifact | Path | What it proves |
|---|---|---|
| AC1 probe report | `.opencode/tests/companion/kv-cache/probe.json` (+ `probe-command.txt`) | the three `context` totals, the typed outcomes, `flashAttention`, `devices[]`, model geometry |
| `f16` arm | `.opencode/tests/companion/kv-cache/run/f16/report.json` (+ `command.txt`) | the control's verdicts, counters and (via `command.txt`) its exact env value/argv |
| `q8_0` arm | `.opencode/tests/companion/kv-cache/run/q8_0/report.json` (+ `command.txt`) | same, for `q8_0` |
| `q4_0` arm | `.opencode/tests/companion/kv-cache/run/q4_0/report.json` (+ `command.txt`) | same, for `q4_0` |
| Baseline | `.opencode/tests/companion/score-baseline.json` | regenerated from the **`f16` arm only**; `provenance.commit` = the run commit `525a3ca`; 7 entries with the committed seeds |
| Rollback gate | `engine/kv_cache_spike.rs` (`mod rollback`) | the ST-4 observation, its disclosures and its limit |

The arm reports carry **no** cache-type field, by design: each arm's identity is the `command.txt`
beside it. The run commit is `525a3ca26a6bfad3518e89850637b597eb778608`; this record and the raw
reports are committed on top of it, so `git log 525a3ca` shows the tree that produced every number.

