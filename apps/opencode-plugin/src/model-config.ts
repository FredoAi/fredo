/**
 * model-config.ts — the model-configuration identity derivation (Spec #3342 ST-1).
 *
 * WHY THIS MODULE EXISTS
 * A `fredo.llm` span must be attributable to the model configuration that
 * produced it (AC1/AC2), and the reasoning effort in effect must be recoverable
 * from the record (AC3). Neither value exists on the turn payload: the V2
 * `session.step.started` payload carries `{ agent, model: { id, providerID },
 * started }` and nothing else (handlers/message.ts:14-26), and a digest of that
 * tuple is INVARIANT under a `settings.reasoningEffort` change — exactly the
 * change class the spec measures (architect F-2). So the identity is derived
 * from the CONFIGURATION CONTENT, once at plugin init, and read per span.
 *
 * THE CONTRACT (frozen by the plan's §API Contracts):
 *   loadModelConfigFiles  → the parsed configuration file(s), or undefined
 *   buildModelConfigIndex → Map<agent, { version, reasoningLevel? }>
 *   modelConfigProjection → the behavioural lever set for one agent
 *   resolveModelConfigVersion → sha256(canonicalJson(projection))[0..12]
 *   resolveReasoningLevel → variant override → model settings → legacy agent
 *   canonicalJson → recursively key-sorted, whitespace-free JSON
 *
 * INVARIANTS
 *   · FAIL-SAFE: every failure mode of this module is OMISSION. No config, an
 *     unreadable/unparseable file, an unresolved agent, an agent with no model,
 *     a malformed model ref — each yields `undefined`/an empty index, so the
 *     caller emits nothing (AC5). No placeholder is ever fabricated.
 *   · An EXPLICIT `FREDO_MODEL_CONFIG_PATH` that fails to load returns
 *     `undefined` and NEVER falls through to the default search (R-5.b) — a
 *     typo must not silently measure a different era.
 *   · BOUNDED OUTPUT: 12 lowercase hex characters. The configuration's contents
 *     and its resolved path are never returned for a span, never logged.
 *   · NO NEW DEPENDENCY and NO NETWORK: `node:fs` + `node:crypto` only.
 *
 * CONFIG-SHAPE TOLERANCE (architect F-3). A captured historical configuration
 * uses `agent` (singular) with a per-agent `reasoningEffort`, while the current
 * shape uses `agents` plus the provider-model block's `settings.reasoningEffort`.
 * Both containers and both effort locations are accepted, or the derivation
 * silently omits on a host whose config predates the current schema.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir as osHomedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { PluginEnv } from "./config";

/**
 * The environment variable that overrides the configuration search (the seam
 * the QA drive uses to swap configurations without touching the human-owned
 * `opencode.json`). Read at CALL time, inside this module — `config.ts` stays
 * untouched so its opt-out semantics are provably unchanged.
 */
export const MODEL_CONFIG_PATH_ENV = "FREDO_MODEL_CONFIG_PATH" as const;

/** The directory opencode keeps its global configuration in (`<home>/.config/opencode`). */
const GLOBAL_CONFIG_DIR = join(".config", "opencode");

/** The configuration filenames searched in each directory, in order. */
const CONFIG_FILENAMES = ["opencode.json", "opencode.jsonc"] as const;

/** The emitted version shape: 12 lowercase hex characters. */
const VERSION_PATTERN = /^[0-9a-f]{12}$/;

/** One loaded configuration document. The path is deliberately NOT carried — it is never emitted. */
export interface ModelConfigFile {
  /** The parsed configuration object (a JSON/JSONC document). */
  readonly data: Record<string, unknown>;
}

/** One agent's resolved configuration identity. */
export interface ModelConfigEntry {
  /** `^[0-9a-f]{12}$` — sha256 of the canonical projection, first 12 hex chars. */
  version: string;
  /** The configuration's exact `reasoningEffort` string, or undefined when none is declared. */
  reasoningLevel?: string;
}

/**
 * The behavioural lever set the digest covers. `undefined` fields are dropped
 * before hashing, so a projection that declares nothing extra digests stably.
 *
 * Every field is READ VERBATIM from the configuration — never normalized,
 * re-typed or re-spelled — so a revert returns the prior version (AC2).
 */
export interface ModelConfigProjection {
  /** The agent's configured model ref WITHOUT the variant: `commandcode/deepseek/deepseek-v4.1-flash`. */
  model: string;
  /** The `#max` suffix, or null when the model string carries no variant. */
  variant: string | null;
  /** `providers.<p>.models.<m>.settings` verbatim (holds `reasoningEffort`). */
  settings?: unknown;
  /** `providers.<p>.models.<m>.body` verbatim (temperature / top_p). */
  body?: unknown;
  /** `providers.<p>.models.<m>.limit` verbatim (context / output). */
  limit?: unknown;
  /** `providers.<p>.models.<m>.variants` verbatim (per-variant setting overrides). */
  variants?: unknown;
  /** The top-level `compaction` block verbatim — config-owned behaviour. */
  compaction?: unknown;
  /**
   * The LEGACY per-agent `agent.<a>.reasoningEffort` (architect F-3), when the
   * configuration predates the provider-model `settings` location. Carried in
   * the projection because it is a BEHAVIOURAL lever: it must move the digest
   * (AC2) and it is the last rung of the effort resolution order (R-3.a).
   */
  agentReasoningEffort?: string;
}

