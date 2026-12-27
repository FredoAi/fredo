# 54 — Could we build a model-specific engine for Gemma 4 E2B (Strata-style)?

**Type:** research (no code changes).
**Question:** Instead of grafting architectures or tuning llama.cpp, could Fredo have an inference engine built specifically for our Gemma 4 E2B — like Strata is for Qwen4/big MoE models?
**Short answer:** Yes in principle, and a **Gemma 4-specialized fork of llama.cpp/ggml** is a credible project. A **from-scratch Strata-style engine is not** a reasonable first move: Strata is a multi-model, multi-backend (CUDA/HIP/SYCL/Metal) C++ engine + Python/Node host + OpenAI server with custom model packs, built over thousands of commits; it has **no Vulkan backend**, no Gemma 4/audio support, and runs as a separate server process, which conflicts with Fredo's in-process, Vulkan-only, no-sidecar rules. More importantly, our own measurements say the first job is not writing new kernels: the same model/host already hits **83.8 tok/s** on reference llama-server Vulkan vs **3.5–3.9 tok/s** in-process. Close that gap first; only then decide whether a custom engine can beat ~84 tok/s.

---

## 1. What Strata actually is (the repo, not the marketing summary)

From `Niko1221/Strata` README / AGENTS.md / HOW_IT_WORKS.md (engine v0.1.93, app v0.2.41, Dec 2026):

- **Multiple model families**, not just Qwen4: DeepSeek-V4.1-Flash, Meta Muse-Glimmer, Mistral NemoChonk, Qwen4-35B-A3B, Qwen3.8-Flash-Next, Hunyuan Hy4-Flash, Ling 3.2 Air, Qwen3.6-35B-A3B, Inkling 2 Mini.
- **Multiple hardware backends**: NVIDIA CUDA (`sm_86`+; Pascal through Blackwell), AMD HIP (RDNA2/3/3.5/4), Intel Arc SYCL, Apple Metal 4. README says Windows/Linux/Mac; **no Vulkan backend**.
- **Three parts**: Tauri/Node desktop app; Python `strata` terminal/control; C++ engine (`engine/src/<family>` + `include/` + `metal/` + `sycl/`) plus Python `serve/` OpenAI/Anthropic-compatible server with web UI.
- **Custom model packs/formats** (`.strata`, Compact/Balanced/Ultra, GSQ-RCO, etc.) plus GGUF support for some models (e.g. Unsloth UD-Q4_K_XL). Qwen4-35B-A3B packs: 11.49 GB Compact (12 GiB card), 22.64 GB Balanced (24 GiB), 28.08 GB Ultra (32 GiB); it can start on 6 GiB with RAM/SSD overflow.
- **How it runs big models on a 12 GB card** (HOW_IT_WORKS.md):
  - GPU holds every-token work: attention + DeltaNet mixers, gated-residual weights, routers, shared experts, output head, MTP draft layer, KV cache (from 64K only the most-read part; rest streams from RAM), plus an adaptive **hot-expert cache**;
  - **RAM** holds all experts (pinned); CPU computes uncached experts in place concurrently with GPU, using AVX-512/AVX2 + ggml i-quants;
  - **SSD** holds the big lookup table (e.g. a 28.8 GB N-gram table), read a few rows per token via OS cache;
  - **MTP + prompt lookup** speculate drafts; **chunked prefill** up to 8,192 tokens; conversation/cache reuse.
- **Scale indicators**: ~68.5k GitHub stars, ~7.7k forks, ~12,973 commits, hundreds of open PRs/issues; AGENTS.md describes `python tools/check` covering terminal tests, serve tests, host typecheck/tests/build, config snapshots, docs checks, CPU CMake preset, CUDA/HIP build checks, etc. Engine changes require ABBA multi-run decode+prefill improvements and quantization/parity checks (Golden-36 KLD/top-1, greedy/speculative parity).
- **Licensing**: MIT (engine uses parts of llama.cpp/ggml under MIT; model files have their own licenses).

### Why Strata's design is a poor fit for Fredo as-is

