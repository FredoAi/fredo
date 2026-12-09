/**
 * model-config.test.ts — the derivation pin (Spec #3342 ST-1).
 *
 * WHAT THIS FILE PINS
 *   · the emitted version's FORMAT (`^[0-9a-f]{12}$`) and its DETERMINISM —
 *     including that a re-format/key re-order of the file does not move it and a
 *     revert returns the prior value (R-2.a/R-2.b);
 *   · the READ-KEY sensitivity that makes AC2 observable: an effort change moves
 *     the version; a NON-read key (`agents.<a>.permissions`) does not (R-2.c);
 *   · the effort RESOLUTION ORDER: variant override → model `settings` →
 *     legacy per-agent `reasoningEffort` → unresolved (R-3.a);
 *   · the AC5 OMIT MATRIX — every unresolved configuration yields NO entry, so
 *     the caller emits an ABSENT key and never a placeholder;
 *   · the NO-FALL-THROUGH rule: an explicit `FREDO_MODEL_CONFIG_PATH` that fails
 *     to load does not silently measure a different configuration (R-5.b).
 *
 * Every fixture declares the drive's agent (`build`) with a model ref containing
 * a `/` and the matching `providers.<p>.models.<m>` block — the index is keyed by
 * the running agent label, so a fixture that omits it makes every AC2/AC3 leg
 * omit and read as AC5 (the QA's finding).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MODEL_CONFIG_PATH_ENV,
  buildModelConfigIndex,
  canonicalJson,
  loadModelConfigFiles,
  modelConfigProjection,
  resolveModelConfigVersion,
  resolveReasoningLevel,
} from "./model-config";
import type { ModelConfigFile, ModelConfigProjection } from "./model-config";

/** Absolute path of one committed fixture. */
function fixturePath(name: string): string {
  return fileURLToPath(new URL(`./fixtures/model-config/${name}`, import.meta.url));
}

/** Loads one fixture THROUGH the production seam (explicit path). */
function loadFixture(name: string): ModelConfigFile[] | undefined {
  return loadModelConfigFiles({ [MODEL_CONFIG_PATH_ENV]: fixturePath(name) }, "/nonexistent-cwd", "/nonexistent-home");
}

/** The index for one fixture. */
function indexFor(name: string) {
  return buildModelConfigIndex(loadFixture(name));
}

/** The `build` entry for one fixture (throws when absent — a fixture defect, not an omit). */
function buildEntry(name: string) {
  const entry = indexFor(name).get("build");
  if (!entry) throw new Error(`fixture ${name} produced no entry for the drive's agent "build"`);
  return entry;
}

/** A recursively key-REVERSED deep copy — the canonicalization control. */
function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => reverseKeys(item));
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).reverse()) out[key] = reverseKeys(source[key]);
    return out;
  }
  return value;
}

const VALID_VERSION = /^[0-9a-f]{12}$/;

// ── canonicalJson ───────────────────────────────────────────────────────────

describe("canonicalJson", () => {
  test("is key-order independent and whitespace-free", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(canonicalJson({ a: { c: 3, d: 2 }, b: 1 })).toBe(canonicalJson({ b: 1, a: { d: 2, c: 3 } }));
    expect(canonicalJson({ a: 1 })).not.toContain(" ");
  });

  test("preserves ARRAY order (a variant list is ordered data, not a set)", () => {
    expect(canonicalJson([3, 1, 2])).toBe("[3,1,2]");
  });

  test("drops undefined members so an absent lever digests as absent", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe(canonicalJson({ a: 1 }));
  });
});

// ── the version ─────────────────────────────────────────────────────────────

describe("resolveModelConfigVersion", () => {
  test("emits exactly 12 lowercase hex characters", () => {
    const entry = buildEntry("era-a.json");
    expect(entry.version).toMatch(VALID_VERSION);
    expect(entry.version).toHaveLength(12);
  });

  test("is stable across re-computation (computed once at init, read per span)", () => {
    const projection = modelConfigProjection(loadFixture("era-a.json")![0]!, "build")!;
    expect(resolveModelConfigVersion(projection)).toBe(resolveModelConfigVersion(projection));
  });

  test("a change to a READ key moves it, and a revert returns the prior value", () => {
    const eraA = buildEntry("era-a.json").version;
    const eraB = buildEntry("era-b-effort-max.json").version;
    const reverted = buildEntry("era-a.json").version;
    expect(eraB).not.toBe(eraA);
    expect(reverted).toBe(eraA);
  });

  test("a NON-read key change does not move it (R-2.c — the whole-file-digest control)", () => {
    // era-a-perms-only.json differs from era-a.json ONLY in agents.build.permissions.
    const eraA = buildEntry("era-a.json");
    const permsOnly = buildEntry("era-a-perms-only.json");
    expect(permsOnly.version).toBe(eraA.version);
    expect(permsOnly.reasoningLevel).toBe(eraA.reasoningLevel);
  });

  test("a key-reordered / re-formatted copy of the same configuration digests identically", () => {
    const original = loadFixture("era-a.json")![0]!;
    const reordered: ModelConfigFile = { data: reverseKeys(original.data) as Record<string, unknown> };
    const originalProjection = modelConfigProjection(original, "build")!;
    const reorderedProjection = modelConfigProjection(reordered, "build")!;
    expect(resolveModelConfigVersion(reorderedProjection)).toBe(resolveModelConfigVersion(originalProjection));
  });
});

