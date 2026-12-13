/**
 * project-identity.test.ts — ST-6 producing-side pins (Spec #3142, AC-5).
 *
 * WHAT IS PINNED HERE (and where the surface itself is pinned):
 *   1. `captureProjectIdentity` projects the host's `Location.Info`
 *      (`project.id` / `project.directory`, falling back to `location.directory`)
 *      onto the FLAT pair `project.id` / `project.directory` — plain strings,
 *      never `gen_ai.*`, never a `'unscoped'` placeholder invented on the
 *      producing side (the consumer's `resolve_project_id` owns that default);
 *   2. an unresolvable identity yields an EMPTY attribute fragment, so the keys
 *      are ABSENT from the wire rather than present-and-empty;
 *   3. the capture is WIRED — exactly one call site in `index.ts`, on the
 *      ENABLED path (after the `config.enabled === false` return), and no other
 *      product module reads `location.project`;
 *   4. the two EMISSION surfaces (the `fredo.session` span and the `session.idle`
 *      log record) carry the captured pair — pinned in `handlers/session.test.ts`
 *      against the recorded span/log attribute maps, and in `contract.test.ts`
 *      as part of the frozen session-span key set.
 *
 * The `Location.Info` doubles below are the exact RUNTIME values: every brand
 * (`ProjectID`, `AbsolutePath`) is a plain `Schema.String` brand, i.e. a string
 * at runtime (ST-0 §1, `.opencode/tmp/3142/st0-finding.md`), and the cast is the
 * only way to author one without the `@opencode/schema` constructors.
 */

import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  PROJECT_DIRECTORY_ATTR,
  PROJECT_ID_ATTR,
  captureProjectIdentity,
  projectIdentityAttrs,
} from "./project-identity";
import type { PluginContext } from "./types";

const SRC_DIR = dirname(fileURLToPath(import.meta.url));

/** A `Location.Info` as the host hands it to `setup(context)` (runtime value). */
function locationOf(shape: {
  directory?: string;
  workspaceID?: string;
  project?: { id?: string; directory?: string; canonical?: string };
}): PluginContext["location"] {
  return shape as unknown as PluginContext["location"];
}

/** A serialization round-trip: the attributes as they cross the OTLP wire. */
function serialized(attrs: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(attrs)) as Record<string, unknown>;
}

// ── The captured pair ───────────────────────────────────────────────────────

describe("captureProjectIdentity (ST-6)", () => {
  test("the full setup context yields project.id + project.directory as plain strings", () => {
    const identity = captureProjectIdentity(
      locationOf({
        directory: "/repo/packages/app-a",
        workspaceID: "ws_1",
        project: { id: "prj_abc123", directory: "/repo", canonical: "/repo" },
      }),
    );

    expect(identity).toEqual({ id: "prj_abc123", directory: "/repo" });
    // The emitted pair is exactly the flat contract, and the values are strings.
    expect(projectIdentityAttrs(identity)).toEqual({
      [PROJECT_ID_ATTR]: "prj_abc123",
      [PROJECT_DIRECTORY_ATTR]: "/repo",
    });
  });

  test("the directory falls back to location.directory when the project struct omits it", () => {
    // The one case the type cannot express: a host that yields a project with no
    // `directory`. The session cwd is the documented fallback.
    const identity = captureProjectIdentity(
      locationOf({ directory: "/repo/cwd", project: { id: "prj_abc123" } }),
    );

    expect(identity).toEqual({ id: "prj_abc123", directory: "/repo/cwd" });
  });

  test("an absent project struct resolves NO identity — absence, not a placeholder", () => {
    const identity = captureProjectIdentity(locationOf({ directory: "/repo/cwd" }));

    // `resolve_project_id` (storage/memory_project.rs) owns the 'unscoped'
    // default; the producing side never invents it.
    expect(identity).toBeUndefined();
    expect(projectIdentityAttrs(identity)).toEqual({});
  });

  test("an empty or non-string id is never emitted", () => {
    expect(captureProjectIdentity(locationOf({ project: { id: "" } }))).toBeUndefined();
    expect(
      captureProjectIdentity(
        locationOf({ project: { id: 42 as unknown as string, directory: "/repo" } }),
      ),
    ).toBeUndefined();
    expect(captureProjectIdentity(undefined)).toBeUndefined();
  });

  test("a resolved id alone still emits exactly one key (no empty directory attribute)", () => {
    const attrs = projectIdentityAttrs({ id: "prj_abc123" });

    expect(Object.keys(attrs)).toEqual([PROJECT_ID_ATTR]);
    expect(attrs[PROJECT_DIRECTORY_ATTR]).toBeUndefined();
  });

  test("the pair survives serialization as JSON strings (the wire form)", () => {
    const attrs = serialized(
      projectIdentityAttrs(
        captureProjectIdentity(
          locationOf({ project: { id: "prj_abc123", directory: "/repo" } }),
        ),
      ),
    );

    expect(attrs).toEqual({ "project.id": "prj_abc123", "project.directory": "/repo" });
    expect(typeof attrs["project.id"]).toBe("string");
    expect(typeof attrs["project.directory"]).toBe("string");
  });

  test("the keys are FLAT — never a `gen_ai.*` registry key", () => {
    expect(PROJECT_ID_ATTR).toBe("project.id");
    expect(PROJECT_DIRECTORY_ATTR).toBe("project.directory");
    expect(PROJECT_ID_ATTR.startsWith("gen_ai.")).toBe(false);
    expect(PROJECT_DIRECTORY_ATTR.startsWith("gen_ai.")).toBe(false);
    // Non-vacuity: the predicate would catch a registry-shaped key.
    expect("gen_ai.agent.name".startsWith("gen_ai.")).toBe(true);
  });
});

