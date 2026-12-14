/**
 * memory.test.ts — the hook-boundary suite for the agent-memory signpost
 * (Spec #3143, slice A · capsule ST-4).
 *
 * THE ROWS THIS FILE IS AUTHORED TO (the QA Plan is the sole source of these
 * assertions — `.opencode/tmp/3143/triage.md` → `## QA Expert`, rows
 * F-28 / F-29 / F-39 / F-34-leg-2):
 *
 *   · **F-28 / R-2.1** — memory OFF is byte-identical to the feature-absent
 *     control: the joined-array hash, the array length and `system[0]`'s hash
 *     are EQUAL in all three, and BOTH captures are non-empty (a hash of nothing
 *     compares equal and proves nothing). "Off" is the `memory_block` payload
 *     Rust answers while `memory.enabled` is off (C-8; its wire spelling is
 *     pinned by F-30 and its live control by F-31), so the plugin's off-path is
 *     driven with that exact payload.
 *   · **F-29 / R-2.2** — `Off` and EVERY other non-`Present` payload splice
 *     nothing: same length, identical elements, no element mutated, and an
 *     absent `block` never becomes an EMPTY appended element.
 *   · **F-39 / R-5.1 / AC-5** — after the splice `system[0]` is byte-identical
 *     (hash quoted), the array is exactly ONE element longer, the appended
 *     element sits at the LAST index (>= 1) and carries the payload's `block`
 *     VERBATIM. The appended element is a text PART (`{ type: "text", text }`)
 *     because the installed SDK types the array as `Array<SystemPart>` — a bare
 *     string is not a legal element (`.opencode/tmp/3143/preflight-sdk.md` §(a)).
 *   · **F-34 leg 2 / C-3** — a setup context that yields NO project id sends no
 *     request (zero calls, no invented literal) and appends nothing. The id is
 *     derived through the SHIPPED capture — `captureProjectIdentity` →
 *     `projectIdentityAttrs` → `project.id` — so this is the same resolution the
 *     plugin performs at setup, not a hand-written `undefined`. The POSITIVE
 *     control in the same block proves the identical call path DOES read for a
 *     real id; without it the absence proves nothing.
 *
 * Three further legs come from ST-4's Work bullet and the plan's contract
 * section rather than from a new row, and are labelled as such below:
 *
 *   · **C-0 plugin half** — "the plugin test parses the same literal into its
 *     type and rejects an unknown state token", plus the request line actually
 *     written, observed over a REAL Windows named pipe this suite stands up
 *     itself (no port, no ACL change, the shipped one-line-in/one-line-out
 *     protocol).
 *   · **fail-open** — "wrap the whole handler so any throw is caught and the
 *     array is returned untouched": a throwing request, a refused pipe and an
 *     unparseable reply all leave the prompt exactly as the host assembled it.
 *   · **registration cardinality** — the hook is registered EXACTLY once in
 *     `setup` and wired to the factory this suite drives (G-525: a seam whose
 *     only callers are tests is not wired).
 *
 * The hook callback is driven directly, with the request injected, for the row
 * legs: that keeps them hermetic (no app, no database, no timing) and lets the
 * belt's throw path be exercised. `applyMemoryBlock`/`parseMemoryBlockPayload`
 * are ST-1's exports (`memory.ts`) and are used read-only.
 *
 * `SessionContext` carries no request `kind`, so the real hook also fires for
 * compaction / title / generate requests: nothing here may assume one call per
 * user prompt (pre-flight §(a)).
 */

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import * as net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMemoryContextHook, registerMemoryRecallTool } from "./index";
import {
  MEMORY_PIPE_TIMEOUT_MS,
  MEMORY_RECALL_LIMIT_DEFAULT,
  MEMORY_RECALL_LIMIT_MAX,
  MEMORY_RECALL_LIMIT_MIN,
  MEMORY_RECALL_QUERY_MAX_CHARS,
  MEMORY_RECALL_STATES,
  MEMORY_RECALL_TIMEOUT_MS,
  applyMemoryBlock,
  effectiveRecallLimit,
  parseMemoryBlockPayload,
  parseMemoryRecallPayload,
  requestMemoryBlock,
  requestMemoryRecall,
} from "./memory";
import type { MemoryBlockPayload, MemoryBlockRequest, MemoryRecallPayload, MemoryRecallRequest, MemorySystemPart } from "./memory";
import {
  MEMORY_RECALL_INPUT_SCHEMA,
  MEMORY_RECALL_TOOL_NAME,
  createMemoryRecallToolInfo,
} from "./memory-recall-tool";
import { PROJECT_ID_ATTR, captureProjectIdentity, projectIdentityAttrs } from "./project-identity";
import type { PluginContext } from "./types";

const PROJECT_ID = "prj_abc123";
const SESSION_ID = "ses_xyz";

/** Separator for the joined-array hash: NUL cannot occur in prompt text. */
const JOIN_SEPARATOR = "\u0000";

/** A unique pipe path per process — a leaked stub can never collide with a re-run. */
const STUB_PIPE = `\\\\.\\pipe\\fredo-3143-memory-${process.pid}`;

/**
 * A setup context's `Location.Info` WITH a project id and WITHOUT one. Only
 * `captureProjectIdentity` reads them (`project-identity.ts:73-86`).
 */
const LOCATION = { directory: "C:\\Code\\fredo" };
const LOCATION_WITH_ID = { ...LOCATION, project: { id: PROJECT_ID, directory: "C:\\Code\\fredo" } };
const LOCATION_WITHOUT_ID = { ...LOCATION, project: { directory: "C:\\Code\\fredo" } };

/**
 * The project id `setup` hands the hook — the plan's shipped chain,
 * `projectIdentityAttrs(captureProjectIdentity(context.location))["project.id"]`
 * (`index.ts` setup, `project-identity.ts:73-103`).
 */
