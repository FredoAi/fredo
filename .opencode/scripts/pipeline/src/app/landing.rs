//! The landing engine — attribution of a dirty path to a branch, the declared
//! landing set, and the maint-PR staging refusals.

use crate::prelude::*;


/// Parse one `git status --porcelain` line into the path it names (v1 format:
/// `XY <path>`, or `XY <old> -> <new>` for a rename). Surrounding quotes from
/// git's path quoting are stripped; empty entries are ignored.
pub(crate) fn porcelain_path(line: &str) -> Option<String> {
    let l = line.trim_end();
    if l.len() < 4 {
        return None;
    }
    // Porcelain is `XY <path>` (path at byte 3). Defensive: a result whose leading
    // whitespace was trimmed (the #3145 runner bug) leaves the FIRST line as
    // `X <path>` — one column short — so if the separator is not at index 2, the path
    // starts at index 2. Without this a leading-` M` path parsed one byte long
    // (`.gitattributes` → `gitattributes`) and was silently mis-classified.
    //
    // The UNTRACKED shape (`?? path`) is the one place the two conventions collide:
    // the file is literally `?` + space, and the mock's trimmed variant `? path` is
    // the same bytes. Both must yield the WHOLE path — the canonical foreign-spec
    // artefact is a new, untracked file (#3243), so getting this wrong hides it.
    let start = if l.starts_with("??") {
        if l.as_bytes().get(2) == Some(&b' ') { 3 } else { 2 }
    } else if l.as_bytes().get(2) == Some(&b' ') {
        3
    } else {
        2
    };
    let rest = &l[start..];
    let path = match rest.find(" -> ") {
        Some(i) => &rest[i + 4..],
        None => rest,
    };
    let p = path.trim().trim_matches('"').trim();
    if p.is_empty() { None } else { Some(p.to_string()) }
}


/// The verdict on a dirty path for a `maint-pr` checkout: is writing the PR's base
/// (`origin/main`) over it lossless, and on which basis?
///
/// The hazard a `maint-pr` checkout poses is **content loss against the base it
/// writes**, not dirt against HEAD. The serving checkout stays on `spec/<N>`, which
/// can predate a human commit on `main`, so a path can be dirty against HEAD yet
/// byte-equal (EOL-insensitively) to the `origin/main` the checkout writes — the
/// #3145 false positive.
///
/// A checkout rewrites BOTH the worktree and the index; it loses nothing only when
/// each is either **what it will write** (`origin/main`) or **what is already
/// committed** (`HEAD`, recoverable). Expressed on the ONE predicate `align-root`
/// uses to call a dirty path **provably redundant** — `rev_content_matches`'s core,
/// `worktree_matches_rev` / `index_matches_rev` (EOL-insensitive) — the verdicts are:
///   - `HeadEqual` — worktree **and** index both equal `HEAD`: no uncommitted content
///     at all (the #3192 EOL-only / stat-only artefact); restored losslessly from HEAD.
///     This is the #3192 EOL exemption, **folded onto the same basis** as `BaseEqual`;
///   - `BaseEqual` — neither part would lose work: `(worktree == HEAD or origin/main)`
///     and `(index == HEAD or origin/main)`. The #3145 case (worktree == the base the
///     checkout writes, index still at HEAD) and the planning-time `tests-commit`
///     reconcile (index == the base) are both instances;
///   - `Real` — some part differs from BOTH `HEAD` and `origin/main`: real in-flight
///     work, never overwritten.
#[derive(PartialEq, Eq, PartialOrd, Ord, Clone, Copy)]
pub(crate) enum MaintDirty {
    BaseEqual,
    HeadEqual,
    Real,
}


pub(crate) fn classify_maint_dirty(dir: &std::path::Path, path: &str) -> MaintDirty {
    let wt_head = worktree_matches_rev(dir, "HEAD", path);
    let idx_head = index_matches_rev(dir, "HEAD", path);
    if wt_head && idx_head {
        return MaintDirty::HeadEqual;
    }
    let wt_base = worktree_matches_rev(dir, "origin/main", path);
    let idx_base = index_matches_rev(dir, "origin/main", path);
    // The WORKTREE picks the source revision — a reconcile must never write a revision
    // the on-disk content does not equal — and the index must hold nothing the write
    // would lose (it is at the base or at HEAD, recoverable). `.gitattributes` is the
    // exact case `wt_base && idx_head`: worktree == the base, index still at HEAD.
    if wt_base && (idx_base || idx_head) {
        return MaintDirty::BaseEqual;
    }
    MaintDirty::Real
}


/// True when `path`'s **working-tree** content equals `rev`'s copy (EOL-insensitive):
/// a checkout that writes `rev` over the worktree loses no worktree content. An
/// unreadable answer is `false` — callers treat "unknown" as real work (fail closed).
pub(crate) fn worktree_matches_rev(dir: &std::path::Path, rev: &str, path: &str) -> bool {
    matches!(
        run_git_in(dir, &["diff", "--ignore-cr-at-eol", rev, "--", path]),
        Ok(out) if out.trim().is_empty()
    )
}


/// True when `path`'s **index** content equals `rev`'s copy (EOL-insensitive): a
/// checkout that rewrites the index with `rev` loses no staged content. Fail closed.
pub(crate) fn index_matches_rev(dir: &std::path::Path, rev: &str, path: &str) -> bool {
    matches!(
        run_git_in(dir, &["diff", "--cached", "--ignore-cr-at-eol", rev, "--", path]),
        Ok(out) if out.trim().is_empty()
    )
}


/// True when `path`'s **uncommitted content equals `rev`'s copy** (EOL-insensitive),
/// so a checkout that writes `rev`'s copy over it would lose nothing. Both the
/// worktree and the index are compared: `git checkout` may refuse on either. An
/// unreadable or unresolvable answer is `false` — callers treat "unknown" as real
/// work (fail closed). The #3196-family contract `align-root` depends on.
pub(crate) fn rev_content_matches(dir: &std::path::Path, rev: &str, path: &str) -> bool {
    worktree_matches_rev(dir, rev, path) && index_matches_rev(dir, rev, path)
}


/// The revision a **provably-lossless** dirty path is reconciled to before a switch:
/// the one its content already equals — `origin/main` for `BaseEqual`, `HEAD` for
/// `HeadEqual`. `Real` has no source (never reconciled). ONE mapping, driven by
/// `classify_maint_dirty`'s verdict (not a second, drift-prone branch).
pub(crate) fn reconcile_source(class: MaintDirty) -> Option<&'static str> {
    match class {
        MaintDirty::BaseEqual => Some("origin/main"),
        MaintDirty::HeadEqual => Some("HEAD"),
        MaintDirty::Real => None,
    }
}


