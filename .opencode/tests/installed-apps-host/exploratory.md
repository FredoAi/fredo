# installed-apps-host — Exploratory Probes

> Unscripted edge and failure probes for #3502 (the third-party app opened as a Fredo app with the
> companion usable in it). A confirmed finding **promotes** to `functional.md` as a new `F-` row
> (keep the origin note). Run after the functional + smoke cases, on the spec tip.

- [ ] **E-1 — Two host windows at once.** Open `qa3147-valid` and `qa3504-backend` (or the folder app
  `qa3504-addon-backend`) together. Read each window's DOM snapshot: does each render its own
  `installed-app-host` root with exactly one iframe at its own `fredoapp` URL, with no cross-wiring of
  `data-app-id`, `title` or frame `src`? Teleport the companion to one of them: does the other stay in
  the away state? Close one: does the other keep its frame and companion?

- [ ] **E-2 — A folder-sourced app and a registry app with the same shape.** Point the addon folder at
  a copy of the committed addon fixture root (`installed_apps_addon_folder_set`), open a folder app and
  a registry app back to back: does the host route render identically for both sources (same root, same
  iframe, same title behaviour)?

- [ ] **E-3 — Rapid close/reopen while the companion is hosted.** With the companion in the host
  window, close the `installed-<id>` window and immediately reopen the app: does the host window come
  back with one companion (not two) and the frame restored? Does the binding record recover? Any
  console error?

- [ ] **E-4 — Teleport away mid-turn.** Send a turn in the host window, then teleport the companion to
  another destination before the reply settles: does the reply render in the new destination (or settle
  without a competing companion), and does the host window return to the away state with its frame
  intact?

- [ ] **E-5 — Theme change while framed.** Change light/dark and the accent while the host window is
  open: the host canvas should re-tint, the frame should keep its served theme, and no `__FREDO_APPLY_THEME__`
  error should appear. Does a second theme change still leave the host canvas consistent?

- [ ] **E-6 — Invalid ids: every malformed shape.** Reload the host route with absent, blank,
  uppercase, underscore, leading dash, dot-segment and space-bearing ids: each should render
  `installed-app-host-unknown` with no iframe and no focusable control. Then reopen the app: does the
  F-1 host root return?

- [ ] **E-7 — Frame load failure / unreachable document.** With the host window open, make the
  `fredoapp` document unavailable (e.g. remove the app directory from under a running window, or
  navigate the host route to an id whose directory is gone): does the host route author any error
  banner (it should not — it cannot read cross-origin frame errors), and does the window stay
  responsive with the companion usable?

- [ ] **E-8 — Companion voice and order-confirmation requests in the host window.** With voice enabled
  in Companion settings and the companion hosted, attempt the hold-Space gesture and request an order
  confirmation: the hold promise should be absent and no confirmation control should render; the
  console should show no `stt_*` or order-action refusal surfacing as a user-facing error. Compare with
  a built-in window where both are offered.

- [ ] **E-9 — Consent-revoke reload during a turn / with the companion hosted.** Revoke a local
  backend's consent while the companion is hosted in the host window: does the host window reload,
  re-create the iframe, stop the backend, and leave the companion hosted (one companion, no error)?

- [ ] **E-10 — The example.com frame probe in the host window.** Append `<iframe src="https://example.com/">`
  to the host document: a CSP `frame-src` violation should be logged and the frame should not paint;
  the shipped `installed-app-frame` should keep painting the third-party app. Does any console error
  other than the CSP violation appear?

- [ ] **E-11 — `installed_app_open` while the window already exists and is focused/unfocused.** Re-open
  the same app from the launcher and from `main` while the host window is focused, minimised or
  backgrounded: does the existing window focus without a second window, and does the companion stay
  where it was?

- [ ] **E-12 — Ack-store corruption with the host route.** Write the acknowledgement store to
  `{ not json` or an unknown version with `qa3147-valid` listed: does `installed_app_open` still fail
  closed (`"acknowledgement_required"`, no host window), and does restoring the store reopen the host
  window?

- [ ] **E-13 — Built-in app windows beside a host window.** With a host window open and the companion
  hosted in it, open a built-in app in its own `app-<id>` window and teleport the companion there:
  does the built-in window behave as before (R-1) and the host window return to the away state with
  its frame intact?

---

## Round 1 probes — tester, 2026-12-21 (tip `aacc0155c61e8feeb8b563553cfcc0fe021da19c`)

