# 51 — Retrofitting DeepSeek/Qwen architecture ideas onto Gemma 4 E2B (PyTorch/TF feasibility)

**Type:** research report (no code changes).
**Question:** Could we take Gemma 4 E2B in PyTorch/TensorFlow and apply architecture changes from the DeepSeek and Qwen papers (MLA, MoE, Gated DeltaNet, MTP, hyper-connections, …) instead of swapping models?
**Short answer:** Technically yes in PyTorch (HF Transformers has a first-class `gemma4` implementation), but retrofitting pretrained weights with those changes is a **retraining project, not a code edit** — and even a perfectly trained custom architecture **will not run in Fredo's llama.cpp engine** without a new C++ model implementation. The DeepSeek/Qwen ideas that *are* realistically applicable to the product are their **post-training recipes** (distillation, RL, reasoning traces), not their backbone architectures.

---

## TL;DR

1. **Gemma 4 E2B is already architecturally modern.** It ships QK-norm, pre+post RMSNorm, partial RoPE (pp-RoPE), 4:1 local/global attention, 20/35 KV-cache sharing, per-layer embeddings, QAT, a native autoregressive MTP drafter (4-layer, dim 256, cluster top-k vocab, cross-attends main KV), a 305M USM audio encoder and 150M ViT. Most "old model" concerns are unfounded.
2. **What DeepSeek/Qwen have that Gemma 4 E2B doesn't:** multi-head latent attention (MLA) / DeepSeek-V4's compressed sparse + heavily compressed attention (CSA/HCA), hybrid linear attention (Qwen3.5's Gated DeltaNet + Gated Attention), fine-grained shared-expert MoE in a small model, manifold-constrained hyper-connections (mHC), Muon/FP8/FP4 training. Almost all of these are **training-time architecture choices that change learned representations**; you cannot bolt them onto pretrained weights without large-scale continued pretraining.
3. **Cost benchmark from the literature:**
   - MLA retrofit (TransMLA): GQA→MLA conversion of a pretrained 7B model needed **6B fine-tuning tokens** to regain parity (93% KV-cache cut, 10.6× speed at 8K).
   - MoE upcycling (Qwen1.5-MoE-A2.7B from Qwen-1.8B): **14.3B total / 2.7B active**, plus large-scale continued pretraining (Qwen1.5 corpus was 3T tokens). It *increases* total parameters — the opposite of a small download.
   - Linearization (LoLCATs): softmax→linear attention on 7–8B models with 0.2% params, 40M tokens, ~5 h on one A100 — feasible research, but quality trails the original and it produces a new runtime architecture.
   - Gemma 4 E2B itself was pretrained on **4,096 TPU v6e chips**; a 6B-token continued-pretraining run at 2.3B effective params ≈ 8.3×10¹⁹ FLOPs ≈ ~190 days on one RTX 3060 or roughly a day on an 8×H100-class node. Not a laptop/desktop budget.
4. **The runtime is the hard gate.** llama.cpp dispatches on `general.architecture` against a fixed compiled enum; a custom `gemma4-mla`/`gemma4-gdn`/`gemma4-moe` graph needs `llm_arch` + tensor names + `src/models/<arch>.cpp` + graph builders + kernels, and then a `llama-cpp-4` crate bump/payload rebuild in Fredo (Vulkan-only, no TLS, in-process, single-thread engine). Stock llama.cpp already supports **Qwen3.5's GDN hybrid** and **Gemma 4**, so if you want those architectures on-device, using an upstream-supported model is far cheaper than forking the engine.
5. **What we can actually run on our own hardware today:** PyTorch **post-training** of Gemma 4 E2B — QLoRA/LoRA SFT and distillation (on-policy distillation is part of DeepSeek-V4's own post-training pipeline), GRPO/DPO for tool-calling and JSON-schema reliability, reasoning-trace training — plus drafter fine-tuning. Convert back to GGUF with the existing `gemma4` path, measure with `fredo companion score`. All current engine/contract guarantees (audio, vision, 128k context, Apache-2.0, Vulkan) are preserved.
6. **Recommendation:** do not attempt backbone surgery on Gemma 4 E2B. If the goal is "use DeepSeek/Qwen's scientific advances", apply their **post-training methods** to Gemma 4 E2B (P1), revisit a supported architecture (Qwen3.5 GDN, future Qwen4 small dense, LFM3) when it satisfies voice+context+license (P2), and treat linearization/MoE upcycling as research-only side experiments.

---

## 1. What Gemma 4 E2B already contains

From the Gemma 4 Technical Report (arXiv:2607.02770, Jul 2026) and the repo's pinned GGUF facts:

| Component | Gemma 4 E2B | Note |
|---|---|---|
| Params | 2.3B effective / 5B total (400M embed + **2,340M PLE** + 1,870M einsums + 76M drafter; audio 305M + vision 150M frozen encoders) | PLE = per-layer embeddings (Gemma 3n lineage) |
| Layers | 35 (`modelLayers: 35` in `engine-baseline.json`) | |
| Attention pattern | **4:1 local sliding-window : global** (E2B/E4B); global layers use **pp-RoPE p=0.25**, local use RoPE; freqs 1M / 10k | Long-context memory savings |
| KV cache | **KV sharing 20/35** layers (E4B 18/42); keys reused as values only on non-E2B/E4B | E2B int8 KV @32k ≈ +0.05 GB |
| Normalization | Pre-norm + post-norm RMSNorm, **QK-norm** | Already modern |
| Vocab | 262k SentencePiece | |
| MTP | Autoregressive **MTP drafter**: last-layer activations + token embeddings → separate embedder + 4-layer transformer (dim 256; 3 local + 1 global) cross-attending main-model KV; cluster top-k over vocab (d×4096 instead of d×262k) | This is why the repo's `mtp.rs` uses `ctx_other` / `gemma4-assistant` |
| Quantization | QAT; mobile int2/int4 + Q4_0 releases | Fredo uses `UD-Q4_K_XL` QAT |
| Training | TPU v6e, **4,096 chips**, 16 data shards × 8 seq × 32 replicas | Scale context for any CPT plan |
| Post-training | Thinking mode + tool-call special tokens (`<|tool|>`, `<|tool_call|>`, `<|channel>thought …`) | Reasoning + structured output already supported |
| Vision / audio | 150M ViT (patch 16, var aspect, 2D-RoPE) / 305M USM Conformer (40ms chunks, Mel) | Trimodal; audio encoder 78% smaller than Gemma 3n, better ASR/translation |
| License | Apache-2.0 | Derivatives allowed; keep notices |

Already-implemented "modern" ideas: QK-norm, partial RoPE, hybrid local/global attention, cross-layer KV sharing, QAT, native MTP. Missing relative to the frontier: linear-attention layers, low-rank/sparse compressed attention, fine-grained MoE on this size, hyper-connections, Muon/FP8/FP4.

---

## 2. What DeepSeek and Qwen papers propose — and whether it can be retrofitted

| Source | Idea | What it buys | Retrofit to pretrained Gemma 4 E2B? |
|---|---|---|---|
| DeepSeek-V2/V3 (2024–25) | **MLA** (multi-head latent attention: low-rank KV latent + decoupled RoPE) | Huge KV-cache shrink for big models | **Retrofit possible with training, little benefit here.** TransMLA shows GQA→MLA conversion needs ~6B fine-tune tokens for 7B parity. E2B's KV at 32k int8 is already ~0.05 GB; MLA adds runtime kernels for minimal on-device gain. |
| DeepSeek-V3/V4 | **DeepSeekMoE** (fine-grained experts + shared expert, aux-loss-free load balancing) | More capacity at fixed active FLOPs | **Needs upcycling + massive CPT.** Qwen1.5-MoE-A2.7B (upcycled from Qwen-1.8B) grew to 14.3B total for 2.7B active. For Fredo this *increases* download/RAM; E2B is already 2.6 GB Q4 for 5B total params due to PLE. |
| DeepSeek-V3/V4 | **MTP objective** (predict extra tokens) | Training signal + speculative drafting | **Already present** in Gemma 4 as a native drafter; Fredo's measured fixture baseline found speculative MTP slower than plain (short completions), so re-training the drafter is low priority unless long generations become the target. |
| DeepSeek-V4 (Apr 2026, arXiv:2606.19348) | **CSA + HCA** hybrid attention (compressed sparse KV entries, lightning indexer, shared-KV MQA, heavily compressed attention), **attention sink**, sliding-window branch | 1M context at 27% FLOPs / 10% KV vs V3.2 | **From-scratch architecture.** Requires sparse indexer + compressed KV + new kernels; cannot be approximated on pretrained Gemma without retraining and a custom runtime. |
| DeepSeek-V4 | **mHC** (manifold-constrained hyper-connections: wider residual streams with constrained mappings) | Training stability / expressivity | **From-scratch.** Residual topology changes need full pretraining; no weight-preserving init. |
| DeepSeek-V4 | **Muon** optimizer, FP8/FP4 QAT, on-policy distillation (OPD) post-training, anticipatory routing, SwiGLU clamping | Efficient pretraining / RL quality | Muon/FP8/FP4 are training-time only (would be relevant only if doing CPT from scratch). **OPD is directly usable** on Gemma 4 in post-training. |
| Qwen3 / Qwen3-Next / Qwen3.5 | **Gated DeltaNet (GDN) linear attention** interleaved with **Gated Attention** (~3:1, GDN in ~75% of layers, 4,096-token SWA on locals), high-sparsity MoE, 262K context, MTP-trained | Cheaper long-context prefill, no KV for most layers | **From-scratch hybrid.** LoLCATs shows post-hoc softmax→linear attention is possible (0.2% params, 40M tokens, ~5 h on one A100 for 7–8B), but quality trails and it yields a new architecture; GDN adds data-dependent gating/recurrent state that needs its own kernels. llama.cpp/llama-cpp-4 already run Qwen3.5's GDN hybrid natively — for a *model swap*, not for a Gemma hybrid. |
| Qwen3 | **QK-norm**, thinking mode, strong tool-call format | Stability / reasoning | **Already present** in Gemma 4 (QK-norm, thinking mode, tool-call tokens). |

**Why retrofits are hard even in theory:** attention projections, MLP geometry, and residual scaling are co-adapted during pretraining. Splitting a dense FFN into experts, factorizing Q/K/V into an MLA latent, or replacing softmax attention with a recurrent linear operator forces the model to relearn representations. Papers that succeed (TransMLA, upcycling, LoLCATs) all spend a non-trivial token/compute budget on continued training, and their gains are measured on architectures *designed* for those changes or at sizes/contexts where the change matters. On a 2.3B on-device model whose KV cache is already 50 MB at 32k, MLA-style compression has almost nothing to save.

---

## 3. PyTorch vs TensorFlow

| | PyTorch | TensorFlow / Keras |
|---|---|---|
| Gemma 4 support | **First-class**: `transformers` `models/gemma4` (`Gemma4ForConditionalGeneration`, `model_type: "gemma4"`), plus `gemma4_unified` for 12B | Only third-party **Keras 3** conversions (JAX/PyTorch/TF backends) |
| Ecosystem for this work | HF Trainer/TRL, PEFT/LoRA, Unsloth, torchtune, DeepSpeed/FSDP, GRPO/DPO implementations, vLLM/SGLang for eval | Legacy for LLM research; DeepSeek/Qwen papers/code are PyTorch |
| Weight surgery / continuing pretraining | Native | Possible via Keras 3 with PyTorch backend, no advantage |
| GGUF export | llama.cpp `convert_hf_to_gguf.py` consumes HF PyTorch checkpoints | Would need round-trip to HF/PyTorch anyway |
| Verdict | **Use PyTorch** | Do not use |

---

## 4. The concrete pipeline if we tried architecture surgery (and where it breaks)

```
google/gemma-4-E2B-it (HF, PyTorch)
   │  load in transformers (Gemma4ForConditionalGeneration)
   ▼
modify model class (e.g. MLA linear projections, GDN layers, MoE FFN, new residual)
   │  weight init: copy / split / SVD-factorize for the new modules
   ▼
continued pretraining (CPT)
   │  needs billions of tokens + multi-GPU/TPU cluster (see §5)
   ▼
fine-tune / evaluate in PyTorch
   │  convert_hf_to_gguf.py requires new model-type mapping + tensor names
   ▼
GGUF with new `general.architecture` string
   │  llama.cpp has NO runtime for it: must add llm_arch enum, MODEL_ARCH_NAMES,
   │  tensor names, src/models/<arch>.cpp, graph builder, Vulkan kernels
   ▼
bump llama-cpp-4 crate (currently 0.11.0 → llama.cpp 0.8.0-dev) + rebuild staged DLL payload
   │  (Vulkan-only, no TLS imports, in-process single thread — all gate-checked)
   ▼
update models.rs manifest, setup download, mtmd/template, docs, fixtures
```

Break points:

1. **Training compute** (CPT is unavoidable for real architecture changes; see §5).
2. **GGUF architecture dispatch is a fixed enum** — a custom checkpoint simply won't load in stock `llama.cpp`/`llama-cpp-4`; the repo's engine cannot fall back to a Python/PyTorch runtime without violating the in-process/no-sidecar/Vulkan-only rules.
3. **Multimodal + MTP coupling** — the `mtmd` projector and the `gemma4-assistant` drafter (`ctx_other`, `nextn_predict_layers=4`) are tied to the Gemma 4 graph; any architecture edit must keep or replace these paths.
4. **Ongoing maintenance** — every upstream llama.cpp bump becomes a merge conflict on the custom arch.

---

## 5. Compute reality (rough orders of magnitude)

- Gemma 4 E2B pretraining: **4,096 TPU v6e chips** (16 data shards × 8 sequence shards × 32 replicas). E4B: 6,144. This is the scale the architecture was co-designed at.
- TransMLA-style CPT at 2.3B effective params, 6B tokens: `6 × 2.3e9 × 6e9 ≈ 8.3e19 FLOPs`.
  - One RTX 3060 (~5 TFLOPS effective FP16): ~1.7e7 s ≈ **~190 days**.
  - 8×H100 node (~2,400 TFLOPS effective at 30% MFU): **~10 hours pure compute**, plus data pipeline, evaluation, and retries — realistically a cloud-cluster project (days–weeks, rented GPU cost).
- LoLCATs-style linearization: ~5 h on one 40 GB A100 for a 7–8B model with 40M tokens; quality still below the softmax model.
- **Feasible on a single RTX 3060 12 GB / 24 GB GPU:** QLoRA/LoRA SFT of Gemma 4 E2B on companion data (hours), GRPO/DPO on small curated sets, drafter training against frozen target features, distillation from a teacher API/served model on selected tasks.
- **Not feasible locally:** upcycling to MoE with CPT, MLA/CSA/GDN architectural conversion at quality parity, any from-scratch pretraining.

---

## 6. What actually makes sense — ranked

### P1 — Use DeepSeek/Qwen **post-training** methods on Gemma 4 E2B (recommended)

This is the part of the DeepSeek/Qwen papers that is genuinely portable and fits our hardware and runtime:

- **Distillation** (the "on-policy distillation" idea from DeepSeek-V4 post-training): generate high-quality companion traces (tool calls, JSON-schema outputs for Doom plan, security-check reasoning, skills, voice-turn replies) from a strong teacher, then SFT/sequence-distill Gemma 4 E2B. Optionally on-policy (students generate, teacher corrects/reranks).
- **RL / preference tuning** (GRPO/DPO) on the failure modes the fixtures already encode: malformed JSON, wrong tool args, no-visible-reply reasoning exhaustion, schema adherence.
- **Thinking-mode calibration**: Gemma 4 has a thinking toggle; train/steer when to use it (e.g. off for Doom plan/skills latency, on for security checks). Gemma 4's E2B AIME 2026 = 37.5 with thinking vs ~unknown non-thinking — the capability is already there; the issue is policy per turn.
- **LoRA/QLoRA** on Fredo-specific vocabulary/actions (skills catalogue, Doom actions, security-check corpus) and **merge + convert to GGUF** (`gemma4` already supported by llama.cpp). Deployment is unchanged: same manifest, same `mtmd` projector, same MTP drafter, same audio path.
- **Important:** any fine-tune must be re-validated on the 7 fixtures (`fredo companion score`) and the audio + vision + schema turns; keep the upstream QAT/Q4_K_XL baseline as the fallback.
- Tooling: HF `transformers` + `peft` + `trl`, Unsloth/torchtune for speed; teacher can be hosted (API) or a larger locally-served model.

### P2 — Drafter / MTP work (small, measured, low priority)

Gemma 4 already has a native MTP drafter trained by Google; Fredo's committed baseline found the speculative path slower than plain on its short fixture set. Re-training a drafter in PyTorch (frozen target, EAGLE-style features or Gemma's own MTP format) is small-scale, but the payoff only appears if real companion replies are long and acceptance is high — first run the long-generation A/B from report #50.

### P3 — Linear-attention / long-context research (if prefill at 128k becomes the bottleneck)

A LoLCATs-style linearization of Gemma 4's attention could be researched in PyTorch on a cluster (days on A100s), but: quality risk, custom llama.cpp kernels, and 128k prefill is not currently the measured complaint. Only worth it as an experiment if profiling shows long-context prefill dominates.

### P4 — MoE upcycling (not for this product)

Interesting academically (Qwen1.5-MoE-style), but it multiplies total params/download and needs CPT. Contradicts the companion's size budget.

### P5 — Full backbone fork (MLA / CSA-HCA / GDN)

Only makes sense as a funded research program with cluster access and a llama.cpp fork. A better use of the same goal ("our companion should have Qwen3.5-style efficiency") is to **wait for/use an upstream-supported model** — Qwen3.5's GDN hybrid is already in llama.cpp/`llama-cpp-4`'s llama.cpp lineage; Qwen4 small dense is expected to arrive with the same runtime support. That is a model-swap decision (see report #50), not architecture surgery.

---

## 7. Constraints & risks checklist (if any architecture-edit experiment proceeds)

- [ ] **Runtime**: new GGUF `general.architecture` → must implement in llama.cpp (`llm_arch`, tensor names, `src/models/<arch>.cpp`, graph, kernels) and bump `llama-cpp-4` / staged payload.
- [ ] **Fredo invariants**: Vulkan-only backend; no TLS imports in payload DLLs (`LLAMA_OPENSSL=OFF` + import-scan gate); no `llama-server` subprocess/sidecar; engine on one dedicated thread; `mtmd` projector and audio path still load.
- [ ] **Multimodal + MTP**: Gemma 4's `gemma4-assistant` drafter requires `ctx_other`; if attention/MLP geometry changes, `mmproj` compatibility (hidden size, layers) and drafter pairing must be re-verified.
- [ ] **Licence**: Gemma 4 is Apache-2.0; derivative model cards must carry notices/attribution. (Qwen3.5 Apache-2.0; LFM3 has a revenue-capped licence — relevant only to a swap.)
- [ ] **Download/RAM**: any MoE upcycle grows total file size; Q4_K_XL E2B is already 2.6 GB + 0.99 GB mmproj.
- [ ] **Regression**: fixtures 7/7, audio, dense vision, JSON-schema Doom plan, security check, skills, long-prompt recall.
- [ ] **Compute**: CPT-scale runs need cluster budget; local capacity is QLoRA-scale only.

---

## 8. Open questions / next verification

1. Are there any published (2025–26) examples of **Gemma-family architecture retrofit** (MLA/GDN/MoE upcycling of Gemma 2/3/4) with quality parity? (None found in this pass; TransMLA lists Gemma as convertible but reported numbers are LLaMA-2.)
2. Does `llama.cpp` master support any of DeepSeek-V4's CSA/HCA or mHC, and what is the `llama-cpp-4` crate's horizon for a version bump?
3. What is Gemma 4 E2B's **real long-context prefill cost** in Fredo (64k–128k prompt) — the only case where a GDN/MLA-style attention change would plausibly pay off.
4. For P1: which companion failures are actually fixable by fine-tuning vs prompt/engine work? Run a failure census on the fixtures + telemetry before spending GPU hours.
5. Data/licensing for any teacher distillation (which teacher, what terms, what data retention policy).

---

## 9. Addendum — cache, performance and size: where the resources actually go today

All figures below are measured on the pinned host (RTX 3060 12 GB / Ryzen 5 3600) unless marked vendor-reported.

### 9.1 Memory at the shipped 131,072-token window (spike #3237, `memory_breakdown()`)

| Buffer axis | f16 KV (shipped) | q8_0 KV | q4_0 KV |
|---|---|---|---|
| model (`model`) | 2,831,047,216 B (2.64 GiB) | same | same |
| KV cache (`context`, allocated at creation for 131,072) | **2,415,919,104 B (2.30 GiB)** | 1,289,994,240 B (1.23 GiB, **−46.6%**) | 686,014,464 B (654 MiB, **−71.6%**) |
| compute scratch (`compute`) | 4,844,658,752 B (4.51 GiB) | +73.4 MB | +73.4 MB |
| **Total** | **~10.09 GB** | ~9.04 GB | ~8.43 GB |

- **The KV cache is as big as the weights at 131k.** That is the key "cache" fact: F16 allocation for 131,072 tokens is 2.30 GiB — roughly the same as the 2.62 GB model file — even though the model is already KV-efficient.
- Why it is still 2.3 GiB: Gemma 4 E2B is already **MQA-like (1 KV head, 8 query heads), 4:1 sliding/global, KV shared across 20/35 layers, sliding window 512**. The scaling cost is the 7 **global full-attention** layers (config: `layer_types` puts `full_attention` at layers 4, 9, 14, 19, 24, 29, 34 with head_dim 256/global 512 and pp-RoPE 0.25). The SWA sub-cache is fixed (~2,560 cells).
- **Quantized KV loses on throughput, not memory:** q8_0/q4_0 kept 7/7 fixtures and decode parity (4.13 / 4.01 vs 4.03 tok/s), but long-prompt prefill dropped to **0.72× / 0.70×** of f16 (1,372 / 1,341 vs 1,914 tok/s; verification set 0.71× / 0.69×) — below the ≥0.90× floor. Shipped config stays f16. (`research/spikes/3237-quantized-kv-cache.md`.)
- **Deck constraint:** model + context + compute ≈ 10.1 GB against 10.6 GB free on the 3060. Compute scratch is the largest single block (4.8 GB), then weights (2.8), then KV (2.4). Reducing `ubatch` from 2048 lowers compute scratch but measured slightly slower prefill (R3-ubatch-512: 1,782 vs 1,891 tok/s), so it was not adopted.
- **Shrinking the window is the only free cache lever** (context allocation scales with `n_ctx`): 131k→64k halves it (~1.15 GiB f16); 131k→32k quarters it (~0.6 GiB). That is a product decision on the 131,072 contract, not a tuning tweak.

### 9.2 On-disk / download size

| Component | Bytes | Share | Notes |
|---|---|---|---|
| LLM weights `gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf` | 2,620,370,976 (2.44 GiB) | 71% | QAT Q4_K_XL; a `UD-Q2_K_XL` variant exists at 2,186,186,784 B (−434 MB, untested quality) |
| `mmproj-BF16.gguf` (vision 150M + audio 305M) | 986,833,728 (0.92 GiB) | 27% | **largest easy size lever.** Gemma report says QAT encoders are ~200 MB (vision W8A8) + 87 MB (audio 2/4/8-bit) ≈ 287 MB → a quantized mmproj could save ~0.5–0.7 GB if llama.cpp supports quantized Gemma4 mmproj and fixtures hold. Repo lists only BF16/F16/F32. |
| `MTP/mtp-gemma-4-E2B-it-Q4_0.gguf` | 59,235,648 (56.5 MiB) | 2% | drafter; shares target KV (`ctx_other`), no extra cache |
| **Total download** | **3,666,440,352 (3.41 GiB)** | 100% | |

### 9.3 Speed today (same host)

- In-process shipped plain + mmap-off: pooled **decode ~3.5–3.9 tok/s**, pooled **prefill 1.6–1.9k tok/s**; long-prompt specifically 1,914–1,942 tok/s f16.
- Reference `llama-server` b10689 on the same model/host: **83.8 tok/s decode (Vulkan) / 133.6 (CUDA)**.
- The ~20× in-process gap is still the biggest speed lever and has nothing to do with model architecture.

### 9.4 What each architecture idea would change on these three axes

| Change | Cache | Speed / performance | Size | Verdict for Fredo |
|---|---|---|---|---|
| **MLA** (DeepSeek) | Compresses KV to a low-rank latent (TransMLA: −93% KV); on a 2.3 GiB f16 cache here that could save ~1–2 GiB at 131k | Long-context decode reads fewer KV bytes; decode/prefill at our short fixtures barely move | Adds projection weights (tens of MB); needs custom llama.cpp kernels | Only attacks the one genuinely large number (2.3 GiB KV), but **requires ~6B-token CPT** + runtime fork. Carry on for research, not product. |
| **Gated DeltaNet** (Qwen3.5) | No KV for ~75% layers → constant recurrent state; would remove most of the global-attention cache scaling (rough saving ~1–2 GiB at 131k f16, estimate — unmeasured) | Linear prefill for those layers (helps 21k+ prompts); decode per token on GPU is kernel-sensitive (scan overhead), usually comparable | Similar parameter count; new state buffers; needs custom kernels | Best cache math of any idea, but **requires retraining from scratch-ish**; stock llama.cpp supports Qwen3.5's GDN hybrid — i.e. swap model, don't patch Gemma. |
| **DeepSeekMoE / sparse MoE** (Qwen, DeepSeek) | Neutral (attention unchanged) | Fewer FLOPs/token, but batch-1 decode is **memory-bandwidth-bound**: routing adds scattered expert reads; gains at our single-user workload are small/negative; quality capacity helps only with enough training | **Grows total params** (Qwen1.5-MoE: 1.8B→14.3B total for 2.7B active) — directly against a 3.7 GB companion download | Wrong trade for on-device. Gemma 4 already offers 26B-A4B (16.2 GB Q4) — does not fit 12 GB. |
| **mHC / Muon / FP8-FP4** (DeepSeek-V4) | Neutral | Pretraining stability/convergence only; nothing at inference for a fixed 2.3B model | Neutral | Not applicable without from-scratch pretraining. |
| **MTP / drafter** | Shares target KV (no extra cache); drafter file 56.5 MiB | Potential decode speedup if acceptance is high; on our short fixtures speculative lost to plain (3.35 vs 3.53 tok/s); **untested on long replies** | Already paid (56.5 MiB) | Re-test on long generations; no retraining likely needed first. |
| **Model quantization** (Q2/Q3) / mmproj quantization | n/a | Quality risk must be measured on the 7 fixtures | −434 MB (Q2_K_XL) or ~−0.5–0.7 GB (quantized mmproj) | **Most practical size lever**; cheap to measure via manifest override. |
| **E4B** (same family, reference) | f16 KV ~2× E2B (report: +0.14 vs +0.05 GB int8 @32k) | ~2× slower decode; better quality | Weight file ~2× | Quality lever, not a size/cache lever. |

### 9.5 Bottom line on cache / performance / size

- **Cache:** already compact per token (MQA + 4:1 SWA + shared KV), yet **2.30 GiB at 131k f16** — the real cost is the seven global-attention layers and the up-front 131,072 allocation. Quantizing KV fails the prefill floor; shrinking `n_ctx` is the only zero-risk lever; **GDN/MLA are the architecture-level answers but only via retraining + runtime work** (or a swap to an upstream-supported GDN model, with audio support to be verified — Qwen4-35B-A3B has no audio path).
- **Performance:** quality is capacity-limited (E4B or post-training/distillation are the real levers), and speed is **engine-limited** (~20× gap to reference), not architecture-limited. MLA/GDN/MoE mainly optimize large-model, long-context, batched serving — not a single-user 2B companion.
- **Size:** 3.67 GB download = 2.62 GB LLM + 0.99 GB BF16 mmproj + 59 MB MTP. The mmproj is the biggest cheap win (vendor QAT encoders ≈ 0.29 GB) and a Q2_K_XL model variant exists (−434 MB). Architecture surgery (especially MoE upcycling) would make size *worse*.

---

## 10. Sources

- Gemma 4 Technical Report, arXiv:2607.02770 (Jul 2026) — architecture, PLE, attention ratio, pp-RoPE, KV sharing, MTP drafter, vision/audio encoders, QAT, training infra, benchmarks.
- DeepSeek-V4, arXiv:2606.19348 (Apr 2026) — CSA/HCA hybrid attention, mHC, Muon, FP4 QAT, on-policy distillation, 1M context.
- DeepSeek-V2/V3 papers — MLA, DeepSeekMoE, MTP objective, FP8.
- Qwen3.5 technical blogs/cards (Qwen Team, 2026) — Gated DeltaNet + Gated Attention hybrid, 262K context, native multimodality, MTP, small sizes down to 0.8B.
- TransMLA: Multi-Head Latent Attention Is All You Need, arXiv:2502.07864 — GQA→MLA conversion, 6B tokens to recover parity, 93% KV cut.
- Sparse Upcycling (Komatsuzaki et al., 2022) and Qwen1.5-MoE-A2.7B model card / Qwen blog — upcycling from Qwen-1.8B to 14.3B total / 2.7B active.
- LoLCATs: On Low-Rank Linearizing of Large Language Models, arXiv:2410.10254 (and Stanford HazyResearch blog) — 0.2% params, 40M tokens, ~5 h on A100.
- Hugging Face Transformers `models/gemma4` (`Gemma4ForConditionalGeneration`, `model_type: "gemma4"`), `gemma4_unified`.
- llama.cpp `docs/development/HOWTO-add-model.md` — new `llm_arch`, `MODEL_ARCH_NAMES`, tensor names, `src/models/<name>.cpp`, conversion from HF.
- Repo: report #50 (`research/50-companion-model-improvement.md`); `apps/tauri/src-tauri/src/applications/llm_server/engine/mtp.rs`; `infrastructure/companion/models.rs`; `.opencode/tests/companion/engine-baseline.json`.
