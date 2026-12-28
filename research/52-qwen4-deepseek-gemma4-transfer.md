# 52 — Porting Qwen4 / DeepSeek architecture tech onto Gemma 4 E2B

**Type:** research report (no code changes yet).
**Question:** Qwen4-35B-A3B runs on an RTX 3060 12 GB, and Qwen/DeepSeek papers have newer ways to handle size, cache and quality. Can we take those architectural mechanisms and bring them to our own Gemma 4-based model, instead of swapping models?
**Short answer:** You can *port the ideas into a PyTorch model*, but you cannot port them into **Gemma 4's pretrained weights** without a pretraining-scale training run — and Qwen4's "runs on a 3060" result is not one trick, it is a whole co-designed stack (MoE sparsity + GDN/QSA cache + N-gram/PLE offload + quantization + a custom engine). The two pieces that are plausible as **add-on grafts** to Gemma 4 are QSA-style sparse attention on the seven global layers, and a **compact** version of Qwen4's N-gram embedding. Everything else (GDN hybrid, MoE upcycling, MLA, gated residual/mHC, full N-gram PLE) is a new-pretraining program, not an edit.

---

## 1. What Qwen4 actually is (Dec 2026 open model)

Qwen4-35B-A3B (Apache-2.0, open weights 3 Dec 2026; reference ~57B total including PLE and MTP):

| Component | Qwen4-35B-A3B | Config evidence |
|---|---|---|
| Text decoder | 40 layers, hidden 2048 | `num_hidden_layers: 40`, `hidden_size: 2048` |
| Attention pattern | **10 x (3 Gated DeltaNet + 1 Qwen Sparse Attention)** | `layer_types`: 30 `linear_attention`, 10 `full_attention`, `full_attention_interval: 4` |
| Gated DeltaNet | 16 QK heads, 32 V heads, head dim 128, conv kernel 4 | fixed-size recurrent state; no growing KV for 30/40 layers |
| Qwen Sparse Attention (QSA) | 16 Q heads, 2 KV heads, head dim 256, partial RoPE 0.25 | 10 layers; indexer MQA 4 Q / 1 K, head dim 128, 4-token blocks, budget 512 blocks = **2048 tokens** (`indexer_budget: 2048`, `indexer_compress_ratio: 4`) |
| MoE | 256 routed experts, top-8 + 1 shared, expert intermediate 512 | `num_experts: 256`, `num_experts_per_tok: 8`, `shared_expert_intermediate_size: 512`; ~35B main / ~3-3.8B active |
| Gated residual | 4 residual streams, bottleneck rank 256 | `hc_count: 4`, `hc_lowrank: 256`; learned gates mix streams before each attention/MoE block and scale the block output per stream |
| N-gram / PLE | 10M n-gram table at layer 2, embed dim 2048, 8 heads per n-gram; 8 lookups for last 2 tokens + 8 for last 3 tokens; short conv + gate | ~20.5B PLE parameters; `ngram_vocab_size_base: 10000000`, `ple_layer_ids: [2]`, `ngram_size: 3`, `heads_per_ngram: 8` |
| MTP | 1-layer full-attention MTP, ~2B, multi-step trained | `mtp_num_hidden_layers: 1`; GGUF MTP Q4_0 1.09 GB / Q8_0 2.01 GB |
| Context | 1,048,576 native | `max_position_embeddings: 1048576` |
| Modalities | text, image, video (no audio) | config has vision config/tokens, no audio encoder |

Total model size (official llama.cpp GGUF, `ggml-org/Qwen4-35B-A3B-GGUF`):

| Quant | Size on disk |
|---|---|
| Q2_K | 27.9 GB (23.46 + 4.39 GB shards) |
| **Q4_K_M** | **32.9 GB** (27.99 + 4.90 GB shards) |
| Q8_0 | 49.0 GB |
| mmproj (vision) | 0.61 GB |
| MTP Q4_0 / BF16 | 1.09 GB / 3.76 GB |

Qwen4-Max (closed/API flagship) is much larger. The only open Qwen4 today is 35B-A3B; the open series is "on its way". There is no small dense Qwen4 yet.

---

## 2. Why Qwen4-35B-A3B "runs on a 3060 12 GB" — and what it really costs

It does **not** fit in 12 GB of VRAM. The community 3060 recipe (Strata, 19-turn real-agent report) is:

- 12 GB RTX 3060 + **16 GB system RAM (0 swap)** + **~30 GB SSD**;
- 35B-A3B at **IQ3_XXS experts = 14.47 GiB**, PLE table **10.7 GiB IQ4_NL stays on SSD** (read in fine-grained random reads, not NFS), vision bundle + drafter;
- **96.0% of expert bytes in VRAM** (7,902 of 8,189 MiB), 411 of 9,240 experts pinned in RAM; one resident session;
- at 1M context the **q4_0 KV cache alone is 9,448 MiB**, so the 1M profile is a fallback, 256K is the resident profile;
- and this is a **custom C++ engine** (Strata with elastic KV, VMM expert pool on-demand vision lease, DFlash2 drafter, `llama-swap`); the stock `llama.cpp` legacy path still uses ~14.47 GiB IQ3_XXS experts + 10.7 GiB engram PLE.

So the 3060 result is the combined effect of:

1. **MoE active-parameter sparsity** — ~3B active of 35B main; experts are streamed/cached, only 96% resident.
2. **Hybrid cache** — GDN gives constant-size state on 30/40 layers (75% of decoder); only 10 QSA layers grow a KV cache.
3. **QSA budget** — at 1M tokens each query reads at most ~2,048 selected tokens, not the whole context; indexer cache compressed/quantized (FP8 in vLLM, q4_0 in the 3060 recipe).
4. **PLE offload** — a 20.5B-parameter n-gram table lives on SSD, each token reads 16 rows (no accelerator memory for the table; disk size still paid).
5. **Aggressive quantization + custom scheduling** — IQ3_XXS experts, IQ4_NL PLE, q4_0 KV, chunked prefill, resident/fallback profiles.
6. **One session only** — multi-session support is explicitly dropped; a second conversation re-prefills.

**Important consequence for a Gemma 4-based model:** the "size/cache" wins in Qwen4 are mostly from (1), (2), (3), (4), not from a bolt-on. Gemma 4 E2B is a **dense** 2.3B-effective model whose whole download is 3.67 GB and whose weights fit in VRAM on the 3060. Copying Qwen4's architecture means turning Gemma 4 into a different model, not tuning a cache.

---

## 3. Side-by-side: Gemma 4 E2B vs Qwen4-35B-A3B vs DeepSeek-V4

| Axis | Gemma 4 E2B (our pinned model) | Qwen4-35B-A3B | DeepSeek-V4 (Pro / Flash) |
|---|---|---|---|
| Total / active params | 5B total (2.3B effective; 2.35B PLE + 0.40B embed + einsums + 76M drafter) | ~35B main (3-3.8B active) + 20.5B PLE + 2B MTP = ~57B | 1.6T / 49B active (Pro), 284B / 13B active (Flash) |
| Decoder layers / hidden | 35 layers, hidden 1536, FFN 6144 (12,288 on 20 KV-shared layers = double-wide MLP) | 40 layers, hidden 2048 | not small-model relevant |
| Attention | 4:1 local SWA (window 512) : full; 8 Q heads, 1 KV head; local head dim 256, global 512; 20/35 KV-shared; pp-RoPE 0.25 | 3:1 Gated DeltaNet : Qwen Sparse Attention; QSA 16 Q / 2 KV, head dim 256, 2048-token budget | hybrid CSA + HCA + sliding-window branch, attention sink |
| KV cache | f16 at 131,072 = **2.30 GiB allocated** (dominated by 7 global layers); SWA layers ~14 MiB raw | 30/40 layers fixed state; 10 QSA layers + indexer grow; q4_0 at 1M = 9.4 GiB | compressed sparse attention; 1M ctx at ~10% KV of V3.2 (vendor) |
| Embedding tables | token embed 262k x 1536 + PLE 35 x 262k x 256 (~2.35B) | token embed 248k + 10M n-gram PLE 20.5B | - |
| FFN | dense MLP, double-wide on shared layers; MoE code path exists (`enable_moe_block` for 26B-A4B) but `false` for E2B | 256 experts top-8 + 1 shared, intermediate 512 | DeepSeekMoE (V3 lineage) |
| Residual | standard residual | gated residual, 4 streams, bottleneck rank 256 | mHC (manifold-constrained hyper-connections) |
| MTP | native 4-layer drafter (d_model 256, 3 local + 1 global, `ctx_other` shared KV) | 1-layer full-attention MTP, 2B | V3 MTP inheritance |
| Context | 131,072 | 1,048,576 | 1M |
| Modalities | text + vision (150M ViT) + **audio (305M USM Conformer)** | text + image + video (no audio) | text |
| Download footprint | **3.67 GB** (2.62 LLM + 0.99 mmproj + 0.059 MTP) | **~25-33 GB** (quantized) | server-scale |
| Runtime in Fredo | in-process `llama-cpp-4` 0.11.0, Vulkan-only, single thread | needs newer llama.cpp + expert/PLE offload/custom engine; not Fredo's current contract | not deployable |

