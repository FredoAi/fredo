/*!
 * Fredo installed-application frame relay (Spec #3564, ST-1).
 *
 * Host-authored, embedded into the binary with `include_str!` and served inside
 * the composed `__fredo/bootstrap.js` response of the `fredoapp` origin. It is
 * the FRAME half of the host-to-frame relay: the host bundle document (the
 * `InstalledAppHost` route) posts one of three envelopes with
 * `window.postMessage(envelope, installedAppOrigin(protocol))`, and this
 * listener validates the message and dispatches it to the frame's existing
 * seam globals — the theme applier defined by the bootstrap, and the report /
 * run entry points defined by the agent seam — all three defined earlier in the
 * same composed response.
 *
 * Contracts this file implements (see `scheme.rs` for the served document and
 * the #3564 plan's API Contracts section for the wire shape):
 *
 *  1. Only a FRAMED document participates: a top-level load (parent === self)
 *     registers nothing and stays inert.
 *  2. The host origin is derived from the document referrer, parsed as a URL
 *     and reduced to its origin. An absent or unparseable referrer leaves the
 *     relay inert — there is no host to accept from.
 *  3. A message event is accepted only when its source is the parent window
 *     and its origin equals the derived host origin, AND its data is one of
 *     the three recognised envelopes, each requiring exactly its declared
 *     fields (no optional field):
 *       fredo-relay:theme         type, payload (string)
 *       fredo-relay:report-agent  type, nonce (string), maxNodes (number)
 *       fredo-relay:run-order     type, nonce (string), stepsJson (string),
 *                                 maxNodes (number)
 *  4. Accepted messages call the existing frame globals with the exact
 *     argument lists they already accept; the wire values are forwarded
 *     untouched (the nonce and steps arrive as JSON text and are decoded by
 *     the seam, exactly as the old eval statement handed them).
 *  5. Anything else is ignored SILENTLY — no throw, no call, no console line.
 *
 * No new global, no new DOM node, no new event, no network request: the relay
 * adds no capability and no observable chrome.
 */
(function () {
  "use strict";

  if (window.parent !== window) {
    install();
  }

  function install() {
    var hostOrigin;
    try {
      hostOrigin = new URL(document.referrer).origin;
    } catch (error) {
      return;
    }
    if (typeof hostOrigin !== "string" || hostOrigin === "" || hostOrigin === "null") {
      return;
    }

    window.addEventListener("message", function (event) {
      if (!event || !event.data || typeof event.data !== "object") {
        return;
      }
      if (!(event.source === window.parent && event.origin === hostOrigin)) {
        return;
      }

      var data = event.data;
      var type = data.type;

      if (type === "fredo-relay:theme") {
        if (hasExactFields(data, ["type", "payload"]) && typeof data.payload === "string") {
          if (typeof window.__FREDO_APPLY_THEME__ === "function") {
            window.__FREDO_APPLY_THEME__(data.payload);
          }
        }
        return;
      }

      if (type === "fredo-relay:report-agent") {
        if (
          hasExactFields(data, ["type", "nonce", "maxNodes"]) &&
          typeof data.nonce === "string" &&
          isNodeBound(data.maxNodes)
        ) {
          if (typeof window.__FREDO_REPORT_AGENT__ === "function") {
            window.__FREDO_REPORT_AGENT__(data.nonce, data.maxNodes);
          }
        }
        return;
      }

      if (type === "fredo-relay:run-order") {
        if (
          hasExactFields(data, ["type", "nonce", "stepsJson", "maxNodes"]) &&
          typeof data.nonce === "string" &&
          typeof data.stepsJson === "string" &&
          isNodeBound(data.maxNodes)
        ) {
          if (typeof window.__FREDO_RUN_ORDER__ === "function") {
            window.__FREDO_RUN_ORDER__(data.nonce, data.stepsJson, data.maxNodes);
          }
        }
        return;
      }
    });
  }

  // The node bound is a number on the wire (the host sends 120 / 24); a string
  // or a non-finite number is a malformed envelope.
  function isNodeBound(value) {
    return typeof value === "number" && isFinite(value);
  }

  // Each envelope carries EXACTLY its declared fields — an absent, extra or
  // wrong-typed field makes the message malformed and it is ignored.
  function hasExactFields(data, names) {
    var keys = Object.keys(data);
    if (keys.length !== names.length) {
      return false;
    }
    for (var index = 0; index < names.length; index += 1) {
      if (Object.prototype.hasOwnProperty.call(data, names[index]) !== true) {
        return false;
      }
    }
    return true;
  }
})();
