//! Verdict parsing — `## Tests Runs` / `## Audit Verdict` content gates and the
//! verification-status reading a phase transition decides on.

use crate::prelude::*;


/// Does a comment body carry a `Verdict:` line? Bold- and blockquote-tolerant
/// (mirrors the policy-line parser below): `**Verdict: PASS**` and
/// `> Verdict: **PASS**` both count.
pub(crate) fn has_verdict_line(body: &str) -> bool {
    body.lines().any(line_has_verdict)
}


/// Single-line check: does this line start with a (bold/blockquote/BOM-tolerant)
/// `Verdict:` marker? (BOM: a UTF-8 BOM (U+FEFF) written at the start of a
/// comment body or draft would otherwise hide the verdict line and fail-closed
/// with a confusing "no `Verdict: PASS` line" — observed on #2700.)
pub(crate) fn line_has_verdict(l: &str) -> bool {
    let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
    t.starts_with("verdict:")
}


/// Whether a line carries an audit-verdict marker — `Verdict: ...` (the
/// `## Audit Verdict` template's first content line) or the legacy
/// `Audit verdict: ...` phrasing. Case-insensitive; tolerant of a leading
/// BOM/blockquote/bold. Used by the audit/cleanup exit guards and by the
/// `audit-record` injection (so a draft written in either phrasing is read).
pub(crate) fn line_has_audit_verdict(l: &str) -> bool {
    let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
    t.starts_with("verdict:") || t.starts_with("audit verdict:")
}


/// Whether a posted `## Audit Verdict` comment records a SUCCESS verdict (the
/// template's first content line `Verdict: **SUCCESS**`, or the machine's
/// synthesized default). Used by the cleanup exit guard. Tolerant of bolding —
/// the verdict word is matched case-insensitively, and a `restart` line is never
/// read as a success even if its prose mentions the word.
pub(crate) fn audit_verdict_is_success(body: &str) -> bool {
    body.lines().any(|l| {
        if !line_has_audit_verdict(l) {
            return false;
        }
        let t = l.to_lowercase();
        t.contains("success") && !t.contains("restart")
    })
}


// ── Evidence renderability (Spec #3368) ──────────────────────────────────────
//
// The G-104 arm used to be a LINE-scoped scan: any line carrying an image
// extension and not carrying `https://` was refused. That closed the dead-link
// class but made the ONLY accepted evidence shape an already-uploaded URL, which
// in turn forced an operator-side browser session (the `gh image` route). #3368
// adds a SECOND MODE: a relative markdown image reference whose target is a real
// file under the draft body file's own directory is accepted AND handed to the
// poster, which uploads it with the post through the ordinary `gh` credential.
//
// It is one resolver, not a weaker gate. `evidence_plan` is the single
// classifier; the gate returns its `refusal` and the poster consumes its
// `attach`, so "accepted but not attached" is unrepresentable — there is no
// second call that could disagree.

/// The shape of a content-gate refusal: `(guardId, guardKey, failureClass,
/// eventMessage)`. Named so the resolver's plan and the gate agree by type.
pub(crate) type GateRefusal = (&'static str, &'static str, &'static str, &'static str);


/// The G-104 refusal, BYTE-IDENTICAL to the tuple this gate has always returned.
///
/// It is ONE named constant on ONE physical line, typed `Option<GateRefusal>` so
/// the AC4 mutation control has a single, stable anchor: the pin rewrites THIS
/// line to `= None`, observes the refusal disappear, restores the line
/// byte-for-byte and observes it return. The `Option` is what makes the mutation a
/// ONE-LINE edit that still compiles — every use site already sits in an
/// `Option<GateRefusal>` position, so `None` simply disarms the arm. Never inline
/// this tuple at a call site: the pin would then be mutating nothing.
pub(crate) const G104_REFUSAL: Option<GateRefusal> = Some(("G-104", "tests_runs_evidence_renderability", "unviewable_evidence", "tests-runs draft refused: image reference without https:// (unviewable evidence)"));


/// One markdown image reference the resolver ACCEPTED for attachment.
#[derive(Debug)]
pub(crate) struct Attach {
    /// The reference exactly as written in the body — the path `gh --attach`
    /// receives, relative to the staged body's directory.
    pub(crate) rel: String,
    /// The resolved absolute path of the file to copy into the stage tree.
    pub(crate) abs: PathBuf,
    /// The construct's alt text, carried to `gh --attach <rel>#<alt>`.
    pub(crate) alt: String,
}


/// The `gh --attach` ARGUMENT for this reference: `<rel>#<alt>`.
///
/// The `#<alt>` suffix is `gh`'s own convention for carrying a reference's alt
/// text through the upload, and it is easy to get subtly wrong (an alt containing
/// `#`, an empty alt). It lives here, on the type that owns both halves, so the
/// poster (ST-2) formats the argument in exactly one place.
impl std::fmt::Display for Attach {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}#{}", self.rel, self.alt)
    }
}


/// The classification of a `## Tests Runs` body's image references: the files to
/// upload WITH the post, or the refusal that forbids posting it at all.
#[derive(Debug)]
pub(crate) struct EvidencePlan {
    pub(crate) attach: Vec<Attach>,
    pub(crate) refusal: Option<GateRefusal>,
}


/// The image-extension tokens the dead-link class is measured over.
const IMAGE_EXTS: [&str; 5] = [".jpeg", ".jpg", ".png", ".webp", ".gif"];


fn has_image_ext(text: &str) -> bool {
    let t = text.to_ascii_lowercase();
    IMAGE_EXTS.iter().any(|e| t.contains(e))
}


/// A markdown image construct `![alt](target)` located in `body`.
struct ImageRef {
    /// Byte span of the WHOLE construct (`![alt](target)`), alt included. That
    /// is the masking unit: an alt text that is itself an image filename
    /// (`![smoke.jpeg](https://…)`) must not be read as a dead token.
    start: usize,
    end: usize,
    alt: String,
    target: String,
}


/// Every markdown image construct in `body`, in document order. Only the
/// `![alt](target)` form is recognised — an HTML `<img>` is out of scope.
fn image_refs(body: &str) -> Vec<ImageRef> {
    let bytes = body.as_bytes();
    let mut refs = Vec::new();
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        if bytes[i] == b'!' && bytes[i + 1] == b'[' {
            if let Some(r) = image_ref_at(body, i) {
                i = r.end;
                refs.push(r);
                continue;
            }
        }
        i += 1;
    }
    refs
}


/// Parse ONE `![alt](target)` construct starting at byte `start` (the `!`).
/// `None` when the `![` does not open a complete image construct. Every slice
/// boundary is an ASCII delimiter, so no slice can split a UTF-8 char.
fn image_ref_at(body: &str, start: usize) -> Option<ImageRef> {
    let bytes = body.as_bytes();
    let alt_start = start + 2;
    let mut close_alt = alt_start;
    while close_alt < bytes.len() && bytes[close_alt] != b']' {
        close_alt += 1;
    }
    if close_alt + 1 >= bytes.len() || bytes[close_alt + 1] != b'(' {
        return None;
    }
    let target_start = close_alt + 2;
    let mut close_target = target_start;
    while close_target < bytes.len() && bytes[close_target] != b')' {
        close_target += 1;
    }
    if close_target >= bytes.len() {
        return None;
    }
    Some(ImageRef {
        start,
        end: close_target + 1,
        alt: body[alt_start..close_alt].to_string(),
        target: body[target_start..close_target].to_string(),
    })
}


/// The absolute path an ACCEPTED relative image reference resolves to, or `None`
/// when the reference is not acceptable. Accepted means: a directory component
/// is present, the path is not absolute (no leading separator, no drive prefix,
/// no UNC), it is not a `.opencode/` scratch path, it carries no `..` segment,
/// and the target is a FILE under `draft_dir`.
fn accepted_relative_path(target: &str, draft_dir: &Path) -> Option<PathBuf> {
    // AC2: a bare filename has no directory component — nothing to resolve it
    // against, and it is exactly the shape that never rendered on GitHub.
    if !target.contains('/') && !target.contains('\\') {
        return None;
    }
    let lower = target.to_ascii_lowercase();
    // A scratch path points at the machine's own tmp tree, not at shipped evidence.
    if lower.starts_with(".opencode/") || lower.starts_with(".opencode\\") {
        return None;
    }
    // Absolute: a leading separator (POSIX `/`, UNC `\\`) or a drive prefix `C:`.
    if target.starts_with('/') || target.starts_with('\\') {
        return None;
    }
    let b = target.as_bytes();
    if b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':' {
        return None;
    }
    // A `..` segment escapes the draft directory (a file outside it is not the
    // draft's own evidence).
    if target.split(['/', '\\']).any(|seg| seg == "..") {
        return None;
    }
    let abs = draft_dir.join(target);
    if abs.is_file() { Some(abs) } else { None }
}


