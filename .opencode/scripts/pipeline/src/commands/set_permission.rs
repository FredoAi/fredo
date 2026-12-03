//! `set-permission` — the ordered `agents.<role>.permissions` editor (text-
//! surgical, order-preserving, chain-deny family re-emitted last).

use crate::prelude::*;


/// `set-permission` — thin command module (ST-6 / AC2). G2 gate (print only, no event),
/// then the app flow.
pub(crate) fn run(a: &ActionArgs) -> anyhow::Result<()> {
    if !require_actor_silent(a) {
        return Ok(());
    }
    crate::app::verb_flows::set_permission_flow(a)
}



// ── opencode.json agent-permission editor (`set-permission`) ─────────────────
//
// `opencode.json` is human-owned EXCEPT the per-agent `agents.<role>.permissions`
// arrays, which the Machinist owns through this action: the sandbox is code, so an
// agent that hits a missing allowlist verb (e.g. a deletion verb, G-142) has the
// Machinist grant it instead of routing a config change to the human. The editor is
// TEXT-SURGICAL and never re-serializes the document: opencode evaluates
// permission rules LAST-match-wins, so rule ORDER is semantics — a serde_json
// round-trip (alphabetical maps) would silently reorder rules and invert a
// sandbox. The edited document is re-parsed before it is written, so the config
// can never be left invalid.

pub(crate) fn json_skip_ws(t: &[u8], mut i: usize) -> usize {
    while i < t.len() && matches!(t[i], b' ' | b'\t' | b'\r' | b'\n') {
        i += 1;
    }
    i
}


/// Skip a JSON string whose opening quote sits at `start`; returns the index just
/// past the closing quote.
pub(crate) fn json_skip_string(t: &[u8], start: usize) -> anyhow::Result<usize> {
    if t.get(start) != Some(&b'"') {
        anyhow::bail!("expected a JSON string at byte {}", start);
    }
    let mut i = start + 1;
    while i < t.len() {
        match t[i] {
            b'\\' => i += 2,
            b'"' => return Ok(i + 1),
            _ => i += 1,
        }
    }
    anyhow::bail!("unterminated JSON string")
}


/// Skip a JSON value starting at `start`; returns the index just past it.
pub(crate) fn json_skip_value(t: &[u8], start: usize) -> anyhow::Result<usize> {
    let i = json_skip_ws(t, start);
    match t.get(i) {
        Some(b'"') => json_skip_string(t, i),
        Some(b'{') | Some(b'[') => {
            let (open, close) = if t[i] == b'{' { (b'{', b'}') } else { (b'[', b']') };
            let mut depth = 0usize;
            let mut j = i;
            while j < t.len() {
                if t[j] == b'"' {
                    j = json_skip_string(t, j)?;
                    continue;
                }
                if t[j] == open {
                    depth += 1;
                } else if t[j] == close {
                    depth -= 1;
                    if depth == 0 {
                        return Ok(j + 1);
                    }
                }
                j += 1;
            }
            anyhow::bail!("unterminated JSON container")
        }
        Some(_) => {
            let mut j = i;
            while j < t.len() && !matches!(t[j], b',' | b'}' | b']' | b' ' | b'\t' | b'\r' | b'\n') {
                j += 1;
            }
            Ok(j)
        }
        None => anyhow::bail!("unexpected end of JSON"),
    }
}


/// Find member `key` of the JSON object whose `{` sits at `obj_start`; returns the
/// raw byte span of that member's value. `None` when the key is absent.
pub(crate) fn json_find_member(t: &[u8], obj_start: usize, key: &str) -> anyhow::Result<Option<(usize, usize)>> {
    let mut i = json_skip_ws(t, obj_start);
    if t.get(i) != Some(&b'{') {
        anyhow::bail!("expected '{{' at byte {}", i);
    }
    i += 1;
    loop {
        i = json_skip_ws(t, i);
        match t.get(i) {
            Some(b'}') | None => return Ok(None),
            Some(b'"') => {
                let ke = json_skip_string(t, i)?;
                let found = std::str::from_utf8(&t[i + 1..ke - 1]).ok() == Some(key);
                i = json_skip_ws(t, ke);
                if t.get(i) != Some(&b':') {
                    anyhow::bail!("expected ':' at byte {}", i);
                }
                i = json_skip_ws(t, i + 1);
                let vs = i;
                let ve = json_skip_value(t, vs)?;
                if found {
                    return Ok(Some((vs, ve)));
                }
                i = json_skip_ws(t, ve);
                match t.get(i) {
                    Some(b',') => i += 1,
                    Some(b'}') | None => return Ok(None),
                    _ => anyhow::bail!("expected ',' or '}}' at byte {}", i),
                }
            }
            _ => anyhow::bail!("expected a member key at byte {}", i),
        }
    }
}


