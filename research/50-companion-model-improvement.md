# 50 — Improving Fredo's companion LLM: model and serving options (Dec 2026)

**Type:** research report (no code changes).
**Question:** Fredo's companion runs Gemma 4 E2B. Given LLM architecture/science advances through late 2026, what can actually improve it — and under what constraints?

---

## TL;DR

1. **Fredo's companion is already a late-2026 stack, not an old one.** Gemma 4 E2B (Mar 2026) is the current small trimodal Gemma, and the engine already runs it as QAT `Q4_K_XL` on llama.cpp 0.8.0-dev with `mtmd` (vision + audio), 131k context, and a Gemma4-native MTP drafter. The shipped decode policy is **plain + mmap off** (Spec #3281 measurement: speculative MTP lost on the fixture set), so the "upgrade" space is narrower than it looks.
2. **The single biggest observed number is not model choice — it is engine vs. reference speed.** Same host, same model: external `llama-server` b10689 (Vulkan) measured ~84 tok/s decode; the in-process engine's committed baseline measures ~3.5–3.9 tok/s pooled on the fixture harness. Not like-for-like (different prompts/templates/completion lengths), but a >20× delta deserves a direct A/B before any model swap.
3. **No candidate is a drop-in replacement for Gemma 4 E2B.** Every alternative loses at least one contract property: audio input (Qwen3.5-2B, MiniCPM-V 4.7 1B), 128k context (LFM3-Omni-2B: 32k only), engine support (`mtmd` audio, MTP, `gemma4-assistant` coupling), license, or size/speed.
4. **Lowest-risk quality lever: Gemma 4 E4B.** Same architecture family, same trimodal modalities, same MTP drafter, same Apache-2.0 license, same engine code — only manifest/size/speed change. Already the model behind the maintainer's reference `.bat`.
5. **Highest-upside bets to watch:** LFM3-Omni-2B (adds **speech output/TTS** and stronger ASR/OCR, but 32k ctx + non-reasoning + LFM license + drafters not yet in llama.cpp), Qwen3.5-2B (best text/agentic at ~2B, 262k ctx, Apache-2.0, MTP — but no audio), and **Qwen4 small dense** (0.5B–3B announced Dec 2026; only 35B-A3B open so far).
6. **Recommendation:** run a measurement spike on E4B (manifest override + `fredo companion score`), tune the serving layer on the same model, and re-evaluate a model swap only if a candidate that keeps audio+128k+Apache-2.0 emerges (or if voice/TTS becomes a product goal).

---

## 1. What Fredo ships today (pinned contract)

Grounded in the repo, not the marketing pages.

| Property | Shipped value | Source |
|---|---|---|
| Model | `gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf` — 2,620,370,976 B | `infrastructure/companion/models.rs` |
| Vision + audio projector | `mmproj-BF16.gguf` — 986,833,728 B | same |
| MTP drafter | `MTP/mtp-gemma-4-E2B-it-Q4_0.gguf` — 59,235,648 B | same |
| Source / pin | `unsloth/gemma-4-E2B-it-qat-GGUF` @ `66a399f6…` ; subdir `gemma-4-e2b-it-qat` | same |
| License | Gemma 4 — Apache-2.0 | Google / HF card |
| Runtime | in-process `llama-cpp-4 0.11.0` (llama.cpp **0.8.0-dev**, b12032-ish), features `vulkan, mtmd, openmp, ggml, dynamic-link` | `apps/tauri/src-tauri/Cargo.toml:171` |
| GPU backend | **Vulkan only** (no CUDA); no TLS in payload DLLs; no sidecar/subprocess | `docs/ENGINEERING_RULES.md` |
| Context / sampling | 131,072 ctx · temp 1.0 · top-p 0.95 · top-k 64 · threads 6 / batch 12 · max_tokens 1024 | `applications/llm_server/engine/sampling.rs` |
| Decode path (shipped) | **Plain, mmap off** — `SHIPPED_DECODE_PATH` (`DecodePath::Plain`); MTP speculative loop exists behind the `decodePath` lever only | `engine/decode_path.rs`, `.opencode/tests/companion/engine-baseline.json` |
| Modalities | text · image (vision, `capture_screen_region`) · audio (`input_audio`, ≤30 s clip) | `engine/multimodal.rs`, `infrastructure/voice/state.rs` |
| Voice input | **Model-audio only.** The old local sherpa path was deleted; a model without audio input has no STT fallback (`ModelAudioUnsupported`) | `lib.rs:925-940`, `voice/state.rs` |
| MTP coupling | `MtpSession` pairs a target + draft context via `ctx_other`; draft is `gemma4-assistant` arch, `nextn_predict_layers=4`, `MTP_N_DRAFT_MAX=2`, `p_min=0` | `engine/mtp.rs` |
| Consumer contracts | chat · skills · Doom plan JSON schema · installed-apps security check one-shot JSON schema (60 s timeout) · voice | `companion/skills.rs`, `one_shot.rs`, `doom_decision.rs` |
| Scoring harness | `fredo companion score --report`; 7 fixtures (text-chat, skill-open-app, schema-doom-plan, vision-screen-text, vision-dense-text, audio-clip, long-prompt-recall); baseline **7/7** | `.opencode/tests/companion/` |
| Measured baseline (RTX 3060 / Ryzen 5 3600) | in-process shipped plain: **~3.5–3.9 tok/s** pooled decode, ~857–1,900 tok/s prefill, 7/7 fixtures; `llama-server` b10689 Vulkan reference: **83.8 tok/s** decode (35 tok completion, raw prompt) | `engine-baseline.json` |
| Prior tuning decisions (all kept status quo or picked plain) | quantized KV cache declined (prefill floor); sampler order default kept; flash-attn Auto kept; MTP depth variants lost; R2-mmap-off shipped | `research/spikes/`, `.opencode/tests/companion/*decision*` |