Takeaways:

- Gemma 4 E2B **already has** the modern basics: hybrid local/global attention, cross-layer KV sharing, QK-norm, pre+post RMSNorm, partial RoPE, PLE, QAT, native MTP, thinking/tool tokens, and double-wide MLP on KV-shared layers (a capacity-for-cache trade).
- Qwen4 adds **linear attention + block-sparse attention + gated residual + n-gram PLE + fine-grained MoE**; DeepSeek-V4 adds **CSA/HCA + mHC + Muon/FP4/on-policy distillation**. These are co-designed with Qwen4/DeepSeek pretraining.
- Qwen4 has **no audio path**; Gemma 4's voice input is a real Fredo contract feature. Any swap to Qwen4 loses voice unless an audio encoder is added.

---

## 4. Transfer matrix: Qwen4 / DeepSeek tech onto Gemma 4 E2B

Legend: **Graft** = keep most pretrained weights, add/train small modules; **CPT** = continued pretraining of most weights; **Rebuild** = from-scratch or equivalent.

| Tech | Source | What it buys | Applying to pretrained Gemma 4 E2B | Training needed | Runtime work | Verdict |
|---|---|---|---|---|---|---|
| **Gated DeltaNet hybrid** | Qwen4 / Qwen3.5 | Constant cache and linear prefill for ~75% of layers; big win at 1M | **Rebuild/CPT.** Replacing layers changes every representation. On Gemma, the 28 local SWA layers already have tiny cache (window 512); replacing *them* saves almost nothing at 131k. The 2.3 GiB is the 7 full-attention layers — those are the ones that must become GDN/sparse. Also breaks KV sharing and the native MTP drafter (`ctx_other` cross-attends main KVs). | Full CPT (trillions of tokens class) + new drafter + multimodal projector check | New GGUF arch + `src/models/` graph + Vulkan kernels for chunked GDN scan; llama-cpp-4 bump | **No as graft.** Only as a new model, or use an upstream-supported GDN model. |
| **QSA / block-sparse attention** | Qwen4 (also DeepSeek NSA/CSA lineage) | Less long-context attention compute; QSA's own KV still scales unless paired with compression/eviction; indexer adds a small cache | **Most plausible graft.** Keep Gemma's 7 global attention layers; add a small indexer that picks top-k blocks (e.g., 4-token groups, 512-block/2048-token budget) and attends only those. Backbone weights unchanged; train indexer by distilling the dense attention block scores (or end-to-end with LoRA). Local SWA layers are already O(512) and unaffected. | Indexer fit/distill on companion + long-context calibration data; maybe light LoRA. No full CPT required in the best case; **quality at 131k unproven**. | New tensors/op in llama.cpp (block-score indexer, top-k gather) + GGUF conversion + `llama-cpp-4` bump/rebuild | **Plausible research prototype**; does not shrink KV by itself. |
| **N-gram PLE** | Qwen4 | Extra quality for ~zero compute/accelerator memory; only 16 row lookups per token | **Graft, compacted.** Gemma already has PLE (35 tables of 262,144 x 256 = 2.35B params), so extending it with bigram/trigram context is conceptually adjacent. Qwen4's full 10M x 2048 table is ~20.5B params / 10.7 GiB quantized — impossible in a 3.7 GB companion. A hashed-by-n-gram table (e.g., 262k-1M buckets x 128-256 dims = 33-512M params, tens-hundreds MB at int8/bf16) at an early layer with a gate + short conv is feasible to train with the base frozen/LoRA. | New table + gates + conv, trained on companion/task text (hours-days on 3060 at QLoRA scale); base frozen or lightly tuned | New GGUF tensor + op (n-gram hash lookup, gate, conv) and engine support; or park it in PyTorch research | **Plausible add-on**; size cost must be budgeted; custom runtime blocks deployment. |
| **Gated residual / hyper-connections (mHC)** | Qwen4 / DeepSeek-V4 | Wider residual bandwidth, better trainability/stability | **CPT with identity-like init.** Can initialize gates to approximate the standard residual, then train gates; still a representation/topology change across all layers, and adds activation memory (4 streams). No cache/size win at inference. | CPT/LoRA + new residual params; quality benefit unproven for a 2.3B model | New graph nodes + GGUF arch; not worth a custom engine fork for zero cache gain | **Low priority**; training-time architecture. |
| **MoE / DeepSeekMoE upcycling** | Qwen / DeepSeek-V3/V4 | More capacity at fixed active FLOPs | **CPT + upcycling.** Gemma's HF code/config already supports MoE blocks (`enable_moe_block`, used by 26B-A4B), so implementation is not the blocker; the blocker is that splitting/replacing dense FFNs with routed experts needs large continued pretraining. Total params **grow** (Qwen1.5-MoE: 1.8B -> 14.3B total / 2.7B active), which makes the companion download bigger, not smaller. Running 35B-A3B on 12 GB needs expert cache/offload + PLE offload + custom engine. | Trillion-token-class CPT; router warmup | New expert tensors + routing kernels + expert offload/caching; Fredo's engine has none of this | **Wrong trade for a 2.6-3.7 GB companion.** |
| **MLA** | DeepSeek-V2/V3; TransMLA | Low-rank KV compression | **CPT.** TransMLA converts GQA->MLA with ~6B fine-tune tokens to regain parity on 7B; on Gemma, global KV is 2.3 GiB at 131k, so potential saving is real but smaller than the GDN-hybrid path, and it still requires training + custom runtime. | ~billions of tokens CPT | New MLA kernels; llama.cpp has some MLA for DeepSeek but not for a Gemma hybrid | **Not worth it** vs GDN/QSA; research only. |
| **CSA/HCA, attention sink** | DeepSeek-V4 | 1M ctx at 27% FLOPs / 10% KV | **Rebuild.** Lightning indexer + compressed KV entries + shared-KV MQA + heavily compressed attention branch is a new attention subsystem. | From-scratch pretraining | New kernels/runtime | **No.** |
| **Muon, FP8/FP4 QAT, on-policy distillation** | DeepSeek-V4 | Faster/cheaper pretraining, quantization, post-training quality | Muon/FP8/FP4 are **training-time** only (relevant only if doing a CPT from scratch). **On-policy distillation is directly usable** on Gemma 4 in post-training. Gemma 4 is already QAT-trained (Q4_0) and shipped at Q4_K_XL. | LoRA/GRPO/OPD are feasible on a 12-24 GB GPU; Muon/FP4/CPT not | None for OPD/LoRA (merged `gemma4` GGUF is supported) | **Use the post-training recipes, not the pretraining optimizers.** |
| **MTP / drafter** | Gemma 4 native; Qwen4 1-layer MTP; DFlash2 | Faster decode via speculative drafting | Gemma 4 already has a 4-layer drafter (76M params, shares target KV via `ctx_other`). Fredo's short-fixture A/B lost to plain (3.35 vs 3.53 tok/s); retest on long replies first. Retraining/replacing the drafter is small-scale (frozen target features) but runtime-coupled to Gemma's `ctx_other`. | Drafter fine-tune is feasible; Qwen4-style 1-layer full-attention drafter would need training + runtime support | Existing MTP path; a new drafter would need llama.cpp/crate work | **Test existing MTP on long generations**; only then consider drafter training. |

