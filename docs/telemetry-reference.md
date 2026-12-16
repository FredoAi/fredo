# GenAI Telemetry Reference — What Fredo Receives

Ground truth of the GenAI telemetry Fredo actually receives from the agent CLIs it captures — opencode (via the fredo plugin → OTLP → the embedded PostgreSQL store) and GitHub Copilot CLI (via its native OpenTelemetry export into the same OTLP/HTTP receiver) — organized by signal type. Every table is grounded in live data from the `telemetry_spans`, `telemetry_metrics`, and `telemetry_logs` tables (query via `.opencode/skills/telemetry-query/telemetry-query.ps1`), cross-referenced against the [OTel GenAI semantic conventions](https://github.com/open-telemetry/semantic-conventions-genai/tree/main/docs/gen-ai/).

> **Reading this doc:** "Property" is the key name as it appears in the JSON attributes. "Path" is where it lives in the payload (top-level `attributes_json` or nested). "Available in Fredo?" is ✅ if Fredo stores/receives it today, ⚠️ if present but non-conformant to the OTel registry, and ❌ if not received.

---

## 1. Spans (`telemetry_spans`)

### 1.1 Span types actually received

| span_name | event_type | span_kind | Notes |
|-----------|-----------|-----------|-------|
| `fredo.llm` | `chat` | CLIENT | The LLM inference operation (dominant). |
| `chat.chat` / `chat` | `chat` | INTERNAL | Chat conversation spans. |
| `fredo.tool.<tool>` | `tool_use` | INTERNAL | Per-tool execution spans (`bash`, `edit`, `read`, `glob`, `grep`, `skill`, `task`, `write`, `webfetch`, `todowrite`, `question`, tauri_* tools, …). |
| `fredo.session` / `agent_session.session` | `agent_session` | INTERNAL | Agent/session lifecycle spans. |
| `tool_use.<Tool>` | `tool_use` | SERVER | Server-kind tool span (legacy/mock path). |

**Naming:** tool spans use `fredo.tool.<tool_name>` (lowercase) from the adapter's `tool_name`; the raw opencode `tool_use.<Tool>` (PascalCase) is the SERVER-kind path.

### 1.2 Span attributes actually received

**Conformant OTel GenAI attributes (registry names):**

| Property | Path | Description | Available in Fredo? |
|----------|------|-------------|---------------------|
| `gen_ai.operation.name` | top-level | Operation name (`chat`, `execute_tool`, `invoke_agent`). | ✅ |
| `gen_ai.provider.name` | top-level | Provider (`deepseek`, `openai`, …). | ✅ |
| `gen_ai.request.model` | top-level | Model requested. | ✅ |
| `gen_ai.request.reasoning.level` | top-level | Reasoning/thinking effort requested for the inference — the active configuration's exact `reasoningEffort` string (`high`, `max`, …), stamped on `fredo.llm` at span creation (Spec #3342). Absent when no effort is resolvable. | ✅ |
| `gen_ai.response.model` | top-level | Model that responded. | ✅ |
| `gen_ai.response.finish_reasons` | top-level | Array of finish reasons. | ✅ |
| `gen_ai.conversation.id` | top-level | Conversation/session ID. | ✅ |
| `gen_ai.usage.input_tokens` | top-level | Input token count. | ✅ |
| `gen_ai.usage.output_tokens` | top-level | Output token count. | ✅ |
| `gen_ai.usage.cache_read.input_tokens` | top-level | Cached-input tokens read. | ✅ |
| `gen_ai.usage.reasoning.output_tokens` | top-level | Reasoning tokens. | ✅ |
| `gen_ai.agent.name` | top-level | Agent/subagent name — agent (`fredo.session`) and tool spans, and (Spec #3342) **also every `fredo.llm` turn span**, where its value is the same agent label the flat `agent` key carries. | ✅ |
| `gen_ai.tool.name` | top-level | Tool name. | ✅ |
| `gen_ai.tool.call.id` | top-level | Tool call ID. | ✅ |
| `gen_ai.tool.call.arguments` | top-level | Tool arguments. | ✅ |
| `gen_ai.tool.call.result` | top-level | Tool result payload. | ✅ |

**Non-conformant / legacy keys (renamed to registry names):**

| Property | Path | Description | Registry replacement | Available in Fredo? |
|----------|------|-------------|----------------------|---------------------|
| `gen_ai.prompt` | top-level | User instruction text. | `gen_ai.input.messages` (JSON-string message array) | ❌ Renamed (Spec #2680) — new data emits `gen_ai.input.messages`; maps to `userMessage` |
| `gen_ai.response.body` | top-level | Agent reply text. | `gen_ai.output.messages` (JSON-string message array) | ❌ Renamed (Spec #2680) — new data emits `gen_ai.output.messages`; maps to `agentReply` |

**Fredo-native / enriched attributes (added by the adapter, not OTel registry):**

| Property | Path | Description | Available in Fredo? |
|----------|------|-------------|---------------------|
| `service.name` | top-level | `fredo` (resource). | ✅ |
| `session.id` | top-level | Session UUID. | ✅ |
| `session.parent_id` | top-level | Parent session (subagent relationships). | ✅ |
| `os.type` | top-level | `win32`/`linux`/… (resource). | ✅ |
| `app.version` | top-level | Fredo version (resource). | ✅ |
| `agent` | top-level | Agent name (e.g. `build`, `plan`, `tester`). | ✅ |
| `agent.type` | top-level | Agent type (`unknown` etc.). | ✅ |
| `provider` / `model` | top-level | Provider/model shorthand — this is the **MODEL** provider (`openai`, `anthropic`, `commandcode`, …), NOT the CLI/row attribution. The canonical ROW `provider` is derived from the OTLP resource identity `service.name` (`fredo-opencode-plugin` → `open_code`, `copilot-cli` → `copilot_cli`, else `unknown`), never from this field. | ✅ |
| `duration_ms` | top-level | Span duration in ms. | ✅ |
| `input_tokens` / `output_tokens` / `reasoning_tokens` | top-level | Token counts (flat). | ✅ |
| `cache_read_tokens` / `cache_creation_tokens` | top-level | Cache token counts (flat). | ✅ |
| `cost_usd` | top-level | Estimated cost. | ✅ |
| `response_text` / `output` | top-level | Agent reply text (flat). | ✅ |
| `prompt` | top-level | User instruction text (flat). | ✅ |
| `tool_name` / `tool_input` / `tool_call_id` | top-level | Tool details (flat). | ✅ |
| `tool.success` / `tool.error` | top-level | Tool success/error flags. | ✅ |
| `tool.result_size_bytes` | top-level | Tool result size. | ✅ |
| `info` | nested | `{modelID, text, turnInputTokens, turnOutputTokens}` — the raw hook info. | ✅ |
| `part` | nested | `{text, …}` — streamed part payload. | ✅ |
| `userMessage` / `agentReply` | top-level | **Typed fields** the adapter injects (frontend contract — Mission Monitor). | ✅ |
| `promptTokens` / `completionTokens` | top-level | Typed token fields (frontend contract). | ✅ |
| `reasoningTokens` / `cacheReadTokens` / `cacheWriteTokens` | top-level | Canonical token-family fields injected by the OTLP adapter (Spec #2717) — `gen_ai.usage.reasoning.output_tokens` / `cache_read.input_tokens` / `cache_creation.input_tokens`. Display contract: Cache = `cacheReadTokens` only; `cacheWriteTokens` is carried but never summed into any displayed figure or Total. | ✅ |
| `is_subagent` / `instruction` | top-level | Subagent flags + instruction text. | ✅ |
| `child_session_id` / `child_agent` / `child_total_tokens` / `child_total_cost_usd` / `child_total_messages` | top-level | **Child-completion attrs** emitted by the plugin for a subagent dispatch (Spec #2745, async re-cut #3464). The dispatch-tool span (`fredo.tool.subagent` live / `fredo.tool.task` legacy) carries `child_session_id` at dispatch time (parsed from the tool result: live "working in the background (sessionID: …)", legacy `<task id="…">`). The full child-completion set is emitted onto the **completed child's `fredo.session` span** at child close — the live `subagent` lifecycle is asynchronous, so the dispatch-tool span has already ended; the legacy `task` path is synchronous and also attaches the set to the still-pending dispatch-tool span. After the child closes the classifier merges the projected camelCase child fields onto the parent dispatch `tool_use_rows.raw_json` **and onto every existing ancestor-keyed composited copy of that dispatch row** (same `correlation_id`, `session_id` = the ancestor), preserving each row's other keys, so the selected-session view's nested SubagentNode shows the child totals. Projected by the OTLP adapter to `childSessionId` / `childAgent` / `childTokens` / `childCost` / `childMessages` (optional — absent while the child is open and until the completion merges). | ✅ |
| `child_input_tokens` / `child_cache_read_tokens` / `child_reasoning_tokens` / `child_output_tokens` | top-level | **Per-family child token breakdown** (Spec #2745 follow-up, async re-cut #3464) — the four displayed families of the child session's usage, carried with the child-completion set on the completed child's `fredo.session` span and merged after close onto the parent dispatch `tool_use_rows.raw_json` and every existing ancestor-keyed composited copy of that dispatch row (same `correlation_id`, `session_id` = the ancestor; legacy `task` sync: also on the still-pending dispatch-tool span). Projected by the adapter to `childInputTokens` / `childCacheReadTokens` / `childReasoningTokens` / `childOutputTokens`. | ✅ |
| `dispatch_tool_call_id` / `dispatch_parent_session_id` | top-level | **Dispatch-link attrs** (Spec #3464) — flat Fredo-native keys emitted on the completed child's `fredo.session` span alongside the child-completion set: the parent dispatch tool call's id (`gen_ai.tool.call.id` / flat `tool_call_id`) and its parent session id. They tell the ingest classifier which parent dispatch `tool_use_rows` row — and every existing ancestor-keyed composited copy of it (same `correlation_id`, `session_id` = the ancestor) — to patch after the async child closes. | ✅ |
| `total_tokens` / `total_messages` / `total_cost_usd` | top-level | Session totals. | ✅ |
| `qa.marker` | top-level | QA test marker. | ✅ |
| `event_type` / `transport` | top-level | Event type + transport (hook/otlp_*). | ✅ |
| `error` | top-level | Error object (on error spans). | ✅ |
| `fredo.model_config.version` | top-level | **Model-configuration identity** on `fredo.llm` (Spec #3342) — 12 lowercase hex characters, `sha256(canonicalJson(projection))[0..12]` over the agent's behavioural configuration (model ref + `#variant`, the provider-model `settings`/`body`/`limit`/`variants` block, and the top-level `compaction`). **Emitted by the OpenCode plugin at span creation — NOT added by the Rust adapter**, which only persists it verbatim. Absent (never `null`/`"unknown"`) when no configuration resolves. Deliberately Fredo-namespaced: the OTel GenAI registry defines no configuration-identity key (`gen_ai.prompt.version` is for prompt *templates*). | ✅ |

### 1.3 Span lifecycle / status

Spans progress Init → Update → Response/Error. Status: `UNSET` (open), `OK`, `ERROR` (with `status_message`). Latency = `(end_time_ns - start_time_ns)`.

---

## 2. Metrics (`telemetry_metrics`)

### 2.1 OTel GenAI metrics actually received

| Metric | Type | Unit | Attributes (dimension labels) | Available in Fredo? |
|--------|------|------|-------------------------------|---------------------|
| `gen_ai.client.token.usage` | histogram | tokens | `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.token.type` (input/output), model | ✅ |
| `gen_ai.client.operation.duration` | histogram | s | `gen_ai.operation.name`, provider, model | ✅ |
| `gen_ai.execute_tool.duration` | histogram | s | tool/operation attrs | ✅ |
| `gen_ai.invoke_agent.duration` | histogram | s | agent/operation attrs | ✅ |

**Not yet emitted (in the registry, applicable to Fredo, not currently received):**

| Metric | Type | Unit | Why applicable | Available in Fredo? |
|--------|------|------|----------------|---------------------|
| `gen_ai.client.operation.time_to_first_chunk` | histogram | s | opencode streams responses — first-chunk latency is meaningful. | ❌ (spec should add) |
| `gen_ai.client.operation.time_per_output_chunk` | histogram | s | Streaming chunk cadence. | ❌ (spec should add) |
| `gen_ai.invoke_agent.inference_calls` | histogram | {inference_call} | Count of inference calls per agent invocation. | ❌ (spec should add) |
| `gen_ai.invoke_agent.tool_calls` | histogram | {tool_call} | Count of tool calls per agent invocation. | ❌ (spec should add) |

**Correctly N/A (in the registry but semantically not Fredo):** `gen_ai.server.request.duration`, `gen_ai.server.time_per_output_token`, `gen_ai.server.time_to_first_token` (Fredo is a client, not a server), `gen_ai.invoke_workflow.duration` (no workflow system).

### 2.2 Fredo-native metrics (not OTel registry)

| Metric | Type | Description | Available in Fredo? |
|--------|------|-------------|---------------------|
| `fredo.token.usage` | counter | Token usage totals. | ✅ |
| `fredo.cost.usage` | counter | Cost totals. | ✅ |
| `fredo.session.count` | counter | Session counts. | ✅ |
| `fredo.tool.duration` | histogram | Tool duration. | ✅ |
| `span_count` | counter | Spans ingested. | ✅ |
| `span_duration_ms` | histogram | Span duration buckets. | ✅ |
| `orphan_spans` | counter | Spans with no parent/attributable session. | ✅ |
| `active_sessions` | gauge | Current active sessions. | ✅ |

---

## 3. Logs / Events (`telemetry_logs`)

### 3.1 What the log records carry

| Attribute | Description | Available in Fredo? |
|-----------|-------------|---------------------|
| `event.name` | Event name (e.g. `gen_ai.client.operation.exception`, `LOG_API_ERROR`). | ✅ |
| `inserted` / `flushed` | Ingestion counters (otlp INFO). | ✅ |
| `session.id` / `session_id` | Session identifier. | ✅ |
| `agent` / `agent.name` / `agent.type` | Agent identity. | ✅ |
| `duration_ms` / `model` / `provider` | Operation context. | ✅ |
| `contract_name` / `correlation_id` | Contract engine context. | ✅ |
| token/cost attrs (`input_tokens`, `output_tokens`, `cost_usd`, …) | Flat token/cost counts. | ✅ |
| `gen_ai.*` attrs (`gen_ai.operation.name`, `gen_ai.usage.*`, …) | OTel-conformant attrs mirrored into logs. | ✅ |

### 3.2 Exceptions — the known gap

| Event | Currently | Registry requirement | Available in Fredo? |
|-------|-----------|----------------------|---------------------|
| `gen_ai.client.operation.exception` | Emitted as a **log record** (`fredo::llm` WARN, severity 13) via `ctx.emitLog`. | MUST be a **span event** (`telemetry_spans.events_json`) with `exception.type`, `exception.message`, `exception.stacktrace`. | ⚠️ Log-only — `events_json` is empty (0 rows). Spec moves it to a span event. |

### 3.3 OTel GenAI events — emitted but as logs, not span events

| Event | Currently | Registry requirement | Available in Fredo? |
|-------|-----------|----------------------|---------------------|
| `gen_ai.client.inference.operation.details` | Emitted as a **log record** (INFO, body = the event name) via `ctx.emitLog` — carries `gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.response.*`, `gen_ai.usage.*`, conversation ID (input/output text lives on the span attributes as `gen_ai.input.messages`/`gen_ai.output.messages`). | MUST be a **span event** capturing request/response details (chat history, parameters). Opt-In. | ⚠️ Log-only — never in `events_json`. Spec moves it to a span event. |
| `gen_ai.evaluation.result` | Not emitted. | Evaluation metric event. | ❌ N/A — Fredo has no evaluation harness. |

---

## 4. GitHub Copilot CLI capture (provider `copilot_cli`)

GitHub Copilot CLI emits **native OpenTelemetry** traces. When pointed at
Fredo's OTLP/HTTP receiver they land in the same tables above — same receiver
(`127.0.0.1:4318`, `POST /v1/traces`), same ingest classifier. Copilot rows are
tagged `provider = copilot_cli`; OpenCode rows stay `open_code`.

### 4.1 Enabling capture (CLI-side env; Fredo installs nothing)

```powershell
$env:COPILOT_OTEL_ENABLED = "true"
$env:OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:4318"   # exporter appends /v1/traces
$env:OTEL_SERVICE_NAME = "copilot-cli"                       # deterministic provider token
$env:OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT = "false"  # Copilot default; "true" enables content
```

- `OTEL_SERVICE_NAME=copilot-cli` takes the exact `copilot-cli` branch of the
  shared rule (`crates/telemetry-domain/src/attrs.rs::resolve_provider_token`); the CLI's documented
  default `github-copilot` is also caught by the `contains("copilot")`
  fallback. Both map to `copilot_cli` — no Fredo-side configuration.
- **Credential rule:** do NOT set `OTEL_EXPORTER_OTLP_HEADERS`. The export is
  plaintext localhost with no headers and needs no Fredo-held credential (the
  CLI authenticates itself). Fredo never logs or persists Copilot auth material
  and adds no token store.
- Restart the CLI after changing the env; the exporter reads it at startup.
- **Env names verified on v1.0.88 (Phase-0 probe):** `COPILOT_OTEL_ENABLED`, `OTEL_EXPORTER_OTLP_ENDPOINT` (auto-enables), `OTEL_EXPORTER_OTLP_PROTOCOL` (`http/json` default | `http/protobuf` — the CLI has no gRPC), `OTEL_SERVICE_NAME`, and `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT` (content). The CLI's own `help monitoring` text claims a plaintext `http://` endpoint "disables export … (including the default `http://localhost:4318`)" — **that is false for v1.0.88**: a plain listener on `:4318` received `POST /v1/traces` in cleartext with no refusal logged. Treat the help text's own working example as authoritative and re-probe on a CLI upgrade; the file exporter (`COPILOT_OTEL_FILE_EXPORTER_PATH`) is the documented fallback.

### 4.2 Provider token rule (the one shared extract rule)

`provider` is resolved **only** from the OTLP **resource** `service.name`
(`crates/telemetry-domain/src/attrs.rs::resolve_provider_token`, NFR-6 — the same function the live
classifier and the canonical backfill use):

| resource `service.name` | row `provider` |
|---|---|
| `fredo-opencode-plugin` (or any value containing `opencode`) | `open_code` |
| `copilot-cli` (or any value containing `copilot`, e.g. `github-copilot`) | `copilot_cli` |
| absent / unrecognised | `unknown` |

The rule deliberately IGNORES `gen_ai.provider.name` and the flat `provider`
attribute — in real telemetry those carry the **model** provider
(`openai`/`anthropic`), never the CLI.

### 4.3 Signal → canonical row mapping

| Copilot span (`gen_ai.operation.name`) | Canonical row |
|---|---|
| `invoke_agent` (provider `copilot_cli`) | `agent_session_rows` (session root) |
| `chat` | `chat_rows` |
| `execute_tool` | `tool_use_rows` (`toolName` = `gen_ai.tool.name`) |

- `sessionId` comes from `gen_ai.conversation.id`; `model` from
  `gen_ai.response.model`; `startedAtNs`/`endedAtNs` from the span timing
  (`durationMs` is derived from it when the flat `duration_ms` key is absent).
- **Token semantics:** Copilot's `chat` span carries **per-call**
  `gen_ai.usage.input_tokens` (not session-cumulative), so the classifier
  bypasses the cumulative-delta derivation for `copilot_cli` — `promptTokens`
  is the per-call value. The `invoke_agent` span carries session totals in
  `gen_ai.usage.input_tokens` + `output_tokens`; their sum becomes
  `totalTokens` (fallback when the flat `total_tokens` key is absent).
- **Tool outcome:** `error.type` on a failed span → `toolSuccess = false` +
  `toolError`; a completed span with no error indication → `toolSuccess = true`.
- **Split-turn continuation carry-forward:** Copilot emits **two `chat` spans
  per tool exchange** — the first carries the user text plus a `tool_call`
  output (no assistant text ⇒ empty reply), the second carries only the
  `tool`-role result plus the final assistant text. A `copilot_cli` `chat` span
  is therefore **projected with the exchange's user prompt carried forward**:
  when the span's own `gen_ai.input.messages` has no `user`-role text (the
  continuation case), `userMessage` is taken from the session's already-captured
  prompt. The result is the invariant Fredo's row consumers depend on — **every
  chat row of an exchange carries that exchange's user prompt** (Mission
  Monitor's exchange anchoring joins a tool span to the reply chat row by
  identical, non-empty `userMessage`). The carried text is the exchange's own
  captured prompt, never fabricated. OpenCode re-emits the full accumulated
  input on every chat span, so its rows are unaffected by this rule.

### 4.4 The precise, non-silent degradation (content capture off — the default)

Copilot's content-off default is the expected state, **not** a broken capture:
structural rows are always produced (never a silent empty result).

| Present | Absent (documented degradation) |
|---|---|
| `provider = copilot_cli` | `userMessage` / `agentReply` |
| `sessionId` / `correlationId` | `toolInputJson` / `toolOutputJson` |
| `model` | `cacheReadTokens` |
| token counts (per-call for chat; session totals on the session row) | `totalMessages` |
| `toolName`, `toolSuccess`, span timing | `costUsd` (chat) / `totalCostUsd` (session) |

Absent means **NULL — never fabricated, never an empty string**.

**Binding discriminator (R-3.2).** Content-off ⇒ the four content keys
(`gen_ai.input.messages`, `gen_ai.output.messages`,
`gen_ai.tool.call.arguments`, `gen_ai.tool.call.result`) are **absent from the
row's `rawJson`** while the canonical content fields are NULL. Content-ON with a
broken extractor ⇒ those keys are **present in `rawJson`** while the canonical
field is NULL — a defect, not the documented degradation. Enabling content
(`OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT=true`) populates `userMessage`/`agentReply` (from
`gen_ai.input.messages`/`gen_ai.output.messages`) and
`toolInputJson`/`toolOutputJson` (from `gen_ai.tool.call.arguments`/`result`).

**Carry-forward boundary (content off).** The continuation carry-forward in
§4.3 reads the session's **captured** prompt. With content off no prompt is
captured, so there is nothing to carry and `userMessage` / `agentReply` stay
absent on every chat row — the documented degradation above, not a fabrication
and not a defect. The carry-forward fires only when the span actually carries
`gen_ai.input.messages` (content on).

**Not claimed as parity (known limitations):** no cost (`costUsd`) and no
parent/child compositing / SubagentNode for Copilot — its spans carry no cost
attribute and no parent-session attribution. Partial, duplicated or replayed
exports are idempotent: rows upsert on `(session_id, correlation_id)` with no
`seq` inflation, and a trace body that fails to decode/parse is dropped with a
`tracing::warn` (never a silent success).

---

## 5. Source of truth + how to query

- **Database:** the embedded PostgreSQL cluster (the ONLY store since Spec #3005) — holding `telemetry_spans`, `telemetry_metrics`, `telemetry_logs`. No legacy SQLite file exists or is read.
- **Query tool:** query the managed cluster with its `psql` (via the `telemetry-query` skill — database `fredo`, port from `pg_supervisor_status` or the manifest `ports.pg`, password from the OS keychain).
- **Emission side:** `apps/opencode-plugin/` — the Fredo OpenCode **V2** plugin (`Plugin.define({ id: "fredo", setup })` with a single `ctx.event.subscribe` loop) emits spans/metrics/logs. Which V2 event starts or closes which span, and which log body/metric it records, is the plugin's own **V2 event → emission** mapping, kept in its handlers rather than duplicated here — this document describes the received telemetry, not the client's event table.
- **Adapter (consumption side):** `apps/tauri/src-tauri/src/infrastructure/comm/adapters/otlp.rs` — maps `gen_ai.input.messages`/`gen_ai.output.messages` (parsed JSON-string message arrays) to `userMessage`/`agentReply` (the frontend contract).
- **Registry (source of truth for `gen_ai.*` names):** OTel GenAI semantic conventions — https://github.com/open-telemetry/semantic-conventions-genai/tree/main/docs/gen-ai/

---

## 6. Coverage summary (vs the 5 OTel GenAI docs)

| Doc | Applicable events/metrics | Received today | Spec closes |
|-----|---------------------------|----------------|-------------|
| `gen-ai-spans.md` | Span attributes | 14/16 conformant | Renames `gen_ai.prompt`→`gen_ai.input.messages`, `gen_ai.response.body`→`gen_ai.output.messages` |
| `gen-ai-agent-spans.md` | `gen_ai.agent.name` + agent attrs | ✅ | — |
| `gen-ai-events.md` | `gen_ai.client.inference.operation.details` (opt-in); `gen_ai.evaluation.result` (N/A) | ⚠️ log-only | Move the operation-details event to a span event |
| `gen-ai-exceptions.md` | `gen_ai.client.operation.exception` | ⚠️ log-only | Move to span event |
| `gen-ai-metrics.md` | 12 metrics; 8 applicable to Fredo | 4/8 | Add `time_to_first_chunk`, `time_per_output_chunk`, `invoke_agent.inference_calls`, `invoke_agent.tool_calls` |

**Explicitly out of scope (semantically N/A, must not be fabricated):** `gen_ai.server.*` (3 metrics — Fredo is a client), `gen_ai.invoke_workflow.duration` (no workflow system), `gen_ai.evaluation.result` (no evaluation harness).