// ── Canonical JSON ───────────────────────────────────────────────────────────

/** Recursively key-sorts objects; arrays keep their order. `undefined` members are dropped. */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const item = source[key];
      if (item === undefined) continue;
      sorted[key] = canonicalize(item);
    }
    return sorted;
  }
  return value;
}

/**
 * Canonical JSON: recursively key-sorted and whitespace-free, so a re-format or
 * a key re-order of the configuration does NOT change the digest (R-2.a).
 * Arrays keep their declared order (order is meaningful in a variant list).
 */
export function canonicalJson(value: unknown): string {
  const canonical = canonicalize(value);
  return canonical === undefined ? "null" : JSON.stringify(canonical);
}

// ── Configuration loading ────────────────────────────────────────────────────

/**
 * Strips `//` and block comments from JSONC source. String-aware: a `//` or `/*`
 * INSIDE a quoted string (a URL, a glob) is preserved, and escapes are honoured,
 * so the stripped text is still valid JSON.
 */
function stripJsonComments(source: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    const next = source[index + 1];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") index += 1;
      out += "\n";
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) index += 1;
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}

/** Reads + parses one configuration file. Returns undefined when absent or unparseable (AC5). */
function readConfigFile(path: string): ModelConfigFile | undefined {
  try {
    if (!existsSync(path)) return undefined;
    const raw = readFileSync(path, "utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // `.jsonc` tolerance: retry with comments stripped. A still-invalid
      // document contributes nothing — the caller treats it as absent.
      parsed = JSON.parse(stripJsonComments(raw));
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    return { data: parsed as Record<string, unknown> };
  } catch {
    return undefined;
  }
}

/** Resolves a configured path against `cwd` when it is relative. */
function resolveConfigPath(path: string, cwd: string): string {
  return isAbsolute(path) ? path : join(cwd, path);
}

/**
 * Reads + parses the active configuration. Search order (F-3 tolerant):
 *   1. `FREDO_MODEL_CONFIG_PATH` (explicit — if set and it fails to load, return
 *      undefined; NEVER fall through — R-5.b)
 *   2. `<cwd>/opencode.json`, `<cwd>/opencode.jsonc`
 *   3. `<homedir>/.config/opencode/opencode.json`, `…opencode.jsonc`
 *      (the global dir is `<home>/.config/opencode` — the plugins dir's parent)
 *
 * Returns undefined when nothing loads. A file that does not parse contributes
 * nothing; if none remain, the result is undefined (AC5).
 */
export function loadModelConfigFiles(
  env: PluginEnv = process.env,
  cwd: string = process.cwd(),
  homedir: string = osHomedir(),
): ModelConfigFile[] | undefined {
  const explicit = env[MODEL_CONFIG_PATH_ENV];
  if (typeof explicit === "string" && explicit.length > 0) {
    const file = readConfigFile(resolveConfigPath(explicit, cwd));
    // R-5.b: an explicit path is authoritative. No fall-through, ever.
    return file ? [file] : undefined;
  }

  const candidates = [
    ...CONFIG_FILENAMES.map((name) => join(cwd, name)),
    ...CONFIG_FILENAMES.map((name) => join(homedir, GLOBAL_CONFIG_DIR, name)),
  ];
  const files: ModelConfigFile[] = [];
  for (const path of candidates) {
    const file = readConfigFile(path);
    if (file) files.push(file);
  }
  return files.length > 0 ? files : undefined;
}

// ── Projection ───────────────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The agent map, tolerating the legacy singular `agent` container (F-3). */
function agentContainer(data: Record<string, unknown>): Record<string, unknown> | undefined {
  const current = data["agents"];
  if (isRecord(current)) return current;
  const legacy = data["agent"];
  if (isRecord(legacy)) return legacy;
  return undefined;
}

/** Splits `<provider>/<model id>[#variant]`; the model id may itself contain slashes. */
function splitModelRef(ref: string): { provider: string; modelID: string; model: string; variant: string | null } | undefined {
  const hashIndex = ref.indexOf("#");
  const withoutVariant = hashIndex >= 0 ? ref.slice(0, hashIndex) : ref;
  const variant = hashIndex >= 0 ? ref.slice(hashIndex + 1) : null;
  const slashIndex = withoutVariant.indexOf("/");
  if (slashIndex <= 0 || slashIndex === withoutVariant.length - 1) return undefined;
  const provider = withoutVariant.slice(0, slashIndex);
  const modelID = withoutVariant.slice(slashIndex + 1);
  if (!provider || !modelID) return undefined;
  return { provider, modelID, model: withoutVariant, variant: variant && variant.length > 0 ? variant : null };
}

/** The `providers.<p>.models.<m>` block, or undefined when the configuration does not declare it. */
function providerModelBlock(data: Record<string, unknown>, provider: string, modelID: string): Record<string, unknown> | undefined {
  const providers = data["providers"];
  if (!isRecord(providers)) return undefined;
  const providerEntry = providers[provider];
  if (!isRecord(providerEntry)) return undefined;
  const models = providerEntry["models"];
  if (!isRecord(models)) return undefined;
  const block = models[modelID];
  return isRecord(block) ? block : undefined;
}

/**
 * Pure. Resolves `agents.<a>` OR legacy `agent.<a>` (F-3) → model ref →
 * provider-model block. Returns undefined when the agent is not declared, has
 * no `model`, or the ref is malformed (`no-agent-model.json` / a bare id).
 *
 * A model ref whose provider-model block is absent still projects: the agent's
 * configuration IS resolved (the ref is the identity), it simply declares no
 * behavioural levers — the digest then covers the ref alone.
 */
export function modelConfigProjection(
  file: ModelConfigFile,
  agent: string,
): ModelConfigProjection | undefined {
  const data = file.data;
  const container = agentContainer(data);
  if (!container) return undefined;
  const entry = container[agent];
  if (!isRecord(entry)) return undefined;

  const modelRef = entry["model"];
  if (typeof modelRef !== "string") return undefined;
  const split = splitModelRef(modelRef.trim());
  if (!split) return undefined;

  const block = providerModelBlock(data, split.provider, split.modelID);
  const legacyEffort = entry["reasoningEffort"];
  const projection: ModelConfigProjection = { model: split.model, variant: split.variant };
  if (block) {
    if (block["settings"] !== undefined) projection.settings = block["settings"];
    if (block["body"] !== undefined) projection.body = block["body"];
    if (block["limit"] !== undefined) projection.limit = block["limit"];
    if (block["variants"] !== undefined) projection.variants = block["variants"];
  }
  if (data["compaction"] !== undefined) projection.compaction = data["compaction"];
  if (typeof legacyEffort === "string" && legacyEffort.length > 0) {
    projection.agentReasoningEffort = legacyEffort;
  }
  return projection;
}

/** Every agent name a configuration declares, across both containers (F-3). */
function declaredAgents(file: ModelConfigFile): string[] {
  const container = agentContainer(file.data);
  return container ? Object.keys(container) : [];
}

// ── Version + effort ─────────────────────────────────────────────────────────

/** Pure. `sha256(canonicalJson(projection)).slice(0, 12)` — deterministic, bounded. */
export function resolveModelConfigVersion(projection: ModelConfigProjection): string {
  return createHash("sha256").update(canonicalJson(projection)).digest("hex").slice(0, 12);
}

/** Reads `settings.reasoningEffort` from an unknown settings-shaped value. */
function reasoningEffortOf(settings: unknown): string | undefined {
  if (!isRecord(settings)) return undefined;
  const effort = settings["reasoningEffort"];
  return typeof effort === "string" && effort.length > 0 ? effort : undefined;
}

/** The `variants[]` entry whose `id` matches, if any. */
function variantOverride(variants: unknown, variant: string): string | undefined {
  if (!Array.isArray(variants)) return undefined;
  for (const item of variants) {
    if (!isRecord(item)) continue;
    if (item["id"] !== variant) continue;
    const effort = reasoningEffortOf(item["settings"]);
    if (effort) return effort;
  }
  return undefined;
}

/**
 * Pure. Variant override → model `settings.reasoningEffort` → legacy per-agent
 * `reasoningEffort` → undefined (R-3.a). The value is the configuration's EXACT
 * string — never normalized or translated (R-3.b, registry note 19).
 */
export function resolveReasoningLevel(projection: ModelConfigProjection): string | undefined {
  if (projection.variant) {
    const override = variantOverride(projection.variants, projection.variant);
    if (override) return override;
  }
  const fromSettings = reasoningEffortOf(projection.settings);
  if (fromSettings) return fromSettings;
  return projection.agentReasoningEffort;
}

// ── Index ────────────────────────────────────────────────────────────────────

/**
 * Builds the per-agent index ONCE at plugin init. The FIRST file that resolves
 * an agent wins (the project config precedes the global one, matching the search
 * order). An empty map ⇒ every turn omits (AC5).
 */
export function buildModelConfigIndex(
  files: ModelConfigFile[] | undefined,
): Map<string, ModelConfigEntry> {
  const index = new Map<string, ModelConfigEntry>();
  if (!files) return index;
  for (const file of files) {
    for (const agent of declaredAgents(file)) {
      if (index.has(agent)) continue;
      const projection = modelConfigProjection(file, agent);
      if (!projection) continue;
      const entry: ModelConfigEntry = { version: resolveModelConfigVersion(projection) };
      const level = resolveReasoningLevel(projection);
      if (level) entry.reasoningLevel = level;
      index.set(agent, entry);
    }
  }
  return index;
}

/** True when `value` is a well-formed emitted version (`^[0-9a-f]{12}$`). */
export function isModelConfigVersion(value: string | undefined): value is string {
  return typeof value === "string" && VERSION_PATTERN.test(value);
}