---

## 5. Critical cache math: why "which layers" matters

Gemma 4 E2B's config (HF `google/gemma-4-E2B-it`) is very specific:

- 35 text layers: **28 sliding-attention** (window 512, local head dim 256) + **7 full-attention** (`full_attention` at zero-indexed layers 4, 9, 14, 19, 24, 29, 34; global head dim 512);
- 1 KV head (8 query heads); 20 KV-shared layers (the KV-shared layers get double-wide MLP 12,288);
- full attention at 131,072 tokens costs roughly: `7 layers x 2 (K+V) x 1 KV head x 512 dim x 2 bytes x 131,072 = 1.75 GiB` raw, i.e. most of the measured **2.30 GiB** context allocation;
- the 28 sliding-window layers cost only about `28 x 2 x 1 x 256 x 2 bytes x 512 = 14 MiB` raw (less after sharing) — **negligible**.

Therefore:

- **Replacing Gemma's 28 local layers with GDN would save almost no memory at 131k** (and would cost a retrain), because their cache is already window-bounded to 512 tokens.
- To get Qwen4-like cache behavior in Gemma you must convert the **7 global full-attention layers** to something else:
  - **GDN** (no KV; fixed state) on most of them — full CPT, breaks the native MTP drafter's target KV and the 4:1 local/global design;
  - **MLA** (low-rank KV) — ~6B-token class CPT;
  - **QSA + compression/eviction** — saves compute but QSA alone keeps the full KV for QSA layers; to actually shrink the 2.3 GiB you need an additional cache-compression/eviction scheme with a quality risk.
