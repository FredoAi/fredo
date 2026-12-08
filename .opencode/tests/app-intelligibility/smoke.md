# App Intelligibility — Smoke

> App-boots + core-path sanity for the app-intelligibility feature (#3244). Standardized boilerplate
> plus the feature's quick paths.

- [ ] **S-1:** App window renders — `tauri_webview_dom_snapshot(type="structure")` returns a non-empty
      `<body>`.
- [ ] **S-2:** No console errors — `tauri_read_logs(source="console", lines=50)` shows no
      `Error:` / `Uncaught` / `Maximum update depth exceeded`.
- [ ] **S-3:** The companion surface is reachable (composer / companion entity renders its expected
      elements) and a plain query turn settles.
- [ ] **S-4:** Telemetry Settings accessible — gear/nav opens the settings dialog with sections visible.
- [ ] **S-5:** Screenshot captured —
      `tauri_webview_screenshot(format="jpeg", quality=80, filePath=".opencode/tmp/3244/e2e/smoke.jpeg")`
      succeeds.
- [ ] **S-6 (feature-specific):** The per-turn **injection span** is emitted on a companion turn — a
      `telemetry_spans` query returns at least one record for the injection event on the tested head
      SHA.
- [ ] **S-7 (feature-specific, #3289):** The **conformance check** runs and the app-author **seam** is
      reachable in the main webview — a `tauri_webview_*` read of the check returns a `ConformanceReport`
      with a non-null `denominator` and at least one `AppReport` whose `snapshotObtained === true`. (No
      span is expected — this feature emits none; the receipt is the served-main-webview read.)
- [ ] **S-8 (feature-specific, #3345):** The **cross-webview read** is reachable — render `wireframe`
      in its own `app-wireframe` window and read `readHostingWebviewId()` there: it returns a NON-empty
      identity that is **NOT** `'main'` (a `tauri_webview_*` read in the app window). The installed leg
      additionally yields a host `telemetry_spans` row on the installed ingress channel when
      `qa3244-untaught` is installed+opened (never a `tauri_webview_*` read against `installed-*`).

- [ ] **S-9 (feature-specific, #3290):** The **receipt carries the leg**. Drive ONE whole-app companion
      turn on `wireframe` and read the newest `companion.injection` row:
      `SELECT span_id, attributes_json FROM telemetry_spans WHERE span_name = 'companion.injection'
      ORDER BY start_time_ns DESC LIMIT 1`. **Expected:** the `attributes_json` contains
      `structuredLegSource` (value `snapshot` on a whole-app turn), `snapshotComponentCount`,
      `snapshotBytes`, `snapshotDigest`, `snapshotTruncated`, `fellBackForAppId` and `boundHostingId`.
      **FAIL if** the row is absent (the instrument did not run) or any of those keys is missing — the
      pre-change tree carries none of them (`simplifiedHtml*` instead), which is the control.
      **#3290 scope:** this case is wholly this issue's — `boundHostingId` is asserted for its PRESENCE
      and `''` value only (this issue lands the wire key at `''`; the bound-hosting VALUE is #3350's), and
      every other key is a main-webview, built-in reading, so no installed delivery is needed.