/// Blank out every accepted construct (alt included) and every `https://` URL,
/// leaving the rest of the body intact, so an image-extension token OUTSIDE a
/// markdown construct can be detected — that residue is the dead-link class.
fn masked_residual(body: &str, refs: &[ImageRef]) -> String {
    let mut masked = body.as_bytes().to_vec();
    for r in refs {
        for b in masked[r.start..r.end].iter_mut() {
            *b = b' ';
        }
    }
    mask_https_urls(&mut masked);
    String::from_utf8_lossy(&masked).into_owned()
}


/// Blank out each `https://` URL token. A URL ends at whitespace or at a
/// markdown/table delimiter, so a `.png` inside a linked URL is not read as a
/// bare token (and a `user-attachments` URL is never dead evidence).
fn mask_https_urls(masked: &mut [u8]) {
    const NEEDLE: &[u8] = b"https://";
    let lower = masked.to_ascii_lowercase();
    let mut i = 0usize;
    while i + NEEDLE.len() <= lower.len() {
        if &lower[i..i + NEEDLE.len()] == NEEDLE {
            let mut j = i + NEEDLE.len();
            while j < masked.len() {
                let c = masked[j];
                if c.is_ascii_whitespace()
                    || matches!(c, b')' | b']' | b'>' | b'"' | b'\'' | b',' | b'|')
                {
                    break;
                }
                j += 1;
            }
            for b in masked[i..j].iter_mut() {
                *b = b' ';
            }
            i = j;
        } else {
            i += 1;
        }
    }
}


/// The ONE resolver both the content gate and the verdict poster share.
///
/// `draft_dir` is the parent directory of the body file, so a relative image
/// reference resolves against the directory the draft actually lives in.
/// Classification, per markdown `![alt](target)` construct:
///
/// - `target` starts with `https://` → accept, attach nothing (it already renders).
/// - `target` is a relative path WITH a directory component, is not absolute,
///   is not a `.opencode/` scratch path, carries no `..` segment, and resolves to
///   a file under `draft_dir` → accept, `Attach { rel, abs, alt }`.
/// - anything else → `G104_REFUSAL` (a bare filename, an absolute/scratch path,
///   a missing file).
///
/// Any image-extension token that survives masking of every accepted construct
/// and every `https://` URL (a prose `Screenshot: ac1.jpeg`, a scratch bullet)
/// → `G104_REFUSAL`. Duplicate targets dedupe by resolved absolute path.
pub(crate) fn evidence_plan(body: &str, draft_dir: &Path) -> EvidencePlan {
    let refs = image_refs(body);
    let mut attach: Vec<Attach> = Vec::new();
    for r in &refs {
        let target = r.target.trim();
        // An https:// reference already renders on GitHub — accept, attach nothing.
        // Case-insensitive so the tolerance the line-scoped scan had is preserved.
        if target.to_ascii_lowercase().starts_with("https://") {
            continue;
        }
        match accepted_relative_path(target, draft_dir) {
            None => return EvidencePlan { attach: Vec::new(), refusal: G104_REFUSAL },
            Some(abs) => {
                // Two refs to ONE file are one upload.
                if attach.iter().any(|a| a.abs == abs) {
                    continue;
                }
                attach.push(Attach { rel: target.to_string(), abs, alt: r.alt.clone() });
            }
        }
    }
    if has_image_ext(&masked_residual(body, &refs)) {
        return EvidencePlan { attach: Vec::new(), refusal: G104_REFUSAL };
    }
    EvidencePlan { attach, refusal: None }
}


/// The content gate for a `## Tests Runs` verdict body — SHARED by the timeline
/// draft flush and the `reconcile-verdict` action, so the supersede path can never
/// become a bypass of the verdict-line (G-013) or evidence-renderability (G-104)
/// gates. Returns `(guardId, guardKey, failureClass, eventMessage)` on refusal.
///
/// `draft_dir` is the body file's parent directory: the second evidence mode
/// resolves a relative image reference against it, so the fail-closed pre-check
/// and the flush classify a draft IDENTICALLY.
pub(crate) fn tests_runs_content_refusal(body: &str, draft_dir: &Path) -> Option<GateRefusal> {
    // PO feedback (#2688): a `## Tests Runs` body MUST carry a literal `Verdict:`
    // line (template format). A malformed header like `## Tests Runs -- PASS 7/7`
    // is REFUSED so the timeline never receives an unparseable verdict comment.
    if !body.lines().any(|l| l.trim_start().to_lowercase().starts_with("verdict:")) {
        return Some(("G-013", "tests_runs_verdict_line", "unparseable_verdict_comment",
            "tests-runs draft refused: no literal Verdict: line"));
    }
    // Evidence-renderability guard (#2756, second mode #3368): a screenshot that
    // can never render or even open as a link on GitHub is refused. The accepted
    // shapes are an `https://` URL and a relative reference to a real file under
    // the draft's own directory (uploaded with the post). The gate's decision is
    // the plan's `refusal`; the same call's `attach` is the poster's input.
    let EvidencePlan { attach, refusal } = evidence_plan(body, draft_dir);
    if let Some(refusal) = refusal {
        return Some(refusal);
    }
    // Every accepted reference is a file the POSTER will upload. Re-check
    // existence at DECISION time: the plan resolved it moments ago, and a file
    // that vanished in between would be a dead link this gate just admitted. An
    // accepted set with nothing behind it is the one way the two halves of one
    // plan could disagree, so it is refused here rather than assumed away.
    for a in &attach {
        if !a.abs.is_file() {
            return G104_REFUSAL;
        }
    }
    // C2: a consumed draft is not durable evidence. A verdict citing a
    // `.opencode/tmp/<issue>/<draft>.md` path points at a file the transition
    // consumes, so the record would describe something that no longer exists
    // (G-415). Refuse it — cite the telemetry/webview receipt instead.
    const DRAFT_NAMES: [&str; 5] = ["triage-plan.md", "tests-runs.md", "fix-plan.md", "dev-summary.md", "dev-verify-"];
    let has_draft_ref = body.lines().any(|l| {
        let t = l.to_lowercase();
        t.contains(".opencode/tmp/") && DRAFT_NAMES.iter().any(|n| t.contains(n))
    });
    if has_draft_ref {
        return Some(("G-415", "tests_runs_consumed_draft_evidence", "consumed_draft_as_evidence",
            "tests-runs draft refused: a `.opencode/tmp/` draft is not durable evidence — cite the telemetry/webview receipt (the draft is consumed at post)"));
    }
    None
}


/// A PENDING `tests-runs.md` draft that the verdict content gate would REFUSE.
/// Returns `(guardId, message)` when such a draft exists. Used by the `transition`
/// arm to FAIL CLOSED on a leg that leaves `testing`: a refused verdict draft means
/// the round's verdict stays unposted, and completing the transition would advance
/// the round stamp (a rework re-entry counts) while the guard sees no fresh verdict
/// — the #3152 deadlock, where the corrected verdict then posted under the ADVANCED
/// round and collided with the next round's legitimate verdict under G-020.
pub(crate) fn pending_tests_runs_content_refusal(issue: u32) -> Option<(String, String)> {
    let p = project_root().ok()?
        .join(".opencode").join("tmp").join(issue.to_string()).join("tests-runs.md");
    if !p.exists() { return None; }
    let body = std::fs::read_to_string(&p).ok()?;
    // Unattributed drafts are a different (already-fail-closed) gate — the flush keeps
    // them and nothing posts, but the round's verdict state is unaffected by them.
    if !body.to_lowercase().contains("*authored by") { return None; }
    // The SAME `draft_dir` the flush will pass: the pending draft's own parent.
    let draft_dir = p.parent()?;
    tests_runs_content_refusal(&body, draft_dir).map(|(gid, _, _, msg)| (gid.to_string(), msg.to_string()))
}


// ── Audit completeness (Spec #3352) ──────────────────────────────────────────
//
// A `## Audit Verdict` that omits a declared acceptance criterion used to post
// exactly like a complete one: the machine read only the verdict LINE
// (`has_verdict_line` / `audit_verdict_is_success`, above), so a verdict covering
// 6 of 11 declared criteria was indistinguishable from one covering 11 and the
// failure was silent and unfalsifiable in the record. The declared set lives in
// the issue BODY's `## Acceptance criteria` section — the only machine-readable
// declaration the pipeline holds (`INTAKE_SECTIONS`, domain/doc.rs) — and the
// verdict's per-AC table is judged against it here.