- So "port GDN to cut cache" on Gemma is the **hardest** target, not the easy one.

Also note: at 1M context Qwen4's q4_0 KV is 9.4 GiB, so even Qwen4's cache is not free; its 3060 win is only possible because MoE active params are ~3B and PLE is on SSD. Gemma's 2.3 GiB at 131k is much smaller in absolute terms; the KV quantization spike already found a throughput floor violation, and shrinking `n_ctx` is the only zero-risk cache lever.

---

## 6. Size math: Qwen4 tech is mostly *bigger*, not smaller

Fredo's pinned companion download is **3.67 GB** (2.62 GB LLM + 0.99 GB mmproj + 59 MB MTP), and the Q4_K_XL LLM already contains Gemma's 2.35B-PLE table.

- Qwen4's PLE table alone: **10.7 GiB** even at IQ4_NL, kept on SSD.
- Qwen4's experts: **14.47 GiB** at IQ3_XXS (community 3060 artifact); official Q4_K_M is 32.9 GB.
- Qwen4's 1M KV: 9.4 GiB q4_0 on the 3060 recipe.
- Qwen4's architecture adds a 2B-parameter MTP (1.09 GB Q4) and a 0.61 GB vision mmproj.

Bringing Qwen4's full recipe to a Gemma 4-based model therefore means a **25-45 GB class model**, not a 3.7 GB companion. A **compact** n-gram add-on is the only Qwen4 table idea that fits the size budget, and even that needs a new runtime op.

The real size levers for Fredo remain:
- **Quantized mmproj**: BF16 0.99 GB vs vendor QAT encoders ~0.2 GB vision + ~0.087 GB audio (if llama.cpp supports a quantized Gemma4 mmproj and fixtures pass) — potentially ~-0.5 to -0.7 GB.
- **LLM Q2_K_XL variant**: 2.19 GB vs 2.62 GB (-0.43 GB), untested quality.
- **Context window**: shrinking 131k -> 64k halves the f16 KV allocation (~-1.15 GiB) while leaving weights untouched; a product decision.

---

## 7. What we can realistically do — three tiers

### Tier 1 — deployable now on Gemma 4 (no new architecture, no engine fork)

Use the **post-training methods** from DeepSeek/Qwen, not their backbones:

1. **On-policy distillation / SFT**: generate high-quality companion traces (tool calls, Doom plan JSON schema, security-check reasoning, skills, voice replies) from a strong teacher; distil into Gemma 4 E2B with QLoRA/LoRA. DeepSeek-V4 itself uses on-policy distillation; Qwen4 ships an RL/GRPO recipe for tool-calling tasks.
2. **GRPO/DPO** on the fixture failure modes (malformed JSON, wrong tool args, overly long reasoning, refusal/empty visible reply).
3. **Thinking-effort policy**: Gemma 4 has thinking mode; tune per task (off for latency-sensitive Doom plan/skills, on for security checks).
4. **Merge and convert to GGUF `gemma4`** — same manifest, same `mtmd`, same audio, same MTP, same Vulkan engine.
5. **Runtime/size work**: quantized mmproj, Q2_K_XL test, `n_ctx` product decision, E4B measurement, long-reply MTP retest, and the ~20x in-process decode gap.

This is what actually improves the shipped companion with a 3060-class host and preserves every contract guarantee.

### Tier 2 — PyTorch / 3060-feasible architecture grafts (research prototypes)

Only two are worth prototyping, both in HF PyTorch + PEFT and both **blocked from deployment until llama.cpp supports them**:

