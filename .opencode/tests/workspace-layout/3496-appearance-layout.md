# workspace-layout — #3496 Appearance + Layout extension

> Extension of the **workspace-layout** feature domain for pipeline feature **#3496**. These rows
> extend `functional.md` — the Layout SECTION conformance after the redesign: the grouped headers,
> the Advanced disclosure, the explicit states, the shared destructive confirm, the shared status
> region, the two new per-setting resets and the in-place editor. The zone DRAG/snap behaviour is
> unchanged and is covered by `functional.md` F-9..F-16. Row ids `WL3496-n` are PROVISIONAL
> (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-tasks: ST3
> (Layout section) and ST4 (Layout editor).
>
> **Verification policy: live** — rendered-webview receipts on the served tree at the
> `Tested commit:`. No `telemetry_spans` leg (G-256).

## Layout section structure + disclosure (ST3)

- [ ] **WL3496-1 (L1.2 / ST3) — Advanced reveals Zone gap + Activation chord.** Open Settings →
      Layout.
      **Expected:** `layout-advanced-trigger` collapsed by default; after activation
      `layout-gap-input` and `layout-chord-select` render INSIDE `layout-advanced-content`, each
      with its reset, and each hook on the control itself (`querySelector(...).tagName` is an
      `input` / `select`, never a `div`).
      **fails if:** gap/chord stay flat at level 1, or the anchor hook lands on a `div`.
- [ ] **WL3496-2 (L1.3 / ST3) — announcements through the shared status region.** Commit a Zone-gap
      blur and change the Activation chord.
      **Expected:** each announces through `layout-save-status` (the shared `SettingsStatusRegion`).
      **fails if:** the bespoke HStack status markup remains or no announcement fires.
- [ ] **WL3496-3 (L1.5–L1.7 / ST3) — explicit empty / loading / error states.** With (a) a zero-layout
      store, (b) an in-flight `hydrateZoneLayout()`, (c) a rejected hydrate.
      **Expected:** (a) `layout-list-empty` names the next step + New-layout action; (b)
      `layout-settings-loading` renders INSTEAD of the stored values (no default shown as
      persisted); (c) `layout-settings-load-error` says what happened + next step — never a blank
      pane and never a silent fall-through.
      **fails if:** a default value renders during the in-flight window, or a rejection falls
      through to defaults. Induction for (c): the shipped store-test seam / an injected reject;
      where no live lever reaches it, the row is a static/unit pin marked non-AC (G-300) and the
      live leg is `UNVERIFIED`, never PASS.

## Editor conformance (ST4)

- [ ] **WL3496-4 (L1.9 / ST4) — editor in place, no modal, hooks + draft model.** Click
      `layout-new-button` / `layout-edit-<id>`.
      **Expected:** `ZoneLayoutEditor` renders inside `layout-editor-host` in place — no modal, no
      focus trap; every `layout-editor-*` hook preserved; the draft stays component state;
      `saveZoneLayout` is the only write (a draft edit writes nothing until confirm).
      **fails if:** the editor becomes a dialog / traps focus, or a draft edit writes before
      confirm.

## Regression (must not change)

- [ ] **WL3496-R1 (AC5) — flat-control rows re-pointed, not weakened.** `functional.md` F-1/F-2/F-23
      read `layout-gap-input` / `layout-chord-select` at level 1; they are re-cut to activate the
      Advanced disclosure first, WITHOUT weakening the underlying assertions.
      **fails if:** an old assertion is deleted/weakened or the zone drag/snap rows change meaning.
- [ ] **WL3496-R2 (AC5) — no store change.** `zoneLayoutStore.ts` exported surfaces are unchanged
      (the resets call `setZoneGap` / `setZoneChord`); `LAYOUT_NAV_ID = 'layout'` unchanged; no new
      IPC/persistence.
      **fails if:** a new store export/hook or persistence field is added.