| Strata property | Fredo constraint / reality |
|---|---|
| External server process (`strata launch`, OpenAI/Anthropic HTTP API, Node/Python host) | Fredo runs one **in-process** `llama-cpp-4` engine thread; no sidecar / `llama-server` child process. |
| CUDA/HIP/SYCL/Metal backends; **no Vulkan** | Fredo payload is **Vulkan-only**; CUDA deliberately not compiled; no TLS DLLs; staged payload + import-scan gates. |
| Optimized for huge MoE / out-of-VRAM models (expert cache, CPU+GPU co-compute, SSD PLE, VMM) | Gemma 4 E2B is **dense 2.3B effective / 2.62 GB Q4**, fits in VRAM; 20/35 layers share KV; its PLE is already inside the 2.62 GB file (not 10.7 GiB on SSD). Expert cache/PLE-offload machinery is mostly unused for E2B. |
| Qwen4 model family-specific engine (GDN/QSA/gated residual/MoE/kernels) | Not Gemma 4; Gemma 4 has different attention (1 KV head, 28 SWA + 7 full, local dim 256/global 512), 20 KV-shared layers, double-wide MLP, native MTP, **vision + audio mmproj** (audio is a Fredo contract feature; Strata has no audio path). |
| Custom `.strata` packs / QAT artifacts; multi-model catalog | Fredo pins one manifest: Unsloth `gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf`, `mmproj-BF16.gguf`, MTP Q4_0; manifest override is for experiments only. |
| MIT code is reusable with notices, but backend/kernels don't transfer | Strata's CUDA/HIP/SYCL/Metal kernels would need a **Vulkan** rewrite; its Qwen4-specific kernels don't help Gemma 4 anyway. |

So Strata is evidence that a dedicated engine can get big results on a 12 GB card — **for giant MoE models that need memory-hierarchy offload**. Gemma 4 E2B's problems are different: it is small enough to fit; the main gap is in-process execution efficiency and the size/quality/cache trade-offs, not "fit 35B on 12 GB".

---

## 2. The roofline on our host: what is actually achievable?

Our pinned model / host: RTX 3060 12 GB (360 GB/s memory bandwidth), Gemma 4 E2B Q4_K_XL file **2.62 GB** (2,620,370,976 B), `UD-Q4_K_XL`.

For batch-1 decode the model is memory-bandwidth-bound: every token needs to read (almost) all quantized weights once.

| Quantity | Value |
|---|---|
| Weight bytes / bandwidth | 2.62 GB / 360 GB/s ≈ **7.3 ms/token** |
| Ideal upper bound | **~137 tok/s** |
| Reference llama-server b10689 Vulkan, same host/model | **83.8 tok/s** (≈11.9 ms/token, ~61% of roofline) |
| Reference CUDA b10689 | 133.6 tok/s (≈near roofline) |
| Fredo in-process shipped plain | **3.5–3.9 tok/s** (~256–286 ms/token, ~2.5% of roofline) |

Things that change this estimate: PLE lookups and output head are sparse/smaller reads; prefill is separate; KV cache reads at long context add bytes; quantization dequant overhead; Vulkan shader efficiency; batch >1 changes roofline. But the order of magnitude is clear:

- **The reference Vulkan llama-server is already near a sensible ceiling.** A hand-written Gemma 4 Vulkan engine might close some of the remaining ~1.6× from 61% to maybe 70–85% of roofline in the best case (say roughly 95–115 tok/s), but it cannot give a 20× gain over 83.8 tok/s.
- **The in-process 3.5–3.9 tok/s is ~22–24× slower than the reference on the same model/host.** That is the real prize. If we fixed integration/config and reached 80 tok/s, we would get ~20× with almost no new architecture code.
- A custom engine can also optimize memory (KV shared layout, SWA ring, PLE prefetch), but at 131k the measured context is **2.30 GiB f16** (dominated by the 7 global layers); no engine layout can make full-attention KV disappear without model/quant/context changes. At 131k, model + context + compute ≈ 10.1 GB against ~10.6 GB free — **very close to the 12 GB limit**, a likely source of fallback/slowdown.