/// The one-level indentation unit of an object's members (derived from the first
/// member's line minus the closing brace's line), falling back to 4 spaces.
pub(crate) fn json_member_indent_unit(t: &[u8], obj_start: usize, obj_end: usize) -> String {
    let close = obj_end.saturating_sub(1);
    let close_line_start = t[..close].iter().rposition(|&c| c == b'\n').map(|p| p + 1).unwrap_or(0);
    let close_indent = String::from_utf8_lossy(&t[close_line_start..close]).to_string();
    let mut i = obj_start + 1;
    while i < close && matches!(t[i], b' ' | b'\t' | b'\r' | b'\n') {
        i += 1;
    }
    if i >= close {
        return "    ".to_string();
    }
    let member_line_start = t[..i].iter().rposition(|&c| c == b'\n').map(|p| p + 1).unwrap_or(0);
    let member_indent = String::from_utf8_lossy(&t[member_line_start..i]).to_string();
    if member_indent.len() > close_indent.len() && member_indent.starts_with(&close_indent) {
        member_indent[close_indent.len()..].to_string()
    } else {
        "    ".to_string()
    }
}


/// Append `member` (a `"key": value` fragment) as the LAST member of the object
/// spanning `t[obj_start..obj_end]`. Appending keeps opencode's last-match-wins
/// precedence (a new allow beats the preceding catch-all deny) and preserves the
/// document's existing indentation and line endings (`eol`) — mixing EOLs would
/// make a one-rule edit show up as a whole-file rewrite.
pub(crate) fn json_object_append_member(t: &str, obj_start: usize, obj_end: usize, member: &str, eol: &str) -> String {
    let bytes = t.as_bytes();
    let close = obj_end - 1;
    let inner = &t[obj_start + 1..close];
    let empty = inner.trim().is_empty();
    if !inner.contains('\n') {
        let sep = if empty { "" } else { ", " };
        return format!("{}{}{}{}", &t[..close], sep, member, &t[close..]);
    }
    let unit = json_member_indent_unit(bytes, obj_start, obj_end);
    let close_line_start = t[..close].rfind('\n').map(|p| p + 1).unwrap_or(0);
    let close_indent = &t[close_line_start..close];
    let elem_indent = format!("{}{}", close_indent, unit);
    if empty {
        format!("{}{}{}{}{}{}", &t[..obj_start + 1], eol, elem_indent, member, eol, close_indent)
            + &t[close..]
    } else {
        let nl = t[..close].rfind('\n').unwrap();
        // Insert before the EOL sequence that precedes the closing brace; the
        // comma lands at the end of the previous member's line.
        let eol_start = if nl > 0 && bytes[nl - 1] == b'\r' { nl - 1 } else { nl };
        format!("{},{}{}{}{}", &t[..eol_start], eol, elem_indent, member, &t[eol_start..])
    }
}


pub(crate) fn json_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}


/// A safe identifier for a role, permission category, or rule pattern: prevents
/// JSON injection while permitting real glob patterns (`.opencode/tmp/**`,
/// `git push origin HEAD:spec/* main*`).
pub(crate) fn permission_token_ok(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 128
        && s.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(c, ' ' | '_' | '-' | '*' | '?' | '.' | '/' | ':' | '+' | '=' | '@' | '[' | ']' | '(' | ')' | '~' | '$')
        })
}