/// Bring BOTH the index and the worktree of a provably-lossless dirty `path` to the
/// revision its content already equals, so `git checkout -B <branch> <base>` accepts
/// the switch. `git checkout` refuses a path that is modified against the current
/// branch and differs from the target **even when its worktree content already equals
/// the target** (a ` M` path: index at HEAD, worktree at the base) — the #3145 second
/// half; this reconcile clears git's own precondition for **every** such path,
/// including ones OUTSIDE the PR's committed set (e.g. `.gitattributes`).
///
/// **Never reconciles to a revision the content does not equal, and never fails
/// silently.** BEFORE the write the equality assertion is re-run with the SAME
/// predicate, judging **both** the worktree and the index and naming **both**
/// revisions considered (`HEAD` and `origin/main`); a failed assertion returns an
/// error naming the path, the expected revision and the actual diff, WITHOUT writing.
/// AFTER the write the index+worktree are verified to equal `source`. The reconcile is
/// content-neutral by construction (the content already equals `source`), so no work
/// is lost and it is NEVER written to a revision it does not equal — reconciling a
/// base-equal path to HEAD would silently disable the line-ending policy for this
/// checkout (#3145: invisible damage — no error, no diff in any artefact).
pub(crate) fn reconcile_lossless_path(dir: &std::path::Path, path: &str, class: MaintDirty) -> anyhow::Result<()> {
    let source = match reconcile_source(class) {
        Some(s) => s,
        None => return Ok(()),
    };
    // BEFORE the write — assert the content equals `source` on BOTH parts, naming both
    // revisions considered. The worktree must equal `source` (the on-disk content is
    // what the reconcile writes over); the index must be at `source` or at HEAD
    // (already committed), so the write loses nothing.
    let wt_head = worktree_matches_rev(dir, "HEAD", path);
    let idx_head = index_matches_rev(dir, "HEAD", path);
    let wt_base = worktree_matches_rev(dir, "origin/main", path);
    let idx_base = index_matches_rev(dir, "origin/main", path);
    let wt_src = if source == "HEAD" { wt_head } else { wt_base };
    let idx_src = if source == "HEAD" { idx_head } else { idx_base };
    if !(wt_src && (idx_src || idx_head)) {
        anyhow::bail!(
            "REFUSED to reconcile `{}` to `{}`: its content does not equal that revision. Considered `HEAD` [worktree={} index={}] and `origin/main` [worktree={} index={}]; actual diff vs `{}`: {}. A path is never reconciled to a revision its content does not equal.",
            path, source, wt_head, idx_head, wt_base, idx_base, source, diff_numstat(dir, source, path)
        );
    }
    // THE WRITE — restore index + worktree to `source` (content-neutral per the assertion).
    run_git_in(dir, &["checkout", source, "--", path])
        .map_err(|e| anyhow::anyhow!("reconcile `{}` to `{}` FAILED: {}", path, source, e))?;
    // AFTER the write — verify it took; a silent no-op is exactly what let
    // `.gitattributes` block the switch for three rounds (#3145).
    if !(worktree_matches_rev(dir, source, path) && index_matches_rev(dir, source, path)) {
        anyhow::bail!(
            "reconcile `{}` to `{}` DID NOT TAKE — the worktree/index still differ from `{}`: {}",
            path, source, source, diff_numstat(dir, source, path)
        );
    }
    Ok(())
}


// ── Foreign-spec attribution (the two-spec sweep guard) ──────────────────────
//
// `maint-pr` stages dirty paths BY PATH, never by BRANCH AUTHORSHIP. Every prior
// guard on this action judges CONTENT LOSS (does the switch overwrite real work?),
// which is silent about OWNERSHIP: a path carrying another spec's unreviewed
// deliverable is not "work that would be lost", it is work that would be
// PUBLISHED. While a second spec holds the root lease (`align-root`), the serving
// checkout IS that spec's tree, so its artefacts are indistinguishable from the
// closing spec's post-audit edits — and this gate stages the whole surface by path.
// Three harms, in increasing severity:
//   1. unreviewed work lands on `main` before that spec's own audit;
//   2. the other spec's audit obligation is EMPTIED — its later merge is a no-op
//      over a diff that no longer contains the change it is owed (the G-521 class
//      one level up: the audit's subject delivered through another channel);
//   3. a doc can land describing code that exists only on the other branch
//      (`docs/ARCHITECTURE.md` naming a crate absent from `main`) — the
//      doc-before-code defect, arrived at by accident.
//
// Attribution is not a heuristic guess: it is read out of git. Two independent
// signals, cheapest and strongest first.
//
//   (1) BYTES. The file on disk is byte-identical to a blob carried by a live
//       spec branch's TIP, while differing from both `origin/main`'s copy and the
//       closing spec's own copy. Git cannot tell who edited a working-tree file,
//       but it can tell you the bytes are exactly someone's committed artifact.
//   (2) PRESENCE. The closing spec's tip does not carry the path at all, and a
//       live spec branch's tip does.
//
// **STATED LIMITS — the guard must not overclaim (an overclaiming guard is worse
// than one with a boundary):**
//   - Both signals are read from COMMITTED trees. A path that is on our own tip and
//     is not byte-identical to another landing branch's copy is not attributed by
//     this pass. Presence is per-PATH, not per-CONTENT: a path that exists on your
//     own tip is treated as yours whatever its bytes, which is why this pass is the
//     SECOND boundary and never the first — the declared-set gate below is what
//     bounds the landing set to this run's own work.
//   - A stash, another worktree, or a local-only branch that was never pushed is
//     invisible: git offers no committed evidence for it.
//   - When the closing spec's tip cannot be resolved (the routine post-audit state:
//     the squash merge + `delete_branch_on_merge` removed the head), every landing
//     path falls through to signal (2) — so a path present on any live landing
//     branch refuses. That is the fail-closed direction and it is deliberate.
//
// **NEITHER SIGNAL IS THE AUTHORSHIP RULE.** They can only say "these bytes are
// somebody's committed artifact" or "this path exists on someone else's tip". They
// cannot say "this run authored this dirty file". The positive claim that a path is
// THIS run's own post-audit work is `assert_declared_landing`, which requires the
// run to ENUMERATE what it is landing. This pass is the independent second opinion;
// the declaration is the boundary.
//
// The remedy is never a flag. A `--force`/`--ignore-ownership` switch would be a
// one-keystroke route to exactly the harm this exists to prevent, so the refusal
// names the paths, names the branch, and sends the caller back to the lease.

/// True when `path` is named by, or lives under, one of `set`'s entries. `PATHS`
/// mixes DIRECTORIES (`docs/agentic-pipeline`) with FILES (`opencode.json`), so
/// membership is prefix-aware — a basename compare would match
/// `apps/engine/opencode.json` and miss `.opencode/pipeline.json`.
pub(crate) fn path_in_set(path: &str, set: &[&str]) -> bool {
    set.iter().any(|e| *e == path || path.strip_prefix(e).map(|r| r.starts_with('/')).unwrap_or(false))
}


/// The LIVE landing branches other than our own, as full git revs
/// (`origin/<name>`), read from `git ls-remote --heads origin`.
///
/// **THE POPULATION IS BOTH NAMESPACES THE MACHINE CREATES** (`spec/*` and
/// `maint/*`). `maint/*` was previously invisible, and that gap is measurable in
/// the #3271 incident: the swept `pipeline-state.rs` / `test-scripts.ps1` deltas
/// had travelled through `maint/*` PRs (#3268) — a namespace this predicate never
/// looked at, so their committed bytes could never be attributed back to the branch
/// that published them. A scan that reads only half of the namespaces the machine
/// writes cannot answer "is this path some other landing's work?".
///
/// `own_spec` / `own_maint` are excluded because a failed attempt's own stale head
/// is not OTHER work — treating it as foreign would refuse this run's own paths.
///
/// **Tri-state by contract (#3241/G-523):** an unreadable listing is an `Err`
/// that NAMES the failed step, and **a listing with ZERO heads is an `Err` too**
/// (G-524). The attribution guard is a DECIDING caller, so neither "could not list
/// the branches" nor "the listing came back empty" may resolve to "no other work
/// exists" — that is precisely the arm that silently permits the sweep. A
/// successfully-read listing that contains heads but none of ours is a genuine
/// MEASURED EMPTY, and it says so.
///
/// The population is PRINTED on every call: a zero-denominator scan is
/// indistinguishable from a scan that visited nothing unless it names what it read.
pub(crate) fn live_landing_branches(own_spec: Option<&str>, own_maint: Option<&str>) -> anyhow::Result<Vec<String>> {
    let raw = run_cmd("git", &["ls-remote", "--heads", "origin"]).map_err(|e| {
        anyhow::anyhow!(
            "cannot attribute the working-tree change set: `git ls-remote --heads origin` failed, so the live landing branches are UNKNOWN — an unreadable listing must never read as `no other work exists`: {}",
            e
        )
    })?;
    let mut heads_total: usize = 0;
    let mut out: Vec<String> = Vec::new();
    for line in raw.lines() {
        let Some((_, refname)) = line.split_once('\t') else { continue };
        let Some(name) = refname.trim().strip_prefix("refs/heads/") else { continue };
        heads_total += 1;
        if own_spec.map(|o| o == name).unwrap_or(false) || own_maint.map(|o| o == name).unwrap_or(false) {
            continue;
        }
        if !(name.starts_with("spec/") || name.starts_with("maint/")) {
            continue;
        }
        let rev = format!("origin/{}", name);
        if !out.iter().any(|s| *s == rev) {
            out.push(rev);
        }
    }
    if heads_total == 0 {
        anyhow::bail!(
            "cannot attribute the working-tree change set: `git ls-remote --heads origin` exited successfully but returned ZERO heads, so the landing population is UNKNOWN. An EMPTY population is not evidence that no other work exists (G-524), and a zero-denominator scan must fail closed rather than report a clean sweep"
        );
    }
    out.sort();
    println!(
        "ATTRIBUTION population: {} remote head(s) visited; {} other landing branch(es) considered [spec/* + maint/*]{}{}",
        heads_total,
        out.len(),
        if out.is_empty() { " — measured EMPTY, not unreadable" } else { ": " },
        if out.is_empty() { String::new() } else { out.join(", ") }
    );
    Ok(out)
}


