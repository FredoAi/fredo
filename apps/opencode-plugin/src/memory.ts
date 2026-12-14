/**
 * memory.ts — the plugin half of the agent-memory signpost (Spec #3143, slice A).
 *
 * Two responsibilities, and deliberately nothing else:
 *
 *   1. `requestMemoryBlock` — ONE request/ONE response over the SHIPPED Fredo
 *      named pipe (`infrastructure/ipc.rs`), asking Rust for the rendered block.
 *      Rust is the only composer: this module never formats a line, never reads
 *      settings and never touches the memory store.
 *   2. `applyMemoryBlock` — the pure splice that appends an already-rendered
 *      block to the assembled system-prompt array.
 *
 * ── Wire contract (plan §C-0/C-1/C-2, owned by Rust) ─────────────────────────
 * Request  → {"type":"memory_block","project_id":"<id>","session_id":<id|null>}
 * Reply    ← {"ok":true,"data":{"state":"Present","block":"<memory …>…</memory>",
 *                              "tokens":142,"tags":3,"bursts":3,"memories":12}}
 * Reply    ← {"ok":true,"data":{"state":"Off","tokens":0,"tags":0,"bursts":0,"memories":0}}
 *
 * The request is newline-delimited JSON, snake_case fields, `session_id`
 * serialized as an EXPLICIT `null` when absent (G-413 — the Rust pin asserts the
 * same spelling), and the reply is exactly ONE line (`ipc.rs`
 * `handle_connection` writes one `CliResponse` line per line it reads).
 *
 * ── Fail open, absolutely (R-3.1/R-3.2, the plan's non-behavioural rules) ─────
 * Every failure branch — connect error, timeout, unparseable line, a refused
 * scope, a server-side `ok:false` — resolves to the frozen `Unreachable` payload
 * and NOTHING is thrown out of this module. The hook that calls it therefore
 * cannot fail a prompt because PostgreSQL is down: the worst outcome is a
 * session that starts without the signpost.
 *
 * The wait is bounded ONCE, at `MEMORY_PIPE_TIMEOUT_MS` (250 ms), covering
 * connect + write + read, and there is NO retry: a retry inside a 250 ms budget
 * can only push the prompt past it.
 *
 * ── Why `system` elements are PARTS, not strings ─────────────────────────────
 * The installed SDK (`@opencode/plugin@2.4.1`, `dist/promise/session.d.ts`)
 * types the pre-request context as `SessionContext extends SessionRequest` with
 *
 *     system: Array<SystemPart>;      // mutable, by design
 *     export type SystemPart = { type: "text"; text: string; cache?; metadata? };
 *     SessionDomain.hook: ModelHooks<SessionHooks>   →  "context": SessionContext
 *
 * so the appended element is a text PART carrying the block verbatim in
 * `text` — a bare string is not a legal element of that array. `MemorySystemPart`
 * below is the minimal structural form of that part (extra SDK keys such as
 * `cache`/`metadata` are preserved by never rewriting existing elements).
 *
 * No new dependency: `node:net` only (the same module `probe.ts` already uses).
 */

import * as net from "node:net";

/**
 * Total wait for the block exchange (R-3.2). One budget for connect + write +
 * read; no retry, no backoff.
 */
export const MEMORY_PIPE_TIMEOUT_MS = 250;

/**
 * The shipped pipe name, byte-identical to `env::DEFAULT_CLI_PIPE`
 * (`apps/tauri/src-tauri/src/infrastructure/env.rs`). Used only when the host
 * environment carries no `FREDO_CLI_PIPE`.
 */
export const DEFAULT_CLI_PIPE = "\\\\.\\pipe\\fredo-ipc";

/** The environment variable the app/CLI resolve their pipe from (`env.rs`). */
const CLI_PIPE_ENV = "FREDO_CLI_PIPE";

/**
 * Hard ceiling on one reply line. A block is bounded at 300 tokens (~600 chars
 * by the renderer's own counter), so anything approaching this is not a block —
 * it is a runaway read, and the socket is dropped rather than buffered.
 */
const MAX_REPLY_BYTES = 64 * 1024;

/**
 * The five states the `memory_block` payload may carry (§C-2/C-3). These are the
 * IPC + diagnostic vocabulary, never prompt-visible: every non-`Present` state
 * renders NO block, so the prompt only ever sees block-present or block-absent.
 */