// ── The wiring (a seam ships with its production caller, G-525) ─────────────

describe("setup wiring (ST-6)", () => {
  const indexSource = readFileSync(join(SRC_DIR, "index.ts"), "utf8");

  test("setup captures the identity EXACTLY once, from the setup context", () => {
    const calls = indexSource.match(/captureProjectIdentity\(/g) ?? [];
    expect(calls).toHaveLength(1);
    expect(indexSource).toContain(
      "const projectIdentity = captureProjectIdentity(context.location);",
    );
    // …and the captured value is what reaches the handler context.
    expect(indexSource).toContain("projectIdentity,");
  });

  test("the capture sits on the ENABLED path — after the opt-out return", () => {
    const optOut = indexSource.indexOf("if (!config.enabled) return;");
    const capture = indexSource.indexOf("captureProjectIdentity(context.location)");
    // Both anchors must exist, so a rename cannot make this pin pass by -1 < -1.
    expect(optOut).toBeGreaterThan(-1);
    expect(capture).toBeGreaterThan(-1);
    expect(capture).toBeGreaterThan(optOut);
  });

  test("no other product module reads location.project (ONE capture site)", () => {
    const readers = sourceFiles(SRC_DIR)
      .filter((file) => LOCATION_PROJECT_READ.test(codeOnly(readFileSync(file, "utf8"))))
      .map((file) => file.slice(SRC_DIR.length + 1).split("\\").join("/"));

    expect(readers).toEqual(["project-identity.ts"]);
  });

  test("the reader scan is not satisfied by PROSE (comments stripped, G-430)", () => {
    // `types.ts` documents the pair with the literal phrase in comments; that is
    // documentation, not a read. Both halves are asserted so the stripper cannot
    // silently make the scan above vacuous.
    const typesSource = readFileSync(join(SRC_DIR, "types.ts"), "utf8");
    expect(LOCATION_PROJECT_READ.test(typesSource)).toBe(true);
    expect(LOCATION_PROJECT_READ.test(codeOnly(typesSource))).toBe(false);

    // …and it still CATCHES a real read, in both spellings.
    expect(LOCATION_PROJECT_READ.test("const id = location.project.id;")).toBe(true);
    expect(LOCATION_PROJECT_READ.test("const id = location?.project?.id;")).toBe(true);
  });
});

/** A read of the project member off a location value (plain or optional-chained). */
const LOCATION_PROJECT_READ = /location\??\.project\b/;

/** The source with block and line comments removed — code only, never prose. */
function codeOnly(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

/** Every non-test TypeScript module under `dir` (recursive). */
function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(path));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) found.push(path);
  }
  return found;
}