- **A. QSA indexer on the 7 global layers**
  - Keep Gemma's weights; add a block indexer (e.g., 4-token groups, top-512 blocks = 2048 tokens) per global layer; train by matching dense attention block mass (distillation) or end-to-end with LoRA.
  - Measure: long-context recall/perplexity, fixture pass rate, prefill time at 8k/32k/64k/131k; random-access sparse gather in PyTorch is not a free speedup, so profile carefully.
  - Runtime cost: new GGUF arch/tensors/op (or upstream llama.cpp change) + `llama-cpp-4` bump + payload rebuild. Does not shrink KV allocation unless paired with cache eviction/compression.

- **B. Compact n-gram embedding add-on**
  - Extend Gemma's PLE concept with a hashed bigram/trigram table (e.g., `2^18`-`2^20` buckets x 128-256 dims) at layer 2/3, with gate(s) + short conv (Qwen4 shape).
  - Train the new table/gates (and optional LoRA) on companion/task data; base frozen.
  - Size cost tens-hundreds of MB; quality benefit must be measured on the 7 fixtures and held-out companion prompts.
  - Runtime cost: new GGUF tensor + hash-lookup/gate/conv op in llama.cpp; custom arch support.

- Also feasible but lower priority: **drafter fine-tune** (existing MTP format; only if long-reply speculative acceptance looks good) and **small residual/gating experiments** (not recommended until the first two show value).

### Tier 3 — backbone rebuild (cluster/research program, not a 3060 spike)

- GDN hybrid on the global layers (the only way to cut the 2.3 GiB cache significantly via linear attention).
- MoE upcycling of Gemma 4 E2B's dense MLP (Gemma 4 HF code has MoE support for the 26B-A4B; upcycling E2B needs CPT and grows size).
- MLA conversion (~6B-token CPT class); DeepSeek-V4 CSA/HCA; mHC/gated residual at scale; Muon/FP8/FP4 pretraining.
- Any of these produces a **new model**; "Gemma 4-based" would only describe the tokenizer/encoders/initialization. It also breaks Gemma's native MTP drafter (`ctx_other`), multimodal projector assumptions, and requires new llama.cpp kernels/arch in Fredo's engine.

---

## 8. If you want to try the graft: minimal experiment plan (3060 12 GB)

**Phase 0 — baseline and profile (2-3 days)**
- Load `google/gemma-4-E2B-it` in PyTorch/transformers (bf16 is ~10 GB for 5B total; use 4-bit/QLoRA or CPU-offload hooks on 12 GB).
- Reproduce the 7 fixture prompts; measure PyTorch logits/perplexity and per-component timing at 8k/32k/64k/131k; confirm how much time is global attention vs MLP vs sampling.
- Success criterion: a working reference harness comparable to `fredo companion score`.

**Phase 1 — QSA indexer prototype (1-2 weeks)**
- Instrument the 7 global layers; collect dense block-attention targets (4-token blocks) on calibration data.
- Add indexer (MQA 4Q/1K, dim 128; top-512 blocks) and train with distillation loss; optionally LoRA-tune.
- Evaluate quality delta (fixtures + held-out security/Doom/skills prompts + long-context recall) and prefill speed at lengths where global attention is a real share.
- Kill criterion: if global attention is <10-20% of long-context prefill on the 3060, or quality drops materially at 32k/131k, stop — the runtime fork is not justified.

**Phase 2 — compact N-gram PLE prototype (1-2 weeks)**
- Add hashed bigram/trigram table + gate + short conv at an early layer; freeze base, train table/gates (+LoRA).
- Budget: base size delta <= ~100-200 MB; evaluate fixtures and held-out companion prompts; compare against a plain QLoRA baseline.
- Kill criterion: no gain over plain LoRA on the fixture suite for the size cost.

**Phase 3 — decide runtime**
- Only if Phase 1/2 shows a clear win: write the llama.cpp arch/tensor/kernel change (or upstream PR), bump `llama-cpp-4`, rebuild/stage payload (Vulkan-only, no TLS, in-process), and re-run the full contract checks.
- Otherwise keep `gemma4` unchanged and ship Tier 1 improvements.

---

## 9. Recommendation