export const MEMORY_BLOCK_STATES = [
  "Off",
  "Absent",
  "Present",
  "Unreachable",
  "Unestablished",
] as const;

/** One `memory_block` payload state token. */
export type MemoryBlockState = (typeof MEMORY_BLOCK_STATES)[number];

/**
 * The `memory_block` reply payload (`MemoryBlockPayload`, camelCase on the Rust
 * side — every field is a single word, so the wire spelling is unchanged).
 *
 * `block` is ABSENT unless the state is `Present`; the four counts are ALWAYS
 * present so a reader never has to distinguish "missing" from "zero".
 */
export type MemoryBlockPayload = {
  state: MemoryBlockState;
  /** Present iff `state === "Present"`; the rendered block, verbatim. */
  block?: string;
  tokens: number;
  tags: number;
  bursts: number;
  memories: number;
};

/**
 * A request for the project's rendered block.
 *
 * `sessionId` is diagnostic only (it never participates in scope or cache
 * keying on the Rust side) and is sent as an explicit `null` when absent.
 * `pipePath` is the shipped client's own seam — `send_cli_command` /
 * `send_cli_command_on` (`ipc.rs`) take the socket as a parameter for exactly
 * this reason: the process environment is global and would make callers
 * order-dependent. Production never passes it.
 */
export type MemoryBlockRequest = {
  projectId: string;
  sessionId?: string;
  pipePath?: string;
};

/**
 * The minimal structural form of one system-prompt part: what this module reads
 * from an existing element and what it appends. Optional SDK keys on existing
 * parts (`cache`, `metadata`) survive untouched because elements are never
 * rewritten.
 */
export type MemorySystemPart = {
  type: "text";
  text: string;
};

/** The frozen payload every failure branch resolves to. */
function unreachable(): MemoryBlockPayload {
  return { state: "Unreachable", tokens: 0, tags: 0, bursts: 0, memories: 0 };
}

/** A finite count, or 0 — the counts are never absent on the wire (C-2). */
function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Parses one `MemoryBlockPayload` value, REJECTING an unknown state token
 * (C-0: neither side may invent a variant).
 *
 * Returns `null` — the reject signal the request path turns into `Unreachable` —
 * when:
 *   · the value is not an object,
 *   · `state` is not one of the five tokens,
 *   · `state === "Present"` carries no non-empty string `block` (a `Present`
 *     with nothing to inject breaks the state's own promise, so it is a
 *     contract violation rather than a silent no-op).
 *
 * A non-`Present` payload that nevertheless carries a `block` keeps that key
 * dropped, not rejected: the splice never appends for those states, so the
 * stray value is inert.
 */
export function parseMemoryBlockPayload(value: unknown): MemoryBlockPayload | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const state = MEMORY_BLOCK_STATES.find((token) => token === raw["state"]);
  if (state === undefined) return null;

  const block = typeof raw["block"] === "string" && raw["block"].length > 0 ? raw["block"] : undefined;
  if (state === "Present" && block === undefined) return null;

  return {
    state,
    ...(state === "Present" && block !== undefined ? { block } : {}),
    tokens: count(raw["tokens"]),
    tags: count(raw["tags"]),
    bursts: count(raw["bursts"]),
    memories: count(raw["memories"]),
  };
}

/**
 * Resolves the pipe this process talks to: `FREDO_CLI_PIPE` when set and
 * non-blank, else the shipped default — the same resolution as `socket_name()`
 * (`ipc.rs` → `EnvConfig::resolve_with`), so the plugin and the app can never
 * disagree about which environment's pipe is in play.
 */
export function resolveMemoryPipePath(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const configured = env[CLI_PIPE_ENV];
  return typeof configured === "string" && configured.trim().length > 0 ? configured : DEFAULT_CLI_PIPE;
}

/** The one request line, newline-terminated (NDJSON, snake_case, explicit null). */
function requestLine(projectId: string, sessionId: string | undefined): string {
  return `${JSON.stringify({
    type: "memory_block",
    project_id: projectId,
    session_id: sessionId ?? null,
  })}\n`;
}

