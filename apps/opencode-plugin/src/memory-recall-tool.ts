/**
 * memory-recall-tool.ts — the model-facing `memory_recall` tool (Spec #3448, ST-5).
 *
 * The host advertises this tool to the model; when the model calls it, the
 * argument schema is the WHOLE input surface and the answer is the payload as
 * compact, deterministic JSON. Three properties are the contract:
 *
 *   · **No scope argument (R-1.5).** `project`/`projectId`/`scope` do not exist
 *     on this surface — the scope is resolved ONCE at plugin setup from the setup
 *     context and is never callable by the model. The schema is additionally
 *     `additionalProperties: false`, so a fabricated scope key is not carried.
 *   · **Never a throw, never a failure result.** `requestMemoryRecall` resolves a
 *     frozen `Unreachable` on every fault; this module wraps the call anyway, so
 *     even a programming error resolves a payload rather than an exception. A
 *     model that asked a question always gets a state back, and the states are
 *     the honesty contract: `Unreachable` means "the store could not be
 *     consulted", never "nothing found".
 *   · **Bounded.** `query` 1..512 chars, `limit` 1..20 (default 5). The Rust side
 *     clamps again and never trusts these values.
 *
 * The tool name is `memory_recall` (§5). The injected memory block must NEVER
 * name it — the block is a signpost, the tool is discovered from the host's
 * advertised list (`memory_read.rs:844-854` is a preserved Rust pin).
 */

import {
  MEMORY_RECALL_LIMIT_DEFAULT,
  MEMORY_RECALL_LIMIT_MAX,
  MEMORY_RECALL_LIMIT_MIN,
  MEMORY_RECALL_QUERY_MAX_CHARS,
  effectiveRecallLimit,
  emptyRecallPayload,
  requestMemoryRecall,
} from "./memory";
import type { MemoryRecallPayload, MemoryRecallRequest } from "./memory";

/** The exact string the model calls (§5). */
export const MEMORY_RECALL_TOOL_NAME = "memory_recall";

/**
 * What the tool asks the model to do — an AREA question in the model's own
 * words. Deliberately silent about the transport, the store and the injected
 * block.
 */
export const MEMORY_RECALL_TOOL_DESCRIPTION =
  "Recall what earlier sessions learned about this repository: prior decisions, findings, constraints and their provenance. Ask about an area or a topic in your own words; returns the stored memories that match, with the trust tier and the span each one came from. A state of Unreachable means the store could not be consulted (not that nothing matched); Absent means it was consulted and matched nothing.";

/**
 * The argument schema (§5): `query` required, `limit` optional with a default,
 * `additionalProperties: false`, and NO project/scope key of any kind. Bounds
 * come from the shipped constants, so the schema and the client cannot disagree.
 */
export const MEMORY_RECALL_INPUT_SCHEMA = {
  type: "object",
  properties: {
    query: {
      type: "string",
      minLength: 1,
      maxLength: MEMORY_RECALL_QUERY_MAX_CHARS,
      description: "What to recall, in natural language — words from the area you are asking about.",
    },
    limit: {
      type: "integer",
      minimum: MEMORY_RECALL_LIMIT_MIN,
      maximum: MEMORY_RECALL_LIMIT_MAX,
      default: MEMORY_RECALL_LIMIT_DEFAULT,
      description: "How many memories to return (1-20, default 5).",
    },
  },
  required: ["query"],
  additionalProperties: false,
} as const;

/** The request function this tool drives — production is `requestMemoryRecall`. */
export type MemoryRecallRequestFn = (request: MemoryRecallRequest) => Promise<MemoryRecallPayload>;

export type MemoryRecallToolDeps = {
  /**
   * The project scope, resolved ONCE at setup. `undefined` when the setup
   * context yielded no project id: then no request can be sent (a literal would
   * be an invented scope) and the tool answers `Unestablished`.
   */
  readonly projectId: string | undefined;
  /**
   * Test seam, mirroring the context hook's injected request. Production never
   * passes it, so the shipped path is always `requestMemoryRecall`.
   */
  readonly request?: MemoryRecallRequestFn;
};

/** The `query` argument, or `null` when there is nothing to ask. */
function readQuery(input: unknown): string | null {
  if (typeof input !== "object" || input === null) return null;
  const query = (input as Record<string, unknown>)["query"];
  if (typeof query !== "string" || query.trim().length === 0) return null;
  return query;
}

/** The `limit` argument, or `undefined` when absent/unreadable (default applies). */
function readLimit(input: unknown): number | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const limit = (input as Record<string, unknown>)["limit"];
  return typeof limit === "number" ? limit : undefined;
}

/** A blank scope: the plugin holds no project id to scope a query by. */
function hasScope(projectId: string | undefined): projectId is string {
  return typeof projectId === "string" && projectId.trim().length > 0;
}

/**
 * Answers one call. Every path resolves a payload:
 *
 *   · no usable scope          → `Unestablished` (no request; never a literal id)
 *   · nothing to ask           → `Absent` (the store's own reading of an empty
 *                                query is "nothing matched", and no fabricated
 *                                query text leaves the plugin)
 *   · otherwise                → the client's answer, whose every fault branch is
 *                                already `Unreachable`
 *   · a programming error      → `Unreachable` (belt: the tool must never throw)
 */
async function answerRecall(
  projectId: string | undefined,
  request: MemoryRecallRequestFn,
  input: unknown,
  sessionId: string | undefined,
): Promise<MemoryRecallPayload> {
  try {
    if (!hasScope(projectId)) return emptyRecallPayload("Unestablished");
    const query = readQuery(input);
    if (query === null) return emptyRecallPayload("Absent");
    return await request({
      projectId,
      sessionId,
      query,
      limit: effectiveRecallLimit(readLimit(input)),
    });
  } catch {
    return emptyRecallPayload("Unreachable");
  }
}

/**
 * Builds the tool `Info` the host registers (§5): its id, its description, the
 * bounded arg schema, and an `execute` that resolves the payload as COMPACT
 * JSON — `JSON.stringify` with no whitespace, in all four states, never a throw.
 *
 * The return type is inferred on purpose: `Context.tool.transform(cb)` →
 * `cb(tool).add(info)` is what types it, so the installed SDK validates this
 * object rather than a hand-written local mirror.
 */
export function createMemoryRecallToolInfo(deps: MemoryRecallToolDeps) {
  const request = deps.request ?? requestMemoryRecall;
  return {
    name: MEMORY_RECALL_TOOL_NAME,
    description: MEMORY_RECALL_TOOL_DESCRIPTION,
    input: MEMORY_RECALL_INPUT_SCHEMA,
    execute: async (input: unknown, context: { sessionID?: string }): Promise<{ content: string }> => {
      const payload = await answerRecall(deps.projectId, request, input, context?.sessionID);
      return { content: JSON.stringify(payload) };
    },
  };
}