### What a candidate must satisfy to replace it

- **Modalities:** text + image + **audio input** (no local STT fallback exists).
- **Context:** 131k desired (contract; could be re-cut but that is a product decision).
- **Runtime:** GGUF loadable by `llama-cpp-4 0.11.0` (or a justified crate bump), `mtmd` projector, Vulkan-only, in-process single thread, no TLS imports.
- **Structured output:** JSON-schema/grammar-constrained turns (Doom plan, security check, skills) must stay reliable via the GGUF chat template.
- **Footprint/licence:** download size in the ~3.5 GB class (or justified), permissive licence (Apache-2.0 / Gemma terms), reproducible pinned revision + SHA-256.
- **Harness:** ≥ baseline on the 7 fixtures, no regression on tool-calling / schema / audio / dense-vision.

---

## 2. What changed in the landscape (2026)

Architecture and science directions that are now shipping in small open models:

- **Native MTP / draft heads shipped with the model.** Qwen3.5-2B (MTP-trained), Gemma 4 (E2B/E4B), MiniCPM-V 4.7 (DSpark speculative heads), LFM3 (DFlash/DFlash2 drafters). Speculative decoding is becoming a model artifact, not a runtime trick — but each drafter architecture is model-specific (`gemma4-assistant` needs `ctx_other`, Qwen/other MTP drafters differ).
- **Hybrid linear-attention backbones.** Qwen3.5 (Gated DeltaNet + Gated Attention) and LFM3 (tri-hybrid) reach much longer context / cheaper prefill per parameter than dense softmax transformers. Qwen3.5-2B ships 262,144 native context.
- **Omni-modality in one small model.** Gemma 4 E2B/E4B are trimodal (text/vision/audio) with a 305M audio encoder + 150M vision encoder. LFM3-Omni-2B goes further: text/vision/video/audio **in and 24 kHz speech out** (built-in TTS/codec).
- **Extreme OCR / GUI grounding in tiny vision models.** MiniCPM-V 4.7 1B (ScreenSpot ~68 vs E2B ~20 per vendor cards) and Qwen3.5-2B (OCRBench ~84.5 vs E2B ~73).
- **Block-diffusion / draft transformers.** llama.cpp v0.8.0 (Oct 2026) added a DFlash draft transformer and speculative checkpointing; vendor claims up to ~4.5–6×, but public-runtime support for LFM3's DFlash2 checkpoints is still landing.
- **QAT + UD quant releases** (unsloth, etc.) — Gemma 4 E2B already uses them; Qwen3.5 has MTP GGUF sets (unsloth).
- **llama.cpp v0.8.0 runtime surface:** realtime voice endpoint, `/tts`, LFM3/LFM3-Omni support, speculative checkpointing, MTP `--spec-type draft-mtp`. The shipped crate bundles 0.8.0-dev, so a crate bump is plausible (verify API stability + payload rules).

### Candidate landscape (vendor-reported figures; verify on our harness)