/// The declared acceptance-criteria set a spec carries.
pub(crate) enum AcDeclaration {
    /// No `## Acceptance criteria` heading: legacy and harness-fixture issues
    /// must stay postable, so this is a printed `NOTE` + allow, never a refusal.
    Absent,
    /// The heading is present but declares no id — an empty/unnumbered
    /// declaration is a defect in the spec, not a licence to post.
    Malformed(String),
    /// The declared ids (`AC<n>`) derived from the bullets' NUMBERS.
    Declared(Vec<String>),
}


/// The normalised `## Acceptance criteria` heading key. Mirrors
/// `normalize_section_key` / `has_section` (domain/doc.rs) so the parser and the
/// PO intake gate agree on the spelling — `## acceptance criteria [REQUIRED]`
/// counts, and the match is case-insensitive and suffix-tolerant.
const AC_SECTION_KEY: &str = "acceptancecriteria";


fn ac_heading_matches(line: &str) -> bool {
    let t = line.trim().trim_start_matches('\u{feff}').trim();
    if !t.starts_with('#') { return false; }
    let name = t.trim_start_matches('#').trim();
    !name.is_empty() && normalize_section_key(name).starts_with(AC_SECTION_KEY)
}


/// A bullet in the acceptance-criteria section: `Some(Some(n))` for a NUMBERED
/// bullet (`- [ ] <n>.` / `- [x] <n>.` / `- <n>.`), `Some(None)` for a bullet
/// that declares no id, `None` for a line that is not a bullet at all.
///
/// The id is the bullet's NUMBER, never its sequence index: an unnumbered `- ...`
/// bullet declares nothing, so a list of unnumbered bullets is `Malformed` rather
/// than silently re-indexed (AC3).
fn ac_bullet_id(line: &str) -> Option<Option<u32>> {
    let t = line.trim_start();
    let rest = if let Some(r) = t.strip_prefix('-') {
        r
    } else if let Some(r) = t.strip_prefix('*') {
        r
    } else {
        return None;
    };
    // A bullet marker is `-`/`*` followed by whitespace — `---` is a rule, not a bullet.
    if !rest.chars().next().map(|c| c.is_whitespace()).unwrap_or(false) {
        return None;
    }
    let mut s = rest.trim_start();
    // Optional task-list checkbox `[ ]` / `[x]` / `[X]` (a checked bullet is still
    // a numbered bullet).
    if s.starts_with('[') {
        let mut it = s.chars();
        it.next(); // '['
        let mark = it.next();
        let close = it.next();
        if close == Some(']') && matches!(mark, Some(' ') | Some('x') | Some('X')) {
            s = s[3..].trim_start();
        }
    }
    let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        return Some(None);
    }
    let n = match digits.parse::<u32>() {
        Ok(n) => n,
        Err(_) => return Some(None),
    };
    // The number must be an ordinal marker (`1.`, `1)`, `1:` or `1 <text>`) — not
    // the leading digits of a word such as `1st`.
    let after = &s[digits.len()..];
    match after.chars().next() {
        None => Some(Some(n)),
        Some(c) if c == '.' || c == ')' || c == ':' || c.is_whitespace() => Some(Some(n)),
        _ => Some(None),
    }
}


/// The ids the issue body declares under `## Acceptance criteria` — its numbered
/// checkbox bullets, until the next `## ` (or `# `) heading. Ids are `AC<n>`,
/// derived from the bullet NUMBERS. No marker is added to any other artifact:
/// a second declaration surface would be a second source of truth.
pub(crate) fn declared_ac_ids(issue_body: &str) -> AcDeclaration {
    let body = issue_body.strip_prefix('\u{feff}').unwrap_or(issue_body);
    let mut saw_heading = false;
    let mut in_section = false;
    let mut bullets = 0usize;
    let mut ids: Vec<u32> = Vec::new();
    for line in body.lines() {
        if !in_section {
            if ac_heading_matches(line) {
                in_section = true;
                saw_heading = true;
            }
            continue;
        }
        // The section ends at the next level-1/level-2 heading (`###` stays inside).
        let level = heading_level(line);
        if (1..=2).contains(&level) {
            break;
        }
        match ac_bullet_id(line) {
            Some(Some(n)) => {
                bullets += 1;
                if !ids.contains(&n) {
                    ids.push(n);
                }
            }
            Some(None) => bullets += 1,
            None => {}
        }
    }
    if !saw_heading {
        return AcDeclaration::Absent;
    }
    if ids.is_empty() {
        let why = if bullets == 0 {
            "the `## Acceptance criteria` heading carries no bullets".to_string()
        } else {
            format!(
                "the `## Acceptance criteria` heading carries {} bullet(s) but none is a NUMBERED bullet (`- [ ] <n>. <observable>`)",
                bullets
            )
        };
        return AcDeclaration::Malformed(why);
    }
    ids.sort_unstable();
    AcDeclaration::Declared(ids.iter().map(|n| format!("AC{}", n)).collect())
}


/// Normalise a markdown table cell for comparison: keep alphanumerics, `-` and
/// space (so `**AC**`, `` `AC1` `` and `AC-1` all survive as tokens), drop the rest.
fn normalize_table_cell(cell: &str) -> String {
    cell.chars()
        .filter(|c| c.is_alphanumeric() || *c == '-' || *c == ' ')
        .collect::<String>()
        .trim()
        .to_lowercase()
}


/// A row-key cell as its declared id: `AC<n>` | `AC-<n>` | `AC <n>` | `<n>`,
/// case-insensitive, backtick/bold stripped. `None` when the cell is not an id
/// (notably `GA-1`, the retired vocabulary, matches no declared id).
fn row_key_to_ac_id(cell: &str) -> Option<String> {
    let norm = normalize_table_cell(cell);
    let rest = norm.strip_prefix("ac").unwrap_or(&norm);
    let rest = rest.trim().trim_start_matches('-').trim();
    let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    // The WHOLE cell must be the id — trailing prose is not a row key.
    if digits.is_empty() || rest.len() != digits.len() {
        return None;
    }
    let n = digits.parse::<u32>().ok()?;
    Some(format!("AC{}", n))
}


/// The judged cell (cell 2) carries a verdict word: `PASS`, `FAIL` or
/// `UNVERIFIED` (an `UNVERIFIED` row naming its blocker is a verdict, not an
/// omission).
fn cell_is_judged(cell: &str) -> bool {
    let t = cell.to_lowercase();
    t.contains("pass") || t.contains("fail") || t.contains("unverified")
}


fn ac_id_number(id: &str) -> u32 {
    id.chars()
        .filter(|c| c.is_ascii_digit())
        .collect::<String>()
        .parse::<u32>()
        .unwrap_or(u32::MAX)
}


/// The audit completeness refusal: does the verdict's per-AC table judge every
/// id the spec declares? Reads the FIRST markdown table whose header cell 1
/// normalises to `ac`; a row is JUDGED when its cell 1 is a declared id AND its
/// cell 2 carries `PASS` | `FAIL` | `UNVERIFIED`. Returns
/// `(guardId, guardKey, failureClass, message)` naming EVERY missing id, sorted,
/// else `None`.
pub(crate) fn audit_verdict_ac_refusal(
    verdict_body: &str,
    declared: &[String],
) -> Option<(&'static str, &'static str, &'static str, String)> {
    // `Declared([])` cannot occur (it is `Malformed`), but a caller passing an
    // empty slice must not produce a "0 of 0" refusal naming no id.
    if declared.is_empty() {
        return None;
    }
    let mut judged: Vec<String> = Vec::new();
    let mut in_table = false;
    for line in verdict_body.lines() {
        let t = line.trim();
        if !t.starts_with('|') {
            // A table ends at the first non-table line; once the AC table has
            // started, a later table must not be read as its continuation.
            if in_table {
                break;
            }
            continue;
        }
        let cells: Vec<&str> = t.trim_matches('|').split('|').collect();
        let c0 = cells.first().copied().unwrap_or("");
        if !in_table {
            if normalize_table_cell(c0) == "ac" {
                in_table = true;
            }
            continue;
        }
        // The `| --- | --- |` separator row is not a data row.
        if c0.chars().all(|c| c == '-' || c == ':' || c == ' ') {
            continue;
        }
        let id = match row_key_to_ac_id(c0) {
            Some(id) => id,
            None => continue,
        };
        if !cell_is_judged(cells.get(1).copied().unwrap_or("")) {
            continue;
        }
        if declared.iter().any(|d| d.eq_ignore_ascii_case(&id))
            && !judged.iter().any(|j| j.eq_ignore_ascii_case(&id))
        {
            judged.push(id);
        }
    }
    let mut missing: Vec<String> = declared
        .iter()
        .filter(|d| !judged.iter().any(|j| j.eq_ignore_ascii_case(d)))
        .cloned()
        .collect();
    if missing.is_empty() {
        return None;
    }
    missing.sort_by_key(|id| ac_id_number(id));
    let total = declared.len();
    let covered = total - missing.len();
    let message = format!(
        "cannot record the audit verdict: it carries judged per-AC rows for {} of {} declared acceptance criteria (issue body ## Acceptance criteria) - missing: {}. Add one judged row per missing AC to the ## Per-AC re-derivation table (PASS, FAIL or UNVERIFIED with a named blocker), then re-run audit-record.",
        covered,
        total,
        missing.join(", ")
    );
    Some((
        "audit_ac_coverage",
        "audit_verdict_ac_coverage",
        "incomplete_audit_verdict",
        message,
    ))
}