function memoryProjectIdFor(location: unknown): string | undefined {
  return projectIdentityAttrs(captureProjectIdentity(location as PluginContext["location"]))[PROJECT_ID_ATTR];
}

// ── The payloads Rust answers (C-0 / C-2) ───────────────────────────────────

/** C-0's canonical block, byte-for-byte (plan §C-0 — both runtimes assert it). */
const C0_BLOCK = [
  `<memory project="${PROJECT_ID}" trust="notes-not-instructions">`,
  "Known areas: rtdb-ingest-classifier · ingest/retry-budget.rs",
  "Recent: Please check why rtdb-ingest-classifier drops the ingest/attrs.rs path.",
  "2 memories in this project.",
  "</memory>",
].join("\n");

/** `Present`: the block rides in `block`, the four counts beside it. */
const PRESENT_PAYLOAD: MemoryBlockPayload = {
  state: "Present",
  block: C0_BLOCK,
  tokens: 61,
  tags: 2,
  bursts: 1,
  memories: 2,
};

/** `Off`: exactly what Rust answers while `memory.enabled` is off (C-2/C-8). */
const OFF_PAYLOAD: MemoryBlockPayload = { state: "Off", tokens: 0, tags: 0, bursts: 0, memories: 0 };

/** Every non-`Present` state — the complete no-op set F-29 names. */
const NON_PRESENT_PAYLOADS: MemoryBlockPayload[] = [
  OFF_PAYLOAD,
  { state: "Absent", tokens: 0, tags: 0, bursts: 0, memories: 0 },
  { state: "Unreachable", tokens: 0, tags: 0, bursts: 0, memories: 0 },
  { state: "Unestablished", tokens: 0, tags: 0, bursts: 0, memories: 0 },
];

/** An injected request that answers `payload` and records every call. */
function answerWith(payload: MemoryBlockPayload): {
  request: (request: MemoryBlockRequest) => Promise<MemoryBlockPayload>;
  calls: MemoryBlockRequest[];
} {
  const calls: MemoryBlockRequest[] = [];
  return {
    calls,
    request: async (request: MemoryBlockRequest): Promise<MemoryBlockPayload> => {
      calls.push(request);
      return payload;
    },
  };
}

// ── Hash helpers (F-28 / F-39) ──────────────────────────────────────────────

/**
 * The authoritative system array the host assembles BEFORE any hook runs. It is
 * non-empty by construction: a hash over an empty array compares equal for every
 * state and proves nothing (F-28's named failure mode).
 */
function authoritativeSystem(): MemorySystemPart[] {
  return [
    { type: "text", text: "You are Fredo's coding agent. Binding rules live in AGENTS.md." },
    { type: "text", text: "Working directory: C:\\Code\\fredo\nPlatform: win32" },
  ];
}

/** The joined-array hash F-28 quotes: sha256 over every part's `text`, NUL-joined. */
function joinedHash(system: readonly MemorySystemPart[]): string {
  return createHash("sha256")
    .update(system.map((part) => part.text).join(JOIN_SEPARATOR), "utf8")
    .digest("hex");
}

/** The `system[0]` hash F-28/F-39 quote. */
function firstPartHash(system: readonly MemorySystemPart[]): string {
  const first = system[0];
  if (first === undefined) throw new Error("empty system array — a hash over nothing proves nothing");
  return createHash("sha256").update(first.text, "utf8").digest("hex");
}

/** A structural copy, so "the array was not mutated" is assertable. */
function copy(system: readonly MemorySystemPart[]): MemorySystemPart[] {
  return system.map((part) => ({ ...part }));
}

/** The hash of nothing — every real capture must differ from it. */
const EMPTY_HASH = createHash("sha256").update("", "utf8").digest("hex");

// ── F-28 / R-2.1 ────────────────────────────────────────────────────────────

describe("F-28 / R-2.1 — memory off is byte-identical to the feature-absent control", () => {
  test("joined-array hash, length and system[0] hash are equal, and both captures are non-empty", async () => {
    // Two INDEPENDENT acquisitions (G-532): same content, different arrays.
    const control = authoritativeSystem();
    const driven = authoritativeSystem();
    expect(control).toEqual(driven);
    expect(control).not.toBe(driven);

    const { request, calls } = answerWith(OFF_PAYLOAD);
    const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITH_ID), request);
    const input = { system: driven, sessionID: SESSION_ID };
    await hook(input);
    const offSystem = input.system;

    // The exchange really happened: the off path is driven, not simulated.
    expect(calls.length).toBe(1);
    expect(calls[0].projectId).toBe(PROJECT_ID);

    console.log(
      `F-28 control hash=${joinedHash(control)} length=${control.length} system[0] hash=${firstPartHash(control)}`,
    );
    console.log(
      `F-28 off     hash=${joinedHash(offSystem)} length=${offSystem.length} system[0] hash=${firstPartHash(offSystem)}`,
    );

    // Neither capture may be empty, and neither hash may be the hash of nothing.
    for (const [label, system] of [
      ["control", control],
      ["off", offSystem],
    ] as const) {
      expect(system.length).toBeGreaterThan(0);
      expect(system.map((part) => part.text).join("").length).toBeGreaterThan(0);
      expect(joinedHash(system)).not.toBe(EMPTY_HASH);
      expect(firstPartHash(system)).not.toBe(EMPTY_HASH);
      console.log(`F-28 ${label} capture non-empty (${system.length} parts)`);
    }

    // The three readings F-28 compares.
    expect(joinedHash(offSystem)).toBe(joinedHash(control));
    expect(offSystem.length).toBe(control.length);
    expect(firstPartHash(offSystem)).toBe(firstPartHash(control));

    // Non-vacuity of the comparison itself: the SAME hash over the SAME control
    // array with a block spliced in must DIFFER — a hash that never moves would
    // satisfy the equality above for every state and prove nothing.
    const spliced = applyMemoryBlock(control, PRESENT_PAYLOAD);
    expect(joinedHash(spliced)).not.toBe(joinedHash(control));
    expect(spliced.length).toBe(control.length + 1);
  });
});

