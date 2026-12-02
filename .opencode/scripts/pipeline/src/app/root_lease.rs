//! The M1 root lease — the ONE repo-root checkout, explicitly leased.

use crate::prelude::*;


// ── Root lease (M1) — the sequential handoff of THE repo root ────────────────
//
// The repo root is ONE resource: `align-root` puts it on `spec/<N>` so the
// `implementation → testing` serving-currency guard (G-052) passes. Nothing
// recorded that a SECOND spec must not move it, so an overlap coexisted only
// because the second spec *chose* not to touch the root — an unenforced
// invariant. The lease makes it enforced: ONE persisted record names the spec
// that holds the checkout, a second holder is REFUSED (never last-writer-wins),
// and the refusal NAMES the holder.
//
// Acquire/release is EXPLICIT, never implied by branch state:
//   - ACQUIRED by `align-root` — the action that takes the root; the holder is
//     the acquiring issue (a re-align by the holder is idempotent).
//   - RELEASED at the point the round ends: a verdict posted (any transition
//     leaving `testing`), or a gate closed (`maint-pr` merged / `close-issue`).
// A lease whose holder has left `implementation`/`testing` (its round ended, or
// the spec closed) is EXPIRED and reclaimable, so a stale lease can never
// deadlock the next spec.
//
// The record lives in the machine's own state dir — `.opencode/state/root-lease.json`
// (gitignored; a NEW mutable machine record beside `env-leases/`, NOT the
// append-only event log under `.opencode/state/issues/`). Offline it lives in the
// mock store so the harness stays deterministic.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct RootLease {
    pub(crate) holder: u32,
    #[serde(rename = "acquiredAt", default)]
    pub(crate) acquired_at: String,
    #[serde(default)]
    pub(crate) phase: String,
}


pub(crate) const ROOT_LEASE_REL: &str = ".opencode/state/root-lease.json";


/// Absolute path of the root-lease record (mock store offline, real state dir live).
///
/// The mock-vs-real choice is the `Workspace` adapter's, not a branch here: the
/// live adapter joins the repo-relative path onto the root, the offline adapter
/// joins the file name onto the store.
pub(crate) fn root_lease_path() -> anyhow::Result<PathBuf> {
    ports().ws.state_path(ROOT_LEASE_REL)
}


/// Human-facing (repo-relative) label of the root-lease record.
pub(crate) fn root_lease_display() -> &'static str {
    ROOT_LEASE_REL
}


/// Read the root lease (`None` when absent or unparseable — a forged/corrupt
/// record is never trusted; the next acquire simply re-writes it).
pub(crate) fn read_root_lease() -> Option<RootLease> {
    let raw = std::fs::read_to_string(root_lease_path().ok()?).ok()?;
    serde_json::from_str::<RootLease>(&raw).ok()
}


/// Persist the root lease under `issue` (the acquirer). Overwrites any lease — the
/// caller has already refused a LIVE foreign holder, so any lease reaching here is
/// absent or expired/held-by-us.
pub(crate) fn write_root_lease(issue: u32, phase: &str) -> anyhow::Result<()> {
    let lease = RootLease {
        holder: issue,
        acquired_at: ports().clock.now_rfc3339(),
        phase: phase.to_string(),
    };
    let path = root_lease_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&path, serde_json::to_string_pretty(&lease)?)?;
    Ok(())
}


/// Release the lease — but ONLY when it is held by `issue` (a spec never releases
/// another spec's lease). Returns true when a lease was actually removed.
pub(crate) fn release_root_lease(issue: u32) -> bool {
    if let Some(l) = read_root_lease() {
        if l.holder == issue {
            if let Ok(p) = root_lease_path() {
                let _ = std::fs::remove_file(p);
            }
            return true;
        }
    }
    false
}


/// True when the lease is still held by a spec that may legitimately hold the
/// root: the lease is ACQUIRED in `implementation`/`testing` and RELEASED when the
/// round ends, so only a holder still in one of those phases is live. A holder in
/// any other phase — the round ended, or the spec reached `done`/`canceled` — has
/// an EXPIRED lease the next spec may reclaim. An unresolvable holder resolves to
/// `backlog` (a missing issue), i.e. not live: a lease can never deadlock the next
/// spec on a vanished holder.
pub(crate) fn root_lease_is_live(lease: &RootLease) -> bool {
    matches!(current_phase(lease.holder), Ok(Phase::Implementation) | Ok(Phase::Testing))
}