/// A line that mentions `telemetry_spans` but in a NEGATING / explain-why-not
/// context is static-only evidence, not a live query result (G-099 #2798). The
/// canonical config-only justification is "No `telemetry_spans` surface exists" —
/// it must not count as live-telemetry evidence, which would let a static plan's
/// evidence be misread as live and defeat the fail-closed live policy.
pub(crate) fn line_is_telemetry_negation(line_lower: &str) -> bool {
    // A line that ALSO carries a positive live-query signal is NOT a static-only
    // sentence, even when it contains a disclosure such as "the feature emits no
    // `telemetry_spans` row". That disclosure is REQUIRED for a native-loop feature
    // whose telemetry surface differs from the derived-span pipeline, and combining
    // it with the genuine live count on one (markdown table) line must not be read
    // as static-only evidence (Spec #3026 hardening). The false positive blocked a
    // genuinely live verdict, and the timeline's per-round verdict dedup (G-020)
    // forbids a corrected re-post — so the guard MUST accept the combined line.
    // Only a negation line WITHOUT a positive signal counts as static-only.
    const POSITIVE_SIGNALS: [&str; 5] = [
        "spancount",
        "span_count",
        "ingested_at",
        "rows=",
        "rows =",
    ];
    if POSITIVE_SIGNALS.iter().any(|s| line_lower.contains(s)) {
        return false;
    }
    const NEGATION_MARKERS: [&str; 9] = [
        "no `telemetry_spans`",
        "no telemetry_spans",
        "not `telemetry_spans`",
        "not telemetry_spans",
        "without telemetry_spans",
        "no telemetry",
        "not telemetry",
        "no such telemetry",
        "telemetry_spans does not",
    ];
    NEGATION_MARKERS.iter().any(|m| line_lower.contains(m))
}


pub(crate) fn verification_status(issue: u32) -> (bool, bool, String, bool, bool, String) {
    let (evidence, verdict_pass, policy, live_evidence, ok, reason, _notes) = verification_status_with_notes(issue);
    (evidence, verdict_pass, policy, live_evidence, ok, reason)
}