// ── the effort ──────────────────────────────────────────────────────────────

describe("resolveReasoningLevel — the resolution order (R-3.a)", () => {
  const base: ModelConfigProjection = { model: "p/m", variant: null };

  test("1. a variant override wins over the model settings", () => {
    const projection: ModelConfigProjection = {
      ...base,
      variant: "max",
      settings: { reasoningEffort: "high" },
      variants: [{ id: "max", settings: { reasoningEffort: "max" } }],
    };
    expect(resolveReasoningLevel(projection)).toBe("max");
  });

  test("2. the model settings apply when the variant declares no override", () => {
    const projection: ModelConfigProjection = {
      ...base,
      variant: "max",
      settings: { reasoningEffort: "high" },
      variants: [{ id: "other", settings: { reasoningEffort: "low" } }],
    };
    expect(resolveReasoningLevel(projection)).toBe("high");
  });

  test("3. the legacy per-agent effort applies when no settings declare one (F-3)", () => {
    expect(resolveReasoningLevel({ ...base, agentReasoningEffort: "high" })).toBe("high");
  });

  test("4. unresolved yields undefined — never a default, never a sentinel", () => {
    expect(resolveReasoningLevel(base)).toBeUndefined();
    expect(resolveReasoningLevel({ ...base, settings: {} })).toBeUndefined();
  });

  test("the value is the configuration's EXACT string (never normalized)", () => {
    expect(resolveReasoningLevel({ ...base, settings: { reasoningEffort: "max" } })).toBe("max");
    expect(resolveReasoningLevel({ ...base, settings: { reasoningEffort: "MAX" } })).toBe("MAX");
  });
});

// ── the projection ──────────────────────────────────────────────────────────

describe("modelConfigProjection", () => {
  test("resolves the current shape: the model ref splits at the FIRST slash", () => {
    const projection = modelConfigProjection(loadFixture("era-a.json")![0]!, "build")!;
    expect(projection.model).toBe("commandcode/deepseek/deepseek-v4.1-flash");
    expect(projection.variant).toBeNull();
    expect(projection.settings).toEqual({ reasoningEffort: "high" });
    expect(projection.body).toEqual({ temperature: 1.0, top_p: 0.95 });
    expect(projection.limit).toEqual({ context: 1048576, output: 131072 });
    expect(projection.compaction).toEqual({ auto: true, buffer: 200000 });
  });

  test("splits the `#variant` suffix off the model ref", () => {
    const file: ModelConfigFile = {
      data: {
        agents: { build: { model: "commandcode/deepseek/deepseek-v4.1-flash#max" } },
        providers: {
          commandcode: {
            models: { "deepseek/deepseek-v4.1-flash": { settings: { reasoningEffort: "high" } } },
          },
        },
      },
    };
    const projection = modelConfigProjection(file, "build")!;
    expect(projection.model).toBe("commandcode/deepseek/deepseek-v4.1-flash");
    expect(projection.variant).toBe("max");
  });

  test("tolerates the LEGACY singular `agent` container (F-3)", () => {
    const projection = modelConfigProjection(loadFixture("legacy-agent-singular.json")![0]!, "build")!;
    expect(projection.model).toBe("commandcode/deepseek/deepseek-v4.1-flash");
    expect(projection.agentReasoningEffort).toBe("high");
    expect(projection.settings).toBeUndefined();
  });

  test("an undeclared agent projects nothing", () => {
    expect(modelConfigProjection(loadFixture("era-a.json")![0]!, "plan")).toBeUndefined();
  });

  test("an agent with NO model projects nothing (AC5)", () => {
    expect(modelConfigProjection(loadFixture("no-agent-model.json")![0]!, "build")).toBeUndefined();
  });

  test("a MALFORMED model ref (no `/`) projects nothing (AC5)", () => {
    const file: ModelConfigFile = { data: { agents: { build: { model: "deepseek-v4.1-flash" } } } };
    expect(modelConfigProjection(file, "build")).toBeUndefined();
  });

  test("a model ref with no provider block still projects the ref (levers simply absent)", () => {
    const file: ModelConfigFile = { data: { agents: { build: { model: "vendor/model" } } } };
    const projection = modelConfigProjection(file, "build")!;
    expect(projection.model).toBe("vendor/model");
    expect(projection.settings).toBeUndefined();
    expect(resolveModelConfigVersion(projection)).toMatch(VALID_VERSION);
  });
});