- **Do not try to bring Qwen4's full architecture onto Gemma 4 E2B.** The 3060 Qwen4 result is a 25-45 GB model with 3B active MoE + SSD PLE + GDN/QSA + custom engine; transplanting the ideas into a 3.7 GB Gemma-based companion either costs pretraining-scale compute (GDN/MoE/MLA/gated residual) or adds a custom runtime with uncertain gains (QSA/n-gram PLE).
- **The two graft candidates worth a bounded PyTorch spike** are QSA-style sparse attention on Gemma's 7 global layers (compute at long context) and a compact N-gram PLE add-on (quality without extra FLOPs, at a bounded size cost). Neither is deployable in Fredo without llama.cpp architecture support, so gate them on measured quality/speed wins first.
- **The highest-ROI work remains Tier 1**: post-training (LoRA/distillation/GRPO) + quantized mmproj / Q2 / context sizing + fixing the in-process decode gap + measuring E4B and long-reply MTP. Those use Qwen/DeepSeek's *post-training methods* while preserving audio, vision, 128k, Apache-2.0 and the existing llama.cpp contract.
- If the actual goal is "our companion should run Qwen4-style efficient architecture on a 3060", the cheapest path is an **upstream-supported Qwen-family model** (llama.cpp already supports Qwen4 GDN/QSA and Qwen3.5 GDN hybrids), accepting that Qwen4-35B-A3B is ~25-33 GB on disk, needs offload/custom engine on 12 GB, has no audio input, and only offers 1M context with a 9.4 GiB q4_0 KV fallback on the 3060 recipe. That is a swap decision (see #50), not a Gemma graft.

---

## 10. Sources

- Qwen4-35B-A3B model card / Hugging Face blog, "Welcome Qwen 4: Cutting-edge intelligence on-device" (4 Dec 2026) — architecture summary, PLE/N-gram, QSA, gated residual, MoE, vLLM/SGLang/llama.cpp recipes, MTP 3-draft speedup.
- OpenLM.ai Qwen4 overview (3 Dec 2026) — Qwen4-35B-A3B model overview: 40 layers, 10 x (3 GDN + 1 QSA), 256 experts top-8 + 1 shared, gated residual 4 branches/rank 256, 10M n-gram table at layer 2, 1M context, MTP 1 layer.
- `Qwen/Qwen4-35B-A3B/config.json` — exact config (`layer_types`, `indexer_*`, `hc_*`, `ngram_*`, `moe_intermediate_size`, `shared_expert_intermediate_size`, `mtp`, `max_position_embeddings`).
- `ggml-org/Qwen4-35B-A3B-GGUF` file tree — Q2_K 27.9 GB, Q4_K_M 32.9 GB, Q8_0 49 GB, mmproj 0.61 GB, MTP Q4 1.09 GB / BF16 3.76 GB.
- 0xVirlx `qwen4-35b-a3b-rtx3060-12gb` README — community 3060 12 GB + 16 GB RAM + 30 GB SSD recipe: 14.47 GiB IQ3_XXS experts, 10.7 GiB PLE on SSD, 96% experts in VRAM, q4_0 KV 9,448 MiB at 1M, custom Strata engine, one resident session.
- Google `google/gemma-4-E2B-it/config.json` — 35 layers, hidden 1536, FFN 6144, 28 sliding + 7 full attention, 1 KV head, local head dim 256/global 512, 20 KV-shared layers, sliding window 512, vocab 262144, `max_position_embeddings` 131072, `use_double_wide_mlp`, `enable_moe_block: false`, PLE dim 256.
- Gemma 4 Technical Report, arXiv:2607.02770 — E2B/E4B PLE, attention pattern, KV sharing, MTP drafter, vision/audio encoders, QAT, training infra.
- DeepSeek-V4, arXiv:2606.19348 — CSA/HCA hybrid attention, mHC, Muon, FP4 QAT, on-policy distillation, 1M context.
- TransMLA, arXiv:2502.07864 — GQA->MLA conversion, 6B tokens fine-tuning, 93% KV compression on LLaMA-2-7B.
- LoLCATs, arXiv:2410.10254 — post-hoc linearization (0.2% params, 40M tokens, ~5 h on one 40 GB A100 for 7-8B).
- Qwen1.5-MoE-A2.7B / Qwen1.5-MoE upcycling — 1.8B -> 14.3B total / 2.7B active.
- Repo: `research/50-companion-model-improvement.md`, `research/51-companion-architecture-surgery.md`, `research/spikes/3237-quantized-kv-cache.md`, `.opencode/tests/companion/engine-baseline.json`.
