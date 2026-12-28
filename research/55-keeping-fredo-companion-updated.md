# 55 — Keeping Fredo Companion updated: model radar, adoption gate, and own-model loop

**Type:** research / operating plan (no product code changes).
Companion to #50–#54 (model landscape, architecture surgery, Qwen4/DeepSeek transfer, engine options).

**Question:** Small language models feel stagnant; how do we keep Fredo's companion current without chasing every release?

**Short answer:** the supply of small models is NOT stagnant — 2026 shipped a steady stream of 1–4B models and on-device research. What is scarce is a model that is **companion-ready for Fredo's exact slot**: ≤ ~4.5B active, text + **image + audio**, tool/skill calling, JSON/reasoning, GGUF + llama.cpp + mtmd, in-process Vulkan, 12 GB GPU, Apache/MIT. So the answer is a repeatable pipeline: **Radar → Gate → Adopt/Recipe → Own model**, with the evaluation harness as the constant and the base model as a swappable input.

---

## 1. Reality check — small-model supply in 2026 (what actually came out)

Sampled from public sources in Dec 2026 (verify licenses/artifacts at adoption time):

| Family | Sizes | Inputs | Context | License (per source) | Notes |
|---|---|---|---|---|---|
| **Gemma 4 E2B / E4B** (Google) | 2.3B / 4.5B effective | text, image, **audio** | 128K | Apache 2.0 | Current base; most complete multimodal small model for us |
| **Qwen3.5 Small Series** (Alibaba, Mar 2026) | 0.8B / 2B / 4B / 9B | text, image, video (native multimodal) | 262K | Apache 2.0 | 4B pitched as lightweight-agent base; GDN hybrid already in llama.cpp |
| **LFM3** (Liquid AI, Oct 2026) | 1.7B; VL-2B, Audio-2B, Omni-2B | text / vision / audio / omni | 256K (1.7B) | LFM Open License (verify: commercial limits by company size) | Ships GGUF/MLX/ONNX; Audio-2B: speech in/out 18 languages, tool calling; Omni-2B = vision+audio |
| **MiniCPM5** (OpenBMB) | 1B / 2B | text | 128K | Apache 2.0 | Agents/tool calling; MiniCPM-V 4.7 for vision; MiniCPM-o 4.5 9B omni |
| **Granite 4.2** (IBM, Aug 2026) | 3B | text | 128K | Apache 2.0 | Text-only |
| **Aion 1.0** (Microsoft, Nov 2026) | 2.3B | text | 32K | MIT | Text-only, short context |
| **Nanbeige 4.3** (Dec 2026) | 3B non-embedding | text | 512K+ | Apache 2.0 | Agent work, long context |

Research is equally active — examples from 2026 alone:

- **Small Language Models: A Survey…** (Nov 2026): at small scale the binding constraint is **data policy**, not architecture; efficiency methods validated on large models transfer by extrapolation, not demonstration.
- **QAD — Quantization-Aware Distillation for 4-Bit On-Device LMs** (NeurIPS 2026): Q4_0 recovers most PTQ loss at same file format/size/kernels.
- **LC-QAT** (2026): data-efficient 2-bit vector-quantization QAT.
- **MF-QAT** (Dec 2026): one checkpoint covering multiple precisions.
- **MNN-Pocket-0.3B** (Nov 2026): SFT + multi-teacher on-policy distillation + QAT for 0.3B deployment.
- **Post-Training on the Clock** (Dec 2026): one consumer GPU, hours; SFT + GRPO + on-policy distillation on a 0.5B model — combined approach best for exact tool-call accuracy; distillation could hurt no-call/irrelevance behavior.
- On-device kernel / prefetch / NPU deployment work (AquaPIC, eTorch-QNN, LBLLM) continues.

**Implication:** new candidates WILL keep arriving. The problem to engineer around is the **narrow companion slot + cost of testing + risk of regressions**, not a lack of models.

---

## 2. The four loops

```
RADAR (discover)  ->  GATE (measure)  ->  ADOPT (swap or fine-tune)  ->  OWN MODEL (Fredo tune)
      ^                                                                          |
      +------------------- feedback from failures / telemetry ------------------+
```

### Loop A — Gate first (the constant)

Nothing about the base model is stable, so the **harness is the product**. Build/keep one command that measures any candidate:

1. **Quality:** companion fixtures 7/7; held-out companion prompts; telemetry-derived failure cases (schema, tool args, honesty, voice replies); Doom plan schema validity; long-context recall.
2. **Skills/tools:** exact skill-call accuracy (name + arguments), no-call behavior, no fabricated action claims.
3. **Multimodal:** `audio-clip`, `vision-screen-text`, `vision-dense-text` (audio is a hard contract).
4. **Performance:** decode tok/s, prefill tok/s, time-to-first-token, memory at 131k/64k on the 3060; MTP acceptance on long replies.
5. **Size:** download bytes, GPU bytes, disk; manifest hash.
6. **Licensing/packaging:** Apache/MIT or acceptable terms + NOTICE; GGUF arch supported by the pinned llama.cpp/`llama-cpp-4`; mmproj/mtmd; chat template; tool-calling template; no TLS/network side effects.

Use the existing **`model_manifest_path` override** to point the app at a candidate without code changes; record the result in a scoreboard. A candidate that cannot run under the current engine (new architecture, no ggml support, missing mtmd audio) is "blocked on engine", not "bad model" — park it on the radar with the blocker named.

**Scoreboard template** (one row per candidate, append-only):

| Date | Candidate / artifact | Params / size | Inputs | License | Engine support | Fixtures | Held-out | Audio/Vision | Decode / prefill (3060) | Peak GPU | Verdict / blocker |
|---|---|---|---|---|---|---|---|---|---|---|---|

Gate rule: **no swap without passing the gate**; keep the current manifest as fallback; one model change at a time.

### Loop B — Radar (discover cheaply)

- **Hugging Face:** trending/new models filtered to ≤ ~5B, `GGUF` available, license Apache/MIT; follow orgs: `google`, `Qwen`, `LiquidAI`, `openbmb`, `HuggingFaceTB`, `microsoft`, `ibm-granite`, `meta-llama`, plus quantizers (`unsloth`, `bartowski`).
- **Runtime readiness (the real gate):** `ggml-org/llama.cpp` releases + PRs/issues for `mtmd` audio/vision, new architectures, quantized mmproj, MTP/speculative; `llama-cpp-4` crate releases; `unsloth` quants (new QAT/low-bit formats).
- **Research feed:** arXiv `cs.CL`/`cs.LG` small-LM + on-device + distillation + QAT; HF Daily Papers; ACL/EMNLP/NeurIPS/ICLR/MLSys/ENLSP small-model tracks; a 15-minute monthly skim is enough — most papers become one-line "watch/ignore".
- **Leaderboards:** Open LLM Leaderboard, Artificial Analysis, LMArena small, open vision/audio leaderboards.
- **Community:** r/LocalLLaMA, HF blog, Unsloth/Qwen/Google/Liquid release notes.
- **Cadence:** 30–60 min monthly scan → update a `research/companion-model-radar.md` candidate table (name, size, inputs, license, engine support, blocker); quarterly 2–4 candidate bake-off through the Gate; ad-hoc when Gemma 4 / Qwen / LFM / llama.cpp ships something relevant.

**Your own signal is telemetry** (consented): recurring companion failures are the requirements for the next model or tune.

### Current shortlist to gate next (from this scan)

1. **Gemma 4 E4B** — same family/stack, biggest cheap quality step (4.5B effective, 128K, text/image/audio, Apache 2.0). Watch download size (~2× E2B) and 12 GB VRAM at 131k; check llama.cpp/Unsloth quantized artifacts.
2. **Qwen3.5-2B / 4B** — strong multimodal agent base, Apache 2.0, 262K; verify whether audio input is supported (public summary says text/image/video) and GGUF quality/engine support.
3. **LFM3-Omni-2B / Audio-2B** — the only other 2B-class family with audio (speech in/out, 18 languages); verify **license terms** (commercial limits) and llama.cpp/mtmd support for audio + GGUF artifacts.
4. **MiniCPM5-1B/2B** — text-only, Apache 2.0; candidate for a tiny text-only companion or as a distillation student; would need separate ASR/vision if used as full companion.
5. **Granite 4.2 3B / Aion 2.3B** — text-only, permissive; watch, not companion candidates as-is.

---

## 3. Loop C — Adoption recipe (make any base adoptable)

Keep the data/eval layer **base-agnostic** so a new base is a re-run, not a new project:

