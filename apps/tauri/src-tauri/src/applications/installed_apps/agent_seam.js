/*!
 * Spec #3345 ST-4 — the installed-document AGENT-SNAPSHOT reporter seam.
 *
 * Host-authored, embedded with `include_str!` and shipped INTO an installed-app
 * document AS PART OF the eval statement the host `eval`s
 * (`beacon.rs::report_agent_statement`) — the exact same carrier as
 * `outline_projector.js`. It defines exactly ONE global,
 * `window.__FREDO_REPORT_AGENT__`, which the host invokes as
 * `__FREDO_REPORT_AGENT__(nonce, maxNodes)`; it
 * projects the LIVE DOM into an `AppSnapshot`-shaped payload
 * (`{ appId, components: [{ref, component, label, value, actions}] }`) and
 * delivers it to the host's OWN `fredoapp` scheme handler as a same-origin
 * sub-resource load on `/__fredo/beacon?nonce=…&d=…`. The child policy already
 * permits that load (`img-src 'self'`), so there is NO CSP change and NO new
 * command and NO new capability.
 *
 * # One algorithm, not a second projection
 *
 * It REUSES the shared projector `window.__FREDO_SIMPLIFY_DOM__` (shipped inside
 * the SAME eval statement, from `outline_projector.js`): the SAME bounded,
 * named-node projection the outline path uses decides WHICH elements are
 * components, their kind (`role`) and their label (accessible name). This file
 * implements no name/role/skip rule of its own — a drift in the projector cannot
 * produce a divergent agent snapshot.
 *
 * # The committed AgentComponent mapping
 *
 *   ref       — the element's `data-testid` when it carries one (the app author's
 *               stable handle); otherwise a stable document-order path
 *               (`path:<tag>#<nth-of-that-tag>`) derived from the projection, so
 *               a document with no testids is still read. NO new `data-*` hook is
 *               required of any application.
 *   component — the projected role.
 *   label     — the projected accessible name.
 *   value     — `''` (the installed DOM read carries no value channel).
 *   actions   — `[]` (acting on an application is out of scope here; #3291).
 *
 * # Why a JS carrier exists at all (disclosed, not hidden)
 *
 * A separate `fredoapp`-origin document is a plain WebView2 document with no
 * bundler, so it cannot import Fredo's TypeScript seam. The host `eval`s this
 * host-authored reporter instead — the ONE child→host result channel that exists
 * for a `default-src 'none'` document with no `core:*` grant.
 *
 * No framework, no bundled Tauri API, no network fetch primitive and no XHR: the
 * only transports are the shared projector and the same-origin image load.
 * Best-effort by construction: a failure here is a missing snapshot the host
 * surfaces as a typed timeout, never a crash.
 */
(function () {
  "use strict";

  // The host-authored config block the served document carries (a JSON data
  // block, never an inline script — the child policy allows no inline script).
  // It is the ONE place this reporter reads the application id from: the host
  // already projects it there for the bootstrap, so the agent read needs no
  // extra eval argument and no separate host-authored key.
  var CONFIG_ELEMENT_ID = "__fredo-config";

  // The mount region the shared projector is pointed at (mirrors the outline
  // reporter in `bootstrap.js`, so both reads cover the same subtree).
  var HOOK_ROOT = "installed-app-root";

  // UTF-8-safe base64 (the same technique the outline reporter uses: encode to
  // bytes, then btoa over the latin1 binary string).
  function base64Utf8(value) {
    var bytes = new TextEncoder().encode(value);
    var binary = "";
    for (var index = 0; index < bytes.length; index += 1) {
      binary += String.fromCharCode(bytes[index]);
    }
    return btoa(binary);
  }

  // The application id, read from the host-authored config block. An absent or
  // unreadable block yields an empty id — the host then refuses the payload as
  // malformed rather than accepting a snapshot it cannot attribute.
  function currentAppId() {
    var node = document.getElementById(CONFIG_ELEMENT_ID);
    if (!node || !node.textContent) return "";
    try {
      var parsed = JSON.parse(node.textContent);
      if (parsed && typeof parsed.appId === "string") return parsed.appId;
    } catch (error) {
      // A malformed config block is a host defect, not an application failure.
    }
    return "";
  }

  function reportRoot() {
    return document.querySelector('[data-testid="' + HOOK_ROOT + '"]') || document.body;
  }

  // The host `eval`s the nonce as JSON text INSIDE a single-quoted JS literal
  // (the theme-push shape: data at a string position, never source), so the
  // argument arrives as JSON and must be decoded here — exactly as the outline
  // reporter does. Without this decode the nonce would present its JSON quotes
  // and every beacon would be rejected `unknown-nonce`.
  function decodeNonce(nonce) {
    if (typeof nonce === "string") {
      try {
        nonce = JSON.parse(nonce);
      } catch (error) {
        return "";
      }
    }
    return typeof nonce === "string" ? nonce : "";
  }

  // One projected node -> one committed AgentComponent. `ordinalByTag` carries
  // the running per-tag count so the fallback ref is a stable document-order
  // path (the same tag at the same ordinal reads the same ref across reads of an
  // unchanged document).
  function toComponent(node, ordinalByTag) {
    var ref;
    if (typeof node.testid === "string" && node.testid !== "") {
      ref = node.testid;
    } else {
      var tag = typeof node.tag === "string" ? node.tag : "node";
      var ordinal = ordinalByTag[tag] || 0;
      ordinalByTag[tag] = ordinal + 1;
      ref = "path:" + tag + "#" + ordinal;
    }
    return {
      ref: ref,
      component: typeof node.role === "string" ? node.role : "generic",
      label: typeof node.name === "string" ? node.name : "",
      value: "",
      actions: []
    };
  }

  window.__FREDO_REPORT_AGENT__ = function (nonce, maxNodes) {
    try {
      nonce = decodeNonce(nonce);
      if (nonce === "") {
        return;
      }
      var project = window.__FREDO_SIMPLIFY_DOM__;
      if (typeof project !== "function") {
        return;
      }
      var outline = project(reportRoot(), typeof maxNodes === "number" ? maxNodes : 120);
      var nodes = outline && outline.nodes;
      if (!nodes) {
        return;
      }
      var ordinalByTag = {};
      var components = [];
      for (var index = 0; index < nodes.length; index += 1) {
        components.push(toComponent(nodes[index], ordinalByTag));
      }
      var payload = { appId: currentAppId(), components: components };
      var encoded = encodeURIComponent(base64Utf8(JSON.stringify(payload)));
      var image = new Image();
      image.src = "/__fredo/beacon?nonce=" + encodeURIComponent(nonce) + "&d=" + encoded;
    } catch (error) {
      // The uplink is best-effort; the host surfaces a timeout as a typed failure.
    }
  };
})();
