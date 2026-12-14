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
import { readFileSync } from "node:fs";
import * as net from "node:net";
import { fileURLToPath } from "node:url";
import { createMemoryContextHook } from "./index";
import { MEMORY_PIPE_TIMEOUT_MS, applyMemoryBlock, parseMemoryBlockPayload, requestMemoryBlock } from "./memory";
import type { MemoryBlockPayload, MemoryBlockRequest, MemorySystemPart } from "./memory";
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
