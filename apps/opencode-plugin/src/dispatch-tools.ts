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