/// The closing spec's own tip — `origin/spec/<N>` when it is published (the
/// authoritative copy), else the local `spec/<N>` ref, else `None`.
///
/// `None` is the ROUTINE post-audit state, not an error: the spec PR is
/// squash-merged at `testing → audit` and `delete_branch_on_merge` removes the
/// head, so this spec's tree is already on `main` and no branch carries it any
/// more. Callers must therefore not treat `None` as "the spec carries nothing"
/// silently — see `attribute_landing_paths`.
pub(crate) fn closing_spec_tip(own: &str) -> Option<String> {
    for rev in [format!("origin/{}", own), own.to_string()] {
        if run_cmd("git", &["rev-parse", "--verify", &rev]).is_ok() {
            return Some(rev);
        }
    }
    None
}


/// Where a landing event is recorded. A SPEC landing belongs to its issue; a MACHINE
/// landing belongs to no spec, so it must reach the machine ledger instead of borrowing
/// a per-issue log (issue `0` is a harness fixture id — G1/G-540).
#[derive(Clone, Copy)]
pub(crate) enum EventSink {
    Issue(u32),
    Machine,
}


/// One writer for a landing event, resolving the sink (see `append_machine_event`).
pub(crate) fn append_landing_event(
    sink: EventSink,
    event_name: &str,
    actor: &str,
    phase: &str,
    outcome: &str,
    message: &str,
    attrs: &[(&str, &str)],
) -> anyhow::Result<()> {
    match sink {
        EventSink::Issue(n) => append_event_attrs(n, event_name, actor, phase, outcome, message, attrs),
        EventSink::Machine => append_machine_event(event_name, actor, phase, outcome, message, attrs),
    }
}


/// **The ownership gate.** Refuses to stage a path that belongs to another live
/// landing branch, NAMING the path and the branch it belongs to.
///
/// `landing` is exactly the set the PR would commit — the `Real`-classified dirty
/// paths under `PATHS` (plus untracked ones), because the provably-lossless paths
/// are reconciled to the revision their content already equals and therefore
/// contribute no change. Called BEFORE any reconcile or switch writes anything.
pub(crate) fn attribute_landing_paths(
    sink: EventSink,
    subject: &str,
    actor: &str,
    phase: &str,
    root: &std::path::Path,
    landing: &[String],
    own_spec: Option<&str>,
    own_maint: Option<&str>,
    declared: &[String],
) -> anyhow::Result<()> {
    if landing.is_empty() {
        return Ok(());
    }
    let live = live_landing_branches(own_spec, own_maint)?;
    let own_tip = own_spec.and_then(closing_spec_tip);
    let own_label = own_spec
        .map(|s| s.to_string())
        .or_else(|| own_maint.map(|m| m.to_string()))
        .unwrap_or_else(|| "<none>".to_string());
    // (path, [owner branch]) per signal, kept apart so the refusal can say WHY each
    // path was attributed — "byte-identical" and "absent from our tip" are
    // different evidence and a reader needs to know which was used.
    let mut byte_owners: Vec<(String, Vec<String>)> = Vec::new();
    let mut tip_owners: Vec<(String, Vec<String>)> = Vec::new();
    let mut unattributed: Vec<String> = Vec::new();
    for p in landing {
        let ours = own_tip.as_deref().and_then(|r| rev_blob(root, r, p));
        let wt = worktree_blob(root, p);
        // (1) BYTES — the on-disk bytes are another live branch's committed blob
        // verbatim, and are neither trunk content nor our own tip's copy.
        let mut hits: Vec<String> = Vec::new();
        if let Some(ref w) = wt {
            for s in &live {
                let Some(foreign) = rev_blob(root, s, p) else { continue };
                if foreign != *w {
                    continue;
                }
                if ours.as_deref() == Some(foreign.as_str()) {
                    continue;
                }
                if rev_blob(root, "origin/main", p).as_deref() == Some(foreign.as_str()) {
                    continue;
                }
                hits.push(s.clone());
            }
        }
        if !hits.is_empty() {
            byte_owners.push((p.clone(), hits));
            continue;
        }
        // (2) PRESENCE — our tip does not carry the path, a live branch's does.
        let on_own = own_tip.as_deref().map(|r| rev_has_path(root, r, p)).unwrap_or(false);
        if on_own {
            continue;
        }
        // A path the TRUNK already carries is present on EVERY branch: a branch stores
        // the WHOLE TREE, not its delta, so `git cat-file -e <rev>:<path>` is true for
        // every tracked path on every branch. Presence therefore says NOTHING about
        // ownership for a modified EXISTING file, and treating it as a hit attributes
        // every ordinary post-audit edit (a doc, `state-machine.md`, a script) to the
        // first stale `spec/*`/`maint/*` head in the queue. Only a path ABSENT from the
        // trunk and present on a live branch is a positive foreign hit. The byte arm
        // above already ran, so a trunk path still gets a real ownership verdict when
        // its bytes ARE another branch's committed copy; otherwise it falls through to
        // the DECLARATION arm, which is the correct disposition for an edited file the
        // run named.
        if rev_has_path(root, "origin/main", p) {
            continue;
        }
        let hits: Vec<String> = live.iter().filter(|s| rev_has_path(root, s, p)).cloned().collect();
        if hits.is_empty() {
            // (3) THE RUN'S OWN RECORD — the third attribution arm, and the only one
            // that can speak for NEW content. `landing` is bounded to what this run
            // DECLARED (`assert_declared_landing`), so "a record of this run names it"
            // is the positive claim for a path no branch carries. A path attributable
            // to NOTHING and named by NO record is not "probably ours": it is
            // unattributed, and it is REFUSED. This is the arm that used to `println!`
            // a NOTE and return `Ok(())` — the exact line that let three foreign files
            // ride #3271 onto `main` while the record said nothing was wrong.
            if declared.iter().any(|d| d == p) {
                continue;
            }
            unattributed.push(p.clone());
            continue;
        }
        tip_owners.push((p.clone(), hits));
    }
    if !unattributed.is_empty() {
        append_landing_event(
            sink,
            "staging.refused",
            actor,
            phase,
            "blocked",
            &format!(
                "refused to land {} UNATTRIBUTED path(s) for {}",
                unattributed.len(),
                subject
            ),
            &[
                ("paths", &unattributed.join(", ")),
                ("reason", "unattributed"),
            ],
        )?;
        anyhow::bail!(
            "REFUSED: {} path(s) in this landing are attributable to NO branch and are named by NO record of this run: {}.\n\
             Positive attribution is REQUIRED to land. A path participates only when (a) this run's own tip carries it, (b) the trunk carries it, or (c) a RECORD OF THIS RUN names it — the declared landing set (`--path`, or `.opencode/tmp/<issue>/staging-claim.txt`). Attribution could not answer for these paths, so they are not assumed to be ours: work belonging to a hand that is not a live `spec/*` (the Toolsmith, the Machinist, the human) is invisible to tip/byte attribution BY CONSTRUCTION, and treating that residual as ours is precisely how a foreign uncommitted file reaches `main`.\n\
             Remedy: if these paths ARE this run's own post-audit deliverable, DECLARE them (add each to the staging claim) and re-run; if they are another hand's work, leave them out of this landing and land them from their own reviewed PR. Nothing was staged, committed or pushed. REPORT the second case to the human — the operator owns the un-committed work no pipeline role may move.",
            unattributed.len(),
            unattributed.join(", ")
        );
    }
    if byte_owners.is_empty() && tip_owners.is_empty() {
        return Ok(());
    }
    let mut detail = String::new();
    for (p, owners) in &byte_owners {
        detail.push_str(&format!(
            "\n  - `{}` — its bytes are IDENTICAL to `{}`'s committed copy (and to neither `origin/main` nor this branch's own tip)",
            p,
            owners.join("`, `")
        ));
    }
    for (p, owners) in &tip_owners {
        detail.push_str(&format!(
            "\n  - `{}` — absent from `{}`, present on `{}`",
            p,
            own_tip.as_deref().unwrap_or(&own_label),
            owners.join("`, `")
        ));
    }
    let total = byte_owners.len() + tip_owners.len();
    // Record the DEFERRAL as its own fact (#3243): the landing set is not empty and
    // it is not this round's. Without this the later reader sees only "no changes",
    // which is the same absence-with-two-meanings shape this round's dispatch fix
    // removes one layer up. Append-only, before the bail — a refusal is an outcome
    // and must leave evidence it happened.
    let owners_flat: Vec<String> = byte_owners.iter().chain(tip_owners.iter())
        .flat_map(|(_, o)| o.iter().cloned())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect();
    let landing_flat: Vec<String> = byte_owners.iter().chain(tip_owners.iter())
        .map(|(p, _)| p.clone())
        .collect();
    append_landing_event(
        sink,
        "staging.deferred",
        actor,
        phase,
        "blocked",
        &format!(
            "refused to land {} path(s) owned by {} into the SPEC MAINT PR for {}",
            landing_flat.len(),
            owners_flat.join(", "),
            subject
        ),
        &[
            ("paths", &landing_flat.join(", ")),
            ("owners", &owners_flat.join(", ")),
        ],
    )?;
    anyhow::bail!(
        "REFUSED: the landing for {} would carry {} path(s) belonging to ANOTHER live landing branch. Staging is BY PATH, not by branch authorship, so another hand's artefacts are indistinguishable from this round's post-audit edits until they are attributed:{}\n\
         Landing them would (a) publish that branch's UNREVIEWED deliverable on `main` before its own review, and (b) EMPTY that work's review obligation — its later merge becomes a no-op over a diff that no longer contains the change it is owed. Nothing was staged, committed or pushed.\n\
         Attribution is by TIP PRESENCE and BYTE IDENTITY over BOTH namespaces the machine creates (`spec/*` and `maint/*`), so its limits are real: presence is per-PATH (a path on our own tip is not attributed here whatever its bytes), and a stash / another worktree / an un-pushed branch carries no committed evidence at all. The DECLARED SET is the first boundary; this pass is the independent second opinion.\n\
         Remedy: nothing to move and nothing to force. The routine cause is the root leased to `{}` — wait for that round to end (its verdict posted, or its gate closed, which RELEASES the lease) and for the root to be back on its own branch, then re-run; or land these paths in their own round. REPORT this to the human.",
        subject,
        total,
        detail,
        tip_owners.iter().flat_map(|(_, o)| o.iter()).next().cloned()
            .or_else(|| byte_owners.iter().flat_map(|(_, o)| o.iter()).next().cloned())
            .unwrap_or_else(|| "another branch".to_string())
    );
}


