/**
 * dispatch-tools.test.ts — Spec #3464 R-3.3 (QA row F-64), plugin-layer
 * predicate truth table.
 *
 * The ONE plugin vocabulary for OpenCode subagent-dispatch tools: exact
 * membership in the ordered pair ["subagent", "task"] — live `subagent` first,
 * legacy `task` second. Case-sensitive, no prefix/substring/trim.
 */
import { describe, expect, test } from "bun:test";
import {
  extractChildSessionId,
  isSubagentDispatchTool,
  SUBAGENT_DISPATCH_TOOL_NAMES,
} from "./dispatch-tools";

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

// ── Spec #3464 Fix 1 — extractChildSessionId truth table ────────────────────
//
// The dispatch tool's result text is the only place the child session id is
// available BEFORE the dispatch span ends (live `subagent` is asynchronous).
// Two exact shapes only: the live "working in the background (sessionID: …)"
// text and the legacy `<task id="…">` tag. Any other text → undefined (never a
// guessed/extracted substring).

describe("#3464 Fix 1 — extractChildSessionId truth table", () => {
  test("live subagent result text: parses the sessionID from the background notice", () => {
    expect(
      extractChildSessionId(
        "The subagent is working in the background (sessionID: ses_d8405069affeHvGg3fWKAonL4v)",
      ),
    ).toBe("ses_d8405069affeHvGg3fWKAonL4v");
    // Quotes around the id are tolerated; punctuation after the id terminates it.
    expect(extractChildSessionId('sessionID: "ses_quoted_id"')).toBe("ses_quoted_id");
    expect(extractChildSessionId("sessionID: 'ses_single')")).toBe("ses_single");
  });

  test("legacy task result text: parses the child id from the <task id=\"ses_…\"> tag", () => {
    expect(extractChildSessionId('<task id="ses_child_legacy">done</task>')).toBe(
      "ses_child_legacy",
    );
    expect(extractChildSessionId("<task id='ses_single_quoted'>ok</task>")).toBe(
      "ses_single_quoted",
    );
    expect(extractChildSessionId("<task id=ses_bare_id>ok</task>")).toBe("ses_bare_id");
  });

  test("absent / malformed / unrelated text returns undefined (no heuristic)", () => {
    for (const text of [
      "",
      "file body",
      "The subagent is working in the background (sessionID: )",
      "The subagent is working in the background (sessionID: not_a_session)",
      "sessionID: xyz_123",
      "sessionID: ses_",
      "ses_orphan_without_label",
      "<task>done</task>",
      '<task id="">done</task>',
      '<task id="not_a_session">done</task>',
      "<task>ses_not_an_attr</task>",
    ]) {
      expect(extractChildSessionId(text), JSON.stringify(text)).toBeUndefined();
    }
  });

  test("exact ids only — the whole ses_ token is captured, never a shortened prefix", () => {
    expect(extractChildSessionId("sessionID: ses_abc-def_123)")).toBe("ses_abc-def_123");
    expect(extractChildSessionId("sessionID: ses_abc.extra")).toBe("ses_abc");
    expect(extractChildSessionId("prefix_ses_abc")).toBeUndefined();
  });

  test("when both forms appear, the earliest match in the text wins", () => {
    expect(
      extractChildSessionId(
        '<task id="ses_legacy">x</task> then sessionID: ses_live',
      ),
    ).toBe("ses_legacy");
    expect(
      extractChildSessionId(
        "sessionID: ses_live then <task id=\"ses_legacy\">x</task>",
      ),
    ).toBe("ses_live");
  });
});