/// Rewrite one agent permission rule in the V2 `opencode.json` shape and return
/// a summary (or `NO-OP: ...` when the rule already holds the requested value).
///
/// V2 stores permissions as an ordered `agents.<role>.permissions` array of
/// `{ action, resource, effect }` rules. Rules are evaluated last-match-wins, so
/// a new rule is appended; an existing exact `(action, resource)` rule is updated
/// in place; `remove` deletes it. With no `--pattern`, the resource defaults to
/// `*` for a set, and `remove` deletes EVERY rule for that action (the V1
/// "remove the whole category" behaviour). V1 action names `bash`, `task`,
/// `write`/`patch`, and `chakra-ui_*` are accepted as aliases for `shell`,
/// `subagent`, `edit`, and `chakra_ui_*`.
pub(crate) fn set_agent_permission(
    path: &Path,
    role: &str,
    tool: &str,
    pattern: Option<&str>,
    decision: &str,
) -> anyhow::Result<String> {
    if !permission_token_ok(role) {
        anyhow::bail!("set-permission: invalid --role '{}'", role);
    }
    if !permission_token_ok(tool) {
        anyhow::bail!("set-permission: invalid --tool '{}'", tool);
    }
    if let Some(p) = pattern {
        if !permission_token_ok(p) {
            anyhow::bail!("set-permission: invalid --pattern '{}'", p);
        }
    }
    if !matches!(decision, "allow" | "ask" | "deny" | "remove") {
        anyhow::bail!("set-permission: --decision must be allow|ask|deny|remove (got '{}')", decision);
    }
    let action = match tool {
        "bash" => "shell",
        "task" => "subagent",
        "write" | "patch" => "edit",
        "chakra-ui_*" => "chakra_ui_*",
        _ => tool,
    };
    if action == "doom_loop" {
        anyhow::bail!(
            "set-permission: V2 has no doom_loop permission action; remove the rule instead of editing it"
        );
    }
    let removing = decision == "remove";
    let resource = pattern.unwrap_or("*");

    let raw = std::fs::read_to_string(path)
        .map_err(|e| anyhow::anyhow!("set-permission: cannot read {}: {}", path.display(), e))?;
    let mut text = raw.strip_prefix('\u{feff}').unwrap_or(&raw).to_string();
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };

    // Validate before editing so a corrupt config is never compounded.
    let parsed: serde_json::Value = serde_json::from_str(&text)
        .map_err(|e| anyhow::anyhow!("set-permission: {} is not valid JSON: {}", path.display(), e))?;
    if parsed.get("agents").is_none() {
        if parsed.get("agent").is_some() {
            anyhow::bail!(
                "set-permission: {} is V1-shaped (agent.<role>.permission); migrate it to V2 agents.<role>.permissions first",
                path.display()
            );
        }
        anyhow::bail!("set-permission: no 'agents' section in {}", path.display());
    }
    parsed
        .get("agents")
        .and_then(|a| a.get(role))
        .ok_or_else(|| anyhow::anyhow!("set-permission: no agent '{}' in {}", role, path.display()))?;

    // Locate agents.<role>. Create the empty permissions array when absent.
    let (as_, _) = json_find_member(text.as_bytes(), 0, "agents")?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no 'agents' section"))?;
    let (rs, re) = json_find_member(text.as_bytes(), as_, role)?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no agent '{}'", role))?;
    if text.as_bytes()[rs] != b'{' {
        anyhow::bail!("set-permission: agent '{}' is not an object", role);
    }
    if json_find_member(text.as_bytes(), rs, "permissions")?.is_none() {
        text = json_object_append_member(&text, rs, re, "\"permissions\": []", eol);
    }

    let (as_, _) = json_find_member(text.as_bytes(), 0, "agents")?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no 'agents' section"))?;
    let (rs, re) = json_find_member(text.as_bytes(), as_, role)?
        .ok_or_else(|| anyhow::anyhow!("set-permission: no agent '{}'", role))?;
    let (ps, pe) = json_find_member(text.as_bytes(), rs, "permissions")?
        .ok_or_else(|| anyhow::anyhow!("set-permission: agent '{}' has no permissions array", role))?;
    if text.as_bytes()[ps] != b'[' {
        anyhow::bail!("set-permission: agent '{}' permissions is not an array", role);
    }
    let mut rules: Vec<serde_json::Value> = serde_json::from_str(&text[ps..pe])
        .map_err(|e| anyhow::anyhow!("set-permission: cannot parse the permissions array: {}", e))?;

    let matching_indices = |rules: &[serde_json::Value]| -> Vec<usize> {
        rules
            .iter()
            .enumerate()
            .filter(|(_, r)| {
                if r.get("action").and_then(|v| v.as_str()) != Some(action) {
                    return false;
                }
                if pattern.is_none() && removing {
                    return true;
                }
                r.get("resource").and_then(|v| v.as_str()) == Some(resource)
            })
            .map(|(i, _)| i)
            .collect()
    };
    let found = matching_indices(&rules);
    let label = if pattern.is_none() && removing {
        format!("agent '{}' action '{}' (all resources)", role, action)
    } else {
        format!("agent '{}' rule {}:{}", role, action, resource)
    };

    let mut mutated = false;
    if removing {
        // Removing an absent rule mutates nothing, but it must NOT return early:
        // the reorder below is the only thing that heals an array an earlier
        // append left exposed, and the heal lives on the WRITE path. An early
        // NO-OP here told a caller "nothing to do" while the exposure survived.
        // Fall through; the common `!mutated && !reordered` check still reports
        // NO-OP when the ordering was already sound.
        if !found.is_empty() {
            rules = rules
                .into_iter()
                .enumerate()
                .filter(|(i, _)| !found.contains(i))
                .map(|(_, r)| r)
                .collect();
            mutated = true;
        }
    } else if found.is_empty() {
        rules.push(serde_json::json!({
            "action": action,
            "resource": resource,
            "effect": decision,
        }));
        mutated = true;
    } else {
        for i in found {
            let current = rules[i].get("effect").and_then(|v| v.as_str());
            if current != Some(decision) {
                rules[i]["effect"] = serde_json::Value::String(decision.to_string());
                mutated = true;
            }
        }
    }

    // A lone append is NOT safe on its own: V2 evaluates rules last-match-wins,
    // so an allow appended AFTER the compound-command deny family re-allows the
    // very chains those denies exist to refuse (`cargo build && git push origin
    // main`). Re-emit the family LAST, after every other rule, so an appended
    // allow can never win a compound command. This also REPAIRS an array an
    // earlier append left exposed, which is why the reorder counts as a change:
    // re-issuing an existing rule heals the ordering instead of no-opping.
    let before = rules.clone();
    rules = chain_denies_last(&rules);
    let reordered = rules != before;

    if !mutated && !reordered {
        return Ok(if removing {
            format!("NO-OP: {} not present in {}", label, path.display())
        } else {
            format!("NO-OP: {} = '{}' already in {}", label, decision, path.display())
        });
    }
    // The receipt must not claim a removal that did not happen: a remove whose
    // rule was absent can still legitimately WRITE, because the reorder below
    // healed an exposed array. Name that honestly rather than reporting an
    // effect that never occurred.
    let verb = if removing && !mutated {
        "UNCHANGED"
    } else if removing {
        "REMOVED"
    } else {
        "SET"
    };

    // Re-render only the permissions array; the rest of the document is untouched.
    let key_line_start = text[..ps].rfind('\n').map(|p| p + 1).unwrap_or(0);
    let key_indent: String = text[key_line_start..]
        .chars()
        .take_while(|c| *c == ' ' || *c == '\t')
        .collect();
    let unit = json_member_indent_unit(text.as_bytes(), rs, re);
    let elem_indent = format!("{}{}", key_indent, unit);
    let array = format_permission_array(&rules, &elem_indent, &key_indent, eol);
    text.replace_range(ps..pe, &array);

    serde_json::from_str::<serde_json::Value>(&text)
        .map_err(|e| anyhow::anyhow!("set-permission: edit produced invalid JSON, NOT written: {}", e))?;
    std::fs::write(path, text.as_bytes())
        .map_err(|e| anyhow::anyhow!("set-permission: cannot write {}: {}", path.display(), e))?;
    // Name the reorder when it was the ONLY effect: a heal that reported nothing
    // but "SET" would look like a duplicate rule to the next reader.
    let tail = if mutated && reordered {
        " (chain-deny family re-emitted last)"
    } else if reordered {
        " (CHAIN-DENY ORDER REPAIRED: chain denies were not last; re-emitted after every allow)"
    } else {
        ""
    };
    Ok(format!(
        "PERMISSION {}: {} = '{}' in {}{}",
        verb,
        label,
        decision,
        path.display(),
        tail
    ))
}


