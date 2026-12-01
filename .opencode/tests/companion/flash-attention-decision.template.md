# Flash attention — decision record (TEMPLATE)

> **THIS IS A TEMPLATE, NOT A RECORD.** Every `<MEASURED-RUN-REQUIRED: …>` marker below must be
> replaced by a value produced BY A RUN (`fredo companion score --report <path>` and/or the
> `companion.score` rows in `telemetry_spans`) before this file is committed as
> `.opencode/tests/companion/flash-attention-decision.md`. A committed file that still carries a
> `MEASURED-RUN-REQUIRED` marker or a `<` placeholder is a FAIL of F-205/F-206.
>
> **Authorship:** ST-4 (the measurement capsule) writes the record from its runs. The QA Expert
> authors only this template's SHAPE; it never fills a number.
>
> **The rule AC4 binds:** either the configuration ships ENABLED with the numbers that justify
> it, or it does NOT ship, with the reason (unsupported by the crate / unsupported by the shipped
> backend / no measurable gain). **No change ships on the strength of the vendor example alone.**

## 1. Scope disclosure — what this record does and does NOT prove (carry verbatim)

The engine status reports the flash-attention state its **constructed** context parameters carry
(`LlamaContextParams::flash_attn_type()`), NOT a backend echo. The binding exposes no
backend-level read-back, and llama.cpp under a forced `Enabled` skips its own support probe, so an
unsupported Vulkan shape can fall back to the CPU implementation of `FLASH_ATTN_EXT` **silently**.
Therefore:

* The status value in this record proves **what the engine asked for and constructed**, not what
  the backend used.
* The only instrument in this round that could **observe** a silent fallback is the AC3
  throughput delta (§3). If the numbers show no gain, that is the honest reading — record it as
  "no measurable gain", not as noise.

## 2. Provenance of this record

| Field | Value |
|---|---|
| Produced by | `<MEASURED-RUN-REQUIRED: the tool, e.g. fredo companion score>` |
| Host | `<MEASURED-RUN-REQUIRED: host name>` |
| Spec tip commit | `<MEASURED-RUN-REQUIRED: git rev-parse HEAD of the binary>` |
| Pre-change worktree commit | `<MEASURED-RUN-REQUIRED: git rev-parse HEAD of the [PRE] worktree>` |
| Model pair | the documented default `~/fredo-models/gemma-4-e2b-it-qat/`, three files, sizes per `docs/SETUP.md` |
| Fixture set + seeds | six fixtures — `text-chat`/101, `skill-open-app`/202, `schema-doom-plan`/303, `vision-screen-text`/404, `vision-dense-text`/606, `audio-clip`/505 (`engine/score/fixtures.rs:139-149`) |
| Baseline file | `.opencode/tests/companion/score-baseline.json` — READ ONLY, `provenance.commit` unchanged: `<MEASURED-RUN-REQUIRED: quote it>` |
| Store endpoint | `<MEASURED-RUN-REQUIRED: the resolved --pg-port / --manifest>` |
| Report JSON | `<MEASURED-RUN-REQUIRED: the --report paths>` |

**Derivation (the harness prints COUNTERS, not rates):**
`prefill_tok_s = Σ promptTokens / (Σ prefillMicros / 1e6)` and
`decode_tok_s = Σ completionTokens / (Σ decodeMicros / 1e6)`.
A rate whose numerator or denominator is `0` — including a turn that settled without a `Finished`
event — is recorded as `not-measured`, never as a number.

## 3. The measurements

| Configuration | Run | prefill tok/s | raw promptTokens / prefillMicros | decode tok/s | raw completionTokens / decodeMicros | engine-start memory (MiB) | fixture score | Exit |
|---|---|---|---|---|---|---|---|---|
| `auto` (pre-change) | 1 | `<RATE>` | `<COUNTERS>` | `<RATE>` | `<COUNTERS>` | `<MiB at engine-ready, 0 turns>` | `<passed>/6` | `<0\|1>` |
| `auto` (pre-change) | 2 | `<RATE>` | `<COUNTERS>` | `<RATE>` | `<COUNTERS>` | `<MiB>` | `<passed>/6` | `<0\|1>` |
| `enabled` (post-change) | 1 | `<RATE>` | `<COUNTERS>` | `<RATE>` | `<COUNTERS>` | `<MiB>` | `<passed>/6` | `<0\|1>` |
| `enabled` (post-change) | 2 | `<RATE>` | `<COUNTERS>` | `<RATE>` | `<COUNTERS>` | `<MiB>` | `<passed>/6` | `<0\|1>` |

**Spreads (the noise rule):** `spread_auto(prefill) = <…>`, `spread_enabled(prefill) = <…>`,
`spread_auto(decode) = <…>`, `spread_enabled(decode) = <…>`; memory spread `<…>`.
A delta counts only when it exceeds `max(spread_auto, spread_enabled)` for that metric.

**Memory limitation (carry verbatim):** the engine-start memory figure is a **whole-process
working set** (webview + PG client + model loader + any KV cache), read from outside the app at
engine-ready **before the first turn** (verified by `mtpStats` being ABSENT on the status payload
at the same moment). It is meaningful ONLY as a before/after delta on one host. It is not an
engine-memory figure, and no product field is invented to make it one.

## 4. The decision (REQ-4's rule, answered with the §3 numbers)

| Clause | Question | Answer with numbers |
|---|---|---|
| (i) | Did the fixture score regress in any configuration pair? | `<yes/no — quote both configurations' passed/6 and the baseline diff>` |
| (ii) | Did at least one of prefill tok/s or decode tok/s improve beyond the larger of the two configurations' own repeat spread? | `<yes/no — quote the delta and both spreads>` |
| (iii) | Did engine-start memory increase beyond that spread? | `<yes/no — quote the delta and both spreads>` |

**VERDICT:** `<ship enabled | do not ship>`

**Reason (required when the verdict is "do not ship"):**
`<unsupported by the crate | unsupported by the shipped backend | no measurable gain | fixture regression>` — with the clause that failed named.

**If the verdict is "do not ship", the SHIPPED value of `COMPANION_FLASH_ATTENTION` and the
reverted-tree leg are required:**

| Field | Value |
|---|---|
| Shipped constant value | `<MEASURED-RUN-REQUIRED: quote the declaration from engine/thread.rs at the merge commit>` |
| Reverted-tree score run | `<MEASURED-RUN-REQUIRED: report path + passed/6 on the tree with the constant reverted>` |
| Disclosure | The §3 numbers describe the `enabled`-configuration artefact. If the shipped constant differs, say so explicitly here — do not let the record describe a build that is not in the tree. |

## 5. What this decision explicitly does NOT rely on

* The vendor's MTP example passing `-fa on`, and the llama.cpp `-fa` CLI flag, are **hypotheses
  about the pinned artifact, not evidence**. Neither is cited as a justification above (G-515).
* `FREDO_COMPANION_FORCE_CPU` is **not** zero-offload evidence: it coerces the reported device set
  AFTER the model was loaded with the mode's layer count, so it does not produce a CPU-inference
  run. The AC5 leg used backend mode `cpu` (`requested_offload_layers(Cpu) == 0`).
* The vision projector (`MtmdContextParams`) is deliberately left at `AUTO` — an explicit non-goal
  of this slice; the encoder's attention is a separate graph.