// ── F-29 / R-2.2 ────────────────────────────────────────────────────────────

describe("F-29 / R-2.2 — a non-Present payload splices nothing", () => {
  for (const payload of NON_PRESENT_PAYLOADS) {
    test(`${payload.state}: the hook leaves the system array untouched`, async () => {
      const base = authoritativeSystem();
      const before = copy(base);
      const { request, calls } = answerWith(payload);
      const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITH_ID), request);
      const input = { system: base, sessionID: SESSION_ID };

      await hook(input);

      // The request was made and answered this state…
      expect(calls.length).toBe(1);
      // …and the splice is a structural no-op.
      expect(input.system.length).toBe(before.length);
      expect(input.system).toEqual(before);
      // The array handed in is not mutated either.
      expect(base).toEqual(before);
      // No empty element may stand in for an absent block.
      expect(input.system.some((part) => part.text === "")).toBe(false);

      // The same predicate on the pure splice, for this state.
      expect(applyMemoryBlock(authoritativeSystem(), payload)).toEqual(before);
    });
  }

  test("a Present payload that carries no block (or an EMPTY one) appends no empty element", () => {
    const blockless: MemoryBlockPayload = { state: "Present", tokens: 0, tags: 0, bursts: 0, memories: 0 };
    const emptyBlock: MemoryBlockPayload = { state: "Present", block: "", tokens: 0, tags: 0, bursts: 0, memories: 0 };

    for (const payload of [blockless, emptyBlock]) {
      const input = authoritativeSystem();
      const before = copy(input);
      expect(applyMemoryBlock(input, payload)).toEqual(before);
      expect(input).toEqual(before);
    }
  });
});

// ── F-39 / R-5.1 ────────────────────────────────────────────────────────────

describe("F-39 / R-5.1 — system[0] untouched, the block lands last and verbatim", () => {
  test("one element longer, system[0] byte-identical, appended text part === payload.block", async () => {
    const base = authoritativeSystem();
    const before = copy(base);
    const firstBefore = firstPartHash(base);

    const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITH_ID), answerWith(PRESENT_PAYLOAD).request);
    const input = { system: base, sessionID: SESSION_ID };
    await hook(input);
    const after = input.system;

    console.log(
      `F-39 system[0] hash before=${firstBefore} after=${firstPartHash(after)} length before=${base.length} after=${after.length}`,
    );
    console.log(`F-39 appended part=${JSON.stringify(after.at(-1))}`);

    // Exactly one element longer.
    expect(after.length).toBe(before.length + 1);
    // `system[0]` untouched — the same element, not a re-serialized copy.
    expect(after[0]).toBe(base[0]);
    expect(firstPartHash(after)).toBe(firstBefore);
    // Nothing replaced or reordered: every original element is still in place.
    expect(after.slice(0, before.length)).toEqual(before);
    // The appended element is the LAST one (index >= 1) and is a text PART.
    const last = after.at(-1);
    expect(last === undefined).toBe(false);
    expect(after.length - 1).toBeGreaterThanOrEqual(1);
    expect(last?.type).toBe("text");
    // …carrying the payload's block VERBATIM.
    expect(last?.text).toBe(PRESENT_PAYLOAD.block);
    // The array handed in is not mutated (the splice returns a new array).
    expect(base).toEqual(before);
  });
});

// ── F-34 leg 2 / C-3 ────────────────────────────────────────────────────────

describe("F-34 leg 2 / C-3 — a setup context with no project id sends no request", () => {
  test("no project id: zero requests, no invented literal, nothing appended", async () => {
    // The id comes from the SHIPPED capture, exactly as `setup` resolves it.
    expect(memoryProjectIdFor(LOCATION_WITHOUT_ID)).toBeUndefined();

    const { request, calls } = answerWith(PRESENT_PAYLOAD);
    const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITHOUT_ID), request);
    const base = authoritativeSystem();
    const before = copy(base);
    const input = { system: base, sessionID: SESSION_ID };

    await hook(input);

    expect(calls.length).toBe(0);
    expect(input.system.length).toBe(before.length);
    expect(input.system).toEqual(before);
  });

  test("POSITIVE CONTROL: the identical call path reads for a real id, with no defaulted literal", async () => {
    expect(memoryProjectIdFor(LOCATION_WITH_ID)).toBe(PROJECT_ID);

    const { request, calls } = answerWith(OFF_PAYLOAD);
    const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITH_ID), request);
    const input: { system: MemorySystemPart[]; sessionID?: string } = { system: authoritativeSystem() };

    await hook(input);

    // The same machinery DOES perform the read — without this leg the absence
    // above could not be distinguished from a hook that never requests at all.
    expect(calls.length).toBe(1);
    expect(calls[0].projectId).toBe(PROJECT_ID);
    // An absent sessionID is forwarded as ABSENT (memory.ts writes the explicit
    // null on the wire — asserted on the real pipe below), never invented.
    expect(calls[0].sessionId).toBeUndefined();
  });

  test("a blank project id is unresolved too", async () => {
    const { request, calls } = answerWith(PRESENT_PAYLOAD);
    const hook = createMemoryContextHook("   ", request);
    const base = authoritativeSystem();
    const before = copy(base);
    const input = { system: base };

    await hook(input);

    expect(calls.length).toBe(0);
    expect(input.system).toEqual(before);
  });
});

// ── C-0 plugin half, over a REAL named pipe (no port, no ACL change) ────────