// ── The DECLARED LANDING SET — the positive attribution arm ──────────────────
//
// Why a declaration and not a smarter predicate. `attribute_landing_paths` can read
// only what git committed: it can name an owner for bytes another branch carries, and
// it can name an owner for a path another branch's tip carries. Work belonging to a
// hand that is NOT a live `spec/*` — the Toolsmith, the Machinist, the human, an
// operator's uncommitted edit — has NO committed evidence anywhere, so it is
// invisible to both signals BY CONSTRUCTION and lands in the residual. The shipped
// code did the one thing the residual must never get: it printed a NOTE and returned
// `Ok(())`, and #3271 carried three foreign files that way.
//
// The repair is CLOSED-WORLD, not a wider search: the run STATES the path set it will
// land, and the gate proves set equality — nothing extra (no undeclared dirty path
// rides along) and nothing missing (no declared path silently fails to land). That
// makes "this run's own work" a positive claim the run must make, rather than an
// inference the machine must guess, and it turns a repository-wide attribution
// problem into a local set comparison.
//
// STATED LIMITS — do not overclaim:
//   - The declaration is a DECLARATION. It records what the run asserts it authored;
//     it is not proof of authorship. What it buys is that the assertion is explicit,
//     enumerable, and refusable — a run cannot sweep a path it never named.
//   - A run that declares a path it did not author is indistinguishable from one that
//     did, EXCEPT by the byte/tip arms above, which still refuse a path another live
//     branch owns. The two boundaries are independent on purpose.
//   - The set is compared against the working tree's dirt, so content already
//     committed to the branch does not appear. A re-run after the commit is a NO-OP
//     or a reconciliation, never a second landing.

/// The conventional per-issue claim, one repo-relative path per line. `#` starts a
/// comment; blank lines are ignored. Lives beside the round's other drafts so the
/// doc-sync step that authors the paths can also record them in one pass.
pub(crate) fn staging_claim_path(issue: u32) -> anyhow::Result<PathBuf> {
    Ok(project_root()?.join(".opencode").join("tmp").join(issue.to_string()).join("staging-claim.txt"))
}


/// One declared path, normalised for comparison: separators unified, `./` dropped,
/// surrounding whitespace trimmed. `None` for an empty entry. Absolute paths and any
/// entry containing a `..` segment are REJECTED (not silently rewritten) — a declared
/// path that can escape the repository is not a declared path.
pub(crate) fn normalize_declared_path(raw: &str) -> anyhow::Result<Option<String>> {
    let s = raw.trim();
    if s.is_empty() || s.starts_with('#') {
        return Ok(None);
    }
    let s = s.replace('\\', "/");
    let s = s.strip_prefix("./").unwrap_or(&s).trim_end_matches('/').to_string();
    if s.is_empty() {
        return Ok(None);
    }
    if s.starts_with('/') || (s.len() > 1 && s.as_bytes()[1] == b':') {
        anyhow::bail!("a declared path must be repo-relative, not absolute: `{}`", raw.trim());
    }
    if s.split('/').any(|seg| seg == "..") {
        anyhow::bail!("a declared path may not contain `..`: `{}`", raw.trim());
    }
    Ok(Some(s))
}