---

## 3. Options for "an engine built just for our model"

| Option | What it is | Pros | Cons | Effort / verdict |
|---|---|---|---|---|
| **A. Fix/tune the current engine** | Stay on `llama-cpp-4` 0.11.0 (llama.cpp 0.8.0-dev); profile in-process vs `llama-server` b10689; fix config/integration mismatch (memory pressure, context allocation, ubatch/compute scratch, offload, threads, batch/sampler reuse, mmap, Vulkan path) | Days–weeks, low risk; preserves every contract; likely recovers most of 3.5 → 84 tok/s; no new engine maintenance; no license/vetting burden | Requires real profiling; if the gap is inside the crate/llama.cpp wrapper API rather than config, may need local patch; not a long-term differentiator | **Do this first.** Highest ROI |
| **B. Gemma 4-specialized llama.cpp fork** | Pin/fork llama.cpp; keep GGUF loader, quant dequant, tokenizer/chat template/GBNF, mtmd, sampling, MTP; prune unused architectures at build; add Gemma 4 fast paths: fused QKV/QK-norm/RMSNorm, fused gate/up GeGLU, optimized batch-1 Q4_K/Q4_K_XL Vulkan GEMV, SWA ring buffer + KV-share pointers, PLE lookup prefetch, MTP verify loop, chunked prefill/prompt cache; link into Fredo via local FFI crate instead of upstream `llama-cpp-4` | Fastest credible "custom engine"; keeps all needed functionality (including vision+audio, MTP, grammar); could beat 83.8 toward 100+ tok/s; all code stays Vulkan-only/in-process; can upstream pieces | Fork maintenance vs upstream; `llama-cpp-4` crate wrapper must be replaced/extended for new APIs; Vulkan shader work and numerical parity checks; Windows/payload rebuild; still bounded by memory bandwidth (~137 tok/s) | **Conditional next step** after A: weeks–months for a focused fast path; high correctness/contract overlap with existing engine |
| **C. Strata-style from-scratch in-process Vulkan engine** | New C++/Rust engine just for Gemma 4: own GGUF/quant loader, Vulkan compute shaders, Gemma 4 graph, KV/SWA/PLE/MTP, tokenizer, chat template, grammar, sampler, vision+audio mmproj... | Total control; can fuse everything for the exact graph; no upstream abstraction; potential best memory layout/exact scheduling | Huge scope: quant kernels (Q4_K_XL, Q4_0 etc.), Vulkan FlashAttention/QK-norm/RMSNorm/GEMV, multimodal audio/vision, tokenizer/grammar, MTP, sampling; correctness/parity across GPU vendors; person-years of work and long-term maintenance; Fredo payload/runtime gates; no reason to think it beats fork B enough to justify | **No near-term.** Equivalent to writing a new llama.cpp subset + Vulkan backend for one model |
| **D. Adopt Strata or its model packs** | Ship/run Strata engine as a separate service, use its Qwen4 packs or add Gemma 4 to it | Mature (68.5k stars, multi-model, multi-backend), expert/PLE offload, chunked prefill, MTP; MIT | No Vulkan backend; separate server process/HTTP API (violates in-process/no-sidecar); no Gemma 4, no audio, no Fredo streaming/grammar/manifest integration; CUDA/HIP/SYCL/Metal code doesn't transfer to Vulkan; 25–30 GB class Qwen4 packs vs our 3.7 GB companion; contract/security/update burden | **Not compatible as-is.** Could only use ideas (chunked prefill, prompt lookup, MTP verify, cache reuse) or maybe upstream-independent plumbing; not the engine |
| **E. Build on another Rust inference stack (candle/burn/mistral.rs/wgpu)** | Use a higher-level Rust engine with Vulkan/wgpu backend; add Gemma 4 support/patch | Rust-native, some have Vulkan/wgpu; less C++ FFI | Most lack GGUF Q4_K_XL/important quant kernels, mtmd audio+vision, MTP, grammar, KV-sharing; performance likely below llama.cpp Vulkan; would still need model-specific kernels and long-term ownership | **Not better than B** for this model; possibly useful for small experiments only |

