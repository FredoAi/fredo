/**
 * dispatch-tools.test.ts — Spec #3464 R-3.3 (QA row F-64), plugin-layer
 * predicate truth table.
 *
 * The ONE plugin vocabulary for OpenCode subagent-dispatch tools: exact
 * membership in the ordered pair ["subagent", "task"] — live `subagent` first,
 * legacy `task` second. Case-sensitive, no prefix/substring/trim.
 */
import { describe, expect, test } from "bun:test";
import { isSubagentDispatchTool, SUBAGENT_DISPATCH_TOOL_NAMES } from "./dispatch-tools";

describe("#3464 R-3.3 — plugin dispatch-tool predicate (F-64)", () => {
  test("accepts exactly the live and legacy dispatch tool names", () => {
    expect(isSubagentDispatchTool("subagent")).toBe(true);
    expect(isSubagentDispatchTool("task")).toBe(true);
  });

  test("rejects every non-member: ordinary, similar-sounding, case variant, prefix/suffix, empty, padded", () => {
    for (const name of [
      "bash",
      "subagents",
      "my_subagent",
      "Task",
      "task.foo",
      "",
      " subagent ",
    ]) {
      expect(isSubagentDispatchTool(name), JSON.stringify(name)).toBe(false);
    }
  });

  test("SUBAGENT_DISPATCH_TOOL_NAMES deep-equals [\"subagent\", \"task\"] in order", () => {
    expect([...SUBAGENT_DISPATCH_TOOL_NAMES]).toEqual(["subagent", "task"]);
    expect(SUBAGENT_DISPATCH_TOOL_NAMES).toHaveLength(2);
    expect(SUBAGENT_DISPATCH_TOOL_NAMES[0]).toBe("subagent");
    expect(SUBAGENT_DISPATCH_TOOL_NAMES[1]).toBe("task");
  });
});
