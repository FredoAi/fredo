# UI/UX Design for DeepSeek V4.1 Flash

Desk research, 2026-12-02. Scope: what the model *is* forces on the interface — not
general design advice (that lives in `47-agent-ui-ux-anti-slop.md` and
`04-deepseek-v4-model-guidance.md`).

**Evidence tiers:** official DeepSeek docs / HF model card = primary. Benchmark
numbers are the vendor's own; treat them as claims. Anything marked *inference* is
my design reasoning, not a documented model property.

---

## 0. Naming and status (verify before wiring anything)

| Item | Status | Source |
|---|---|---|
| Canonical API name | **`deepseek-flash`** = latest V4.1-Flash | news260910 |
| Latest build | **V4.1-Flash-1017** (2026-10-17) — shorter outputs, faster completion, Pareto improvement on perf/cost | news261017 |
| `deepseek-v4-flash`, `deepseek-v4-flash-vision-exp` | **Retired**; temporarily route to V4.1-Flash | news260910 |
| `deepseek-v4-pro` | **Routes to V4.1-Flash at V4.1-Flash rates** until V4.1-Pro ships — i.e. **there is no pro tier today** | news260910 |
| Weights | MIT, 552B backbone MoE (763B on disk incl. Engram), 1M context | HF card |
| OpenCode | Named official partner: "OpenCode now fully support V4.1-Flash" | news260910 |

The pro-tier disappearance is the most consequential fact on this page for anyone
who previously tiered agents by model (see §5).

---

## 1. Six model properties that are, in fact, UI decisions

| # | Documented property | What it forces in the interface |
|---|---|---|
| 1 | **Continuously controllable reasoning effort, integer 1–100** | The effort control becomes the product's primary quality/cost dial. It cannot be a hidden advanced setting. |
| 2 | **Web search returns citations "in non-thinking mode"**; *Deep Thinking Search* searches and reads pages *during* reasoning, with no stated citation contract | A citation promise that **changes with a mode toggle**. The sharpest trap in this model's surface — see §2.2. |
| 3 | **Asymmetric compute: 8B active params on prefill, 16B on decode**; KV cache 890 B/token (~1/4 of V4-Flash) | **Input is cheap, output is expensive.** Design for large inputs and short answers. Streaming is the product, not a nicety. |
| 4 | **Native multimodal** (vision encoder, interleaved images). DocVQA 95.6, RefCOCO-avg 86.0, Chartography 78.9, MMMU-Pro 56.5 | Documents are a first-class input affordance. Chart reasoning is good-not-best. Abstract visual reasoning is the weakest surface — don't build a product on it. |
| 5 | **Safety checks return "refusal indicators"**; developers remain responsible for content moderation and **AI-generated content labelling** | Refusal is a *designed state*, not an error. Labelling is a compliance element in the UI. |
| 6 | **Harness-sensitive quality**: same weights, Terminal-Bench 2.1 — DSH Minimal 90.6, mini-SWE 90.3, Claude Code 88.0, OpenCode 85.0; DeepSWE v1.1 — mini-SWE 74.2, DSH Minimal 72.6, Claude Code 69.8, OpenCode 65.5 | The scaffold is part of the UX contract. A 5–9 point swing on identical weights means "the model is good" is never a product claim. |

---

## 2. The five surfaces this model dictates

### 2.1 The effort control (the headline)

**Documented:** effort is a continuous integer 1–100, trading inference cost for
accuracy. Benchmark evals use `reasoning_effort=100`.

**The design problem (inference):** a raw 1–100 integer is uninterpretable. Users
cannot answer "what should effort be?" — they can answer "how much do I care about
being right here?"

Design:
- **Map 3–4 named intents** to integer ranges, and let the mapping be visible: e.g.
  *Quick* (fast, cheap, good enough) / *Careful* (default) / *Exhaustive* (slow,
  expensive, for irreversible decisions).
- **Show the consequence, not the number.** Latency and cost are the user-visible
  cost of effort; the integer is an implementation detail.
- **Persist per task type, not globally.** A rename and a database migration should
  not share an effort default.
- **Never bury it.** If effort is only changeable in a settings file, the product has
  no quality control surface at all.
- **One anti-pattern to avoid:** a 1–100 slider. It communicates precision the user
  cannot act on and invites fiddling.