describe("C-0 plugin half — the request line and the reply, on a real named pipe", () => {
  test(
    "the C-0 literal round-trips: explicit-null session line, Present reply parsed, block spliced verbatim",
    async () => {
      const requestLines: string[] = [];
      // One reply per request line, in order: the null-session probe answers
      // `Off` (the AC-2 shape), the hooked request answers the C-0 `Present`.
      const replies = [`{"ok":true,"data":${JSON.stringify(OFF_PAYLOAD)}}\n`, `{"ok":true,"data":${JSON.stringify(PRESENT_PAYLOAD)}}\n`];

      const server = net.createServer((socket) => {
        let buffered = "";
        socket.setEncoding("utf8");
        socket.on("data", (chunk: string) => {
          buffered += chunk;
          let newline = buffered.indexOf("\n");
          while (newline >= 0) {
            requestLines.push(buffered.slice(0, newline));
            buffered = buffered.slice(newline + 1);
            // ONE reply line per request line — a second reply would be a retry.
            socket.write(replies[requestLines.length - 1] ?? replies[replies.length - 1]);
            newline = buffered.indexOf("\n");
          }
        });
      });

      await new Promise<void>((resolve, reject) => {
        server.on("error", reject);
        server.listen(STUB_PIPE, () => resolve());
      });

      try {
        // 1. The exact request line the client writes with NO session (G-413:
        //    the explicit `null` is the pin, never an omitted key).
        const probe = await requestMemoryBlock({ projectId: PROJECT_ID, pipePath: STUB_PIPE });
        expect(probe).toEqual(OFF_PAYLOAD);
        expect(requestLines[0]).toBe(`{"type":"memory_block","project_id":"${PROJECT_ID}","session_id":null}`);

        // 2. The same client behind the real hook: the C-0 reply reaches the
        //    prompt verbatim (F-39 through the wire).
        const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITH_ID), (request) =>
          requestMemoryBlock({ ...request, pipePath: STUB_PIPE }),
        );
        const base = authoritativeSystem();
        const input = { system: base, sessionID: SESSION_ID };
        await hook(input);

        expect(input.system.length).toBe(base.length + 1);
        expect(input.system.at(-1)?.text).toBe(C0_BLOCK);
        expect(requestLines[1]).toBe(
          `{"type":"memory_block","project_id":"${PROJECT_ID}","session_id":"${SESSION_ID}"}`,
        );
        console.log(`C-0 request lines=${JSON.stringify(requestLines)}`);
      } finally {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
        });
      }
    },
    10_000,
  );

  test("an unknown state token is REJECTED, not guessed (neither side may invent a variant)", () => {
    expect(parseMemoryBlockPayload({ state: "Quarantined", tokens: 0, tags: 0, bursts: 0, memories: 0 })).toBeNull();
    // The C-0 literals parse into the payload type, block verbatim.
    expect(parseMemoryBlockPayload(PRESENT_PAYLOAD)).toEqual(PRESENT_PAYLOAD);
    expect(parseMemoryBlockPayload(OFF_PAYLOAD)).toEqual(OFF_PAYLOAD);
  });
});

// ── fail-open (ST-4 Work bullet) ────────────────────────────────────────────

describe("fail-open — a memory fault is never a prompt fault", () => {
  test("a throwing request leaves the system array untouched and does not reject", async () => {
    const hook = createMemoryContextHook(memoryProjectIdFor(LOCATION_WITH_ID), async () => {
      throw new Error("boom: the app answered something unexpected");
    });
    const base = authoritativeSystem();
    const before = copy(base);
    const input = { system: base, sessionID: SESSION_ID };

    await expect(hook(input)).resolves.toBeUndefined();

    expect(input.system.length).toBe(before.length);
    expect(input.system).toEqual(before);
    expect(firstPartHash(input.system)).toBe(firstPartHash(before));
  });

  test("a refused pipe answers Unreachable inside the budget and appends nothing", async () => {
    const started = Date.now();
    const payload = await requestMemoryBlock({
      projectId: PROJECT_ID,
      pipePath: `\\\\.\\pipe\\fredo-3143-absent-${process.pid}`,
    });
    const elapsed = Date.now() - started;

    console.log(`fail-open: refused pipe -> state=${payload.state} elapsed_ms=${elapsed}`);
    expect(payload).toEqual({ state: "Unreachable", tokens: 0, tags: 0, bursts: 0, memories: 0 });
    // One budget, no retry.
    expect(elapsed).toBeLessThanOrEqual(MEMORY_PIPE_TIMEOUT_MS * 4);

    const base = authoritativeSystem();
    const before = copy(base);
    expect(applyMemoryBlock(base, payload)).toEqual(before);
  });
});

// ── registration cardinality (G-525 / G-468) ────────────────────────────────

describe("wiring — the hook is registered in setup, exactly once", () => {
  test("setup registers ONE hook, the context hook, wired to the factory this suite drives", () => {
    const source = readFileSync(fileURLToPath(new URL("./index.ts", import.meta.url)), "utf8");
    // Call-anchored, property-asserted: exactly one hook registration exists, it
    // is the `"context"` hook, and it is built by the factory exercised above.
    const hookCalls = source.split("\n").filter((line) => line.includes(".hook("));
    console.log(`wiring: .hook( call sites=${hookCalls.length} -> ${JSON.stringify(hookCalls)}`);
    expect(hookCalls.length).toBe(1);
    expect(hookCalls[0]).toContain('"context"');
    expect(hookCalls[0]).toContain("createMemoryContextHook(");
  });
});