/// The declared landing set = the explicit `--path` arguments ∪ the claim file's
/// entries. Union (not intersection) so a caller may add paths for one invocation
/// without rewriting the round's manifest; both are normalised and deduped.
pub(crate) fn declared_staging_set(issue: u32, explicit: &[String]) -> anyhow::Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    if let Ok(path) = staging_claim_path(issue) {
        if let Ok(raw) = std::fs::read_to_string(&path) {
            for line in raw.lines() {
                if let Some(p) = normalize_declared_path(line)? {
                    out.push(p);
                }
            }
        }
    }
    for raw in explicit {
        if let Some(p) = normalize_declared_path(raw)? {
            out.push(p);
        }
    }
    out.sort();
    out.dedup();
    Ok(out)
}


/// A declaration may only name paths inside the landing surface. Without this a caller
/// could declare `apps/ui/src/App.tsx` and sweep PRODUCT code into a pipeline landing —
/// the declared set would be doing the widening the allowlist exists to prevent.
///
/// The refusal is recorded through the CALLER'S sink (`EventSink`), because the two gates
/// record evidence in different stores: the SPEC gate's refusal belongs to its issue log,
/// while the MACHINE gate's belongs in the machine ledger. Passing an issue number made the
/// machine verb's refusal land in `issues/0.jsonl` — a declared harness FIXTURE id whose log
/// the validation run writes and sweeps (G-540 / G1) — so a real refusal could be erased by
/// the next harness run while the gate that refused left no durable trace (#3237).
pub(crate) fn assert_declared_in_domain(sink: EventSink, actor: &str, phase: &str, declared: &[String], pathspec: &[&str]) -> anyhow::Result<()> {
    let outside: Vec<String> = declared
        .iter()
        .filter(|p| !path_in_set(p, pathspec))
        .cloned()
        .collect();
    if outside.is_empty() {
        return Ok(());
    }
    append_landing_event(
        sink,
        "staging.refused",
        actor,
        phase,
        "blocked",
        &format!("refused a declared staging set with {} out-of-domain path(s)", outside.len()),
        &[("paths", &outside.join(", ")), ("reason", "out-of-domain")],
    )?;
    // A path that IS on the OTHER surface is the instructive case, and saying which one
    // turns a bare refusal into a route: `research/spikes/**` is a SPEC record (corrected
    // through `maint-pr`), while `.opencode/tests/**` belongs to the machine surface and
    // the sole test author. Naming the surface is what stops the reader from concluding
    // the path has no landing path at all (#3237's "no landing surface" finding).
    let spec_only: Vec<String> = outside
        .iter()
        .filter(|p| path_in_set(p, MAINT_LANDING_PATHS) && !path_in_set(p, pathspec))
        .cloned()
        .collect();
    let route = if spec_only.is_empty() {
        String::new()
    } else {
        format!(
            "\n{} of them sit on the SPEC post-audit surface but NOT on this gate's: {}. That family is landed by the SPEC gate (`maint-pr`) for the spec that owns the record — this gate deliberately cannot carry it, because its review contract covers only the paths its required CI legs measure.",
            spec_only.len(),
            spec_only.join(", ")
        )
    };
    anyhow::bail!(
        "REFUSED: {} declared path(s) sit OUTSIDE the landing surface ({}): {}.\n\
         A landing may only carry the pipeline's own edits and the product docs. Declaring a product path would make the DECLARATION the widening — the allowlist exists so no landing can reach product code, and it is not negotiable by naming the path.{}",
        outside.len(),
        pathspec.join(", "),
        outside.join(", "),
        route
    );
}


/// **The closed-world landing gate.** `declared` must equal the set of dirty in-domain
/// paths, exactly:
///   - EXTRA (dirty, not declared) — an undeclared change would ride along inside a
///     commit whose message describes this run's work. Refused BY NAME.
///   - MISSING (declared, not dirty) — the run claims to land something the tree does
///     not carry. Refused too, because a one-way "subset" check makes the declaration
///     a rubber stamp: it would admit a manifest written from memory rather than from
///     the diff, and the next reader could not tell a complete claim from a guess.
pub(crate) fn assert_declared_landing(
    issue: u32,
    actor: &str,
    phase: &str,
    declared: &[String],
    dirty_in_domain: &[String],
    pathspec: &[&str],
) -> anyhow::Result<()> {
    if dirty_in_domain.is_empty() && declared.is_empty() {
        return Ok(());
    }
    if declared.is_empty() {
        append_event_attrs(
            issue,
            "staging.refused",
            actor,
            phase,
            "blocked",
            &format!("refused a landing of {} path(s) with NO declared staging set", dirty_in_domain.len()),
            &[("paths", &dirty_in_domain.join(", ")), ("reason", "no-declaration")],
        )?;
        anyhow::bail!(
            "REFUSED: there is NO declared staging set for #{} and {} dirty in-domain path(s) would land: {}.\n\
             A landing carries only paths this run DECLARES — positive attribution is required, and an undeclared new artefact is unattributed. State the set and re-run: `--path <repo-relative>` (repeatable) or write `.opencode/tmp/{}/staging-claim.txt`, one path per line. A verb that stages 'every dirty in-domain path' is what swept three foreign files onto `main` in #3271.",
            issue,
            dirty_in_domain.len(),
            dirty_in_domain.join(", "),
            issue
        );
    }
    let extra: Vec<String> = dirty_in_domain.iter().filter(|p| !declared.iter().any(|d| d == *p)).cloned().collect();
    let missing: Vec<String> = declared.iter().filter(|d| !dirty_in_domain.iter().any(|p| p == *d)).cloned().collect();
    if extra.is_empty() && missing.is_empty() {
        println!(
            "STAGING SET DECLARED: {} path(s), set-equal to the dirty in-domain paths (nothing extra, nothing missing): {}",
            declared.len(),
            declared.join(", ")
        );
        // ST-4 (#3613): a set-equal declaration gate pass is a landing run that
        // PASSED — record it, so an earlier `staging.refused` for the same issue is
        // superseded in the Orchestrator's context snapshot (`last_staging_refusal`).
        let count_s = declared.len().to_string();
        append_event_attrs(
            issue,
            "staging.accepted",
            actor,
            phase,
            "success",
            &format!("declared staging set accepted ({} path(s), set-equal to the dirty in-domain paths)", declared.len()),
            &[("paths", &declared.join(", ")), ("count", count_s.as_str())],
        )?;
        return Ok(());
    }
    let mut reasons: Vec<&str> = Vec::new();
    if !extra.is_empty() { reasons.push("undeclared"); }
    if !missing.is_empty() { reasons.push("declared-but-not-dirty"); }
    append_event_attrs(
        issue,
        "staging.refused",
        actor,
        phase,
        "blocked",
        &format!("refused a landing whose declared set is not set-equal to the dirty in-domain paths ({} extra, {} missing)", extra.len(), missing.len()),
        &[
            ("paths", &extra.iter().chain(missing.iter()).cloned().collect::<Vec<_>>().join(", ")),
            ("reason", &reasons.join("+")),
        ],
    )?;
    anyhow::bail!(
        "REFUSED: the declared staging set for #{} is not SET-EQUAL to the dirty in-domain paths ({}).\n\
         - undeclared (dirty, would ride along inside this landing): {}\n\
         - declared but NOT dirty (the declaration does not describe this tree): {}\n\
         A landing is closed-world: the run states the paths it will land and the gate proves nothing extra and nothing missing. Undeclared work belongs to another hand or to another landing; a stale declaration is a manifest written from memory rather than from the diff. Allowed surface: {}. Nothing was staged, committed or pushed.",
        issue,
        pathspec.join(", "),
        if extra.is_empty() { "(none)".to_string() } else { extra.join(", ") },
        if missing.is_empty() { "(none)".to_string() } else { missing.join(", ") },
        pathspec.join(", ")
    );
}


