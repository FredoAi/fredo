# references-query smoke tests

The standard smoke boilerplate (app window, console, feature surface, settings, screenshot) does NOT
apply: this slice has no application, no webview and no telemetry surface. The smoke checks below are
the adapted equivalents -- a parse, a first-line contract, and a skill-shape check.

- [ ] S-1 The harness runs green. `powershell -File .opencode/scripts/test-scripts.ps1` exits 0 and
      reports a total of at least 348. Expected: exit 0. Edge: a green run that reports exactly 348
      with no syntax line for `references-query.ps1` means the census entry is missing (R-3).

- [ ] S-2 The new script parses. The harness's syntax census prints a line for
      `references-query.ps1`. Expected: present. Edge: a script absent from the `$scripts` array
      prints no line and is never parsed -- the silent failure mode.

- [ ] S-3 The skill is shaped like a skill. `read` `.opencode/skills/references-query/SKILL.md`:
      the front-matter `name` equals the folder name (`references-query`), the body is under 500
      lines, and the description is third-person and trigger-led. Expected: all three. Edge: a name
      that differs from the folder makes the skill unloadable by name.

- [ ] S-4 The first line of the index is the count. A `-Index` answer begins with
      `INDEX: N records`. Expected: the count line is first, always complete, and survives a
      truncated row list. Edge: the default cap is expected to truncate the 560-row list, so a
      truncated answer is the NORMAL case -- it is not a defect, and a missing count line is.