| Candidate | Released | Modalities | Ctx | Licence | ~Footprint | Drafting | Key strength | Gap vs Fredo |
|---|---|---|---|---|---|---|---|---|
| **Gemma 4 E2B** (current) | Mar 2026 | T+I+A | 128k | Apache-2.0 | 2.6 GB + 0.99 GB mmproj + 59 MB MTP | Native MTP (`gemma4-assistant`) | Balanced trimodal small; already integrated | Baseline |
| **Gemma 4 E4B** | Mar 2026 | T+I+A | 128k | Apache-2.0 | ~2× E2B (Q4 ~4.7 GB total) | Native MTP (`gemma4-assistant`) | Better quality: VoiceBench 72.9 vs 63.3, tool-calling 72.4 vs 55.6 (vendor) | ~2× download, roughly half decode speed |
| **Qwen3.5-2B** | Feb 2026 | T+I+V (**no A**) | 262k | Apache-2.0 | Q4_K_M ~1.3 GB + mmproj ~668 MB | MTP-trained (unsloth MTP GGUF) | Strong text/reasoning/OCR (~84.5 OCRBench) + tool calling; hybrid Gated DeltaNet | **No audio input** (kills voice without new STT); different MTP pairing/drafter; sampler recs differ (top_k 20, presence_penalty 1.5–2.0); thinking mode can loop at 2B |
| **LFM3-Omni-2B** | Oct 2026 | T+I+V+A in; **speech out** | **32k** | LFM Open Licence v1.0 (free < $10M rev) | small (~2B) | DFlash2 drafters (up to 4.5× claim) | Omni-modal + TTS; ASR WER 6.36 vs E2B 8.26; DocVQA 92.5, OCRBench 806 (vendor) | **32k ctx** vs 131k; non-reasoning; licence revenue cap; DFlash2 not yet broadly in llama.cpp; no MTP parity; audio tool-calling 52.2 vs E2B 55.6 |
| **MiniCPM-V 4.7 1B** | 2026 | T+I+V (audio tied to MiniCPM-o line) | 262k | Apache-2.0 | ~1.55B | DSpark heads | Best-in-class OCR / GUI grounding / compression | Audio unclear/absent for V line; not trimodal; swap loses voice & MTP wiring |
| **Qwen3.8-2B-Distill** | 2026 | T+I (distill into Qwen3.5-2B arch) | 262k | Apache-2.0 (base) | ~1.3 GB Q4 | inherits Qwen3.5 MTP? | Large reasoning gains over Qwen3.5-2B (vendor: GSM8K +0.31) | Third-party distillation, unverified, no audio; not a first-line bet |
| **Qwen4 dense 0.5B–3B** | announced Dec 2026 | T+I+V (MoE 35B-A3B multimodal) | 128k–1M (family) | Apache-2.0 | TBD | MTP drafter GGUF | Newest family; on-device orientation | **Only 35B-A3B open as of Dec 23 2026**; small dense sizes not yet released — watch |
| **Gemma 5** | — | — | — | — | — | — | — | No release found as of Dec 2026 |

Notes:
- Vendor benchmark numbers are not comparable across vendors and none have been measured on Fredo's fixtures. Treat them as directional only.
- MiniCPM-V 4.7 1B input modalities are listed as Text/Image/Video on model aggregators; audio/speech is the MiniCPM-o line — assume **no audio** until proven.
- LFM3-DFlash2 support claim conflict: llama.cpp v0.8.0 added DFlash draft-transformer support, but reporting says public runtimes do not yet run the native LFM3-DFlash2 checkpoints. Treat LFM3-Omni running *without* drafter speedup as the realistic baseline.

---

## 3. Options

### A. Same-family upgrade — Gemma 4 **E4B** (lowest risk)

**What changes:** only the manifest (`models.rs`: 3 file specs, sizes, SHA-256, subdir/revision), setup download size, and docs. Same architecture family (`gemma4` + `gemma4-assistant` drafter), same trimodal `mmproj`, same chat template, same JSON-schema path, same MTP code, same Apache-2.0 licence, same Vulkan-only engine. The repo already references E4B paths in the reference `.bat` transcription and the baseline records an "A-e4b not-run" arm.