*Verify before building:* the exact API field for the 1–100 value against the live API
reference — the model card documents the capability, not necessarily the wire format
(V4 used `low/high/max` enums; V4.1 documents an integer).

### 2.2 Mode state, and the citation lie

**Documented:** web search returns **citations in non-thinking mode**. Deep Thinking
Search reads sources during reasoning, with no stated citation guarantee.

**The trap (inference):** a "Sources" panel is a trust affordance. If the user
switches thinking on — which the model does by default at high effort — and the panel
silently keeps rendering stale or empty citations, the UI is asserting provenance it
does not have. That is the §1.2 "hallucination dressed as confidence" failure, caused
by the interface rather than the model.

Design:
- **The mode indicator is mandatory and always visible.** Not a toast, not a chip that
  fades — a persistent state, per §2 of `47-agent-ui-ux-anti-slop.md` (finding #11:
  over-time principles are the most violated).
- **The citation affordance is mode-bound.** Either it collapses with an explanation
  ("citations unavailable while deep reasoning is on") or it is absent. Never empty
  and silent.
- **Do not let a mode change happen implicitly.** If a default flips search results
  from cited to uncited, say so at the moment of the flip.

### 2.3 Input: documents, screenshots, voice

**Documented:** file input parses PDFs / Office files / images; URL reading fetches
links in user messages; OCR, ASR and TTS exist as standalone APIs; native vision with
interleaved image content.

Design:
- **Paste and drop are the primary affordances**, not a modal "upload" flow. The
  cheapest thing this model does is ingest a lot of input (8B active prefill) — the UI
  should make ingesting feel cheap.
- **Per-attachment state** (parsing → parsed → failed) with the file name and a
  removable chip. A file that silently failed to parse produces a confidently wrong
  answer, which is worse than an error.
- **Document quality is the strength** (DocVQA 95.6): a scanned contract or invoice is
  a supported input, and the UI should say so — that is the model's best multimodal
  story and it is under-sold by generic "attach image" affordances.
- **Voice is a separate axis:** ASR in, TTS out are standalone APIs. If you add voice,
  it needs its own transport UI (listening state, transcript, cancel) — not a microphone
  icon bolted onto a text box.

### 2.4 Long-running work and the output asymmetry

**Documented:** decode is 2× the active-parameter cost of prefill; `max_tokens` ≥256K
recommended; outputs got *shorter* in 1017.

Design (inference):
- **Stream every token from the start.** With input cheap and output expensive, the
  perceived-speed win comes from showing work early, not from a faster model.
- **Separate `reasoning_content` from the answer** — two channels, two visual
  treatments. The reasoning trace is evidence, not the deliverable; default it
  collapsed (comprehension cost, and Buçinca: visible reasoning does not reduce
  overreliance).
- **Prefer progressive answer shapes** — summary first, expandable detail — because
  generation is what costs the user money.
- **Carry over from `04-deepseek-v4-model-guidance.md`:** never render raw
  `<｜DSML｜tool_calls>` markup, normalize degraded `<||DSML||…>` variants, and strip
  `<ds_safety>…</ds_safety>` before display. Those are model-family behaviours that
  must not reach the UI.

### 2.5 Refusal and labelling as first-class states

**Documented:** safety checks return refusal indicators; developers are responsible for
moderation and AI-content labelling.

Design:
- A refusal is **not** an error toast. It needs: what was refused, why (as far as the
  indicator allows), and what the user can do instead.
- **Labelling is a UI requirement**, not a footer legal afterthought: generated content
  must be identifiable as generated, at the point of use.
- Refusal copy follows the existing G-475/G-505 discipline — one claim per sentence,
  bound to the datum the indicator actually provides. Do not invent a reason the API
  did not return.

---

## 3. Anti-patterns specific to this model

1. **Exposing effort as 1–100.** Precision the user cannot act on.
2. **Reasoning trace as the default view.** It is not the answer, and it lengthens the
   page while adding no decision support.
3. **Promising citations regardless of mode.** The single highest-trust-cost mistake
   available on this model.
4. **Spinners over a cheap-prefill workload.** The model is fast at input; a spinner
   that could have been a skeleton or a streamed partial is a self-inflicted delay.
5. **Refusal rendered as a generic failure.** Destroys the recovery path.
6. **Benchmark-quoting without naming the harness.** "90.6 on Terminal-Bench" is
   `DSH Minimal`; the same weights score 85.0 in `OpenCode`.