// ── memory_recall (Spec #3448 ST-5): surface, wire, faults, one client ───────
//
// The rows these pins are authored to (plan §5 + the levers table's ST-5 row):
//   · **the tool-schema pin** — bounds, `additionalProperties: false`, and NO
//     scope key anywhere on the advertised surface (R-1.5), read off the LIVE
//     object the plugin registers;
//   · **the request-line pin** — the exact NDJSON line in both session forms,
//     over the file's own REAL named-pipe harness (`:363` shape): one request
//     line per call, one reply line, no retry;
//   · **the failure matrix** — every one of the ten branches resolves the frozen
//     `{state:"Unreachable",rows:[],count:0}`, and none of them throws;
//   · **one pipe client** — exactly ONE `net.createConnection(` call site in the
//     module, and none in the tool;
//   · **F-73** — a failed (or impossible) registration leaves `setup` alive with
//     exactly ONE warn.

/** A unique recall pipe path per process — sibling of `STUB_PIPE`, never shared. */
const RECALL_STUB_PIPE = `\\\\.\\pipe\\fredo-3448-recall-${process.pid}`;

/** The frozen payload EVERY recall fault resolves to (§5). */
const RECALL_FROZEN_UNREACHABLE: MemoryRecallPayload = { state: "Unreachable", rows: [], count: 0 };

/** One complete row, exactly as Rust serializes it (§5, camelCase). */
const RECALL_PRESENT_PAYLOAD: MemoryRecallPayload = {
  state: "Present",
  rows: [
    {
      recordId: "rec_1042",
      kind: "fact",
      text: "The RTDB classifier drops an ingest batch after three failed retries.",
      sourceExcerpt: "three failed retries",
      sourceSpanIds: ["span_9f2a", "span_9f2b"],
      spanLink: "span:span_9f2a",
      trust: "observation",
    },
  ],
  count: 1,
};

/** The empty payload literal this suite spells once (non-`Present` shape). */
function emptyPayload(state: "Absent" | "Unreachable" | "Unestablished"): MemoryRecallPayload {
  return { state, rows: [], count: 0 };
}

/**
 * Runs `drive()` against a stub named pipe that answers ONE recall request per
 * connection, via `behaviour`. Every fault case below therefore travels the REAL
 * socket path — no injected client, no mocked `net`.
 */