**Pros:** best quality-per-risk for text, voice and tool-calling; no engine work; zero licence/compliance risk.
**Cons:** ~4.7 GB Q4 model (total set ~6 GB with BF16 mmproj) vs ~3.5 GB; roughly 2× slower decode and heavier prefill on a 12 GB RTX 3060; switches which voice is "supported" (single speaker = Gemma's voice) — E4B is the same voice family though.
**Effort:** S (manifest + docs + harness run).
**Blocks:** none technical; only download-size/storage UX decision.

### B. Model swap — **Qwen3.5-2B** (+ MTP)

**Pros:** noticeably stronger text reasoning/agentic/tool-use and OCR at ~1.3 GB Q4; 262k native context; Apache-2.0; MTP drafter available; hybrid attention likely cheaper long-context prefill.
**Cons / blockers:**
- **No audio input.** Voice mode has no fallback (sherpa deleted); it would return `ModelAudioUnsupported` unless a new STT path or a second model is added.
- MTP wiring is Gemma4-specific (`gemma4-assistant`, `ctx_other`, `MTP_N_DRAFT_MAX`); Qwen3.5's MTP drafter is a different llama.cpp path — needs engine work and re-validation of `llama-cpp-4` surface.
- Recommended sampling differs (top_k 20, presence penalty 1.5–2.0, temp 0.7–1.0); thinking mode can loop in the 2B class; our engine currently has no presence-penalty knob.
- `mtmd` projector size ~668 MB (f16) vs 987 MB — actually smaller; vision quality improves but audio is lost.
- Chat template is Qwen's, not Gemma's — grammar/JSON-schema behaviour must be re-verified on the schema fixtures.

**Effort:** M–L (engine MTP adaptation + sampling + template + manifest + fixtures).
**Verdict:** only if voice is re-scoped (new STT or voice stays on a bundled audio-capable model). Otherwise disqualified today.

### C. Model swap — **LFM3-Omni-2B** (the interesting one for product scope)

**Pros:** the only 2B-class candidate that is **omni-modal including speech output** (TTS), with stronger ASR/OCR than E2B per vendor card, tri-hybrid backbone, small footprint, DFlash2 drafters promising up to 4.5×.
**Cons / blockers:**
- **32k context** — a 4× cut from the 131k contract. Would need a product decision to re-cut `ctx_size` and docs (or accept long-prompt degradation).
- Non-reasoning by design — may hurt the JSON-schema Doom plan / security-check turns, or help latency; unknown.
- **LFM Open Licence v1.0** with a $10M revenue cap — not OSI/Apache; a licence/footer decision for Fredo.
- Drafter/DFlash2 support in the shipped `llama-cpp-4` is uncertain; realistic baseline is no speedup (looks like llama.cpp v0.8.0 can run LFM3/LFM3-Omni, but check the crate's bundled commit and API).
- No MTP parity/engine coupling; requires replacing the MTP path with either plain or DFlash support.
- Audio tool-calling slightly below E2B (52.2 vs 55.6, vendor).
**Effort:** L (engine/runtime bump, manifest, template, audio path — and making a TTS UI if speech-out is to be used).
**Verdict:** worth a separate spike **if** Fredo wants companion speech output or better voice understanding, and can accept 32k ctx + licence terms.

### D. Vision specialist — **MiniCPM-V 4.7 1B**

**Pros:** far better OCR / dense-screen reading / GUI grounding (exactly the `vision-dense-text` and `capture_screen_region` use-cases), tiny (~1 GB), Apache-2.0, DSpark heads.
**Cons:** vision-only (no audio → loses voice); not trimodal; swapping loses MTP; running it *alongside* Gemma (router/specialist) adds a second model set + dispatch logic — a large scope increase.
**Verdict:** consider only as a **second specialist model** if dense-vision fixtures become a priority; not a replacement. Keep `vision-dense-text` fixture as the gate.

### E. Keep Gemma 4 E2B, improve serving (no model swap)

Concrete, measurable, low-risk:

1. **Investigate the in-process vs `llama-server` speed gap (highest value).** Same host/model, ~3.5–3.9 tok/s in-process pooled vs ~84 tok/s reference (different prompts, so not like-for-like, but a >20× gap). Run the reference prompt through the in-process engine and compare `timings` (prefill/decode) + sampler + template + flash-attn/offload logs before touching model choice. If there's a real per-token bottleneck (e.g. sampler chain, no batched verification, KV/FA settings, debug build), fixing it dominates every other lever.
2. **Decode-path policy review.** Shipped default is plain + mmap off (R2-mmap-off, 3.55–3.94 tok/s). The MTP speculative loop was slower on the 7 short fixtures (pooled 161–165 completion tokens; draft overhead not amortised). If chat replies are longer in real use, re-test speculative vs plain on longer generations (e.g. ≥512-token completion fixture) before declaring MTP dead; consider `p_min` / adaptive depth on longer outputs (but keep determinism for scoring).
3. **Crate/runtime upgrade.** `llama-cpp-4 0.11.0` bundles llama.cpp 0.8.0-dev. Check what newer `llama-cpp-4` offers: speculative checkpointing (avoids re-prefill on rejection), MTP improvements, possible `mtmd` audio/vision fixes, LFM3/DFlash. Any bump must preserve Vulkan-only, no TLS, no sidecar, and rebuild the payload manifest.
4. **Prompt/context/sampling hygiene.** Gemma 4 recommended sampling is close to current defaults (temp 1.0, top-p 0.95, top-k 64) — keep. Trim `ctx_size` only if KV memory is a real constraint (quantized KV was measured worse for prefill — do not revisit without new data). Check whether unused reasoning budget is burning tokens on schema/one-shot turns (`one_shot.rs` 60 s timeout; skills already guard "no visible reply").
5. **MTP drafter variants** further: the committed A/B (`mtp-ab-decision.json`) found d2-q4 shipped; finish by keeping `d2-q4`, no re-spend.

**Effort:** S–M; **Risk:** low; **Payoff:** potentially large (speed) without changing quality contract.

### F. Portfolio / routing (keep E2B + add one)

Route by turn type: e.g. keep Gemma 4 E2B for voice (audio) and text chat, add MiniCPM-V 4.7 1B for dense-screen OCR, add a TTS engine if speech-out matters. **Cost:** two model sets, two download paths, routing layer, memory management on one GPU. Only worth it if a single model can't hold the contract; note the whole point of E2B's trimodality is to avoid this.

---

## 4. Recommended sequencing

| Rank | Action | Why | Cost | Risk |
|---|---|---|---|---|
| 1 | **Diagnose in-process decode slowdown** (reference prompt ↔ engine A/B on same host) | 20× gap on the same model; dwarfs model quality gains for user experience | S | None |
| 2 | **Measure Gemma 4 E4B via manifest override** on the 7 fixtures + longer-chat & tool-call fixtures | Free quality lift within family; no engine code | S–M | Low (size/speed) |
| 3 | **Re-test MTP speculative on long generations** + runtime/crate upgrade audit | Shipped plain was chosen on short fixtures; new llama.cpp features may change the result | S | Low |
| 4 | **Spike Qwen3.5-2B** only if a voice/STT plan exists (or voice stays on Gemma) | Best text/agentic 2B, Apache-2.0, 262k | M–L | Medium |
| 5 | **Spike LFM3-Omni-2B** if speech-out or voice quality is a product goal | Unique TTS/omni; 32k ctx + LFM licence need a decision | L | High |
| 6 | **Watch Qwen4 dense 0.5B–3B release** (announced Dec 2026) | Newest on-device family; no small weights yet | — | — |
| 7 | Keep MiniCPM-V 4.7 1B as a **specialist** candidate only | Strong OCR but loses audio/MTP as a full swap | M | Medium |

**Decision bar for any replacement:** passes ≥7/7 fixtures, no regression on structured JSON (schema-doom-plan, security-check), audio voice fixture, dense-vision fixture, tool-calling; download ≤ ~5 GB; licence acceptable; zero new engine payload violations (Vulkan-only, no TLS, no sidecar); measured prefill/decode within an agreed factor of current.

---

## 5. How to evaluate without committing code

The repo already provides the seams:

- **Manifest override:** SettingsStore key `model_manifest_path` (whole-manifest JSON override, size-only verification allowed) — used by tests; lets a candidate model set live under a separate subdir with no `models.rs` edit.
- **Models dir env:** `FREDO_COMPANION_MODELS_DIR` points the harness at a manifest-shaped directory.
- **Score harness:** `fredo companion score --report <path>` runs the 7 fixtures; compare JSON to `.opencode/tests/companion/score-baseline.json` (pass/fail, TTFT, decode tok/s, acceptance, prefill).
- **Existing levers:** `FREDO_COMPANION_TEST_DECODE_PATH`, draft depth, mmap, ubatch — keep them for isolation; do not add a *runtime* auto-fallback on model failures (the engine deliberately has no failure-driven branch from speculative → plain).
- **Host pin:** use the same RTX 3060 / Ryzen 5 3600 host as `engine-baseline.json` (repeat ×3, worst-beats-best noise band).

**Fixtures to add for a fair model comparison:**
- a long-generation chat (>512 tokens) to judge decode policy (plain vs MTP) and reasoning behaviour;
- one or two **tool-calling / JSON-schema** turns mirroring `doom_decision.rs` and `one_shot.rs`;
- an **audio input** fixture (already `audio-clip`) and a spoken-instruction fixture;
- a dense-screen OCR fixture (already `vision-dense-text`) with stricter text assertions;
- a 64k–128k long-prompt recall case (already `long-prompt-recall`, extend to contract max) for candidates with different context limits.

**If a swap is chosen, repo touchpoints:**
- `infrastructure/companion/models.rs` (file specs, `MODEL_SUBDIR`, `MODEL_REVISION`, SHA-256);
- `applications/llm_server/engine/mtp.rs` (draft pairing — Gemma4-specific today) or removal if plain-only;
- `applications/llm_server/engine/sampling.rs` & `chat_format.rs` (template-driven, but verify sampling/presence-penalty);
- `applications/setup` download flow + docs (`docs/SETUP.md`, `docs/FAQ.md`, `docs/CLI_GUIDE.md`);
- `.opencode/scripts/payload-manifest.json` if the runtime crate changes; `Cargo.toml` feature/metadata gates (`LLAMA_OPENSSL=OFF`, Vulkan-only);
- fixtures/baseline records under `.opencode/tests/companion/`.

---

## 6. Open questions / to verify next

1. Why is in-process decode ~20× slower than `llama-server` on the same host/model? (Prompt/template differences vs real engine bottleneck — measure directly.)
2. Does `llama-cpp-4` >0.11.0 expose Qwen3.5 MTP, LFM3/DFlash, and newer `mtmd` audio APIs? What is the bundled llama.cpp commit and payload delta?
3. Gemma 4 E4B QAT GGUF exact sizes/hashes (unsloth `gemma-4-E4B-it-qat-GGUF`) — confirm pinned revision, total download, and expected decode on the 3060.
4. MiniCPM-V 4.7 1B: any audio input in the V-line `mmproj`? (aggregators say Text/Image/Video only — treat as no).
5. LFM3-Omni-2B: does llama.cpp v0.8.0 run it without drafters, what is its real context ceiling (32k hard?), and is DFlash2 support anywhere near the `llama-cpp-4` crate?
6. Qwen4 dense 0.5B–3B: release timing, modality set, licence, MTP artifact availability.
7. Whether any future candidate ships **audio input + ≥128k context + Apache-2.0 + GGUF/mtmd** as a single small model — the exact Gemma 4 E2B/E4B niche. As of Dec 2026 none does.

---

## 7. Sources

- Repo: `apps/tauri/src-tauri/src/infrastructure/companion/models.rs`; `apps/tauri/src-tauri/src/applications/llm_server/engine/{sampling.rs,mtp.rs,multimodal.rs,decode_path.rs,reference_config.rs,thread.rs}`; `apps/tauri/src-tauri/src/infrastructure/voice/state.rs`; `apps/tauri/src-tauri/src/lib.rs:919-940`; `.opencode/tests/companion/{engine-baseline.json,score-baseline.json,mtp-ab-decision.json,reference-launch.json}`; `research/spikes/{2897-model-audio-feasibility.md,3237-quantized-kv-cache.md}`.
- Web (Dec 2026): Gemma 4 family & technical report (`arxiv.org/html/2607.02770v1`), `huggingface.co/google/gemma-4-E2B`; `huggingface.co/unsloth/Qwen3.5-2B-MTP-GGUF`; `huggingface.co/blog/qwen4`; `huggingface.co/LiquidAI/LFM3-1.7B-DFlash2` & `LFM3-VL-2B-DFlash2`, `huggingface.co/blog/LiquidAI/lfm3-dflash2`; `openbmb.cn/docs/en/models/minicpm-v/minicpm-v-4.7`; `github.com/ggml-org/llama.cpp` v0.8.0 release notes / PR #22673 (`--spec-type draft-mtp`); `docs.rs/llama-cpp-4/0.11.0`; `empero-ai/Qwen3.8-2B-Distill-GGUF`; vendor/aggregator pages for Qwen4, MiniCPM-V 4.7 1B, LFM3-Omni-2B.
