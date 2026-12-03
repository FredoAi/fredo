//! `upload-evidence` — moved VERBATIM out of the dispatcher (ST-5 / AC2). The command
//! module applies the actor gate; this is the flow body. Upload-ONLY: nothing is
//! written to the repo and no comment is posted per upload.

use crate::prelude::*;


pub(crate) fn upload_evidence_flow(a: &ActionArgs) -> anyhow::Result<()> {
    let issue = req_issue(a)?;
    let image = a.image.as_deref().ok_or_else(|| anyhow::anyhow!("upload-evidence requires --image <path>"))?;
    // `--body-file` is accepted for backward-compat (validated to exist) but
    // is no longer required and is never posted.
    if let Some(body_file) = a.body_file.as_deref() {
        let _ = std::fs::read_to_string(body_file)
            .map_err(|e| anyhow::anyhow!("cannot read body {}: {}", body_file, e))?;
    }
    if !std::path::Path::new(image).exists() {
        anyhow::bail!("upload-evidence: screenshot not found: {}", image);
    }
    let repo = gh_repo()?;
    // ── Evidence upload: FIX THE PRECEDENCE, NOT THE ERROR TEXT ────────────
    //
    // SIX consecutive live rounds across two specs (#3243 rounds 2–5, #3201
    // rounds 1–2) failed IDENTICALLY at step 0:
    //   `step 0 (get upload token): uploadToken not found on repo page`
    // — and the action then reported the extension as "required", which is
    // FALSE (it is installed) and misdirects the reader to SAML/write access.
    //
    // The mechanism, established by direct test on this host (#3145, then
    // #3144): `gh-image` resolves an upload credential by PRECEDENCE —
    // `--token`, then `GH_SESSION_TOKEN` in the environment, then the
    // browser's cookie store. A STALE ambient `GH_SESSION_TOKEN` therefore
    // SHADOWS a perfectly good signed-in Firefox session, and the extension
    // reports the shadowed failure as if the repo page carried no token.
    // Reproduced both ways in ONE shell: variable present → failure;
    // variable cleared → a live `user-attachments` URL.
    //
    // So the child is spawned with the ambient session credential REMOVED,
    // making the readable browser session authoritative. This is #3144's
    // surviving machine half: stop the stale copy taking PRECEDENCE — never
    // handle, store or print the credential itself.
    //
    // DIAGNOSTICS, not guesswork: a pre-flight asks the extension to validate
    // the credential it would actually use, so a refusal NAMES THE REAL CAUSE
    // (no readable browser session; Chrome/Edge cookies are app-bound-
    // encrypted by design) and never repeats the SAML hint. The blanket
    // "extension is required" text is gone — it was wrong every time.
    // Both calls go through the `gh` port, which owns the GH_SESSION_TOKEN
    // strip (#3144), so this arm holds no spawn of its own (SM-2).
    if !ports().gh.is_simulated() {
        if let Err(e) = ports().gh.raw_unshadowed(&["image", "check-token"]) {
            let why = e.to_string();
            let why = if why.trim().is_empty() { "(no output)".to_string() } else { why };
            anyhow::bail!(
                "upload-evidence: NO USABLE UPLOAD CREDENTIAL — the evidence channel is unavailable, so NO image URL can be produced.\n\
                 \x20 `gh image check-token` refused: {}\n\
                 \x20 Cause (measured, not inferred): `gh-image` uploads on a credential resolved by PRECEDENCE — \
                 `--token`, then `GH_SESSION_TOKEN`, then a browser session. Any ambient GH_SESSION_TOKEN is stripped \
                 for this call, so the remaining requirement is a GitHub web session the extension can READ BY ITSELF \
                 — on this host a signed-in github.com session in FIREFOX (its cookie store is plaintext). Chrome/Edge \
                 CANNOT supply one: their cookies are app-bound-encrypted BY DESIGN.\n\
                 \x20 This is NOT an extension-presence problem and NOT SAML SSO. Do not retry: a retry costs a round \
                 and cannot change the reading.\n\
                 \x20 PROCEED WITH DOM RECEIPTS. A live `tauri_webview_*` DOM/screenshot receipt, a store-query result, \
                 \x20 or a rendered-geometry measurement satisfies the live policy — the gate accepts them. Record the \
                 \x20 failure ONCE, name it as a blocker on the EVIDENCE CHANNEL, and never fabricate a URL.",
                why
            );
        }
    }
    // `gh image` (drogers0/gh-image) prints `![name](https://github.com/user-attachments/...)`.
    // Routed through the `gh` port: the credential strip (#3144's surviving half)
    // is the ADAPTER's, so this phase decision cannot reach a raw spawn (SM-2).
    let out = ports().gh.raw_unshadowed(&["image", image, "--repo", &repo]).map_err(|e| anyhow::anyhow!(
        "gh image failed ({}). See the credential note: the upload route needs a GitHub web session \
         `gh-image` can read by itself (a signed-in github.com session in FIREFOX); Chrome/Edge cookie \
         stores are app-bound-encrypted by design and cannot supply one. This is NOT an extension-presence \
         or SAML-SSO problem. Carry the row on live DOM/store receipts and name this ONCE as a blocker on \
         the evidence channel — do not retry per round.",
        e
    ))?;
    let url = out
        .split("](").nth(1)
        .and_then(|s| s.split(')').next())
        .filter(|u| u.starts_with("https://"))
        .map(|u| u.to_string())
        .or_else(|| out.split_whitespace().find(|t| t.starts_with("https://")).map(|t| t.to_string()))
        .ok_or_else(|| anyhow::anyhow!("gh image produced no upload URL (output: {})", out))?;
    // Upload-ONLY: the user-attachment URL is printed for the tester to embed
    // in the SINGLE `## Tests Runs` comment (one consolidated verdict comment
    // per round — never a per-screenshot comment).
    println!("EVIDENCE UPLOADED: #{} -> {} ({})", issue, url, image);
    append_event(issue, "upload-evidence", &a.actor, "testing", "success", &format!("uploaded evidence {} for {}", image, issue))?;
    Ok(())
}
