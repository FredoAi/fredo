# settings-save — Exploratory

> Unscripted edge/failure probes for the **Settings save/apply contract** (Spec #3487). A confirmed
> finding PROMOTES to `functional.md` as a new `F-` row (keep the origin note). Probes, not gates.
> Rendered-webview receipts only — no `telemetry_spans` leg (no telemetry producer).
>
> **Row ids E-1 .. E-7 are PROVISIONAL (G-549):** new feature domain; ids reserved from a tail read
> at the spec tip `6ad9400`; re-read the folder tail before promoting.

- [ ] **E-1 — Navigation-blur commit persists (named in ST-2's Work bullet).** Type a new path into
      `terminal-working-directory-input` and, WITHOUT blurring explicitly, click another section
      (e.g. Companion) in the sidebar; return to Terminal and read `terminal_work_dir` and the
      field. Does the navigation blur commit the draft and persist it, or is the edit dropped?
      Any lost edit, or a write of a partial value, is a finding (promotes to F-2).

- [ ] **E-2 — Rapid double commit on one controller.** On SQL Studio, type a row limit and commit
      twice in quick succession (`100` → `250` → `300`), and on Terminal the same on the working
      directory; observe the settled feedback/error and the persisted value. Does the settled state
      match the LAST commit (latest-wins, R-2.4), with no stale earlier outcome flashing back?
      Any stale overwrite is a finding (promotes to F-12).

- [ ] **E-3 — Lever toggled mid-sequence.** With the forced-failure lever set, commit a Terminal
      session type (error); immediately delete the lever and commit another value; then set the
      lever again and commit a third. Does each settle reflect the lever state at its own `run()`
      (read per run), with the error cleared on the success and re-shown on the next failure? Any
      stale state is a finding (promotes to F-8 / F-20).

- [ ] **E-4 — Error survives a theme/accent switch.** With a failed-save error showing on Terminal
      (and on SQL Studio), switch dark↔light and change the accent. Does the error line stay
      visible and re-tint token-native (legible, not stale-coloured)? Any invisible/stale error is
      a finding (promotes to F-8 / F-9 / F-25).

- [ ] **E-5 — Reload / re-mount while the error is showing.** With a failed-save error showing,
      reload the webview (or navigate to another section and back). Does the error clear (it is
      component-local state — no error survives an unmount or reload) and the field show the
      persisted value, with no phantom write on remount? Any resurrected error or phantom write is
      a finding (promotes to F-10).

- [ ] **E-6 — The `db-settings-status` persistent live region.** Read `db-settings-status` on a
      fresh idle mount (before any commit): is the node present and mounted (not `display: none` /
      `visibility: hidden`), empty, and does it switch `role`/`aria-live` between `status`/polite
      and `alert`/assertive as the controller moves idle → saving → saved → error? Any unmount of
      the region or a stale role is a finding (promotes to F-17 / F-3).

- [ ] **E-7 — Switching sections with a write in flight.** Commit a small change on Terminal and
      immediately click Companion (unmount mid-flight); look for console errors (`setState on an
      unmounted component`, `Uncaught`) and read the console. Any warning/error or a failed
      persistence is a finding (promotes to R-9).

---

_Evidence convention: a probe records its observation and either "no finding" or a finding; a
confirmed finding promotes to `functional.md` with its origin note. A probe that could not run is
`UNVERIFIED` with its named blocker — never fabricated._