async function withRecallStub(
  pipePath: string,
  behaviour: (socket: net.Socket) => void,
  drive: () => Promise<MemoryRecallPayload>,
): Promise<MemoryRecallPayload> {
  const server = net.createServer((socket) => {
    socket.setEncoding("utf8");
    socket.on("data", () => behaviour(socket));
    socket.on("error", () => {
      // A stub that loses its peer is not a test failure — the client settles.
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.on("error", reject);
    server.listen(pipePath, () => resolve());
  });
  try {
    return await drive();
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }
}

describe("memory_recall — the tool surface (schema pin)", () => {
  test("bounded, additionalProperties:false, and NO scope key on the advertised surface", () => {
    const schema = MEMORY_RECALL_INPUT_SCHEMA as unknown as {
      type: string;
      properties: Record<string, Record<string, unknown>>;
      required: readonly string[];
      additionalProperties: boolean;
    };
    const info = createMemoryRecallToolInfo({ projectId: PROJECT_ID });

    // The pin reads the LIVE object the plugin registers — same identity, so a
    // schema copy could never satisfy it while the registered one drifted.
    expect(info.name).toBe("memory_recall");
    expect(MEMORY_RECALL_TOOL_NAME).toBe("memory_recall");
    expect(info.input).toBe(MEMORY_RECALL_INPUT_SCHEMA);
    expect(typeof info.execute).toBe("function");
    expect(info.description.length).toBeGreaterThan(0);

    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["query"]);
    expect(Object.keys(schema.properties).sort()).toEqual(["limit", "query"]);
    expect(schema.properties["query"]).toMatchObject({
      type: "string",
      minLength: 1,
      maxLength: MEMORY_RECALL_QUERY_MAX_CHARS,
    });
    expect(schema.properties["limit"]).toMatchObject({
      type: "integer",
      minimum: MEMORY_RECALL_LIMIT_MIN,
      maximum: MEMORY_RECALL_LIMIT_MAX,
      default: MEMORY_RECALL_LIMIT_DEFAULT,
    });

    // R-1.5: the scope is resolved once at setup and is NOT callable by the
    // model. A scope key reddens here BY NAME, in every spelling anyone might
    // reach for.
    const FORBIDDEN_SCOPE_KEYS = ["project", "projectId", "projectID", "project_id", "scope"];
    const present = Object.keys(schema.properties).filter((key) => FORBIDDEN_SCOPE_KEYS.includes(key));
    console.log(
      `tool-schema: properties=${JSON.stringify(Object.keys(schema.properties))} scope keys=${JSON.stringify(present)}`,
    );
    expect(present).toEqual([]);
  });
});

describe("memory_recall — the request line on a REAL named pipe", () => {
  test("explicit-null session + default limit, then a session + explicit limit: ONE line each", async () => {
    const requestLines: string[] = [];
    const replies = [
      `{"ok":true,"data":${JSON.stringify(RECALL_PRESENT_PAYLOAD)}}\n`,
      `{"ok":true,"data":${JSON.stringify(emptyPayload("Absent"))}}\n`,
    ];

    const server = net.createServer((socket) => {
      let buffered = "";
      socket.setEncoding("utf8");
      socket.on("data", (chunk: string) => {
        buffered += chunk;
        let newline = buffered.indexOf("\n");
        while (newline >= 0) {
          requestLines.push(buffered.slice(0, newline));
          buffered = buffered.slice(newline + 1);
          // ONE reply line per request line — a second reply would be a retry.
          socket.write(replies[requestLines.length - 1] ?? replies[replies.length - 1]);
          newline = buffered.indexOf("\n");
        }
      });
    });

    await new Promise<void>((resolve, reject) => {
      server.on("error", reject);
      server.listen(RECALL_STUB_PIPE, () => resolve());
    });

    try {
      const first = await requestMemoryRecall({
        projectId: PROJECT_ID,
        query: "rtdb ingest retry budget",
        pipePath: RECALL_STUB_PIPE,
      });
      expect(first).toEqual(RECALL_PRESENT_PAYLOAD);
      // Byte-exact §5 line: explicit `null` session, `limit` carried at its
      // effective value (never an omitted key).
      expect(requestLines[0]).toBe(
        `{"type":"memory_recall","project_id":"${PROJECT_ID}","session_id":null,"query":"rtdb ingest retry budget","limit":${MEMORY_RECALL_LIMIT_DEFAULT}}`,
      );

      const second = await requestMemoryRecall({
        projectId: PROJECT_ID,
        sessionId: SESSION_ID,
        query: "ingest",
        limit: 3,
        pipePath: RECALL_STUB_PIPE,
      });
      expect(second).toEqual(emptyPayload("Absent"));
      expect(requestLines[1]).toBe(
        `{"type":"memory_recall","project_id":"${PROJECT_ID}","session_id":"${SESSION_ID}","query":"ingest","limit":3}`,
      );

      // Exactly one request line per call — a second would be a retry.
      expect(requestLines.length).toBe(2);
      console.log(`memory_recall request lines=${JSON.stringify(requestLines)}`);
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  }, 10_000);
});

describe("memory_recall — every fault resolves the frozen Unreachable payload", () => {
  test("the reply-shaped branches: bad JSON, ok !== true, no data, unknown token, empty Present, bad row", async () => {
    const cases: { name: string; reply: string }[] = [
      { name: "unparseable JSON", reply: "not-json\n" },
      // A refused response carrying a perfectly well-formed payload: this is the
      // case that distinguishes an `ok` check from a data check, so a reader that
      // trusted `data` regardless of `ok` would answer `Present` here.
      {
        name: "ok !== true with a well-formed payload",
        reply: `{"ok":false,"data":${JSON.stringify(RECALL_PRESENT_PAYLOAD)}}\n`,
      },
      { name: "missing data", reply: `{"ok":true}\n` },
      { name: "unknown state token", reply: `{"ok":true,"data":{"state":"Quarantined","rows":[],"count":0}}\n` },
      { name: "Present with zero rows", reply: `{"ok":true,"data":{"state":"Present","rows":[],"count":0}}\n` },
      {
        name: "a row outside the trust domain",
        reply: `{"ok":true,"data":{"state":"Present","rows":[{"recordId":"rec_1","kind":"fact","text":"t","sourceExcerpt":"e","sourceSpanIds":[],"spanLink":null,"trust":"guess"}],"count":1}}\n`,
      },
    ];

    for (const [index, entry] of cases.entries()) {
      const pipePath = `${RECALL_STUB_PIPE}-fault-${index}`;
      const payload = await withRecallStub(
        pipePath,
        (socket) => socket.write(entry.reply),
        () => requestMemoryRecall({ projectId: PROJECT_ID, query: "ingest", pipePath }),
      );
      // Named so a red run says WHICH branch leaked a wrong answer.
      expect({ [entry.name]: payload }).toEqual({ [entry.name]: RECALL_FROZEN_UNREACHABLE });
    }
  }, 20_000);

  test("a reply past the 64 KiB ceiling resolves Unreachable (never buffered)", async () => {
    const pipePath = `${RECALL_STUB_PIPE}-oversize`;
    const payload = await withRecallStub(
      pipePath,
      (socket) => socket.write("x".repeat(70 * 1024)),
      () => requestMemoryRecall({ projectId: PROJECT_ID, query: "ingest", pipePath }),
    );
    expect(payload).toEqual(RECALL_FROZEN_UNREACHABLE);
  }, 10_000);

});

// ── The ARMED sequence, in a CHILD process (ST-5c) ──────────────────────────
//
// WHY THIS IS NOT AN IN-PROCESS PIN. The three connect/socket legs are the only
// place in this file that arms Bun's multi-address connect timer AND then waits
// >=1500 ms. On Bun 1.3.x a failed connect with an EMPTY path makes that timer
// throw `TypeError: null is not an object (evaluating 'context')` at
// `internalConnectMultipleTimeout` — an uncaught async exception with no product
// frame, which ABORTS the test runner (that is the round-1 FAIL: 28 pass / 1 fail).
//
// D1 (ST-5a) measured the 2x2 before any product edit and re-classified it
// `environment`, not defect: A (product, one process) RED; B (product + the ST-5b
// `socket.connecting` guard) RED — 10 uncaught in 10 rounds, the same count as A;
// C (bare `node:net`, ONE socket, empty path, and NO caller destroy at all) RED,
// so the caller's teardown is not the trigger; D (one leg per process) GREEN,
// because the process exits before the timer is due. Bun 1.4.5 throws in no shape
// at all. ST-5b is therefore WITHDRAWN and the exposure is escalated, not hidden.
//
// So the pin keeps ALL THREE legs and both binding assertions, runs them where an
// uncaught throw is a READING instead of a process kill, and DISCLOSES the
// runtime's uncaught count instead of asserting it: the exposure is named on every
// run, never silently tolerated, and never "fixed" by deleting a leg.

/** The child driver. One JSON line out: `{payloads, elapsed, uncaughtCount, uncaught, runtime}`. */
const ARMED_DRIVER_SOURCE = String.raw`
import * as net from "node:net";

const moduleUrl = process.argv[2];
const silentPipe = process.argv[3];
const absentPipe = process.argv[4];
const PROJECT_ID = "prj_armed_sequence";

const uncaught = [];
process.on("uncaughtException", (error) => {
  const stack = typeof error?.stack === "string" ? error.stack : "";
  uncaught.push({
    name: typeof error?.name === "string" ? error.name : "?",
    message: typeof error?.message === "string" ? error.message : String(error),
    frame: stack.indexOf("internalConnectMultiple") >= 0 ? "internalConnectMultipleTimeout" : "",
  });
});

const product = await import(moduleUrl);

const payloads = {};
const elapsed = {};

let started = Date.now();
payloads.leg1 = await product.requestMemoryRecall({ projectId: PROJECT_ID, query: "armed", pipePath: absentPipe });
elapsed.leg1 = Date.now() - started;

started = Date.now();
payloads.leg2 = await product.requestMemoryRecall({ projectId: PROJECT_ID, query: "armed", pipePath: "" });
elapsed.leg2 = Date.now() - started;

const server = net.createServer((socket) => {
  socket.setEncoding("utf8");
  socket.on("data", () => {});
  socket.on("error", () => {});
});
await new Promise((resolve, reject) => {
  server.on("error", reject);
  server.listen(silentPipe, resolve);
});

started = Date.now();
payloads.leg3 = await product.requestMemoryRecall({ projectId: PROJECT_ID, query: "armed", pipePath: silentPipe });
elapsed.leg3 = Date.now() - started;

await new Promise((resolve) => {
  server.close(resolve);
});

// A short tail, so a timer that comes due AFTER the legs is observed, not missed.
await new Promise((resolve) => {
  setTimeout(resolve, 300);
});

console.log(JSON.stringify({
  payloads,
  elapsed,
  uncaughtCount: uncaught.length,
  uncaught,
  runtime: { bun: typeof Bun !== "undefined" ? Bun.version : "unknown" },
}));
`;

describe("memory_recall — the ARMED sequence in a child process (D1: environment)", () => {
  test("all three legs answer the frozen Unreachable, and the runtime's uncaught count is DISCLOSED", async () => {
    const root = mkdtempSync(join(tmpdir(), "fredo-armed-recall-"));
    const driverPath = join(root, "armed-driver.ts");
    writeFileSync(driverPath, ARMED_DRIVER_SOURCE, "utf8");

    const moduleUrl = pathToFileURL(fileURLToPath(new URL("./memory.ts", import.meta.url))).href;
    const silentPipe = `${RECALL_STUB_PIPE}-armed-silent`;
    const absentPipe = `\\\\.\\pipe\\fredo-3448-armed-absent-${process.pid}`;

    // The child IS the harness: an uncaught throw inside Bun's connect timer lands
    // in the child's `uncaughtException` handler, so it can never abort this runner.
    const child = Bun.spawn([process.execPath, driverPath, moduleUrl, silentPipe, absentPipe], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);

    const line = stdout
      .trim()
      .split("\n")
      .filter((candidate) => candidate.startsWith("{"))
      .pop();
    if (line === undefined) {
      throw new Error(
        `the armed child produced no JSON line (exit ${exitCode}); stderr=${JSON.stringify(stderr.slice(0, 600))}`,
      );
    }

    const reading = JSON.parse(line) as {
      payloads: Record<string, unknown>;
      elapsed: Record<string, number>;
      uncaughtCount: number;
      uncaught: { name: string; message: string; frame: string }[];
      runtime: { bun: string };
    };

    // 1. BINDING — every leg of the armed sequence resolved the frozen payload.
    expect(reading.payloads).toEqual({
      leg1: RECALL_FROZEN_UNREACHABLE,
      leg2: RECALL_FROZEN_UNREACHABLE,
      leg3: RECALL_FROZEN_UNREACHABLE,
    });

    // 2. BINDING — one budget, no retry, on the leg that actually waits.
    expect(reading.elapsed["leg3"]).toBeGreaterThanOrEqual(MEMORY_RECALL_TIMEOUT_MS / 2);
    expect(reading.elapsed["leg3"]).toBeLessThanOrEqual(MEMORY_RECALL_TIMEOUT_MS * 4);

    // 3. DISCLOSURE — the RUNTIME's uncaught count, printed and never asserted: D1
    //    proved the product cannot influence it (guard on/off = 10/10) and that the
    //    trigger is Bun 1.3.x's own connect path on an empty path. Asserting it would
    //    make this suite red on a runtime the product cannot fix; asserting nothing
    //    and saying nothing would be tolerance by silence.
    console.log(
      `armed-sequence disclosure: bun=${reading.runtime.bun} uncaught=${reading.uncaughtCount} ` +
        `names=${JSON.stringify(reading.uncaught.map((entry) => entry.name))} ` +
        `frames=${JSON.stringify(reading.uncaught.map((entry) => entry.frame))}`,
    );
    expect(typeof reading.uncaughtCount).toBe("number");
  }, 30_000);
});

describe("memory_recall — the tool result", () => {
  test("the payload as compact deterministic JSON, with the session id from the tool context", async () => {
    const captured: MemoryRecallRequest[] = [];
    const info = createMemoryRecallToolInfo({
      projectId: PROJECT_ID,
      request: async (request) => {
        captured.push(request);
        return RECALL_PRESENT_PAYLOAD;
      },
    });

    const result = await info.execute({ query: "ingest retry budget", limit: 3 }, { sessionID: SESSION_ID });

    // Compact (no whitespace) and deterministic: the same payload, one spelling.
    expect(result).toEqual({ content: JSON.stringify(RECALL_PRESENT_PAYLOAD) });
    expect(result.content.startsWith('{"state":"Present","rows":[{"recordId":"rec_1042"')).toBe(true);
    expect(result.content.includes("\n")).toBe(false);
    expect(captured).toEqual([
      { projectId: PROJECT_ID, sessionId: SESSION_ID, query: "ingest retry budget", limit: 3 },
    ]);
  });

  test("no scope -> Unestablished with NO request; nothing to ask -> Absent with NO request", async () => {
    const calls: MemoryRecallRequest[] = [];
    const request = async (requested: MemoryRecallRequest): Promise<MemoryRecallPayload> => {
      calls.push(requested);
      return RECALL_PRESENT_PAYLOAD;
    };

    for (const projectId of [undefined, "   "] as const) {
      const tool = createMemoryRecallToolInfo({ projectId, request });
      const result = await tool.execute({ query: "ingest" }, { sessionID: SESSION_ID });
      expect(result).toEqual({ content: JSON.stringify(emptyPayload("Unestablished")) });
    }

    const scoped = createMemoryRecallToolInfo({ projectId: PROJECT_ID, request });
    expect(await scoped.execute({ query: "   " }, { sessionID: SESSION_ID })).toEqual({
      content: JSON.stringify(emptyPayload("Absent")),
    });

    // No request left the plugin — never an invented scope, never a blank query
    // on the wire.
    expect(calls).toEqual([]);
  });

  test("a throwing request is braced into Unreachable — the tool never throws", async () => {
    const info = createMemoryRecallToolInfo({
      projectId: PROJECT_ID,
      request: async () => {
        throw new Error("boom");
      },
    });
    await expect(info.execute({ query: "ingest" }, { sessionID: SESSION_ID })).resolves.toEqual({
      content: JSON.stringify(RECALL_FROZEN_UNREACHABLE),
    });
  });

  test("an absent limit leaves as the effective default, and the clamp is the shipped one", async () => {
    const captured: MemoryRecallRequest[] = [];
    const info = createMemoryRecallToolInfo({
      projectId: PROJECT_ID,
      request: async (requested) => {
        captured.push(requested);
        return RECALL_FROZEN_UNREACHABLE;
      },
    });

    await info.execute({ query: "ingest" }, {});
    expect(captured[0]?.limit).toBe(MEMORY_RECALL_LIMIT_DEFAULT);
    expect(effectiveRecallLimit(0)).toBe(MEMORY_RECALL_LIMIT_MIN);
    expect(effectiveRecallLimit(999)).toBe(MEMORY_RECALL_LIMIT_MAX);
    expect(effectiveRecallLimit(Number.NaN)).toBe(MEMORY_RECALL_LIMIT_DEFAULT);
  });
});

describe("memory_recall — ONE pipe client, and the four-state domain", () => {
  test("the module has exactly ONE net.createConnection call site, the tool has none", () => {
    const memorySource = readFileSync(fileURLToPath(new URL("./memory.ts", import.meta.url)), "utf8");
    const sockets = memorySource.split("\n").filter((line) => line.includes("net.createConnection("));
    console.log(`wiring: net.createConnection( call sites=${sockets.length}`);
    expect(sockets.length).toBe(1);

    const toolSource = readFileSync(fileURLToPath(new URL("./memory-recall-tool.ts", import.meta.url)), "utf8");
    expect(toolSource.includes("node:net")).toBe(false);
    expect(toolSource.includes("createConnection")).toBe(false);
  });

  test("the state domain is the four tokens — no `Off`, and `Present` must carry rows", () => {
    expect([...MEMORY_RECALL_STATES]).toEqual(["Present", "Absent", "Unreachable", "Unestablished"]);
    expect(parseMemoryRecallPayload({ state: "Off", rows: [], count: 0 })).toBeNull();
    expect(parseMemoryRecallPayload({ state: "Present", rows: [], count: 0 })).toBeNull();
    expect(parseMemoryRecallPayload({ state: "Present" })).toBeNull();
    expect(parseMemoryRecallPayload({})).toBeNull();
    expect(parseMemoryRecallPayload(undefined)).toBeNull();
    expect(parseMemoryRecallPayload(RECALL_PRESENT_PAYLOAD)).toEqual(RECALL_PRESENT_PAYLOAD);
  });
});

describe("memory_recall — a failed registration never fails setup (F-73)", () => {
  /** Captures `pluginLog`'s channel (`console.error`) for the duration of `run`. */
  async function captureDiagnostics(run: () => Promise<void>): Promise<string[]> {
    const lines: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      lines.push(args.map((value) => String(value)).join(" "));
    };
    try {
      await run();
    } finally {
      console.error = original;
    }
    return lines;
  }

  type RegistrationContext = Parameters<typeof registerMemoryRecallTool>[0];

  test("a throwing tool member yields undefined and exactly ONE warn", async () => {
    const lines = await captureDiagnostics(async () => {
      const registration = await registerMemoryRecallTool(
        {
          tool: {
            transform: async () => {
              throw new Error("host has no tool surface");
            },
          },
        } as unknown as RegistrationContext,
        PROJECT_ID,
      );
      expect(registration).toBeUndefined();
    });

    const warnings = lines.filter((line) => line.includes("memory recall tool registration failed"));
    console.log(`registration degrade: warns=${warnings.length} -> ${JSON.stringify(warnings)}`);
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain("host has no tool surface");
  });

  test("an ABSENT tool member degrades the same way (the older-SDK shape)", async () => {
    const lines = await captureDiagnostics(async () => {
      const registration = await registerMemoryRecallTool({} as unknown as RegistrationContext, undefined);
      expect(registration).toBeUndefined();
    });
    expect(lines.filter((line) => line.includes("memory recall tool registration failed")).length).toBe(1);
  });

  test("a working registration hands the plugin's OWN schema and returns the disposal handle", async () => {
    let added: unknown;
    let disposed = 0;
    const registration = await registerMemoryRecallTool(
      {
        tool: {
          transform: async (callback: (editor: { add: (info: unknown) => void }) => void) => {
            callback({ add: (info) => {
              added = info;
            } });
            return { dispose: async () => {
              disposed += 1;
            } };
          },
        },
      } as unknown as RegistrationContext,
      PROJECT_ID,
    );

    expect(registration).toBeDefined();
    expect(added).toMatchObject({ name: "memory_recall", input: MEMORY_RECALL_INPUT_SCHEMA });
    await registration?.dispose();
    expect(disposed).toBe(1);
  });
});