/// The same verdict as `verification_status`, PLUS the acceptance notes a caller may
/// print. Split so the read-only consumers (`--action audit --json`, the exit-guard
/// probes) keep the six-tuple they already destructure, while a MUTATING caller
/// (`close-issue`, `audit-record`) can surface a tolerance it exercised — a
/// tolerance that passes silently is indistinguishable from a check that never ran
/// (#3243: the whole defect was a reader concluding the record was stale when the
/// product subtree was provably identical).
pub(crate) fn verification_status_with_notes(issue: u32) -> (bool, bool, String, bool, bool, String, Vec<String>) {
    let mut notes: Vec<String> = Vec::new();
    let plan = find_impl_plan(issue);
    // The LATEST evidence comment across the feature + plan issues (timestamped),
    // plus the round it carries (`## Tests Runs (round N)`; 1 when untagged).
    let (latest, evidence_round) = latest_evidence_comment(issue, plan).unwrap_or_default();
    let has_evidence = !latest.trim().is_empty();
    // Round-aware guard: a retry round is only satisfied by evidence carrying the
    // CURRENT round. A stale round-1 PASS can never clear a round-2 audit — the
    // tester must post fresh round-N evidence. Round 1 (first pass) accepts any
    // untagged or round-1 evidence.
    let (current_round, _) = retry_state(issue);
    let round_ok = current_round <= 1 || evidence_round == current_round;
    // Parse the explicit `Verdict:` line — a FAIL verdict that also contains the
    // substring "PASS" in its per-AC rows must NOT be read as PASS. Bold- and
    // blockquote-tolerant: `**Verdict: PASS**` / `> Verdict: **PASS**` count,
    // matching the policy-line tolerance below (Spec #2680). The DECLARED value
    // is the FIRST TOKEN after the colon — NOT a whole-line contains: a PASS
    // verdict whose parenthetical explains a prior round's FAIL (e.g. `Verdict:
    // PASS (6/6 ACs — the round-1 sole FAIL is cleared)`) must not be misread
    // as FAIL by a whole-line `!contains("fail")` (#2850 round 2 — the guard
    // misfired on exactly this pattern and blocked a genuine PASS).
    let verdict_pass = latest.lines()
        .find(|l| line_has_verdict(l))
        .map(|l| {
            let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*')
                .trim().to_lowercase();
            match t.strip_prefix("verdict:") {
                Some(rest) => {
                    // The DECLARED value is the first token after the colon
                    // (mirrors the policy-line parser below): `Verdict: PASS (...)` →
                    // token "pass"; `Verdict: **FAIL** (...)` → token "fail".
                    let first = rest.trim().trim_matches('*').trim();
                    let value = first.split(|c: char| c.is_whitespace() || c == '-' || c == '—' || c == '(')
                        .next().unwrap_or("")
                        .trim_matches(|c| c == '*' || c == '.' || c == ')' || c == ']')
                        .trim();
                    value.contains("pass") && !value.contains("fail")
                }
                None => false,
            }
        })
        .unwrap_or(false);
    // The verification policy comes from the plan. Single-issue model: the plan is
    // the feature issue's `## Triage Plan` comment (or the A2A file's QA section
    // pre-posting); the legacy plan-issue body remains a fallback for old specs.
    let mut plan_source = get_issue_comments(issue).into_iter().rev()
        .find(|b| b.trim_start().starts_with("## Triage Plan"))
        .unwrap_or_default();
    if plan_source.trim().is_empty() {
        if let Ok(p) = triage_a2a_path(issue) {
            plan_source = std::fs::read_to_string(p).unwrap_or_default();
        }
    }
    if plan_source.trim().is_empty() {
        plan_source = plan
            .map(|p| get_issue(p).ok().flatten().map(|i| i.body).unwrap_or_default())
            .unwrap_or_default();
    }
    let policy_static = plan_source
        // Line-anchored + bold-tolerant: an actual `> **Verification policy: static**`
        // blockquote line (the template convention) counts — prose that merely
        // MENTIONS the policy in a sentence must not drop the live-evidence rule.
        // The DECLARED value is the first token after the colon: the template's own
        // explanatory sentence ("replace `live` with `static` ONLY if every AC...")
        // contains the word `static`, so a whole-line `contains` would misclassify a
        // live plan as static (Spec #2680) and weaken the fail-closed guard.
        .lines()
        .any(|l| {
            let t = l.trim().trim_start_matches('\u{feff}').trim().trim_start_matches('>').trim().trim_start_matches('*').trim().to_lowercase();
            match t.strip_prefix("verification policy:") {
                Some(rest) => {
                    // Backtick-tolerant (Spec #3200 round 3): `static` is a code-ish
                    // token, so a markdown-inclined author writes it in backticks —
                    // `> **Verification policy: `static`**` — and the trim set
                    // (`* . ) ]`) silently MISSED it, classifying a correct static
                    // declaration as `live` and demanding a telemetry receipt the spec
                    // cannot honestly produce. A parser that accepts one spelling of a
                    // declared value and rejects a semantically identical one is
                    // measuring punctuation, not policy. Backticks are added to the ONE
                    // trim set below — nothing else about the parse is relaxed:
                    // `parse_root_cause_class` already carries the same tolerance for
                    // `Root cause class:` (#2768). The value is STILL the first token
                    // after the colon and the line is STILL anchored on the declaration,
                    // so the template's explanatory sentence ("replace `live` with
                    // `static` …") keeps a `live` plan `live` (#2680).
                    let first = rest.trim().trim_matches('*').trim();
                    let value = first.split(|c: char| c.is_whitespace() || c == '-' || c == '—' || c == '(')
                        .next().unwrap_or("")
                        .trim_matches(|c| c == '*' || c == '.' || c == ')' || c == ']' || c == '`')
                        .trim();
                    value == "static"
                }
                None => false,
            }
        });
    let policy = if policy_static { "static".to_string() } else { "live".to_string() };
    // Genuine live-telemetry evidence: a `telemetry_spans` reference that is a real
    // observable query/result, NOT an explain-why-not mention (e.g. "No `<telemetry_spans>`
    // surface exists" — a config-only plan's QA justification, G-099 #2798). A
    // negating line (no/not/without/absent ... telemetry_spans) is a static-only
    // evidence sentence, not a live query result. Line-scoped so a negative mention
    // on one line does not suppress a genuine query on another.
    let live_evidence = latest.lines().any(|l| {
        let t = l.to_lowercase();
        if t.contains("telemetry_spans") {
            return !line_is_telemetry_negation(&t);
        }
        // G-108 (#2824): a pure-rendering feature (no telemetry/emission surface)
        // produces live evidence as a rendered-webview receipt, not a
        // `telemetry_spans` query. The documented policy (tester playbook +
        // qa-expert playbook) accepts "telemetry_spans OR DOM/screenshot receipts"
        // for a live-verified UI feature. Recognize ONLY a receipt that a tester who
        // actually drove the running webview can produce: a `user-attachments` URL
        // (the `upload-evidence` output, plus legacy `.opencode/evidence/` raw URLs),
        // a live `tauri_webview_*` tool receipt (DOM snapshot / screenshot), or a live
        // rendered-geometry measurement (`getBoundingClientRect`). Never a bare
        // screenshot filename or a local scratch path — those are unviewable dead
        // strings (refused earlier by the upload-evidence guard) and do NOT count.
        t.contains("user-attachments")
            || t.contains(".opencode/evidence/")
            || t.contains("tauri_webview_")
            || t.contains("getboundingclientrect")
    });
    // B5: a verdict may stamp the commit it tested (`Tested commit: <sha>`). The commit
    // is the LEADING whitespace-delimited token of the FIRST stamp line: verdicts
    // routinely append context on the same line — `Tested commit: 34567eb5 (spec/3198
    // tip; served tree …; env …)` — and comparing that WHOLE tail against a sha produced
    // a nonsense refusal. `parse_tested_commit` owns the read (and the markdown-emphasis
    // tolerance it documents); only a bare 7–40 hex sha is accepted, and a malformed
    // leading token is a hard refusal that names what it recognised and tells the tester
    // to put the context on the next line.
    let (tested_commit, tested_parse_error) = parse_tested_commit(&latest);
    let intended_commit = intended_served_commit(issue);
    // #3197: the intended commit is re-resolved from the LOCAL `spec/<N>` ref, and
    // `prune` legitimately deletes that ref once the squash merge removed its remote
    // counterpart. Comparing against the resulting EMPTY string made a merged spec
    // unclosable (`… is not the intended served commit ()`), so when the ref is gone
    // fall back to the MERGED spec PR's head oid — gh's durable record of the last
    // published tip. A stale-head verdict still fails (the oids differ); a tip with
    // NO record at all refuses with a distinguishable "cannot resolve" error.
    let tested_present = tested_commit.is_some() || tested_parse_error.is_some();
    let merged_head = if intended_commit.is_empty() && tested_present {
        merged_spec_pr_head(issue)
    } else {
        None
    };
    let sha_matches = |anchor: &str| -> bool {
        let anchor = anchor.trim();
        let sha = tested_commit.as_deref().unwrap_or("").trim();
        !anchor.is_empty()
            && (anchor.eq_ignore_ascii_case(sha) || anchor.starts_with(sha) || sha.starts_with(anchor))
    };
    // THE STAMP ANCHOR: the tip the verdict is judged against — the live
    // `spec/<N>` tip when it resolves, else the MERGED spec PR's recorded head.
    // `anchor_is_merged` only selects the refusal wording.
    let anchor: Option<&str> = if !intended_commit.is_empty() {
        Some(intended_commit.as_str())
    } else {
        merged_head.as_deref()
    };
    let anchor_is_merged = intended_commit.is_empty();
    // C2 — THE SAME PREDICATE AS C1 (#3243). A verdict stamps the commit that was
    // TESTED; a later docs/pipeline-only commit does not invalidate product
    // evidence, so an oid difference alone is not a reason to refuse. C1's
    // env-evidence check already tolerates exactly this via
    // `product_subtree_unchanged`; before this fix the close guard tested oid
    // equality ONLY, so a completed spec whose product subtree was byte-identical
    // could not close and the named remedy ("re-test at the current head") would
    // have produced a PROVABLY IDENTICAL result. That is the tell: when a refusal's
    // remedy cannot change the outcome, the refusal is measuring the wrong thing.
    //
    // Both consumers now call the ONE function — its pathspec, its generated-
    // artefact exemption and its `0=UNCHANGED / 1=CHANGED / else=unknown` mapping
    // are defined and documented there once, so the two cannot drift apart.
    //
    // TRI-STATE (G-523): an oid mismatch with an UNREADABLE subtree is not
    // "changed" and not "unchanged" — it refuses, and the refusal NAMES the failed
    // measurement instead of prescribing a re-test whose result cannot differ.
    //
    // PRESERVED (G-522): the genuinely-superseded case still fails with the same
    // wording it always used (the product really did change between the tested and
    // the intended commit, so the evidence genuinely does not cover the shipped
    // tree), and the unresolvable case still refuses distinguishably.
    let (sha_ok, sha_refusal): (bool, Option<String>) = if tested_parse_error.is_some() {
        // The parse-error reason is built by the ladder below, unchanged.
        (false, None)
    } else {
        match tested_commit.as_deref() {
            None | Some("") => (true, None),
            Some(t) => match anchor {
                // No record of the tip at all — the ladder's pre-existing
                // "cannot resolve the intended served commit" refusal.
                None => (false, None),
                Some(a) if sha_matches(a) => (true, None),
                Some(a) => match product_subtree_unchanged(t, a) {
                    // Same product bytes: the delta is docs/pipeline-only, which
                    // cannot alter what the tester exercised. Say so — a tolerance
                    // that passes SILENTLY is indistinguishable from a check that
                    // never ran, and the whole defect was a reader concluding the
                    // record was stale when the product was provably identical. The
                    // note is RETURNED, never printed here: this function feeds
                    // `--action audit --json`, and a stray stdout line would corrupt
                    // a payload the harness parses.
                    Measured::Known(true) => {
                        notes.push(format!(
                            "PRODUCT SUBTREE UNCHANGED between the verdict's `Tested commit:` ({}) and {} ({}) — the evidence stands; a docs/pipeline-only delta cannot alter what the tester exercised",
                            short_sha(t),
                            if anchor_is_merged { "the MERGED spec PR head" } else { "the intended served commit" },
                            short_sha(a)
                        ));
                        (true, None)
                    }
                    Measured::Known(false) => {
                        let changed = render_path_list(&changed_product_paths(t, a));
                        let msg = if anchor_is_merged {
                            format!("the verdict's `Tested commit:` ({}) is not the head the MERGED spec PR recorded ({}) — the product subtree CHANGED between them{}, so a verdict for a superseded head cannot reach `done`; re-test at the current head and stamp the verdict", t, short_sha(a), changed)
                        } else {
                            format!("the verdict's `Tested commit:` ({}) is not the intended served commit ({}) — the product subtree CHANGED between them{}; re-test at the current head and stamp the verdict", t, short_sha(a), changed)
                        };
                        (false, Some(msg))
                    }
                    Measured::Unknown(why) => {
                        let msg = format!(
                            "cannot close as done: the product subtree between the verdict's `Tested commit:` ({}) and {} ({}) could NOT be measured ({}) — this is a MEASUREMENT failure, not evidence of a product change, so a re-test cannot be shown to change the outcome. Restore the git read (the tested commit must still exist in the tree) and retry; do NOT re-dispatch the tester on this alone",
                            t,
                            if anchor_is_merged { "the MERGED spec PR head" } else { "the intended served commit" },
                            short_sha(a),
                            why
                        );
                        (false, Some(msg))
                    }
                },
            },
        }
    };
    let ok = has_evidence && round_ok && sha_ok && verdict_pass && (policy_static || live_evidence);
    let reason = if let Some(recognised) = tested_parse_error.as_deref() {
        format!(
            "the verdict's `Tested commit:` leading token `{}` is not a commit sha (expected 7–40 hex characters) — put the context on the next line, e.g. `Tested commit: <sha>` then `Tested on: <context>`",
            recognised
        )
    } else if !has_evidence {
        "no tester Evidence / Tests Runs comment found on the feature issue".to_string()
    } else if !round_ok {
        format!("evidence is from round {} but the issue is on round {} — the tester must post fresh `## Tests Runs (round {})` evidence for the current round", evidence_round, current_round, current_round)
    } else if !sha_ok {
        let tested = tested_commit.as_deref().unwrap_or("");
        // The subtree-aware refusals (product CHANGED / could-not-measure) are built
        // with their own anchors above; fall back to the pre-existing wording for the
        // unresolvable-tip case, which has no subtree to compare.
        if let Some(msg) = sha_refusal.clone() {
            msg
        } else if !intended_commit.is_empty() {
            format!("the verdict's `Tested commit:` ({}) is not the intended served commit ({}) — re-test at the current head and stamp the verdict", tested, short_sha(&intended_commit))
        } else {
            match merged_head.as_deref() {
                Some(h) => format!("the verdict's `Tested commit:` ({}) is not the head the MERGED spec PR recorded ({}) — a verdict for a superseded head cannot reach `done`; re-test at the current head and stamp the verdict", tested, short_sha(h)),
                None => format!("cannot resolve the intended served commit for #{issue}: no serving checkout, no `spec/{issue}` ref (local or origin) and no MERGED spec PR records its tip — the verdict's `Tested commit:` ({}) cannot be verified; re-serve the spec head (dev-env.ps1 -Action Up -Spec {issue}) and re-stamp the verdict", tested),
            }
        }
    } else if !verdict_pass {
        "tester verdict is not PASS (no `Verdict: PASS` line) — a failing feature must route back to implementation, not audit".to_string()
    } else if !policy_static && !live_evidence {
        "Evidence is static-only for a live-policy plan — include a telemetry-query result (a `telemetry_spans` reference) for emission ACs, or the plan must declare `> Verification policy: static`".to_string()
    } else {
        String::new()
    };
    (has_evidence, verdict_pass, policy, live_evidence, ok, reason, notes)
}


