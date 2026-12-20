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