1. **Dataset spec (persistent):** system persona → user turn → ideal reply/skill call (schema-valid, honest, concise) + refusal/security cases + voice-reply cases + multimodal examples. Sources: fixtures, consented telemetry failures, authored Fredo voice, teacher-generated (OPD) data.
2. **Train:** QLoRA SFT → merge → optional OPD (stronger teacher on student rollouts) → optional GRPO with verifiable rewards (schema, tool args, fixture pass, no-call behavior). One 12–24 GB GPU is enough at 2–4B; per 2026 evidence, combined SFT+GRPO/OPD beats any single method for tool calls — and check no-call regressions.
3. **Compress:** QAD/QAT-style fake-quant fine-tune to the shipping bits (a Q4_0/UD-Q4_K_XL artifact), verify quality vs BF16 and vs base Q4.
4. **Package:** llama.cpp `convert_hf_to_gguf` → quant → own artifact + manifest (pinned revision, size, hash), keep tokenizer/chat template and mmproj, re-verify audio/vision; rename "Fredo Companion N (built on <base>)"; include license/NOTICE; keep previous manifest as fallback.
5. **Optional heads:** own MTP drafter (same schema, `ctx_other`) trained on Fredo-style outputs; later, protocol-first training to remove generic JSON-schema envelopes.

When a new base arrives: run the **same dataset + gate**; if it wins, ship "Fredo Companion N+1"; if not, the old artifact stays.

---

## 4. Loop D — Contribute / influence the blockers

The bottlenecks are upstream, so participating pays:

- **llama.cpp / ggml:** quantized Gemma 4 mmproj support, Gemma 4 MTP, new small-model architectures (Qwen3.5 hybrid, LFM3 omni), mtmd audio paths. File/track issues; test PRs on the 3060; report numbers.
- **Unsloth / quant ecosystem:** request quantized mmproj + QAT variants; share companion eval results.
- **Publish:** your Gate scoreboard + Fredo fine-tune recipe (and later the Fredo Companion model) — small-model practitioners need real on-device audio/vision agent evals, which is still scarce.
- **Upstream research to watch for our levers:** QAD/LC-QAT/MF-QAT (size/quality), multi-teacher OPD and GRPO (smartness), QSA/N-gram PLE only if llama.cpp adds ops.

---

## 5. Practical routine for you

- **Monthly (30–60 min):** scan HF trending + llama.cpp releases + arXiv/HF papers; update the radar table; discard noise.
- **Quarterly (1 day):** pick 2–4 radar candidates; run the Gate on the 3060 via manifest override; update the scoreboard; decide swap / fine-tune / keep.
- **Always:** keep the harness and data spec versioned; never judge a model from a leaderboard alone — companion-readiness is our gate.
- **Near-term actions:**
  1. Record the baseline scoreboard for the current Gemma 4 E2B manifest (fixtures, held-out, audio/vision, decode/prefill, peak memory).
  2. Fix the in-process decode gap (engine) and the avatar-joke request shape — both are independent of model choice.
  3. Gate **Gemma 4 E4B** and **Qwen3.5-2B/4B**; verify **LFM3-Omni-2B** license + audio engine support.
  4. Start the Fredo Companion v0 dataset/training loop (SFT/OPD/GRPO) so the "own model" path exists; then each new base is a re-run of the recipe, not a restart.

---

## Sources (sampled Dec 2026)

- Model announcements/catalogs: Qwen3.5 Small Series (Mar 2026); Liquid AI LFM3 (Oct 2026) + LFM3-Audio-2B/Omni-2B cards; Gemma 4 E2B/E4B cards; MiniCPM5 1B/2B + MiniCPM-o 4.5; Granite 4.2 3B; Aion 1.0 2.3B; Nanbeige 4.3-3B; on-device comparison articles.
- Research: Small Language Models survey (Nov 2026); QAD (NeurIPS 2026); LC-QAT (2026); MF-QAT (2026); MNN-Pocket-0.3B (Nov 2026); "Post-Training on the Clock" (Dec 2026); AquaPIC (Dec 2026); eTorch-QNN (Dec 2026).
- Fredo repo: `research/50`–`54`; `apps/tauri/src-tauri/src/infrastructure/companion/models.rs`; `.opencode/tests/companion/engine-baseline.json`; `model_manifest_path` override.