// ── loading + the seam ──────────────────────────────────────────────────────

describe("loadModelConfigFiles", () => {
  let scratch = "";

  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), "fredo-model-config-"));
    // A perfectly valid configuration the DEFAULT search would find.
    writeFileSync(
      join(scratch, "opencode.json"),
      JSON.stringify({ agents: { build: { model: "commandcode/deepseek/deepseek-v4.1-flash" } } }),
      "utf8",
    );
  });

  afterAll(() => {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  });

  test("the explicit seam wins", () => {
    const files = loadFixture("era-a.json")!;
    expect(files).toHaveLength(1);
    expect((files[0]!.data["agents"] as Record<string, unknown>)["build"]).toBeDefined();
  });

  test("an explicit path that fails to load NEVER falls through (R-5.b)", () => {
    // The cwd DOES hold a valid opencode.json: a fall-through would find it.
    const fallthroughControl = loadModelConfigFiles({}, scratch, "/nonexistent-home");
    expect(fallthroughControl).toHaveLength(1);

    const explicitMissing = loadModelConfigFiles(
      { [MODEL_CONFIG_PATH_ENV]: join(scratch, "does-not-exist.json") },
      scratch,
      "/nonexistent-home",
    );
    expect(explicitMissing).toBeUndefined();
  });

  test("the default search reads <cwd>/opencode.json", () => {
    const files = loadModelConfigFiles({}, scratch, "/nonexistent-home")!;
    expect(files).toHaveLength(1);
    expect(buildModelConfigIndex(files).get("build")).toBeDefined();
  });

  test("nothing anywhere yields undefined (AC5)", () => {
    expect(loadModelConfigFiles({}, "/nonexistent-cwd", "/nonexistent-home")).toBeUndefined();
  });

  test("an unparseable file contributes nothing; with no other file the result is undefined (AC5)", () => {
    expect(loadFixture("malformed.json")).toBeUndefined();
    expect(buildModelConfigIndex(loadFixture("malformed.json")).size).toBe(0);
  });

  test("a JSONC file with comments parses — and a `//` inside a string survives", () => {
    const path = join(scratch, "opencode.jsonc");
    writeFileSync(
      path,
      [
        "{",
        "  // the drive's agent",
        '  "agents": { "build": { "model": "commandcode/deepseek/deepseek-v4.1-flash" } },',
        '  "note": "https://example.test/a//b",',
        "  /* block comment */",
        '  "providers": {}',
        "}",
      ].join("\n"),
      "utf8",
    );
    const files = loadModelConfigFiles({ [MODEL_CONFIG_PATH_ENV]: path }, "/nonexistent-cwd", "/nonexistent-home")!;
    expect(files).toHaveLength(1);
    expect(files[0]!.data["note"]).toBe("https://example.test/a//b");
    expect(buildModelConfigIndex(files).get("build")).toBeDefined();
  });
});

// ── the index (the AC5 omit matrix) ─────────────────────────────────────────

describe("buildModelConfigIndex — the AC5 omit matrix", () => {
  test("every committed fixture resolves (or omits) exactly as the drive requires", () => {
    const matrix: { fixture: string; entry: "present" | "absent"; level?: string }[] = [
      { fixture: "era-a.json", entry: "present", level: "high" },
      { fixture: "era-b-effort-max.json", entry: "present", level: "max" },
      { fixture: "era-a-perms-only.json", entry: "present", level: "high" },
      { fixture: "era-c-no-effort.json", entry: "present" },
      { fixture: "legacy-agent-singular.json", entry: "present", level: "high" },
      { fixture: "malformed.json", entry: "absent" },
      { fixture: "no-agent-model.json", entry: "absent" },
    ];

    for (const row of matrix) {
      const entry = indexFor(row.fixture).get("build");
      if (row.entry === "absent") {
        expect(entry).toBeUndefined();
        continue;
      }
      expect(entry).toBeDefined();
      expect(entry!.version).toMatch(VALID_VERSION);
      expect(entry!.reasoningLevel).toBe(row.level);
    }
  });

  test("era-c-no-effort keeps the VERSION while omitting the LEVEL (R-3's omission control)", () => {
    const entry = buildEntry("era-c-no-effort.json");
    expect(entry.version).toMatch(VALID_VERSION);
    expect(entry.reasoningLevel).toBeUndefined();
    expect("reasoningLevel" in entry).toBe(false);
  });

  test("an undefined file list yields an empty index (no config found)", () => {
    expect(buildModelConfigIndex(undefined).size).toBe(0);
  });

  test("the index is keyed by the agent name the drive's turn carries", () => {
    expect([...indexFor("era-a.json").keys()]).toEqual(["build"]);
  });
});