/**
 * The plugin's ONE socket exchange: one NDJSON line out, one line back.
 *
 * BOTH memory clients (`memory_block` and `memory_recall`) go through THIS
 * function, which is why the module carries exactly one `net.createConnection`
 * call site — a second client cannot appear by accident and cannot drift from
 * the shipped protocol (`MAX_REPLY_BYTES` ceiling, one line in / one line out,
 * one budget, no retry). Resolves the reply line, or the empty string when the
 * exchange failed; each caller's reader turns `""` into ITS OWN frozen payload,
 * so a fault never becomes a guessed answer.
 */
function exchangeOnPipe(requestLine: string, pipePath: string, timeoutMs: number): Promise<string> {
  return new Promise<string>((resolve) => {
    let settled = false;
    let buffered = "";
    let socket: net.Socket | undefined;

    const settle = (line: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket?.destroy();
      resolve(line);
    };

    const timer = setTimeout(() => settle(""), timeoutMs);

    try {
      socket = net.createConnection({ path: pipePath }, () => {
        socket?.write(requestLine);
      });
    } catch {
      // A synchronous connect refusal is still just "the app is not there".
      settle("");
      return;
    }

    socket.setEncoding("utf8");
    // The same single budget at the socket layer, so a stalled connect or a
    // half-open pipe is bounded even if the timer above is delayed by a busy
    // event loop. One budget, no retry.
    socket.setTimeout(timeoutMs);
    socket.on("data", (chunk: string) => {
      buffered += chunk;
      const newline = buffered.indexOf("\n");
      if (newline >= 0) {
        settle(buffered.slice(0, newline));
      } else if (buffered.length > MAX_REPLY_BYTES) {
        settle("");
      }
    });
    // The server always terminates its line with '\n', but a close that carries
    // a complete line is a reply all the same — parse it, never drop it.
    socket.on("close", () => {
      if (buffered.length > 0) settle(buffered.trimEnd());
    });
    socket.on("error", () => settle(""));
    socket.on("timeout", () => settle(""));
  });
}

/**
 * Asks the running Fredo app for the project's rendered memory block.
 *
 * Never rejects and never throws: every failure resolves to `Unreachable`, and
 * no branch retries. The timer starts before the connect, so the WHOLE exchange
 * is inside the 250 ms budget. The socket work is `exchangeOnPipe`'s, not this
 * function's — the block and the recall clients share it.
 */
export function requestMemoryBlock(request: MemoryBlockRequest): Promise<MemoryBlockPayload> {
  const pipePath = request.pipePath ?? resolveMemoryPipePath();
  const line = requestLine(request.projectId, request.sessionId);
  return exchangeOnPipe(line, pipePath, MEMORY_PIPE_TIMEOUT_MS).then(readReply);
}

/**
 * Reads one `CliResponse` line into a payload. Anything that is not a complete,
 * well-formed reply — invalid JSON, `ok` not `true`, no `data`, an unknown state
 * token — is a failed read, and a failed read is `Unreachable`, never a guess.
 */
function readReply(line: string): MemoryBlockPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return unreachable();
  }
  if (typeof parsed !== "object" || parsed === null) return unreachable();
  const response = parsed as Record<string, unknown>;
  if (response["ok"] !== true) return unreachable();
  const payload = parseMemoryBlockPayload(response["data"]);
  return payload ?? unreachable();
}

/**
 * The pure splice (AC-5 / R-5.1 / R-2.2).
 *
 * For `state === "Present"` it returns a NEW array: every input element at its
 * original index (so `system[0]` is the same object, byte-identical, never
 * copied, never mutated) plus the block as ONE new last element, carried
 * verbatim in the part's `text`. The input array is never mutated.
 *
 * For every other state — `Off`, `Absent`, `Unreachable`, `Unestablished` — it
 * returns a copy of the same length with the same elements: no element is added,
 * removed, reordered or rewritten, and an absent `block` never becomes an empty
 * element.
 */
export function applyMemoryBlock(
  system: readonly MemorySystemPart[],
  payload: MemoryBlockPayload,
): MemorySystemPart[] {
  const next = [...system];
  const block = payload.block;
  if (payload.state !== "Present" || typeof block !== "string" || block.length === 0) return next;
  next.push({ type: "text", text: block });
  return next;
}

// ── memory_recall — the READ path (Spec #3448 ST-5) ─────────────────────────
//
// Same pipe, same client, same one-line protocol as the block above. The plan's
// §5 binds every name here; the four states are the answer's own honesty
// contract (a stopped database can never render as "nothing found"), and no
// branch of this client may throw or surface a failure to the model.

