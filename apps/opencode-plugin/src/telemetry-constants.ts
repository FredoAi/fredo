/**
 * telemetry-constants.ts — Shared telemetry contract for the Fredo OpenCode plugin.
 *
 * Span naming conventions, flat span-attribute keys, the plugin config interface,
 * log event names, metric names, and ECE transport filter values.
 *
 * READ-ONLY: Only the Software Architect edits this file. Developers implement against it.
 */

// ── OTLP Span Naming Convention ────────────────────────────────────────────────

/** Prefix applied to all OTLP span names emitted by the fredo plugin. */
export const SPAN_PREFIX = "fredo." as const;

/** Span name for session lifecycle spans (session.created, session.idle, session.error). */
export const SPAN_SESSION = `${SPAN_PREFIX}session` as const;

/** Span name for LLM request spans (assistant messages). */
export const SPAN_LLM = `${SPAN_PREFIX}llm` as const;

/** Span name prefix for tool execution spans (e.g., fredo.tool.Bash). */
export const SPAN_TOOL_PREFIX = `${SPAN_PREFIX}tool.` as const;

// ── Span Attribute Keys ────────────────────────────────────────────────────────

/** Standard attributes emitted on all spans. */
export const ATTR_SESSION_ID = "session.id" as const;
export const ATTR_AGENT_TYPE = "agent.type" as const;
export const ATTR_IS_SUBAGENT = "is_subagent" as const;
export const ATTR_PARENT_SESSION_ID = "session.parent_id" as const;

/** LLM span attributes. */
export const ATTR_INPUT_TOKENS = "input_tokens" as const;
export const ATTR_OUTPUT_TOKENS = "output_tokens" as const;
export const ATTR_REASONING_TOKENS = "reasoning_tokens" as const;
export const ATTR_CACHE_READ_TOKENS = "cache_read_tokens" as const;
export const ATTR_CACHE_CREATION_TOKENS = "cache_creation_tokens" as const;
export const ATTR_MODEL = "model" as const;
export const ATTR_PROVIDER = "provider" as const;
export const ATTR_DURATION_MS = "duration_ms" as const;
export const ATTR_SUCCESS = "success" as const;
export const ATTR_COST_USD = "cost_usd" as const;
export const ATTR_PROMPT_LENGTH = "prompt_length" as const;

/**
 * Fredo-native model-configuration identity on `fredo.llm` (Spec #3342 R-1).
 *
 * Deliberately NOT `gen_ai.*`: the OTel GenAI registry defines no key for a
 * configuration identity, and `gen_ai.prompt.version` is defined for prompt
 * TEMPLATES (see `genai-conventions.ts` → `fredoModelConfigVersionAttr` for the
 * full reasoning). Value shape: `^[0-9a-f]{12}$`.
 */
export const ATTR_MODEL_CONFIG_VERSION = "fredo.model_config.version" as const;

/** Tool span attributes. */
export const ATTR_TOOL_NAME = "tool_name" as const;
export const ATTR_TOOL_SUCCESS = "tool.success" as const;
export const ATTR_TOOL_ERROR = "tool.error" as const;
export const ATTR_TOOL_RESULT_SIZE = "tool.result_size_bytes" as const;

/** Session-level summary attributes (emitted on idle spans). */
export const ATTR_TOTAL_TOKENS = "total_tokens" as const;
export const ATTR_TOTAL_COST = "total_cost_usd" as const;
export const ATTR_TOTAL_MESSAGES = "total_messages" as const;

/**
 * Child-completion attributes attached to the parent's dispatch-tool span
 * (`fredo.tool.subagent` / `fredo.tool.task`)
 * (Spec #2745 R-2). Fredo-native FLAT keys — deliberately NOT `gen_ai.*` (the
 * OTel GenAI registry is the source of truth and defines no child-completion
 * aggregate keys); the adapter projects them onto canonical payload keys and the
 * existing `tool-use-lifecycle` contract delivers them on the task delivery.
 */
export const ATTR_CHILD_SESSION_ID = "child_session_id" as const;
export const ATTR_CHILD_AGENT = "child_agent" as const;
export const ATTR_CHILD_TOTAL_TOKENS = "child_total_tokens" as const;
export const ATTR_CHILD_TOTAL_COST = "child_total_cost_usd" as const;
export const ATTR_CHILD_TOTAL_MESSAGES = "child_total_messages" as const;
/** Per-family token breakdown of the child (SubagentNode five-way row). */
export const ATTR_CHILD_INPUT_TOKENS = "child_input_tokens" as const;
export const ATTR_CHILD_CACHE_READ_TOKENS = "child_cache_read_tokens" as const;
export const ATTR_CHILD_REASONING_TOKENS = "child_reasoning_tokens" as const;
export const ATTR_CHILD_OUTPUT_TOKENS = "child_output_tokens" as const;