/// The ONE markdown-emphasis/code trim set a stamp token may carry (#3142).
///
/// A tester writes the stamp the way markdown invites — `**Tested commit: <sha>**`,
/// ``Tested commit: `<sha>` ``, `_Tested commit: <sha>_` — and emphasis can wrap the
/// LABEL, the VALUE, or both. The pre-#3142 reader trimmed backticks only, so on
/// `**Tested commit: 500b5a0** (test-only pin re-cut)` it extracted `500b5a0**` and
/// `is_hex_sha` refused a sha it had already read correctly; the `testing -> audit` leg
/// then BLOCKED, and the one-supersede-per-round cap meant the spec could not correct its
/// own record (its second stamp line, the bare one, is unreachable because the read takes
/// the FIRST match). Parsing that as a malformed commit was measuring punctuation, not
/// content — the same class as G-099's `static**` policy value.
///
/// The trim set is DELIMITERS only: `*`, `_`, backtick. The token's INNER content is
/// still judged by `is_hex_sha` (7–40 hex, nothing else), so `**v1.2.3**` trims to
/// `v1.2.3` and is still refused, naming what it read.
fn trim_md_emphasis(s: &str) -> &str {
    s.trim_matches(|c| c == '*' || c == '_' || c == '`')
}


/// The commit a verdict stamps, as `(commit, recognised_token)`:
/// `(Some(sha), None)` for a readable stamp, `(None, Some(token))` for a malformed one,
/// `(None, None)` when the verdict carries no stamp line at all.
///
/// The commit is the LEADING whitespace-delimited token of the FIRST `Tested commit:`
/// line, read through its markdown wrapping (a leading `>`, and the emphasis on the label
/// and on the value). Every one of these reads `500b5a0`:
///
///   * `Tested commit: 500b5a0** (test-only AC6 pin re-cut). All live receipts ...`
///     — emphasis CLOSED on the same line, context after it (the #3142 shape)
///   * `**Tested commit: 500b5a0** (ctx)` — emphasis wraps the label AND the value
///   * ``Tested commit: `500b5a0` (ctx)`` — the sha in a code span
///   * `Tested commit: 34567eb5 (spec/3198 tip; served tree ...; env ...)` — bare value
///   * `Tested commit: 500b5a0` — no context at all
///
/// The emphasis is trimmed from the VALUE before the whitespace split as well as from the
/// token after it, because emphasis may close PAST the last word of the value
/// (`**Tested commit: 500b5a0 (ctx)**`). Only delimiters are tolerated: a value whose
/// inner content is not a sha is still refused, and the refusal names the trimmed token.
pub(crate) fn parse_tested_commit(verdict_body: &str) -> (Option<String>, Option<String>) {
    let rest = match verdict_body.lines().find_map(|l| {
        let t = l.trim().trim_start_matches('\u{feff}').trim_start_matches('>').trim()
            .trim_start_matches('*').trim().to_lowercase();
        t.strip_prefix("tested commit:").map(|r| r.trim().to_string())
    }) {
        Some(r) => r,
        None => return (None, None),
    };
    let value = trim_md_emphasis(&rest).trim();
    let token = trim_md_emphasis(value.split_whitespace().next().unwrap_or("")).trim();
    if is_hex_sha(token) {
        (Some(token.to_ascii_lowercase()), None)
    } else {
        let shown = if token.is_empty() { "(empty)".to_string() } else { token.to_string() };
        (None, Some(shown))
    }
}


/// Per-round root-cause class, parsed from the Architect-authored fix plan's
/// required declaration line: `Root cause class: defect|technique|environment|scope`
/// (case-insensitive). An optional markdown heading prefix (`##`) is accepted —
/// authors naturally write the declaration as a heading (observed #2768 round 1,
/// where a `## Root cause class: defect` line was rejected and needed a manual
/// rewrite). None = missing/invalid.
pub(crate) fn parse_root_cause_class(body: &str) -> Option<&'static str> {
    const CLASSES: [&str; 4] = ["defect", "technique", "environment", "scope"];
    for line in body.lines() {
        let t = line.trim().trim_start_matches('#').trim().to_lowercase();
        if let Some(rest) = t.strip_prefix("root cause class:") {
            let v = rest.trim().trim_matches('*').trim().trim_matches('`').trim();
            // Tolerate trailing prose after the class token (observed #2773 round 2:
            // an author appended a rationale on the same line, which broke the strict
            // full-value match and refused the plan). Compare the FIRST
            // whitespace-delimited token so `Root cause class: defect — <reason>` and
            // the bare `Root cause class: defect` both classify, while non-class
            // tokens are still refused.
            let token = v
                .split_whitespace()
                .next()
                .unwrap_or("")
                .trim_matches('*')
                .trim_matches('`')
                .trim();
            return CLASSES.iter().find(|c| **c == token).copied();
        }
    }
    None
}


#[cfg(test)]
mod tested_commit_parse_tests {
    //! Executed coverage for the verdict's `Tested commit:` stamp (#3142).
    //!
    //! The first shape in `every_accepted_spelling_reads_the_same_sha` is the VERBATIM line
    //! that deadlocked #3142's `testing -> audit` leg: the leading token read `500b5a0**`,
    //! `is_hex_sha` refused it, and the one-supersede-per-round cap left the round unable to
    //! correct its own record. These pins are the crate-side half of the harness leg that
    //! drives the same shape through the real binary.
    use super::*;

    /// The sha every accepted stamp below carries, in the form the reader returns it.
    const SHA: &str = "500b5a0";

    fn commit(body: &str) -> Option<String> {
        parse_tested_commit(body).0
    }

    fn refused(body: &str) -> Option<String> {
        parse_tested_commit(body).1
    }

    #[test]
    fn the_3142_stamp_bold_label_and_value_with_same_line_context_reads_the_sha() {
        // Verbatim from the superseded round-1 verdict of #3142.
        let body = "## Tests Runs (round 1)\n\nVerdict: **PASS**\n\n**Tested commit: 500b5a0** (test-only AC6 pin re-cut). All live receipts in this verdict were captured on the product tree at `d9fb3002`.\n\n*Authored by Tester*";
        assert_eq!(commit(body).as_deref(), Some(SHA));
        assert_eq!(refused(body), None, "a readable sha must not produce a parse error");
    }

