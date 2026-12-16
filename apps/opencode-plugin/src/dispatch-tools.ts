/**
 * dispatch-tools.ts — the ONE vocabulary for OpenCode subagent-dispatch tools.
 *
 * OpenCode's live subagent dispatch tool is `subagent`; legacy tooling emits
 * `task`. Both obey the same dispatch contract: they open a `fredo.tool.<tool>`
 * span in the parent session that carries the child-completion attributes and
 * that resolves a child session's parent from the pending span set.
 *
 * Exact membership only — case-sensitive, no prefix, substring or trim — so a
 * tool that merely resembles a dispatch tool is never classified as one.
 */
export const SUBAGENT_DISPATCH_TOOL_NAMES = ["subagent", "task"] as const;

/** True iff `tool` is exactly one of the recognized subagent-dispatch tools. */
export function isSubagentDispatchTool(tool: string): boolean {
  return (SUBAGENT_DISPATCH_TOOL_NAMES as readonly string[]).includes(tool);
}

/** Live `subagent` result text: "The subagent is working in the background (sessionID: ses_…)". */
const LIVE_SESSION_ID_RE = /sessionID:\s*["']?(ses_[A-Za-z0-9_-]+)/;

/** Legacy `task` result text: `<task id="ses_…">…</task>`. */
const LEGACY_TASK_ID_RE = /<task\b[^>]*\bid=["']?(ses_[A-Za-z0-9_-]+)/;

/**
 * Extracts the child session id from a dispatch tool's result text.
 *
 * Live `subagent` results name the child as `sessionID: ses_…`; legacy `task`
 * results carry it on the `<task id="ses_…">` tag. Returns the first match of
 * either form (the earliest in the text) — exact ids only, `undefined` when
 * neither matches (no other heuristic).
 */
export function extractChildSessionId(resultText: string): string | undefined {
  if (!resultText) return undefined;
  const live = LIVE_SESSION_ID_RE.exec(resultText);
  const legacy = LEGACY_TASK_ID_RE.exec(resultText);
  if (live && legacy) return live.index <= legacy.index ? live[1] : legacy[1];
  return live?.[1] ?? legacy?.[1];
}