/**
 * Total wait for ONE recall exchange (plan §5). One budget for connect + write +
 * read; no retry, no backoff. Mirrored by `MEMORY_RECALL_TIMEOUT_MS` in
 * `infrastructure/storage/memory_recall.rs` — and because BOTH timeout paths
 * resolve the identical `Unreachable`, the two numbers are safe to race.
 */
export const MEMORY_RECALL_TIMEOUT_MS = 1500;

/**
 * The four states a `memory_recall` payload may carry (§5). There is NO `Off`:
 * memory-off is `Unestablished` with the Rust diagnostic `reason = "off"`, and
 * an unresolved scope is `Unestablished` with `reason = "scope"`. The token set
 * is the whole discriminator — a reader never has to know the reason.
 */
export const MEMORY_RECALL_STATES = ["Present", "Absent", "Unreachable", "Unestablished"] as const;

/** One `memory_recall` payload state token. */
export type MemoryRecallState = (typeof MEMORY_RECALL_STATES)[number];

/** `query` is 1..512 chars on the wire (§5) — the server clamps, this is the bound. */
export const MEMORY_RECALL_QUERY_MAX_CHARS = 512;
/** `limit` is 1..20 on the wire (§5); the server clamps, the client sends the effective value. */
export const MEMORY_RECALL_LIMIT_MIN = 1;
export const MEMORY_RECALL_LIMIT_MAX = 20;
export const MEMORY_RECALL_LIMIT_DEFAULT = 5;

/**
 * One returned memory: the stored text (bounded), its provenance and its trust
 * tier. `spanLink` is derived from the FIRST stored span id and is `null` when
 * the row carries none (the column defaults to `'{}'`, so the branch is
 * reachable even though the writer refuses an empty array).
 */
export type MemoryRecallRow = {
  recordId: string;
  kind: string;
  text: string;
  sourceExcerpt: string;
  sourceSpanIds: string[];
  spanLink: string | null;
  trust: "authoritative" | "observation";
};

/**
 * The `memory_recall` reply payload (§5). `rows` and `count` are ALWAYS present —
 * a reader never has to distinguish "missing" from "zero" — and `count` is the
 * row count, never a separate wire value that could disagree with the array.
 */
export type MemoryRecallPayload = {
  state: MemoryRecallState;
  rows: MemoryRecallRow[];
  count: number;
};

/**
 * A recall request. `projectId` is the scope resolved ONCE at plugin setup and
 * is never a tool argument (R-1.5); `sessionId` is diagnostic only and is sent
 * as an explicit `null` when absent; `limit` is optional here and always leaves
 * as the effective value.
 */
export type MemoryRecallRequest = {
  projectId: string;
  sessionId?: string;
  query: string;
  limit?: number;
  pipePath?: string;
};

/** The two shipped trust tiers — every returned row carries one of them. */
const RECALL_TRUST_TIERS = ["authoritative", "observation"] as const;

/**
 * The frozen empty payload for a state: `rows: []`, `count: 0`, ALWAYS. ONE
 * spelling of "nothing came back", shared by this client's failure branches and
 * by the tool's two locally-resolved arms, so neither can invent a second shape.
 */
export function emptyRecallPayload(state: Exclude<MemoryRecallState, "Present">): MemoryRecallPayload {
  return { state, rows: [], count: 0 };
}

/**
 * The effective `limit` for one request: the requested value clamped to
 * 1..20, or the schema default when absent. The wire always carries the value
 * that is actually in force, never an omitted key (§5).
 */
export function effectiveRecallLimit(limit: number | undefined): number {
  const requested = typeof limit === "number" && Number.isFinite(limit) ? Math.trunc(limit) : MEMORY_RECALL_LIMIT_DEFAULT;
  return Math.min(MEMORY_RECALL_LIMIT_MAX, Math.max(MEMORY_RECALL_LIMIT_MIN, requested));
}

/**
 * Parses ONE returned row, REJECTING a shape the contract does not allow. A
 * rejected row rejects the whole payload (the caller answers `Unreachable`):
 * a partially-understood answer is not an answer, and a row whose provenance
 * cannot be read must never be presented as provenance-bearing.
 */
