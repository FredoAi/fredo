//! Static call-site invariants for the companion's DECIDED flash-attention mode
//! (Spec #3236 ST-2; the durable half of QA row F-218's named mutation).
//!
//! The shipped decision is `Auto` (`.opencode/tests/companion/flash-attention-decision.md`,
//! AC4 "do not ship", clause (ii)), which is also the pinned crate's default. That
//! makes "delete the explicit `.with_flash_attn_type(...)` call" VALUE-indistinguishable
//! from "set it": the constructed params read `Auto` either way, so a read-back
//! assertion cannot see the deletion. These pins close that gap at the SOURCE level —
//! the explicit request must exist in BOTH constructors, and the draft must consume
//! the target's decided symbol rather than a literal value.
//!
//! Static only: this target reads the shipped sources as TEXT (`include_str!`). It
//! starts no engine, imports no crate and measures nothing, so it is not evidence
//! about a live backend (the request is not a backend echo) and is never a
//! substitute for the measured AC4/AC5 legs.

/// Every target (verifier) context is built here (Spec #3236 ST-1).
const TARGET_SOURCE: &str = include_str!("../src/applications/llm_server/engine/thread.rs");

/// The MTP drafter context is built here (Spec #3236 ST-2) and shares the target's
/// decided symbol.
const DRAFT_SOURCE: &str = include_str!("../src/applications/llm_server/engine/mtp.rs");

/// The target context requests the decided mode in its SHIPPED form: the builder
/// call takes `COMPANION_FLASH_ATTENTION` itself, never a copied literal.
///
/// This is the source-level control that survives the `Auto` decision: deleting
/// `.with_flash_attn_type(COMPANION_FLASH_ATTENTION)` from `context_params`
/// leaves the params carrying the crate default, which equals the decided value,
/// so only this scan can see the deletion (Spec #3236 ST-2).
#[test]
fn the_target_context_requests_the_decided_flash_attention() {
    assert!(
        TARGET_SOURCE.contains(".with_flash_attn_type(COMPANION_FLASH_ATTENTION)"),
        "engine/thread.rs must request the decided mode explicitly: \
         `src/applications/llm_server/engine/thread.rs` is missing the builder call \
         `.with_flash_attn_type(COMPANION_FLASH_ATTENTION)`. With the shipped `Auto` \
         equal to the crate default, deleting it is otherwise unobservable \
         (Spec #3236 ST-2)."
    );
}

/// The draft (MTP) context requests the decided mode through the SAME symbol the
/// target uses — the drafter's and verifier's attention graphs cannot diverge
/// (NFR-4).
///
/// Two predicates, so neither half can substitute for the other: the builder call
/// must EXIST (a deletion reddens), and it must name `COMPANION_FLASH_ATTENTION`
/// (a copied literal reddens even though the call survived).
#[test]
fn the_draft_context_requests_the_decided_flash_attention() {
    assert!(
        DRAFT_SOURCE.contains(".with_flash_attn_type("),
        "engine/mtp.rs must request the decided mode explicitly: \
         `src/applications/llm_server/engine/mtp.rs` is missing its \
         `.with_flash_attn_type(` builder call, so the draft would silently keep \
         the crate default instead of the target's decided mode (Spec #3236 ST-2)."
    );
    assert!(
        DRAFT_SOURCE.contains("COMPANION_FLASH_ATTENTION"),
        "engine/mtp.rs must consume the target's decided symbol \
         `COMPANION_FLASH_ATTENTION` — never a literal flash-attention value, \
         which would move independently of the decision (Spec #3236 ST-2)."
    );
}