/// The context block's rendering of a REFUSED staging set (the sibling of
/// `last_staging_deferral`). A refusal is an outcome and must be readable after the
/// fact without re-deriving it from a truncated shell buffer.
///
/// ST-4 (#3613): SUPERSEDED by a later resolving event. The last `staging.refused`
/// renders ONLY while no later event resolved it — a later `staging.accepted`
/// (a set-equal declaration-gate pass) or a later `maint-pr` with `merged=true`
/// (the landing actually merged). An unresolved refusal renders exactly as before.
pub(crate) fn last_staging_refusal(issue: u32) -> Option<String> {
    let events = read_issue_events(issue);
    let refused_idx = events.iter().rposition(|e| e.event_name == "staging.refused")?;
    let resolved_idx = events.iter().rposition(|e| {
        e.event_name == "staging.accepted"
            || (e.event_name == "maint-pr" && e.attributes.get("merged").map(|v| v == "true").unwrap_or(false))
    });
    if let Some(r) = resolved_idx {
        if r > refused_idx {
            return None;
        }
    }
    let e = &events[refused_idx];
    let count = e.attributes.get("paths").map(|p| p.split(',').filter(|s| !s.trim().is_empty()).count()).unwrap_or(0);
    let reason = e.attributes.get("reason").cloned().unwrap_or_else(|| "refused".to_string());
    Some(format!(
        "{} path(s) REFUSED ({}) — the landing set did not pass the ownership boundary. Re-run with a declared set that is set-equal to the dirty in-domain paths",
        count, reason
    ))
}


// ── The machine's landing surfaces ───────────────────────────────────────────
//
// TWO surfaces, COMPOSED rather than duplicated so they cannot drift:
//
//   * `MAINT_LANDING_PATHS` — the SPEC post-audit gate's surface (`maint-pr`): the
//     pipeline's own edits, `.opencode/scripts`/`.opencode/skills`/the pipeline
//     config, the five product docs, and the merged SPEC RECORD (`research/spikes`).
//   * the MACHINE landing surface (`machine_landing_paths()`, used by
//     `land-machine-pr`) = the SAME set plus the durable test suites
//     (`.opencode/tests`).
//
// WHY THE WIDENING IS MACHINE-ONLY. A suite row can assert a machine-owned guard
// (e.g. the seam guard's control count), so a machine landing must be able to carry
// that row — otherwise the next tester reads a false red against a correct guard. But
// suite persistence belongs to the sole test author and `tests-commit`, NOT to a
// spec's post-audit sweep: adding `.opencode/tests` to `MAINT_LANDING_PATHS` would
// widen the very gate the closed-world declaration exists to bound. The extra entry
// therefore lives in `machine_landing_paths()` and nowhere else, and `maint-pr`
// refuses a declared `.opencode/tests/**` path as out-of-domain.
//
// WHY `research/spikes` GOES THE OTHER WAY — SPEC SURFACE ONLY (#3237, audit F-1/R-1).
// `research/spikes/<N>-*.md` is the DELIVERABLE of a spike spec: it ships on the spec
// branch, merges at `testing → audit`, and then lives on `main` as a merged record. When
// the audit finds a wrong figure in it, NOTHING could land the correction: `MAINT_LANDING_PATHS`
// did not name `research/`, and `machine_landing_paths()` = that set + `.opencode/tests`,
// so BOTH gates refused by name and the erratum sat uncommittable. The correction a merged
// spec record needs is its OWN spec gate's business — so the family is added HERE, to the
// spec surface, and deliberately NOT to the machine surface.
//
// The machine surface is the WRONG gate for it, and now for a stated POLICY reason
// rather than a mechanical impossibility. (Until #3392 this note argued the landing was
// UNLANDABLE there: `land-machine-pr` required `docs-validate` unconditionally, and the
// `docs` path filter triggers on `docs/**`, `.opencode/tests/**`, the guard scripts and
// `pipeline-state.rs` — NOT on `research/**` — so a research-only machine landing reached
// the keep with `docs-validate: SKIPPED` and was refused as not-reviewable-green. That
// refusal named a leg nothing claimed; #3392 fixed the class, and the gate now requires
// exactly the legs the DECLARED set covers. So a research-only landing there would now
// merge on the `validate` rollup ALONE, disclosed as `rollup_only: true`.) The exclusion
// stays because a merged SPEC RECORD is the SPEC's deliverable: its correction belongs on
// the gate that reviewed it, which requires the legs its own declared paths' filters cover
// and merges reviewed without `--admin`.
//
// The widening stays BOUNDED: `maint-pr` still lands only a DECLARED set that must be
// SET-EQUAL to the dirty in-domain paths, and every path must still attribute to this run
// or to the trunk. Naming the family the spec actually produces — never `research/` as a
// class — is exactly the "enumerate the justified members" rule (G-522).

/// The in-domain allowlist for the SPEC post-audit gate (`maint-pr`), and the base set
/// of the machine landing surface. Directory entries are prefix matches
/// (`path_in_set`), file entries are exact.
pub(crate) const MAINT_LANDING_PATHS: &[&str] = &[
    "docs/agentic-pipeline",
    ".opencode/skills",
    ".opencode/scripts",
    ".opencode/pipeline.json",
    "opencode.json",
    "docs/ARCHITECTURE.md",
    "docs/CLI_GUIDE.md",
    "docs/SETUP.md",
    "docs/SECURITY.md",
    "docs/FAQ.md",
    // #3237: a merged SPEC RECORD — the spike document a spike spec produces — must be
    // correctable after the merge. Directory-prefix entry, so `research/spikes/<file>`
    // matches and a sibling research note does not. See the module note above for why
    // this rides the SPEC surface rather than the machine one.
    "research/spikes",
];


/// Spec-surface families the MACHINE gate must NOT inherit. A named SUBTRACTION, not a
/// second literal list, so the composition stays one-directional and an entry added to
/// `MAINT_LANDING_PATHS` cannot silently become a machine path as well.
///
/// `research/spikes` (#3237): the machine surface's review contract is that every path it
/// accepts is covered by the `docs` CI path filter, because its ONLY substantive required
/// leg is `docs-validate` and that leg is triggered by `docs/**`, `.opencode/tests/**`, the
/// guard scripts and `pipeline-state.rs` — **not** by `research/**`. Accepting a
/// research-only landing here would build a PR that reaches the keep with
/// `docs-validate: SKIPPED` and is then refused as not-reviewable-green, after minutes of
/// waiting and with a stray `maint/*` PR left open. The domain boundary is where that
/// refusal belongs: immediate, before any write, and naming the surface that DOES carry it.
pub(crate) const MACHINE_SURFACE_EXCLUSIONS: &[&str] = &["research/spikes"];


/// The MACHINE landing surface (`land-machine-pr`): `MAINT_LANDING_PATHS` minus
/// `MACHINE_SURFACE_EXCLUSIONS`, plus the durable test suites. Composed at run time from
/// the ONE spec list, never written as a second literal list, so an entry added there is
/// on the machine surface too (unless it is a named exclusion) and the two cannot drift.
pub(crate) fn machine_landing_paths() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = MAINT_LANDING_PATHS
        .iter()
        .copied()
        .filter(|p| !MACHINE_SURFACE_EXCLUSIONS.contains(p))
        .collect();
    v.push(".opencode/tests");
    v
}


