/**
 * project-identity.ts — the flat project-identity pair every session emission
 * carries (Spec #3142 ST-6, AC-5).
 *
 * SOURCE OF TRUTH (ST-0, `.opencode/tmp/3142/st0-finding.md`): the plugin's
 * `setup(context)` argument carries `Location.Info`
 * (`@opencode/schema@2.4.1`, re-exported by `@opencode/plugin@2.4.1` —
 * `dist/promise/plugin.d.ts:28`):
 *
 *   Location.Info = { directory, workspaceID?, project: { id, directory, canonical } }
 *
 * Every brand is a PLAIN STRING at runtime, so `String(...)` is a lossless
 * projection of a `ProjectID` / `AbsolutePath`. `ProjectID.global` is a STATIC
 * on the schema (`schema.make("global")`, i.e. the sentinel id for "the global
 * project") — it is NOT a member of the value, so `project.id.global` must never
 * be read.
 *
 * WHY THE SETUP CONTEXT AND NOT AN EVENT: only `session.created` carries a
 * project id (`data.projectID`), and this host never delivers that event on its
 * `run` path (0 occurrences across three real captures — `index.ts` F-3).
 * `session.idle` carries `{ sessionID }` and nothing else; its envelope's
 * `LocationRef` has no `project` member. So the pair is captured ONCE at setup
 * and REUSED on both surfaces:
 *
 *   · the `fredo.session` span (`handlers/session.ts`, both emission sites:
 *     the child span at `session.created` and the turn root at
 *     `session.inbox.enqueued`);
 *   · the `session.idle` OTLP log record (`closeSession`).
 *
 * The keys are FLAT and Fredo-native — deliberately NOT `gen_ai.*`: the OTel
 * GenAI registry defines no project-identity key (engineering rule: a new
 * `gen_ai.*` key requires a PO-amended AC), and the Rust side
 * (`storage/memory_project.rs` → `resolve_project_id`) already parses exactly
 * this flat pair out of the session row.
 *
 * ABSENCE IS THE VALUE: a host that resolves no project id emits NO
 * `project.id` key at all (never an empty string, never a `'unscoped'`
 * placeholder — the consumer's `resolve_project_id` owns that default). This is
 * additive by construction: a context with no captured identity emits exactly
 * what it emitted before.
 */

import type { PluginContext, ProjectIdentity } from "./types";

/**
 * Flat attribute key carrying the OpenCode project id (`ProjectID`,
 * `"project.id"` at runtime on the wire).
 */
export const PROJECT_ID_ATTR = "project.id" as const;

/** Flat attribute key carrying the project ROOT directory (`AbsolutePath`). */
export const PROJECT_DIRECTORY_ATTR = "project.directory" as const;

/** First non-empty string of `value`, else undefined (never `""` as a value). */
function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined;
  return String(value);
}

/**
 * Captures the project identity from the setup context (Spec #3142 ST-6).
 *
 * `location` is typed as the HOST's `Location.Info`, so a rename or removal of
 * `project.id` / `project.directory` / `directory` at a version bump is a
 * COMPILE error rather than a silent `undefined` (G-028: no handler is authored
 * against a guessed shape). The reads below are still written defensively for
 * the one case the type cannot express — a host that omits the (required)
 * `project` struct at runtime, where `location.directory` is the fallback
 * directory and a missing id means the pair is simply not emitted.
 *
 * Returns undefined when no project id resolves: absence is the correct value.
 */
export function captureProjectIdentity(
  location: PluginContext["location"] | undefined,
): ProjectIdentity | undefined {
  // Compile-checked access: `Location.Info.project` is exactly the struct ST-0
  // verified. The narrowing to `unknown` members is what makes the runtime
  // guards below honest without a cast.
  const project: { id?: unknown; directory?: unknown } | undefined = location?.project;
  const id = nonEmptyString(project?.id);
  if (id === undefined) return undefined;

  const directory =
    nonEmptyString(project?.directory) ?? nonEmptyString(location?.directory);
  return directory === undefined ? { id } : { id, directory };
}

/**
 * The flat attribute fragment to spread into an emission's attribute map.
 *
 * A context with no captured identity yields an EMPTY object, so the keys are
 * absent from the wire rather than present-and-empty (G-413: an unset optional's
 * key is never carried).
 */
export function projectIdentityAttrs(
  identity: ProjectIdentity | undefined,
): Record<string, string> {
  if (!identity) return {};
  const attrs: Record<string, string> = { [PROJECT_ID_ATTR]: identity.id };
  if (identity.directory !== undefined && identity.directory.length > 0) {
    attrs[PROJECT_DIRECTORY_ATTR] = identity.directory;
  }
  return attrs;
}