function parseRecallRow(value: unknown): MemoryRecallRow | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const recordId = raw["recordId"];
  const kind = raw["kind"];
  const text = raw["text"];
  const sourceExcerpt = raw["sourceExcerpt"];
  const spanIds = raw["sourceSpanIds"];
  const trust = raw["trust"];
  const spanLink = raw["spanLink"];

  if (typeof recordId !== "string" || recordId.length === 0) return null;
  if (typeof kind !== "string" || typeof text !== "string" || typeof sourceExcerpt !== "string") return null;
  if (!Array.isArray(spanIds) || spanIds.some((id) => typeof id !== "string")) return null;
  if (!RECALL_TRUST_TIERS.some((tier) => tier === trust)) return null;
  if (spanLink !== null && spanLink !== undefined && typeof spanLink !== "string") return null;

  return {
    recordId,
    kind,
    text,
    sourceExcerpt,
    sourceSpanIds: spanIds as string[],
    spanLink: typeof spanLink === "string" && spanLink.length > 0 ? spanLink : null,
    trust: trust === "authoritative" ? "authoritative" : "observation",
  };
}

/**
 * Parses one `MemoryRecallPayload` value, REJECTING an unknown state token and a
 * `Present` with nothing in it (a `Present` carrying zero rows breaks the
 * state's own promise, so it is a contract violation rather than a silent
 * no-op — the same rule the block payload applies).
 *
 * The three non-`Present` states carry no rows by construction: the empty shape
 * is emitted here, so a misbehaving server cannot smuggle rows into `Absent`.
 */
export function parseMemoryRecallPayload(value: unknown): MemoryRecallPayload | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const state = MEMORY_RECALL_STATES.find((token) => token === raw["state"]);
  if (state === undefined) return null;
  if (state !== "Present") return emptyRecallPayload(state);

  const rawRows = raw["rows"];
  if (!Array.isArray(rawRows) || rawRows.length === 0) return null;
  const rows: MemoryRecallRow[] = [];
  for (const candidate of rawRows) {
    const row = parseRecallRow(candidate);
    if (row === null) return null;
    rows.push(row);
  }
  return { state, rows, count: rows.length };
}

/** The one recall request line (§5), newline-terminated, snake_case, explicit null. */
function recallRequestLine(projectId: string, sessionId: string | undefined, query: string, limit: number): string {
  return `${JSON.stringify({
    type: "memory_recall",
    project_id: projectId,
    session_id: sessionId ?? null,
    query,
    limit,
  })}\n`;
}

/**
 * Reads one `CliResponse` line into a recall payload. Anything that is not a
 * complete, well-formed reply — invalid JSON, `ok` not `true`, no `data`, an
 * unknown state token, a `Present` with zero rows, a row that fails the row
 * contract — is a failed read, and a failed read is `Unreachable`, never a
 * guess.
 */
function readRecallReply(line: string): MemoryRecallPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return emptyRecallPayload("Unreachable");
  }
  if (typeof parsed !== "object" || parsed === null) return emptyRecallPayload("Unreachable");
  const response = parsed as Record<string, unknown>;
  if (response["ok"] !== true) return emptyRecallPayload("Unreachable");
  const payload = parseMemoryRecallPayload(response["data"]);
  return payload ?? emptyRecallPayload("Unreachable");
}

/**
 * Asks the running Fredo app to recall what earlier sessions learned about this
 * project.
 *
 * Never rejects and never throws: every failure resolves the frozen
 * `{ state: "Unreachable", rows: [], count: 0 }`, and no branch retries. Every
 * branch is fed by `exchangeOnPipe` (the module's ONE socket call site), so the
 * ten failure modes named in the plan — connect throw, socket `error`, socket
 * `timeout`, timer expiry, unparseable JSON, `ok !== true`, missing `data`,
 * unknown state token, `Present` with zero rows, and a reply past the 64 KiB
 * ceiling — all converge on that ONE payload.
 */
export function requestMemoryRecall(request: MemoryRecallRequest): Promise<MemoryRecallPayload> {
  const pipePath = request.pipePath ?? resolveMemoryPipePath();
  const line = recallRequestLine(
    request.projectId,
    request.sessionId,
    request.query,
    effectiveRecallLimit(request.limit),
  );
  return exchangeOnPipe(line, pipePath, MEMORY_RECALL_TIMEOUT_MS).then(readRecallReply);
}