/// The dirty/landing/exemption census one landing action needs, computed BEFORE any
/// write so a refusal leaves the tree exactly as it found it.
pub(crate) struct MaintScan {
    /// Paths that WOULD be published: dirty under `pathspec`, not provably lossless.
    pub(crate) landing: Vec<String>,
    /// Dirty ∩ changed-by-the-base paths whose content differs from BOTH revisions —
    /// real in-flight work that a switch would overwrite.
    pub(crate) real_dirty: Vec<String>,
    /// Dirty paths whose content provably equals a revision the switch may write.
    pub(crate) exempt: Vec<(String, MaintDirty)>,
    /// Every dirty path under `pathspec` (porcelain, tracked or untracked). The strict
    /// reading of "dirty in-domain": the set a declaration must be equal to.
    pub(crate) dirty_scoped: Vec<String>,
    /// The UNTRACKED (`??`) subset of `dirty_scoped` — the ONLY population the
    /// foreign-suite carve-out may consult (a tracked modification is never exempt).
    pub(crate) untracked_scoped: Vec<String>,
}


/// True iff `path` is the ONE exempt member of the machine landing surface: an
/// **UNTRACKED** path under `.opencode/tests` that `untracked_scoped` names. A foreign
/// spec's durable suite is not this landing's to carry and must not BLOCK it (#3305) —
/// but the exemption is ONE enumerated member, never a class (G-522): the `??` code
/// marks a path git does not track at all, so a TRACKED dirty `.opencode/tests/**` path
/// is still refused, and nothing outside `.opencode/tests/` is ever exempt.
pub(crate) fn is_foreign_untracked_suite(path: &str, untracked_scoped: &[String]) -> bool {
    path.starts_with(".opencode/tests/") && untracked_scoped.iter().any(|p| p == path)
}


pub(crate) fn maint_scan(root: &std::path::Path, pathspec: &[&str]) -> anyhow::Result<MaintScan> {
    // Base the branch on the CURRENT `origin/main`, NOT `HEAD` (G-406 / #3075).
    //
    // The gate runs with the repo root on the spec branch (`doc-sync` Step 1), and
    // the spec PR is SQUASH-merged into main at `testing → audit`. A squash merge
    // creates a NEW commit whose tree equals the spec tip but which is NOT a
    // descendant of it. Building the branch at HEAD therefore replays the WHOLE spec
    // diff on the PR (PR #3095: +1639/−361 instead of the ~6 gate-edited docs) and
    // conflicts whenever both sides changed a file differently. Base on `origin/main`
    // so the PR carries ONLY the posted-audit paths.
    run_cmd("git", &["fetch", "origin", "main"])?;
    let changed_all_raw = run_cmd("git", &["diff", "--name-only", "HEAD", "origin/main"])?;
    let changed_all: Vec<String> = changed_all_raw
        .lines()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();
    // `git status --porcelain` lines are `XY <path>`; `porcelain_path` parses the
    // path robustly (a fixed column offset mis-read the FIRST line — #3145).
    let mut st: Vec<&str> = vec!["status", "--porcelain", "--"];
    st.extend(pathspec.iter().copied());
    let porcelain_scoped = run_cmd("git", &st)?;
    let dirty_scoped: Vec<String> = porcelain_scoped
        .lines()
        .filter_map(porcelain_path)
        .collect();
    // The UNTRACKED subset — the ONE population the `.opencode/tests` carve-out may
    // consult. A `??` code (or the whitespace-trimmed `?`) marks a path git does not
    // track at all, so it has no committed copy at either rev; a tracked modification
    // is NEVER exempt. Mirrors how `dirty_all` classifies untracked below.
    let untracked_scoped: Vec<String> = porcelain_scoped
        .lines()
        .filter(|line| line.get(..2).unwrap_or("").trim().contains('?'))
        .filter_map(porcelain_path)
        .collect();
    let dirty_all_raw = run_cmd("git", &["status", "--porcelain"])?;
    let dirty_all: Vec<(String, String)> = dirty_all_raw
        .lines()
        .filter(|line| line.len() >= 4)
        .map(|line| (line.get(..2).unwrap_or("").trim().to_string(), porcelain_path(line).unwrap_or_default()))
        .filter(|(_, p)| !p.is_empty())
        .collect();
    let mut real_dirty: Vec<String> = Vec::new();
    // The OWNERSHIP set: the `Real` paths filtered to the PR's committed path set.
    // Distinct from `real_dirty` — that one is "blocks the switch" (the full dirty ×
    // changed intersection, any path), this one is "would be PUBLISHED" (a path under
    // the landing surface that staging could carry).
    let mut landing: Vec<String> = Vec::new();
    let mut exempt: Vec<(String, MaintDirty)> = Vec::new();
    for (code, path) in &dirty_all {
        // An untracked path has no committed copy at either rev, so a tree diff can
        // never prove it recoverable — and only a path the switch would rewrite can
        // block it, so gate on `changed_all`.
        if code.contains('?') {
            if changed_all.iter().any(|c| c == path) {
                real_dirty.push(path.clone());
            }
            // An untracked path under the pathspec is a NEW artefact this run would
            // publish. It is the canonical foreign shape — the harness's live case was
            // an untracked `verify-domain-boundary.ps1` from the other spec.
            if path_in_set(path, pathspec) {
                landing.push(path.clone());
            }
            continue;
        }
        match classify_maint_dirty(root, path) {
            MaintDirty::Real => {
                // Not every dirty path can block the switch — only one it would
                // rewrite. A Real path outside `changed_all` is neither refused nor
                // reconciled; it just rides along into the PR.
                if changed_all.iter().any(|c| c == path) {
                    real_dirty.push(path.clone());
                }
                if path_in_set(path, pathspec) {
                    landing.push(path.clone());
                }
            }
            cls => exempt.push((path.clone(), cls)),
        }
    }
    real_dirty.sort();
    real_dirty.dedup();
    landing.sort();
    landing.dedup();
    let mut dirty_scoped = dirty_scoped;
    dirty_scoped.sort();
    dirty_scoped.dedup();
    let mut untracked_scoped = untracked_scoped;
    untracked_scoped.sort();
    untracked_scoped.dedup();
    Ok(MaintScan { landing, real_dirty, exempt, dirty_scoped, untracked_scoped })
}


/// Refuse REAL content loss against the base. A path whose content differs from BOTH
/// `origin/main` and `HEAD` holds genuine in-flight work; the machine never forces a
/// checkout and never discards work, so it names the paths and reports to the human.
pub(crate) fn refuse_real_dirty(subject: &str, real_dirty: &[String]) -> anyhow::Result<()> {
    if real_dirty.is_empty() {
        return Ok(());
    }
    anyhow::bail!(
        "REFUSED: building the landing for {} on origin/main would overwrite uncommitted changes in {} path(s): {}. These carry REAL content changes — their content differs from BOTH the PR base (`origin/main`) and HEAD, so they hold genuine in-flight work. Do NOT expect to move them aside: no addressed role holds a grant to move a repo-root file (their file grants all target .opencode/**). REPORT this to the human (commit the work, or the human authorises a set-aside); the machine never forces a checkout and never discards work, so the gate stays blocked until it is reported. (A dirty path whose content equals the base `origin/main`, or equals HEAD EOL-insensitively, is exempt and never blocks.)",
        subject,
        real_dirty.len(),
        real_dirty.join(", ")
    );
}