/**
 * Dispatch link carried on the completed child's `fredo.session` span (Spec
 * #3464 R-2). Fredo-native FLAT keys — deliberately NOT `gen_ai.*` — that let
 * the ingest classifier merge the child's projected completion fields onto the
 * parent's dispatch `tool_use_rows.raw_json` after the child closes.
 */
export const ATTR_DISPATCH_TOOL_CALL_ID = "dispatch_tool_call_id" as const;
export const ATTR_DISPATCH_PARENT_SESSION_ID = "dispatch_parent_session_id" as const;

// ── Plugin Config Interface ────────────────────────────────────────────────────

/** Configuration accepted via plugin options tuple in opencode.json. */
export interface FredoPluginOptions {
  /**
   * Capture switch. `false` is the highest-precedence opt-out (Spec #3197:
   * capture is DEFAULT-ON; `true` is an explicit opt-in that overrides the
   * environment opt-outs). Omit to let `FREDO_TELEMETRY` /
   * `OPENCODE_ENABLE_TELEMETRY` decide — see `config.ts` → `isTelemetryEnabled`.
   */
  enabled?: boolean;
  /** OTLP collector endpoint URL. Default: "http://localhost:4317". */
  endpoint?: string;
  /** OTLP transport protocol. Default: "grpc". */
  protocol?: "grpc" | "http/protobuf" | "http/json";
  /** Prefix for all metric names. Default: "fredo.". */
  metricPrefix?: string;
  /** Metrics export interval in milliseconds. Default: 5000. */
  metricsInterval?: number;
  /** Logs export interval in milliseconds. Default: 1000. */
  logsInterval?: number;
  /** W3C traceparent header for remote trace context. */
  traceparent?: string;
  /** W3C tracestate header (paired with traceparent). */
  tracestate?: string;
}

/** Resolved plugin configuration after merging options, env vars, and defaults. */
export interface FredoPluginConfig {
  enabled: boolean;
  endpoint: string;
  protocol: "grpc" | "http/protobuf" | "http/json";
  metricPrefix: string;
  metricsInterval: number;
  logsInterval: number;
  traceparent: string | undefined;
  tracestate: string | undefined;
}

// ── Log Event Names ────────────────────────────────────────────────────────────

/** Log event body values emitted by the plugin. */
export const LOG_SESSION_CREATED = "session.created" as const;
export const LOG_SESSION_IDLE = "session.idle" as const;
export const LOG_SESSION_ERROR = "session.error" as const;
export const LOG_USER_PROMPT = "user_prompt" as const;
export const LOG_API_REQUEST = "api_request" as const;
export const LOG_API_ERROR = "api_error" as const;
export const LOG_TOOL_RESULT = "tool_result" as const;
export const LOG_TOOL_DECISION = "tool_decision" as const;
export const LOG_COMMIT = "commit" as const;

// ── Metric Names (suffixes after metricPrefix) ─────────────────────────────────

export const METRIC_SESSION_COUNT = "session.count" as const;
export const METRIC_TOKEN_USAGE = "token.usage" as const;
export const METRIC_COST_USAGE = "cost.usage" as const;
export const METRIC_TOOL_DURATION = "tool.duration" as const;

// ── ECE Transport Filter Values ────────────────────────────────────────────────

/**
 * Transport values used in Mission Monitor ECE contract declarations.
 * After CLI removal, the plugin emits via OTLP only — contracts must accept these.
 */
export const ECE_TRANSPORT_OTLP_GRPC = "otlp_grpc" as const;
export const ECE_TRANSPORT_OTLP_HTTP = "otlp_http" as const;

/** Legacy Hook transport — may be removed from contracts after migration is verified. */
export const ECE_TRANSPORT_HOOK = "hook" as const;

// ── Default Configuration ──────────────────────────────────────────────────────

export const DEFAULT_ENDPOINT = "http://localhost:4317";
export const DEFAULT_PROTOCOL: "grpc" = "grpc";
export const DEFAULT_METRIC_PREFIX = "fredo.";
export const DEFAULT_METRICS_INTERVAL_MS = 5000;
export const DEFAULT_LOGS_INTERVAL_MS = 1000;

/**
 * Span batch-export cadence for `BatchSpanProcessor` (Spec #3197 round 2, F-2).
 *
 * The SDK default is 5000 ms, which is longer than a short-lived `opencode run`
 * session lives: the session span is the LAST span ended before the CLI exits,
 * so on the default cadence its export is never due while the process exists.
 * 1000 ms matches the log processor's cadence and bounds that loss window; the
 * deterministic terminal flush (`handle*` → `closeSession` → `forceFlushOtel`)
 * is what actually guarantees the tail, this only shortens the exposure for a
 * process that dies without running the flush.
 */
export const DEFAULT_BSP_SCHEDULE_DELAY_MS = 1000;

/**
 * Contract stub: every plugin module that creates spans MUST use these names.
 * Every adapter module that processes spans MUST handle these names.
 */
export function validateSpanName(name: string): boolean {
  return (
    name === SPAN_SESSION ||
    name === SPAN_LLM ||
    name.startsWith(SPAN_TOOL_PREFIX)
  );
}