7. **Free-text JSON** (carried from `04`): require tool calls or
   `response_format=json_object`; empty content is a documented failure mode.
8. **Assuming sampler settings are meaningful.** In thinking mode `temperature` /
   `top_p` are inert — a settings UI that exposes them as efficacy controls is lying.

---

## 4. Measurable gates

Extending the `apps/ui/src/app/theme/contrast/` pattern from
`47-agent-ui-ux-anti-slop.md`:

| Gate | Tier | Why it is checkable |
|---|---|---|
| Effort control present, persisted per task type, and mapped to named intents | Floor | Component presence + persistence read |
| Mode indicator visible in every state where mode can differ from default | Floor | Snapshot per state |
| Citation affordance matches mode (present-with-sources, or absent-with-reason; never empty) | Floor | State matrix |
| No raw DSML / `<ds_safety>` reaches the DOM | Floor | Output-sanitizer unit test |
| Prefill-heavy actions show progress within 1 s | Floor | Interaction budget (ties to the existing ≥10 s / 1 s ladder) |
| Refusal state renders with a recovery affordance | Floor | State matrix |
| Reasoning trace collapsed by default | Reflex | Snapshot |
| Attachment parse failure is visible and blocks send | Floor | State matrix |

---

## 5. What this means for Fredo (verified against the repo)

> For pipeline-level changes (routing, pinning, gates) see
> `49-pipeline-ui-ux-changes.md`; this section covers the model-facing surfaces only.

**Every agent is already on V4.1 Flash, and there is no pro tier.** `opencode.json`
declares 11 agents; all 11 resolve to `cline-pass/cline-pass/deepseek-v4.1-flash`.

Consequences:

1. **`research/04-deepseek-v4-model-guidance.md` §5.11 is obsolete.** It maps
   "cheap/high-volume → flash @ high/max" and "planning/architecture → pro @ max".
   V4-Pro now routes to V4.1-Flash, so that tiering no longer exists. The replacement
   lever is **reasoning effort**, which means the pipeline's cost/quality split has to
   be expressed as an effort split per role — not a model split.
2. **That is an unclaimed lever today.** If effort is left at default for all 11 agents,
   the architect and the documentation agent cost the same per token and get the same
   depth. The role split the pipeline deliberately encodes in model choice is currently
   invisible to the runtime.
3. **The event-stream caveat still stands.** `04` §5.13 records that on
   `deepseek-v4-flash-free`, `session.status` deltas and
   `message.part.updated(subtask)` never fired (0/243 spans). V4.1 is a different
   model generation — re-verify before depending on those streams, do not assume the
   V4 result carries forward in either direction.
4. **Fredo's UI surface for this is thin by design.** Fredo is a desktop shell around
   OpenCode; the effort control, mode indicator and citation panel live *inside* the
   OpenCode session, not in Fredo's own chrome. The actionable Fredo surfaces are:
   the companion (which should state effort/mode when it acts), the telemetry rows
   (which should carry effort, mode and refusal state so §2.2 is testable at all), and
   the settings surface (if effort is ever exposed to the user, it is exposed there).

---

## 6. Sources

**Primary — official**
- V4.1-Flash release: https://api-docs.deepseek.com/news/news260910/
- V4.1-Flash-1017: https://api-docs.deepseek.com/news/news261017/
- Full-suite app API (search/files/URL/safety/voice): https://api-docs.deepseek.com/news/news261113/
- Model card + benchmarks + encoding: https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash
- Chatbot guide: https://api-docs.deepseek.com/guides/build_a_chatbot/
- Reference frontend (DeepSeek's own): https://github.com/deepseek-ai/chat-demo
- Change log: https://api-docs.deepseek.com/updates/

**Internal — this repo**
- `research/04-deepseek-v4-model-guidance.md` (V4 line; still valid except §5.11)
- `research/47-agent-ui-ux-anti-slop.md` (design discipline this document assumes)
- `opencode.json` (11 agents, all `cline-pass/cline-pass/deepseek-v4.1-flash`)

**Not confirmed**
- Multimodal-specific UI behaviours (e.g. whether the API returns grounding boxes from
  RefCOCO-adjacent capability) — the benchmark proves comprehension, not an API
  contract. Verify before designing any overlay UI.
- The exact wire field for continuous effort on the hosted API.