/// RECONCILE every provably-lossless dirty path to the revision its content already
/// equals — ONE reconcile path, source parameterised by the verdict (#3145's second
/// half). `git checkout -B <branch> origin/main` refuses a ` M` path (index at HEAD,
/// worktree at the base) EVEN when its worktree content already equals the target, so
/// git's own precondition must be cleared for every such path — including ones OUTSIDE
/// the PR's committed set (e.g. `.gitattributes`).
pub(crate) fn reconcile_lossless_set(root: &std::path::Path, exempt: &[(String, MaintDirty)]) -> anyhow::Result<()> {
    if exempt.is_empty() {
        return Ok(());
    }
    let mut ordered = exempt.to_vec();
    ordered.sort();
    ordered.dedup();
    let exempt = ordered.as_slice();
    let base_equal: Vec<String> = exempt.iter().filter(|(_, c)| *c == MaintDirty::BaseEqual).map(|(p, _)| p.clone()).collect();
    let eol_only: Vec<String> = exempt.iter().filter(|(_, c)| *c == MaintDirty::HeadEqual).map(|(p, _)| p.clone()).collect();
    if !base_equal.is_empty() {
        println!(
            "NOTE: reconciling {} base-equal dirty path(s) to the PR base `origin/main` before the switch — uncommitted content already equals the base (EOL-insensitive), so the reconcile (index + worktree → the base) is content-neutral and loses nothing: {}.",
            base_equal.len(),
            base_equal.join(", ")
        );
    }
    if !eol_only.is_empty() {
        println!(
            "NOTE: reconciling {} EOL-only artefact path(s) to HEAD before the switch — uncommitted content equals HEAD (EOL-insensitive), so there is no content change to lose: {}.",
            eol_only.len(),
            eol_only.join(", ")
        );
    }
    for (p, cls) in exempt {
        reconcile_lossless_path(root, p, *cls)?;
    }
    Ok(())
}


/// The G-1976 guard: refuse when a pending edit under `pathspec` overlaps a path `main`
/// changed, unless the content is provably lossless. Uses the SAME content predicate as
/// the sweep (`classify_maint_dirty`), so a base-equal or HEAD-equal (EOL-only) path is
/// exempt and reconciled rather than refused.
pub(crate) fn pathspec_clobber_guard(root: &std::path::Path, pathspec: &[&str], dirty_scoped: &[String]) -> anyhow::Result<()> {
    let mut diff_args: Vec<&str> = vec!["diff", "--name-only", "HEAD", "origin/main", "--"];
    diff_args.extend(pathspec.iter().copied());
    let base_changed = run_cmd("git", &diff_args)?;
    let mut clobbered: Vec<String> = base_changed
        .lines()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty() && dirty_scoped.iter().any(|d| d == p))
        .collect();
    clobbered.sort();
    clobbered.dedup();
    let mut clobbered_real: Vec<String> = Vec::new();
    let mut clobbered_exempt: Vec<(String, MaintDirty)> = Vec::new();
    for p in clobbered {
        match classify_maint_dirty(root, &p) {
            MaintDirty::Real => clobbered_real.push(p),
            cls => clobbered_exempt.push((p, cls)),
        }
    }
    if !clobbered_exempt.is_empty() {
        println!(
            "NOTE: reconciling {} provably-lossless dirty path(s) on landing paths to the revision their content already equals (base `origin/main` or HEAD) — no work can be lost: {}",
            clobbered_exempt.len(),
            clobbered_exempt.iter().map(|(p, _)| p.as_str()).collect::<Vec<_>>().join(", ")
        );
        for (p, cls) in &clobbered_exempt {
            reconcile_lossless_path(root, p, *cls)?;
        }
    }
    if !clobbered_real.is_empty() {
        anyhow::bail!(
            "cannot base the landing on origin/main: pending edit(s) overlap path(s) changed on main: {}. These carry REAL content changes — their content differs from BOTH the base `origin/main` and HEAD. Preserve them and REPORT this to the human (commit the work, or the human authorises a set-aside) before re-running — refusing to discard them (G-1976); the landing failed. (Base-equal and EOL-only paths are exempt and never named here.)",
            clobbered_real.join(", ")
        );
    }
    Ok(())
}


/// Create/reset `branch` on the CURRENT `origin/main`, stage EXACTLY `add_paths` (the
/// DECLARED landing set — never the whole surface), and commit with `title` as the
/// message. The message goes via a FILE (G-268: an inline `-m` carrying a `#` reference
/// is sandbox-denied for agents; the file form is uniformly safe for the machine).
///
/// Scoping `git add` to the DECLARED set is the STRUCTURAL half of the closed-world
/// boundary (M2): even where a refusal layer is bypassed, nothing foreign can ride
/// along, because the staging names only the paths this run declared. `git checkout -B`
/// bases the branch on `origin/main` and needs no pathspec.
pub(crate) fn commit_paths_on_branch(branch: &str, add_paths: &[&str], title: &str) -> anyhow::Result<()> {
    run_cmd("git", &["checkout", "-B", branch, "origin/main"])?;
    let mut add: Vec<&str> = vec!["add", "--"];
    add.extend(add_paths.iter().copied());
    run_cmd("git", &add)?;
    let msg_file = project_root()?.join(".opencode").join("tmp").join(format!("maint-commit-{}.txt", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(msg_file.parent().unwrap())?;
    std::fs::write(&msg_file, title)?;
    run_cmd("git", &["commit", "-F", msg_file.to_str().unwrap()])?;
    let _ = std::fs::remove_file(&msg_file);
    Ok(())
}


/// Push `branch` and open a clean PR against `main`, replacing any stale OPEN PR for
/// the same head. Idempotency / failed-attempt recovery: a previous attempt can leave
/// an OPEN PR for the branch (e.g. its merge hit a conflict). Reusing it would replay
/// the stale commit and `gh pr create` would fail with "a pull request for branch …
/// already exists". Strategy: CLOSE the stale PR, delete the stale remote head, push
/// the freshly-based branch, open a clean PR. Closing before deleting keeps the PR from
/// dangling; because the old head is gone the new push is a plain create — no force-push
/// is needed. End state: the branch = origin/main + only this landing's paths.
pub(crate) fn open_or_replace_maint_pr(branch: &str, title: &str, body: &str) -> anyhow::Result<(String, String)> {
    let open = run_gh(&["pr", "list", "--head", branch, "--state", "open", "--json", "number"])?;
    let stale: Vec<String> = serde_json::from_str::<serde_json::Value>(&open)
        .ok()
        .and_then(|v| v.as_array().cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|p| p.get("number").and_then(|n| n.as_u64()).map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();
    if !stale.is_empty() {
        for n in &stale {
            run_gh(&["pr", "close", n])?;
        }
        println!("closed stale PR(s) {:?} for {}", stale, branch);
    }
    // Drop any stale remote head (an interrupted attempt can leave the branch pushed
    // without an open PR). Best-effort: an absent head is not an error.
    let _ = run_cmd("git", &["push", "origin", "--delete", branch]);
    run_cmd("git", &["push", "-u", "origin", branch])?;
    let url = run_gh(&["pr", "create", "--base", "main", "--head", branch, "--title", title, "--body", body])?;
    let url = url.trim().to_string();
    let pr_n = url.rsplit('/').next().unwrap_or("").to_string();
    Ok((pr_n, url))
}


/// The most recent `staging.deferred` note for `issue`, as a one-line rendering
/// (`<N> path(s) held by <owners> — re-run after the round ends`), or `None` when
/// this round has never deferred a landing set.
///
/// A DEFERRED landing set and an EMPTY one are different facts (#3243): when
/// `maint-pr` refuses because another live spec owns the dirty paths, this round has
/// nothing of its OWN to land — not "no post-audit changes". Read from the
/// append-only record so the rendering cannot drift from what actually happened.
pub(crate) fn last_staging_deferral(issue: u32) -> Option<String> {
    read_issue_events(issue)
        .into_iter()
        .rev()
        .find(|e| e.event_name == "staging.deferred")
        .map(|e| {
            let count = e.attributes.get("paths").map(|p| p.split(',').filter(|s| !s.trim().is_empty()).count()).unwrap_or(0);
            let owners = e.attributes.get("owners").cloned().unwrap_or_else(|| "another spec".to_string());
            format!(
                "{} path(s) held by {} — this round has NOTHING OF ITS OWN to land (the landing set is DEFERRED, not empty). Re-run `maint-pr` once that round ends and releases the root, or land them in their own spec",
                count, owners
            )
        })
}
