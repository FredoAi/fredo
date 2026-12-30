/*!
 * Spec #3345 ST-4 — the installed-document AGENT-SNAPSHOT reporter seam.
 *
 * Host-authored, embedded with `include_str!` and shipped INTO an installed-app
 * document AS PART OF the eval statement the host `eval`s
 * (`beacon.rs::report_agent_statement`) — the exact same carrier as
 * `outline_projector.js`. It defines exactly TWO globals:
 *
 *   `window.__FREDO_REPORT_AGENT__` — the REPORTER the host invokes as
 *   `__FREDO_REPORT_AGENT__(nonce, maxNodes[, outcomes])`; it projects the LIVE
 *   DOM into an `AppSnapshot`-shaped payload
 *   (`{ appId, components: [{ref, component, label, value, actions}] }`) and
 *   delivers it to the host's OWN `fredoapp` scheme handler as a same-origin
 *   sub-resource load on `/__fredo/beacon?nonce=…&d=…`. The child policy already
 *   permits that load (`img-src 'self'`), so there is NO CSP change and NO new
 *   command and NO new capability.
 *
 *   `window.__FREDO_RUN_ORDER__` — the RUN entry point (Spec #3433 ST-5),
 *   invoked as `__FREDO_RUN_ORDER__(nonce, stepsJson, maxNodes)`. It hands ONE
 *   ordered list of host-authored step instructions to the application's OWN code
 *   and reports the per-step outcomes back through the REPORTER above — the same
 *   body kind with ONE added key (`outcomes`). There is no second uplink, no
 *   second payload kind and no new transport.
 *
 * # The step instruction contract (Spec #3433 ST-5)
 *
 * For each step the run function dispatches ONE bubbling `fredo-order-step`
 * `CustomEvent` whose `detail` is the instruction the HOST built from the
 * package's own declaration:
 *
 *   runId      — the run's identity on this carrier (the host's per-call id)
 *   index      — 0-based position in the ordered list
 *   actionId   — the declared action this step applies
 *   mode       — `invoke` (the app relays `hostAction` through
 *                `__FREDO_INSTALLED__.invoke`) or `local` (the app applies it
 *                itself; the declaration names no host action)
 *   hostAction — the routing target, resolved from the DECLARATION, or `null`
 *   source     — always `'agent'` (the attribution the app receives, R-3a)
 *   args       — the declared arguments, as applied
 *   respond    — the ONE outcome callback: `respond({ status, detail })` with
 *                `status` in `performed|unchanged|failed|refused` and `detail`
 *                carrying the tier's shipped refusal code when the TIER refused
 *
 * The run HALTS on the first step that neither performed nor held the run's
 * state: no later instruction is dispatched, and an unattempted step produces no
 * outcome at all (it was never attempted). Nothing here mutates the document —
 * the run reads no seeded state and forces no premise (G-617).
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
 * The framed third-party document at the `fredoapp` origin is a plain WebView2
 * document with no bundler, so it cannot load Fredo's TypeScript seam. The host
 * `eval`s this host-authored reporter into the `installed-<id>` host-bundle
 * document instead, and since Spec #3564 the host relay
 * (`window.__FREDO_HOST_RELAY__`) posts it to the framed document — the ONE
 * frame→host result channel that exists for a `default-src 'none'` document,
 * which shares the window's named companion-host permission set (including the
 * three `core:event` grants) while everything outside that set stays
 * ACL-refused.
 *
 * No framework, no bundled Tauri API, no network primitive and no XHR: the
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

  // The DOM event ONE per step the run function dispatches into this document
  // (Spec #3433 ST-5). The application's own code listens for it; the name is a
  // host-authored contract, kept in lockstep with `beacon.rs::ORDER_STEP_EVENT`.
  var STEP_EVENT = "fredo-order-step";

  // The outcome statuses a step may report. Anything else is a mis-report and is
  // normalised to `failed` — never dropped, never silently read as success.
  var OUTCOME_STATUSES = {
    performed: true,
    unchanged: true,
    failed: true,
    refused: true
  };

  // Spec #3572 ST-1 — the app-exposed app-mode contract. The application's own
  // document may declare a control prompt and a live context provider on
  // `window.__FREDO_APP_MODE__`; the reporter reads it FRESH on every report
  // (never cached) and carries it as the additive `appMode` key on the beacon
  // payload. These literals are the author contract, kept in lockstep with
  // `beacon.rs` (`AGENT_MODE_KEY`, `AGENT_APP_MODE_PROMPT_MAX_BYTES`,
  // `AGENT_APP_MODE_CONTEXT_MAX_BYTES`, `BEACON_MAX_BYTES`) and the built-in
  // seam `appMode.ts`.
  var APP_MODE_GLOBAL = "__FREDO_APP_MODE__";
  var APP_MODE_VERSION = 1;
  var APP_MODE_PROMPT_MAX_BYTES = 4096;
  var APP_MODE_CONTEXT_MAX_BYTES = 8192;
  var BEACON_MAX_BYTES = 16384;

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

  // The host `eval`s the step list through the SAME `js_string_literal` rule it
  // uses for the nonce — but the step list is ALREADY JSON text, so the literal
  // encodes it a SECOND time (Fix Plan round 3, B-2(1)). The JS value this
  // argument holds is therefore `JSON.stringify(stepsJson)`: one `JSON.parse`
  // yields the array's TEXT, not the array. Decode at most TWO passes (the
  // mirror of the host's encoding, `beacon.rs::js_string_literal`), then require
  // an array. An undecodable value, a non-array and a three-level payload all
  // still dispatch NOTHING (the host surfaces its own typed timeout rather than
  // running a partial plan).
  function decodeSteps(stepsJson) {
    var value = stepsJson;
    for (var pass = 0; pass < 2; pass += 1) {
      if (typeof value !== "string") {
        break;
      }
      try {
        value = JSON.parse(value);
      } catch (error) {
        return [];
      }
    }
    return Object.prototype.toString.call(value) === "[object Array]" ? value : [];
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

  // The UTF-8 byte length of a string — the unit every app-mode and beacon cap
  // is expressed in (never `.length`, which counts UTF-16 code units: a
  // multi-byte prompt must be measured by its encoded bytes).
  function utf8ByteLength(value) {
    return new TextEncoder().encode(value).length;
  }

  // Read the application's live context provider, filtered and bounded. Mirrors
  // `appMode.ts`'s `resolveContext`: a non-function / throwing / null provider,
  // a wrong `version`, a non-array `entries`, a non-object entry or a
  // non-string key/value degrades to null (prompt-only); `hidden === true` or
  // `secret === true` entries are dropped BEFORE serialization and BEFORE the
  // cap; surviving entries serialize as `{ key, value }` only; a serialized
  // context over the cap is omitted (never truncated).
  function readAppModeContext(provider) {
    if (typeof provider !== "function") {
      return null;
    }
    var raw;
    try {
      raw = provider();
    } catch (error) {
      return null;
    }
    if (raw === null || typeof raw !== "object") {
      return null;
    }
    if (raw.version !== APP_MODE_VERSION) {
      return null;
    }
    if (Object.prototype.toString.call(raw.entries) !== "[object Array]") {
      return null;
    }
    var filtered = [];
    for (var index = 0; index < raw.entries.length; index += 1) {
      var entry = raw.entries[index];
      if (entry === null || typeof entry !== "object") {
        return null;
      }
      if (entry.hidden === true || entry.secret === true) {
        continue;
      }
      if (typeof entry.key !== "string" || typeof entry.value !== "string") {
        return null;
      }
      filtered.push({ key: entry.key, value: entry.value });
    }
    if (filtered.length === 0) {
      return null;
    }
    var serialized = JSON.stringify({
      version: APP_MODE_VERSION,
      appId: currentAppId(),
      entries: filtered
    });
    if (utf8ByteLength(serialized) > APP_MODE_CONTEXT_MAX_BYTES) {
      return null;
    }
    return serialized;
  }

  // Read `window.__FREDO_APP_MODE__` FRESH and return the appMode payload value
  // (`{ prompt, context? }`), or null when the global is absent/non-object, the
  // prompt is blank or over cap, or the context degrades. `context` is an ABSENT
  // key when none (G-413) — never `null`.
  function readAppMode() {
    var declared;
    try {
      declared = window[APP_MODE_GLOBAL];
    } catch (error) {
      return null;
    }
    if (declared === null || typeof declared !== "object") {
      return null;
    }
    var prompt = typeof declared.prompt === "string" ? declared.prompt : "";
    if (prompt.trim() === "") {
      return null;
    }
    if (utf8ByteLength(prompt) > APP_MODE_PROMPT_MAX_BYTES) {
      return null;
    }
    var value = { prompt: prompt };
    var context = readAppModeContext(declared.context);
    if (context !== null) {
      value.context = context;
    }
    return value;
  }

  window.__FREDO_REPORT_AGENT__ = function (nonce, maxNodes, outcomes) {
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
      // The run report is the SAME body kind with ONE added key (Spec #3433
      // ST-5): a READ report carries no `outcomes` key at all — absent, never
      // `null` and never `[]` — so the shipped read wire is unchanged.
      if (Object.prototype.toString.call(outcomes) === "[object Array]") {
        payload.outcomes = outcomes;
      }
      // Spec #3572 ST-1: the additive `appMode` key, read FRESH per report. An
      // absent / malformed / over-cap declaration omits the key entirely (never
      // `null`).
      var appMode = readAppMode();
      if (appMode !== null) {
        payload.appMode = appMode;
      }
      // The beacon ingress cap guard: when the whole payload would exceed
      // `BEACON_MAX_BYTES`, drop the context first and re-measure, then drop the
      // whole `appMode` key — so the snapshot leg still lands within the cap.
      if (utf8ByteLength(JSON.stringify(payload)) > BEACON_MAX_BYTES) {
        if (payload.appMode && payload.appMode.context !== undefined) {
          delete payload.appMode.context;
        }
        if (utf8ByteLength(JSON.stringify(payload)) > BEACON_MAX_BYTES) {
          delete payload.appMode;
        }
      }
      var encoded = encodeURIComponent(base64Utf8(JSON.stringify(payload)));
      var image = new Image();
      image.src = "/__fredo/beacon?nonce=" + encodeURIComponent(nonce) + "&d=" + encoded;
    } catch (error) {
      // The uplink is best-effort; the host surfaces a timeout as a typed failure.
    }
  };

  // The RUN entry point (Spec #3433 ST-5): hand ONE ordered list of host-authored
  // step instructions to the application's OWN code, then report what happened on
  // the SAME image-load uplink (via the reporter above, with its `outcomes`
  // argument). Nothing here reads or writes the document's state: the steps are
  // dispatched, never seeded, so a run cannot manufacture the premise it measures
  // (G-617).
  window.__FREDO_RUN_ORDER__ = function (nonce, stepsJson, maxNodes) {
    try {
      // The host hands BOTH arguments as WIRE LITERALS (Fix Plan round 3,
      // B-2(2)). The reporter owns the ONE decode of the nonce — a UUID is not
      // valid JSON, so handing it an already-decoded value makes its own decode
      // fail and returns before any beacon is sent. Keep the raw literal for the
      // report and validate a decoded COPY here.
      var wireNonce = nonce;
      nonce = decodeNonce(wireNonce);
      if (nonce === "") {
        return;
      }
      var steps = decodeSteps(stepsJson);
      if (steps.length === 0) {
        return;
      }
      var root = reportRoot();
      var outcomes = [];
      var position = 0;

      function report() {
        // The SAME reporter the read leg calls — aliased here so the seam holds no
        // second uplink and the statement still carries exactly ONE reporter call.
        // It receives the RAW wire nonce, exactly as the read leg hands it.
        var reporter = window.__FREDO_REPORT_AGENT__;
        if (typeof reporter !== "function") {
          return;
        }
        reporter(wireNonce, typeof maxNodes === "number" ? maxNodes : 120, outcomes);
      }

      function settle(instruction, raw) {
        var status = raw && typeof raw.status === "string" ? raw.status : "";
        var outcome = {
          index: instruction.index,
          actionId: instruction.actionId,
          status: OUTCOME_STATUSES[status] === true ? status : "failed"
        };
        // An unset `detail` is an ABSENT key (G-413) — never `null`.
        if (raw && typeof raw.detail === "string" && raw.detail !== "") {
          outcome.detail = raw.detail;
        }
        outcomes.push(outcome);
        position += 1;
        // HALT: a step that neither performed nor held the run's state stops it.
        // An unattempted step produces NO outcome — it was never attempted.
        if (outcome.status === "performed" || outcome.status === "unchanged") {
          runNext();
          return;
        }
        report();
      }

      function runNext() {
        if (position >= steps.length) {
          report();
          return;
        }
        var step = steps[position] || {};
        var answered = false;
        var instruction = {
          runId: typeof step.runId === "string" ? step.runId : "",
          index: position,
          actionId: typeof step.actionId === "string" ? step.actionId : "",
          mode: step.mode === "invoke" ? "invoke" : "local",
          hostAction: typeof step.hostAction === "string" ? step.hostAction : null,
          source: "agent",
          args: step.args && typeof step.args === "object" ? step.args : {},
          // ONE outcome per step: a second call is ignored, so a chatty app cannot
          // move the run's position twice.
          respond: function (raw) {
            if (answered) {
              return;
            }
            answered = true;
            settle(instruction, raw);
          }
        };
        try {
          root.dispatchEvent(
            new CustomEvent(STEP_EVENT, { detail: instruction, bubbles: true })
          );
        } catch (error) {
          // A dispatch that throws (a handler that rejects the detail shape) is a
          // FAILED step, never a silent skip.
          if (!answered) {
            answered = true;
            settle(instruction, { status: "failed" });
          }
        }
      }

      runNext();
    } catch (error) {
      // Best-effort by construction: the host surfaces a typed timeout.
    }
  };
})();
