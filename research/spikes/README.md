# Spikes

Research that **is part of a spec**. Each spike is a record named
`<issue-number>-<slug>.md`, or a `<issue-number>-<slug>/` directory when the spike ships several
artifacts (a protocol, a throwaway prototype, per-session evidence). The record is the entry
point either way.

A spike is a **record, not code**. The PoC crate, its raw measurements, and any per-section design
files were all *disposable* — they answered a question and were then deleted. What survives is the
decision and the reasoning behind it, which is the part that still has to hold up when someone asks
"why did we ever consider this?". Where a spike cites a path that no longer exists, it says so
explicitly rather than leaving a dead link.

Every spike record follows the [source-trust standard](../../docs/agentic-pipeline/source-trust-standard.md):
its load-bearing claims carry a per-claim evidence ledger in the record, so a reviewer can
re-fetch each source.

| Spike | Question | Outcome |
|-------|----------|---------|
| [#2948 — embedded PostgreSQL evaluation](2948-embedded-postgres-spike.md) | Is `postgresql-embedded` a viable replacement for the embedded SQLite behind `fredo.db`? | **NO-GO.** A measured harness, a 9-question set, and the NO-GO ADR. Its numbers are *design inputs*, not a veto |
| [#2964 — the migration approach](2964-postgres-migration-approach.md) | The migration is **mandated** — so how? | The full written approach (store, data, lifecycle, packaging), absorbing #2948's measurements as inputs |
| [#2897 — model-audio feasibility](2897-model-audio-feasibility.md) | Local transcription vs. model audio for speech input? | The ST-0 gating record. **Shipped** — model audio on the managed `llama-server` is the only speech path |
| [#2876 — local-first streaming STT engine](2876-stt-engine-selection.md) | Which local-first streaming STT engine? | **SUPERSEDED** by #2914, which removed the on-device engine. Kept verbatim as history |
| [#2968 — RESTful-DOOM acquisition + contract](2968-doom-runtime/README.md) | Is there a trustworthy prebuilt RESTful-DOOM engine, and what is the exact engine contract? | **NO prebuilt asset** (source-only) → user-supplied engine + build recipe; Freedoom IWAD pinned; contract captured (a **directory** of raw captures, per the plan) |
| [#3115 — navigation fluency research](3115-navigation-engine/README.md) | Does a place-based navigation model (place tree, contextual rail, `?` map, launcher conversation, attributed undo) improve felt flow, connected conversation and trust in auto-apply? | Stage 1 method + model shipped; 5–8 moderated sessions (Gate H) pending. Report: [`docs/UX_FLUENCY_RESEARCH.md`](../../docs/UX_FLUENCY_RESEARCH.md) — a **directory** spike (protocol, prototype, evidence) |
| [#3237 — quantized KV cache at 131K](3237-quantized-kv-cache.md) | Is a quantized KV cache (`q8_0` / `q4_0`) worth the memory it frees at the shipped 131,072-token window? | **NO CHANGE.** Both pairs clear the memory bar (`memory_breakdown().context` −46.60 % / −71.60 % at a created 131,072 window) and change **no** fixture verdict (21/21), but each fails the pre-committed pooled-prefill floor (0.355 × / 0.349 × of `f16`), and the long-prompt fixture alone prefills at 0.72 × / 0.70 ×. The shipped configuration and the window are unchanged; shipping a cache type is a successor spec |
| [#3469 — Settings design direction](3469-settings-design-direction.md) | How do operating systems, CMSs and large apps structure their settings, and what should Fredo's Settings app look like and how should it behave? | **Pinned direction.** Grouped-sidebar master–detail (five task-based groups) with an in-surface search and immediate apply; complete 29-row retention map of the 9 surviving sections, 12 mounted components + nested `VoiceInputSettings`, and 3 app contributors; #3468's Fredo Setup stays retired; declarative `SettingsContribution` extensibility contract with migration impact for `database-client`, `terminal` and `theming` |

## Not spikes

- [`../`](../) — the maintainer's own landscape research (external papers, vendor
  docs, community practice, OSS case studies). Not spec-scoped work.
- [`../../docs/`](../../docs/) — product and architecture documentation. Indexed at
  [`docs/README.md`](../../docs/README.md).