---

## 4. What a Gemma 4-specialized engine would actually implement

Gemma 4 E2B is unusually friendly to specialization:

- **Fixed small graph**: 35 layers, hidden 1536, 8 Q heads, **1 KV head**, local head dim 256 (28 layers, window 512), global head dim 512 (7 layers), 20 KV-shared layers with double-wide MLP (6144→12288), vocab 262,144, PLE 35×262,144×256 (sparse lookup per layer), Q4/Q4_K_XL quantized weights, native 4-layer MTP drafter.
- **Batch-1 single-user** in Fredo: no paged attention/batching scheduler needed beyond one request at a time (maybe prefill chunking).
- **Potential fusions/optimizations**:
  - persistent batch/sampler/grammar objects; avoid per-token allocation or graph rebuild;
  - fused RMSNorm + QKV projection (and QK-norm on the 1 KV head / 8 Q heads), fused GeGLU gate/up, fused output logits only when needed (softmax cap 30);
  - batch-1 GEMV shaders for Q4_K/Q4_K_XL with weight layout tuned for 1 token (and prefill GEMM for chunks);
  - KV cache: 7 global layers (head dim 512, 1 KV head) + SWA ring buffers (512 tokens) for local layers + shared pointers for 20 layers; preallocate only needed regions; avoid double allocation;
  - PLE lookup batching/prefetch (35 small row gathers per token; can overlap with compute) and safe quantized row layouts;
  - attention fast path: local window 512 mask/fused, global pp-RoPE (0.25) + partial RoPE; maybe QSA later;
  - MTP verify loop (draft 2–3, verify in one target pass) and prompt-cache reuse (conversation resume; `hold`/`RESUME`-like);
  - mmproj: keep llama.cpp's mtmd vision+audio path or port only if needed (audio 305M USM Conformer + vision 150M ViT; more than enough work for a separate track).

These are real improvements, but note: most are already in llama.cpp (which is why reference hits 83.8). The custom fork's gain is **tuning for one graph + batch-1 + Windows/Vulkan**, not creating new algorithmic capability.

---

## 5. Recommended path — staged and gated

### Stage 0 — diagnose the 22× in-process gap (days, do now)

Before writing an engine, run a like-for-like comparison on the 3060:

1. **Same conditions**: same manifest files, same prompt (e.g., 35-token completion and one fixture), same greedy/temp sampling, no grammar/audio, same `ctx_size`, mmap off; measure prefill and decode separately.
2. **Memory pressure check**: at 131k, memory breakdown is model 2.83 GB + context 2.42 GB + compute 4.84 GB ≈ 10.09 GB vs ~10.6 GB free. Test `ctx_size` 8k/16k/32k/64k/131k on both stacks; check `memory_breakdown()` and whether any layers/ops fall back to CPU. A large preallocated context/compute scratch near the 12 GB ceiling is a prime suspect for the 3.5 tok/s.
3. **Per-token overhead check**: profile tokenization, sampler construction, grammar update, `LlamaBatch` allocation, `llama_decode` time, GPU/CPU sync, detokenization; compare with llama-server b10689 Vulkan. Check whether the in-process engine offloads all layers to Vulkan and uses the same quantized KV/flash-attn/config.
4. **Decision gate**:
   - If fixing config/call pattern gets in-process to ~60–80+ tok/s: **stop**; no custom engine needed. Ship the fix and keep focusing on post-training/size.
   - If in-process reaches a ceiling well below reference (e.g. <40 tok/s) because of crate/llama.cpp generic overhead: proceed to Stage 1.

### Stage 1 — model-specialized llama.cpp fork (weeks–months, only if gated)

- Freeze a known-good llama.cpp revision; keep GGUF/quant/mtmd/tokenizer/sampling/grammar/MTP; build only Vulkan + needed architectures; replace generic dispatch with a Gemma 4 fast path; link into `applications/llm_server` via a local FFI wrapper (or upstream changes plus crate bump).
- Start with the cheapest high-impact path: persistent batch/decode loop + fused Gemma 4 ops + KV/SWA layout + PLE prefetch; then measure. Numerical parity checks (logits/top-1 on golden prompts, fixtures 7/7, dense vision, audio), Vulkan-only/no-TLS/in-process gates, payload manifest.
- Estimate: a competent C++/Vulkan engineer for the focused fast path is weeks–months; a full custom engine (Stage 2) is a different order of magnitude.