    #[test]
    fn every_accepted_spelling_reads_the_same_sha() {
        let shapes = [
            // The #3142 shape: emphasis CLOSES on the same line, context after it.
            "Tested commit: 500b5a0** (test-only AC6 pin re-cut). All live receipts captured at `d9fb3002`.",
            // Emphasis wraps the label AND the value.
            "**Tested commit: 500b5a0** (ctx)",
            // Emphasis with no context at all.
            "**Tested commit: 500b5a0**",
            // The value in a code span.
            "Tested commit: `500b5a0` (ctx)",
            // Emphasis as an italic label/value pair.
            "Tested commit: _500b5a0_ (ctx)",
            // The pre-existing shape the leading-token read was written for (GREEN-GREEN
            // control: the #3142 fix must not shift it).
            "Tested commit: 500b5a0 (spec/3198 tip; served tree .serve/3198; env spec3198)",
            // The bare stamp.
            "Tested commit: 500b5a0",
        ];
        for shape in shapes {
            assert_eq!(commit(shape).as_deref(), Some(SHA), "shape did not parse: {:?}", shape);
            assert_eq!(refused(shape), None, "shape produced a parse error: {:?}", shape);
        }
    }

    #[test]
    fn the_first_stamp_line_wins_so_the_bold_shape_cannot_be_bypassed() {
        // #3142's record carries BOTH the bold stamped line and, later, a bare one. The read
        // takes the FIRST match — which is exactly why the parser had to accept the emphasis
        // rather than relying on the later line: a second `reconcile-verdict` is refused by
        // the one-supersede-per-round cap, so the round cannot fix its own record.
        let body = "**Tested commit: 500b5a0** (the one that counts)\nTested commit: deadbee\n";
        assert_eq!(commit(body).as_deref(), Some(SHA));
    }

    #[test]
    fn the_pin_measures_the_emphasis_trim_and_nothing_else() {
        // What the pre-fix reader extracted from the #3142 line. `is_hex_sha` refuses it, so
        // the assertions above can only hold BECAUSE the trim ran: removing the trim reddens
        // this module instead of silently widening what counts as a sha.
        assert!(!is_hex_sha("500b5a0**"));
        assert!(is_hex_sha(trim_md_emphasis("500b5a0**")));
    }

    #[test]
    fn a_non_sha_token_still_refuses_and_names_the_trimmed_token() {
        // Emphasis tolerance must never become CONTENT tolerance: the delimiters come off,
        // the inner text is still judged by `is_hex_sha`, and the refusal names what it read.
        let cases = [
            ("Tested commit: v1.2.3", "v1.2.3"),
            ("**Tested commit: v1.2.3** (ctx)", "v1.2.3"),
            ("Tested commit: `see-above` (ctx)", "see-above"),
            ("Tested commit: 500b5a0x** (ctx)", "500b5a0x"),
            ("Tested commit: **", "(empty)"),
        ];
        for (body, recognised) in cases {
            assert_eq!(commit(body), None, "a non-sha token must not parse: {:?}", body);
            assert_eq!(
                refused(body).as_deref(),
                Some(recognised),
                "the refusal must name the recognised token: {:?}",
                body
            );
        }
    }

    #[test]
    fn a_verdict_with_no_stamp_line_reads_none() {
        let body = "Verdict: PASS\n\nSELECT ... FROM telemetry_spans ... rows=1\n\n*Authored by Tester*";
        assert_eq!(parse_tested_commit(body), (None, None));
    }
}


#[cfg(test)]
mod ac_completeness_tests {
    //! Executed coverage for the declaration parser and the completeness refusal,
    //! over the SAME fixture shapes the harness pins build (Spec #3352, ST-7).
    //! The harness itself is the plan's instrument; these run wherever the crate is
    //! test-compiled, so a parser regression reddens without a PowerShell host.
    use super::*;

    /// The harness pin's fixture body: a lower-case heading carrying a suffix, a
    /// checked bullet, an UNNUMBERED bullet inside the section, and a numbered
    /// bullet under a later `## ` heading. The derived set must be {AC1, AC2, AC3}.
    const FIXTURE: &str = "# temp: audit AC coverage\n\n## acceptance criteria [REQUIRED]\n\n- [ ] 1. An incomplete verdict cannot post.\n- unnumbered bullet inside the section declares nothing.\n- [x] 2. A checked bullet is still a declared id.\n- [ ] 3. A malformed declaration is refused.\n\n## Out of scope\n\n- [ ] 4. This bullet sits under another heading and declares nothing.\n";

    fn declared(body: &str) -> Vec<String> {
        match declared_ac_ids(body) {
            AcDeclaration::Declared(ids) => ids,
            AcDeclaration::Absent => panic!("expected Declared, got Absent"),
            AcDeclaration::Malformed(why) => panic!("expected Declared, got Malformed: {}", why),
        }
    }

    fn is_malformed(body: &str) -> bool {
        matches!(declared_ac_ids(body), AcDeclaration::Malformed(_))
    }

    fn draft(judged: &[&str]) -> String {
        let rows: Vec<String> = judged
            .iter()
            .map(|id| format!("| {} | PASS | record row | re-derived |", id))
            .collect();
        format!(
            "## Audit Verdict\n\nVerdict: **RESTART -> implementation (round 1)**\n\n## Per-AC re-derivation\n\n| AC | Verdict | Evidence in the record | Basis |\n|----|---------|------------------------|-------|\n{}\n\n*Authored by Auditor*",
            rows.join("\n")
        )
    }

    #[test]
    fn fixture_declares_exactly_three_ids() {
        assert_eq!(declared(FIXTURE).join(","), "AC1,AC2,AC3");
    }

    #[test]
    fn heading_absent_is_absent() {
        assert!(matches!(
            declared_ac_ids("acceptance of this scratch fixture is prose only, with no declaration heading.\n"),
            AcDeclaration::Absent
        ));
    }

    #[test]
    fn heading_with_zero_bullets_is_malformed() {
        assert!(is_malformed("# t\n\n## Acceptance criteria\n\n## Out of scope\n\n- [ ] 1. declares nothing here.\n"));
    }

    #[test]
    fn heading_as_the_last_line_is_malformed() {
        assert!(is_malformed("# t\n\n## Acceptance criteria"));
    }

    #[test]
    fn unnumbered_bullets_are_malformed() {
        assert!(is_malformed("## Acceptance criteria\n\n- a bullet\n- another bullet\n"));
    }

    #[test]
    fn omitting_one_id_names_only_that_id() {
        let ids = declared(FIXTURE);
        let r = audit_verdict_ac_refusal(&draft(&["AC1", "AC2"]), &ids);
        let (gid, gkey, fclass, msg) = match r {
            Some(t) => t,
            None => panic!("an incomplete verdict must be refused"),
        };
        assert_eq!(gid, "audit_ac_coverage");
        assert_eq!(gkey, "audit_verdict_ac_coverage");
        assert_eq!(fclass, "incomplete_audit_verdict");
        assert!(msg.contains("missing: AC3."), "got: {}", msg);
        assert!(!msg.contains("AC1"), "got: {}", msg);
        assert!(msg.contains("2 of 3 declared acceptance criteria"), "got: {}", msg);
    }

    #[test]
    fn a_checked_bullet_is_still_declared() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal(&draft(&["AC1", "AC3"]), &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("AC2 is declared by a `- [x] 2.` bullet, so this verdict is incomplete"),
        };
        assert!(msg.contains("missing: AC2."), "got: {}", msg);
        assert!(!msg.contains("AC3"), "got: {}", msg);
    }

    #[test]
    fn every_missing_id_is_named_sorted() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal(&draft(&["AC1"]), &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("a verdict judging one of three ids must be refused"),
        };
        assert!(msg.contains("missing: AC2, AC3."), "got: {}", msg);
        assert!(msg.contains("1 of 3 declared acceptance criteria"), "got: {}", msg);
    }

    #[test]
    fn a_complete_verdict_is_accepted() {
        let ids = declared(FIXTURE);
        assert!(audit_verdict_ac_refusal(&draft(&["AC1", "AC2", "AC3"]), &ids).is_none());
    }

    #[test]
    fn an_unverified_row_counts_as_judged() {
        let ids = declared(FIXTURE);
        let body = "## Audit Verdict\n\n| AC | Verdict | Evidence | Basis |\n|----|----|----|----|\n| AC1 | PASS | x | y |\n| AC2 | UNVERIFIED | blocked on G-000 | y |\n| AC3 | FAIL | x | y |\n";
        assert!(audit_verdict_ac_refusal(body, &ids).is_none());
    }

    #[test]
    fn the_retired_ga_row_key_judges_nothing() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal(&draft(&["GA-1", "GA-2", "GA-3"]), &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("GA-n keys match no declared id, so nothing is judged"),
        };
        assert!(msg.contains("missing: AC1, AC2, AC3."), "got: {}", msg);
    }

    #[test]
    fn a_verdict_with_no_per_ac_table_names_every_id() {
        let ids = declared(FIXTURE);
        let msg = match audit_verdict_ac_refusal("## Audit Verdict\n\nVerdict: **SUCCESS**\n", &ids) {
            Some((_, _, _, m)) => m,
            None => panic!("zero judged rows must be refused when ids are declared"),
        };
        assert!(msg.contains("missing: AC1, AC2, AC3."), "got: {}", msg);
    }
}