/// Move the compound-command deny family to the END of a permission array.
///
/// V2 evaluates permission rules **last-match-wins**, so a rule appended after
/// the chain denials wins the whole command string — including a compound one.
/// `references.md` records the consequence (the #3098 residual): an appended
/// allow such as `cargo*` or `git rm*` re-allowed `cargo build && git push origin
/// main`, because the appended allow matched the full chained string that the
/// `*;*` / `*&&*` / `*|*` denies were written to refuse. The harness pins it
/// (`Compound-command smuggling denied`), so re-appending an allow would fail
/// validation.
///
/// The durable fix is ORDERING, not a new rule: the family must be the LAST shell
/// rules in the block. Every other rule keeps its relative position, and the
/// family keeps its own relative order.
///
/// The predicate is deliberately narrow — `action: shell`, `effect: deny`, and a
/// resource carrying a chain operator (`&`, `;`, `|`) — because a deny moved
/// LATER can only ever deny more, so a false positive is safe while a false
/// negative would leave the exposure in place.
///
/// Reordering-only counts as a change: an array an earlier append already left
/// exposed is healed by re-issuing any rule, so the action reports SET rather
/// than a NO-OP that would silently preserve the hole.
pub(crate) fn chain_denies_last(rules: &[serde_json::Value]) -> Vec<serde_json::Value> {
    let is_chain_deny = |r: &serde_json::Value| -> bool {
        let action = r.get("action").and_then(|v| v.as_str()).unwrap_or("");
        let effect = r.get("effect").and_then(|v| v.as_str()).unwrap_or("");
        let resource = r.get("resource").and_then(|v| v.as_str()).unwrap_or("");
        action == "shell"
            && effect == "deny"
            && resource.chars().any(|c| matches!(c, '&' | ';' | '|'))
    };

    let mut keeps: Vec<serde_json::Value> = Vec::with_capacity(rules.len());
    let mut chains: Vec<serde_json::Value> = Vec::new();
    for r in rules {
        if is_chain_deny(r) {
            chains.push(r.clone());
        } else {
            keeps.push(r.clone());
        }
    }
    if chains.is_empty() {
        // Nothing to move: return the input unchanged so the caller's ordering
        // comparison sees no difference and the NO-OP path stays reachable.
        return rules.to_vec();
    }
    keeps.extend(chains);
    keeps
}


/// Render a V2 permissions array with one compact rule per line.
pub(crate) fn format_permission_array(
    rules: &[serde_json::Value],
    elem_indent: &str,
    close_indent: &str,
    eol: &str,
) -> String {
    if rules.is_empty() {
        return "[]".to_string();
    }
    let body = rules
        .iter()
        .map(|r| format!("{}{}", elem_indent, format_permission_rule(r)))
        .collect::<Vec<_>>()
        .join(&format!(",{}", eol));
    format!("[{}{}{}{}]", eol, body, eol, close_indent)
}


/// One V2 permission rule as a compact JSON object (`action`, `resource`, `effect`).
pub(crate) fn format_permission_rule(rule: &serde_json::Value) -> String {
    let action = rule.get("action").and_then(|v| v.as_str()).unwrap_or("");
    let resource = rule.get("resource").and_then(|v| v.as_str()).unwrap_or("");
    let effect = rule.get("effect").and_then(|v| v.as_str()).unwrap_or("");
    format!(
        "{{ \"action\": \"{}\", \"resource\": \"{}\", \"effect\": \"{}\" }}",
        json_escape(action),
        json_escape(resource),
        json_escape(effect)
    )
}