### Stage 2 — Strata-style engine (only as a long-term research bet)

- Only if Stage 1 is insufficient and Fredo chooses to own an inference engine long-term.
- Reuse llama.cpp's GGUF/ggml/tokenizer/mtmd rather than rewriting; build a model-specific Gemma 4 Vulkan graph/runtime; Strata's CUDA/HIP/SYCL/Metal kernels do **not** transfer to Vulkan, and its multi-model catalog/expert offload is not what E2B needs.
- Maintenance cost: ongoing numerical parity, quantization formats, vision/audio, MTP, GPU drivers, Windows packaging, security/TLS gates. Strata's 12,973 commits / multi-backend coverage shows the scale.

---

## 6. Bottom line

- **A Strata-like custom engine is technically possible but is not the next step.** Strata is a large multi-model, multi-backend server engine (CUDA/HIP/SYCL/Metal, no Vulkan), and its 3060 magic is memory-hierarchy offload for 35B-class MoE models + a 28.8 GB N-gram table; Gemma 4 E2B is a 2.62 GB dense model that fits in VRAM and already uses KV-share/SWA/MTP/PLE.
- **Our own roofline says ~137 tok/s is the theoretical ceiling**; reference llama.cpp Vulkan already gets **83.8 tok/s**; in-process gets **3.5–3.9 tok/s**. So the first engine work is a diagnostic/config fix, not new kernels.
- **If a custom engine is still warranted after fixing that gap, the right form is a Gemma 4-specialized fork of llama.cpp/ggml** (Vulkan, in-process, keeping GGUF/mtmd/MTP/grammar), not a from-scratch engine or Strata adoption.
- **Gate:** a fork is only justified if Stage 0 shows a real in-process ceiling far below reference, and the fork's measured decode improvement over reference (~84 tok/s) is material (e.g. +20–30%) without regressing fixtures/audio/vision or the contract.

---

## Sources

- `https://github.com/Niko1221/Strata` — README (models, packs, hardware, install), `docs/HOW_IT_WORKS.md` (GPU/RAM/SSD split, expert cache, PLE, MTP/prompt lookup, chunked prefill), `AGENTS.md` (engine/backends/parts, version, checks, cleanroom rules), `docs/` (Meta, Qwen4 packs 11.49/22.64/28.08 GB, Compact/Balanced/Ultra).
- Fredo repo: `apps/tauri/src-tauri/src/applications/llm_server/engine/decode_path.rs` (`SHIPPED_DECODE_PATH = Plain`, R2-mmap-off 3.55 tok/s; reference 83.8), `applications/llm_server/engine/thread.rs` (`kv_cache_types_with`, `build_context_params`), `Cargo.toml` (`llama-cpp-4 = 0.11.0`, Vulkan/mtmd/ggml/dynamic-link, `LLAMA_OPENSSL=OFF`), `.opencode/tests/companion/engine-baseline.json`, `research/spikes/3237-quantized-kv-cache.md` (memory breakdown at 131k), `research/51-companion-architecture-surgery.md` / `research/52-qwen4-deepseek-gemma4-transfer.md`.
- Qwen4 3060 recipe: 0xVirlx `qwen4-35b-a3b-rtx3060-12gb` README (Strata compact: 14.47 GiB IQ3_XXS experts, 10.7 GiB PLE on SSD, 96% experts in VRAM, q4_0 KV 9.4 GiB at 1M, one resident session).
- Gemma 4 E2B config (`google/gemma-4-E2B-it/config.json`): 35 layers, hidden 1536, 28 sliding + 7 full, 1 KV head, head dims 256/512, 20 KV-shared layers, sliding window 512, PLE dim 256, vocab 262144, max_position_embeddings 131072.