#[cfg(test)]
mod evidence_plan_tests {
    //! Executed coverage for the evidence gate's SECOND MODE (Spec #3368, ST-1):
    //! `evidence_plan` is the one resolver the gate and the poster share, so the
    //! accept and refuse branches are pinned here, on the crate the pipeline is
    //! built from, without a PowerShell host. The harness pins that drive the real
    //! post are ST-6's; these pins hold the classification contract itself.
    use super::*;

    /// A unique scratch draft directory carrying an `e2e/` child, so a relative
    /// reference can be resolved to a REAL file.
    fn scratch(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir()
            .join(format!("fredo-evidence-plan-{}-{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("e2e")).expect("scratch draft dir");
        dir
    }

    fn touch(dir: &Path, rel: &str) -> PathBuf {
        let p = dir.join(rel);
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).expect("scratch parent");
        }
        std::fs::write(&p, b"png").expect("scratch image");
        p
    }

    fn plan(body: &str, dir: &Path) -> EvidencePlan {
        evidence_plan(body, dir)
    }

    /// The refusal a fixture produced, asserted to BE the G-104 arm.
    ///
    /// An `expect`, not an equality against the CONSTANT: comparing
    /// `p.refusal` with `G104_REFUSAL` is vacuously true when the arm is disarmed
    /// (`None == None`), so an equality-shaped pin silently stops testing anything
    /// the moment the arm is mutated. This shape fails loudly in that world — which
    /// is what makes the in-crate suite a second, independent receipt for REQ-6
    /// beside the harness mutation control.
    fn refused_with_g104(p: &EvidencePlan) -> GateRefusal {
        let r = p.refusal.expect("the G-104 arm must be ARMED: this fixture must be refused");
        assert_eq!(r.0, "G-104", "refused, but not by the G-104 arm: {:?}", r);
        assert_eq!(r.1, "tests_runs_evidence_renderability", "wrong guard key: {:?}", r);
        assert_eq!(r.2, "unviewable_evidence", "wrong failure class: {:?}", r);
        r
    }

    /// The G-104 tuple and message are BYTE-IDENTICAL to the pre-#3368 gate — the
    /// second mode adds an acceptance branch, it never re-words the refusal.
    #[test]
    fn the_g104_refusal_is_byte_identical() {
        assert_eq!(
            G104_REFUSAL,
            Some(("G-104", "tests_runs_evidence_renderability", "unviewable_evidence",
             "tests-runs draft refused: image reference without https:// (unviewable evidence)"))
        );
    }

    /// An `https://` reference already renders on GitHub: accepted, nothing to attach.
    #[test]
    fn an_https_reference_is_accepted_with_no_attach() {
        let dir = scratch("https");
        let p = plan("| AC1 | PASS | ![ac1](https://github.com/user-attachments/assets/abc) |", &dir);
        assert!(p.refusal.is_none(), "an https ref must be accepted");
        assert!(p.attach.is_empty(), "an https ref must add no attach");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Whole-construct masking: the ALT is an image filename and the construct is
    /// still accepted. This is the shape the pre-existing acceptance control
    /// carries — masking only the target would refuse a body that is correct today.
    #[test]
    fn an_https_reference_whose_alt_is_an_image_filename_is_accepted() {
        let dir = scratch("https-alt");
        let p = plan("## Tests Runs\n\n![smoke.jpeg](https://github.com/FredoAi/fredo/raw/spec/1/.opencode/evidence/1/smoke.jpeg)", &dir);
        assert!(p.refusal.is_none(), "the alt text must be masked with the construct");
        assert!(p.attach.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The second mode: a relative reference WITH a directory component whose
    /// target is a real file under the draft's directory is accepted, and the
    /// poster receives exactly the file to upload.
    #[test]
    fn a_relative_reference_to_a_real_file_is_accepted_for_attach() {
        let dir = scratch("relative");
        let abs = touch(&dir, "e2e/ac1.png");
        let p = plan("| AC1 | PASS | ![AC1](e2e/ac1.png) |", &dir);
        assert!(p.refusal.is_none(), "a real file under the draft dir must be accepted");
        assert_eq!(p.attach.len(), 1);
        assert_eq!(p.attach[0].rel, "e2e/ac1.png");
        assert_eq!(p.attach[0].alt, "AC1");
        assert_eq!(p.attach[0].abs, abs);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Two refs to ONE file are ONE upload.
    #[test]
    fn duplicate_targets_dedupe_by_resolved_path() {
        let dir = scratch("dedupe");
        touch(&dir, "e2e/ac1.png");
        let p = plan("![one](e2e/ac1.png)\n![two](e2e/ac1.png)\n", &dir);
        assert!(p.refusal.is_none());
        assert_eq!(p.attach.len(), 1, "duplicate targets must dedupe to one attach");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// AC2: a bare filename has no directory component — refused, message unchanged.
    #[test]
    fn a_bare_filename_is_refused() {
        let dir = scratch("bare");
        touch(&dir, "ac1.png");
        let p = plan("| AC1 | PASS | ![AC1](ac1.png) |", &dir);
        refused_with_g104(&p);
        assert!(p.attach.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// AC2: an absolute path is refused even when the file EXISTS — only the
    /// absolute-shape rule can refuse it, so the missing-file rule is not what
    /// this row measures.
    #[test]
    fn an_absolute_path_is_refused() {
        let dir = scratch("absolute");
        let abs = touch(&dir, "e2e/ac1.png");
        let abs_slash = abs.to_string_lossy().replace('\\', "/");
        let p = plan(&format!("![AC1]({})", abs_slash), &dir);
        refused_with_g104(&p);
        let p = plan("![AC1](/tmp/ac1.png)", &dir);
        refused_with_g104(&p);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// AC2: a `.opencode/` scratch path is refused even when it resolves to a real
    /// file under the draft directory — the scratch rule is the ONLY refusal here.
    #[test]
    fn a_scratch_path_is_refused() {
        let dir = scratch("scratch");
        touch(&dir, ".opencode/tmp/9/e2e/ac1.png");
        let p = plan("![AC1](.opencode/tmp/9/e2e/ac1.png)", &dir);
        refused_with_g104(&p);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// AC2: a `..` segment escapes the draft directory — refused.
    #[test]
    fn a_dotdot_segment_is_refused() {
        let dir = scratch("dotdot");
        let p = plan("![AC1](e2e/../ac1.png)", &dir);
        refused_with_g104(&p);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// REQ-3: a relative ref whose target is not a file under the draft's own
    /// directory is refused — the accept branch checks existence, not shape.
    #[test]
    fn a_relative_reference_to_a_missing_file_is_refused() {
        let dir = scratch("missing");
        let p = plan("![AC1](e2e/missing.png)", &dir);
        refused_with_g104(&p);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// AC2: an image-extension token OUTSIDE a markdown construct (a prose cell, a
    /// scratch bullet) is refused — that residue is the dead-link class.
    #[test]
    fn a_prose_image_token_is_refused() {
        let dir = scratch("prose");
        let p = plan("| AC1 | FAIL | Screenshot: ac1.jpeg |\n- .opencode/tmp/9/e2e/ac2.jpeg", &dir);
        refused_with_g104(&p);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The gate itself: the verdict-line arm and the consumed-draft arm are
    /// unchanged, and the second mode reaches them in the same order.
    #[test]
    fn the_gate_keeps_its_existing_arms() {
        let dir = scratch("gate");
        assert_eq!(
            tests_runs_content_refusal("## Tests Runs -- PASS 7/7", &dir).map(|r| r.0),
            Some("G-013")
        );
        assert_eq!(
            tests_runs_content_refusal("Verdict: PASS\nsee .opencode/tmp/9/tests-runs.md", &dir).map(|r| r.0),
            Some("G-415")
        );
        touch(&dir, "e2e/ac1.png");
        assert!(tests_runs_content_refusal("Verdict: PASS\n![AC1](e2e/ac1.png)", &dir).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The `gh --attach` argument shape lives on the type that owns both halves.
    #[test]
    fn the_attach_argument_carries_rel_and_alt() {
        let a = Attach { rel: "e2e/ac1.png".to_string(), abs: PathBuf::from("x"), alt: "AC1".to_string() };
        assert_eq!(a.to_string(), "e2e/ac1.png#AC1");
    }
}
