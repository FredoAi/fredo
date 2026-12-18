# settings — #3496 Appearance + Layout extension

> Extension of the **settings** feature domain for pipeline feature **#3496** (the Appearance +
> Layout section-content slice of the #3471 Settings redesign). These rows extend
> `functional.md` — the executable checklist for the #3496 section-shell conformance. Row ids
> `S3496-n` are PROVISIONAL (G-549; re-read the folder tail before promotion).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-tasks: ST1
> (Appearance › Desktop Background), ST5 (catalogue + retention).
>
> **Verification policy: live** — rendered-webview receipts (`tauri_webview_dom_snapshot`,
> `tauri_webview_execute_js` DOM / computed-style / geometry reads, `tauri_webview_screenshot`
> attached to the posted `## Tests Runs`) on the served tree at the `Tested commit:`. This feature
> ships NO telemetry producer — no `telemetry_spans` leg (G-256 / G-596).
>
> **Tree condition (G-443):** every live row is taken on the built served tree at the `Tested
> commit:` of the round's `## Tests Runs` verdict; structural rows name the pristine tree at the
> same commit.

## Section-shell conformance (ST1, ST5)

- [ ] **S3496-1 (A1.1 / ST1) — Appearance hierarchy.** Open Settings → Appearance.
      **Expected:** below the shell `<h2 id="appearance-section-heading">Appearance</h2>` render
      `[data-testid="appearance-section-description"]` then `<h3>Desktop Background</h3>` whose
      radiogroup carries `desktop-background-chooser`; exactly ONE heading labels the section.
      **fails if:** the local uppercase `SectionLabel` (`BackgroundSettings.tsx:79-91,156`) still
      paints a second label or the description hook is absent. Receipt: live DOM snapshot +
      screenshot.
- [ ] **S3496-2 (A1.1/X4.1/X2.2 / ST1) — Background group retention + roving model.**
      **Expected:** `desktop-background-chooser` hosts `none` + the six registry recipes + `life`
      tiles (`desktop-background-option-<id>`), plus `desktop-background-none`, the always-visible
      `desktop-background-life-attribution` (outside the inert backdrop) and the display-only
      `desktop-background-motion-status`; Arrow Left/Right/Up/Down + Home/End move focus AND
      select; Tab enters/leaves the group as ONE stop.
      **fails if:** a tile hook is renamed/dropped, or an arrow key moves focus without selecting.
- [ ] **S3496-3 (L1.1 / ST3 host, ST5 anchor) — Layout hierarchy, no duplicate heading.**
      **Expected:** Settings → Layout renders the shell `<h2>Layout</h2>`,
      `layout-section-description`, then `<h3>Layout management</h3>`; exactly ONE "Layout"
      heading.
      **fails if:** the local `<h3>Layout</h3>` (`LayoutSettings.tsx:222-224`) still renders.

## Catalogue + retention (ST5)

- [ ] **S3496-4 (X1.1/X4.1 / ST5) — anchors + labels byte-identical.** Read
      `settingsCatalog.ts:156-185`.
      **Expected:** every Appearance/Layout `label` and `anchorTestId` is byte-identical to the
      pre-change values; the 5 anchors (`desktop-background-chooser`, `layout-enabled-toggle`,
      `layout-active-select`, `layout-gap-input`, `layout-chord-select`) still resolve at the same
      element class; on a search hit for a collapsed Advanced anchor the section opens and the
      anchor testid IS present in the DOM (inside the collapsed content) but focus does NOT land and
      the shell does NOT fall back to the heading (`SettingsSectionShell.tsx:84-95` returns at the
      found anchor before the `:97-101` fallback); after ONE activation of the section's `Advanced`
      trigger the anchor resolves at the focusable control and can receive focus.
      **fails if:** an anchor/label is renamed, an anchor no longer resolves, or a row asserts the
      collapsed anchor receives focus / the heading fallback fires.
      **NAMED LIMITATION:** the pre-redesign jump-to-control is not preserved for a control inside a
      collapsed disclosure (nothing receives focus on the search jump); the shell/search surface is
      out of this slice's scope (#3496 Out of scope).
      **Control (G-550):** name the base (`a22e8ac`) the pre-change set was read at.

## Regression

- [ ] **S3496-R1 (AC5) — old-shell rows re-cut.** The `.opencode/tests/settings/functional.md`
      rows written against the retired modal shell (header prose; F-7/F-9/F-10) are UPDATED to the
      new design, never weakened or deleted.
      **fails if:** an assertion still pins the retired structure (reddens) or was deleted.