- E-1 (partial) — `installed-qa3147-valid` and `installed-qa3504-addon-backend` open together: each window's a11y tree shows its own framed document (QA3147 Valid fixture vs QA3504 Addon Backend fixture), no cross-wiring of `data-app-id`/title observed at the a11y level; host log serves each app's own URL. Not driven: teleport-to-one + other-away check and close-one-keeps-other.
- E-2 PASS — the folder-sourced app `qa3504-addon-backend` renders the same host route (window URL `view=installed-app&id=qa3504-addon-backend`), its own framed `fredoapp` document and serve lines, identical shape to the registry package.
- E-5 PASS (partial) — theme preset switched `light-default` while the host window was open: main canvas re-tinted (`--body-bg` rgb(17,24,39)→#ffffff), the framed document kept its served dark theme (capture byte-identical before/after), main console clean; the host canvas re-tint itself is unobservable (behind the frame; JS channel unreachable) — see F-17.
- E-6 PASS (substitution) — malformed ids (space-bearing, blank) render the unknown fallback in the same shipped route in `main`; the remaining shapes are pinned by the committed `InstalledAppHost.test.tsx`.
- E-8 PASS — host-window companion with voice enabled shows no `Hold Space to speak` promise and no order-confirmation control; built-in `app-wireframe` offers both (see F-11).
- E-10 driven — the `https://example.com/` frame appended to the host-route document was NOT refused: the dev-served document carries no CSP (no header, no meta) — recorded as F-29's named blocker; the shipped `installed-app-frame` kept painting.
- E-11 PASS — `installed_app_open` on the already-open `qa3147-valid`: `"opened"`, window count unchanged (5), existing `installed-qa3147-valid` became focused.
- E-13 PASS — with host windows open and the companion teleported to `app-wireframe`, the built-in window mounted the companion on-screen and answered a turn; main stayed in the away state; the host windows' framed documents were intact.
- Not driven this round: E-3 (rapid close/reopen with companion hosted), E-4 (teleport away mid-turn), E-7 (frame load failure), E-9 (consent-revoke with the companion hosted), E-12 (ack-store corruption; committed tests cover the fail-closed read).

---

## Round 2 probes — tester, 2026-12-21 (tip `45c477b0d0dad358141a34c70cb64b12fd5aa3a1`)

- E-11 PASS (r2) — `installed_app_open` on the already-open app keeps one window (singleton) and focuses it.
- E-5 / E-6 / E-8 / E-10 re-observed in r2 on the round-2 tip: theme preset switch `light-default` re-tints the main canvas and leaves the framed document's capture byte-identical; malformed-id fallback in the same shipped route in `main`; host-window companion offers no `Hold Space to speak` while the built-in `app-wireframe` offers it; the dev-served document still carries no CSP (F-29 named limitation).
- E-14 (NEW observation, round 2 — the on-screen composer exposes it): a turn typed in the host window (F-8) settles with the typed screen-read outcome sentence (`boundInstanceGone` — the beacon read leg times out, snapshot null) and the composer keeps the text; no capability/ACL refusal; the beacon ingress span records `reason:"timeout", nonceAgeMs:2000, kind:"agent-snapshot"`. This is R-1.8's accepted interim degradation (#3564) — recorded under F-8/F-18, not a new defect.
- E-13 re-observed r2: built-in `app-wireframe` turn answers a model reply (`Hi!`) with the host windows open; main away; host frames intact.

---

## Spec #3564 probes — the host→frame eval-seam relay

> Unscripted edge and failure probes for #3564. Run after F-38..F-59, on the spec tip. A confirmed finding
> **promotes** to `functional.md` as a new `F-` row (keep the origin note).

- [ ] **E-15 — Theme change while the frame is still loading.** Open `qa3564-relay` and change the theme in
  `main` immediately (before the framed document's first paint). Does the frame end up with the LATEST theme
  once loaded (the host relay's latest-per-type queue flushed on the iframe `load`), or with the served
  theme? Does a SECOND change before load replace the first? Any console error in `main`?

- [ ] **E-16 — Two host windows open at once.** Open `qa3564-relay` and `qa3564-silent` together; change the
  theme twice. Does each framed document receive the theme through its OWN window's relay (no cross-wiring
  of `postMessage` targets)? Close one; does the other keep receiving theme changes? Does the closed
  window's `__FREDO_HOST_RELAY__` cleanup leave anything behind that posts to a detached frame?

- [ ] **E-17 — Close the host window mid-read / mid-run.** Start a turn (read leg) or a confirmed run (act
  leg, driven from the hosted installed window — F-44's drive) against `qa3564-relay` and close the host
  window before the settle. Does the leg settle on the typed `not-open` (liveness checked before the nonce
  mint) or `timeout` — never a hang, never a new token? What does the ingress span record? (NOTE: the
  run-level `not-open` drive is not inducible — QA-2.3a records it as a named limitation; the read-leg turn
  and the observed ingress rows are the reachable probes.)

- [ ] **E-18 — Rapid close / reopen with the companion hosted.** With the companion in the host window,
  close and immediately reopen the app: does the fresh host bundle mount re-install the relay, is the frame
  re-themed with the current theme (served or relayed), and is there exactly one companion and one
  `__FREDO_HOST_RELAY__` (no stale global from the previous mount)?

- [ ] **E-19 — A hostile theme token / step argument through the relay.** Change the accent to a value
  containing quotes/backslashes (or drive an order step whose `note` carries `'); alert('x'); (`): does the
  value reach the framed document byte-exactly (the theme mirror / mark node text), with no script
  execution and no console error in either document?

- [ ] **E-20 — The frame opened top-level / a document with no referrer.** Navigate a `fredoapp` document
  directly (or simulate a missing referrer): the relay listener must stay INERT (no parent, no host origin
  — a message must execute nothing). Does the document still load its own theme and behave normally?

- [ ] **E-21 — Consent-revoke reload with the companion hosted.** Revoke a local-backend app's consent while
  the companion is hosted in the host window: does the host window reload, re-create the iframe, stop the
  backend, re-install the relay on the fresh host bundle, and leave the companion hosted (one companion, no
  error)? (Complements F-52, which does not host the companion.)

- [ ] **E-22 — An order step whose app handler throws or answers a non-performed status.** With
  `qa3564-relay` open and the companion hosted in the host window (F-44's drive), drive a run whose
  handler throws (a scratch variant) or responds `{status:'failed'}`: does the seam map it to a `failed`
  outcome and halt the run (later steps `not-run`), and does the reply still carry the `outcomes`?
  (Establishes the halt is unchanged through the relay.)
