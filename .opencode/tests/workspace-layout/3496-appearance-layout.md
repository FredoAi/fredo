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
      **fails if:** a default value renders during the in-flight window, a failed host read falls
      through to defaults (no `layout-settings-load-error`), or the section fails to RECOVER once
      the failure is cleared.
      **Induction for (c) — the shipped read lever (G-275), with the unarmed control FIRST
      (G-529):** (1) with NO lever set, open Settings → Layout → the skeleton
      (`layout-settings-loading`) then the settled `ready` surface; (2) set the shipped read lever
      `window.__fredoForceFailSettingRead` (`SETTINGS_READ_FAIL_GLOBAL`, exported beside
      `settingsService.get` in `apps/ui/src/applications/settings/index.tsx`) to a non-empty
      string and **PROBE it landed** (an `execute_js` read-back of the global) BEFORE driving;
      (3) navigate Settings away from Layout and back (a re-mount — the lever is consulted at the
      hydration entry, BEFORE the once-guard's cached promise is returned, so the drive needs no
      app restart and no CDP) → `layout-settings-load-error` renders with what happened + the
      next step, and `layout-gap-input` + `layout-enabled-toggle` are ABSENT (no default shown as
      if persisted); (4) **recovery leg (REQUIRED, never assumed):** clear the lever, navigate
      away and back → the section RECOVERS (skeleton → the settled controls; `layout-gap-input` /
      `layout-enabled-toggle` render again and `layout-settings-load-error` is gone) — a FAILED
      attempt stays retryable; (5) store read-back `get_setting('Fredo_layout_zones')` is
      unchanged (a failed read writes nothing).
      **The production seam this lever exercises (one world, not a parallel one):** the same
      failure observation is carried by `settingsService.get`'s **host-read-failure channel** — a
      THROWN `get_setting` invocation with a Tauri host present (`'__TAURI_INTERNALS__' in
      window`) reports the verbatim detail through that channel; `hydrateZoneLayout()` records it
      (and keeps its never-rejects contract) and the section reads it via
      `getZoneLayoutHydrationFailure()` after the promise settles. The lever exercises exactly
      that production observation, not a parallel one; a REAL host read failure is proven by the
      committed `settingsService` suite (host present + rejecting invoke), and the live drive
      above does NOT claim to have made a real `get_setting` fail.
      The no-live-lever fallback (a static/unit pin marked non-AC, G-300) is **RETIRED** — the
      lever ships in this change, so the live leg is OWED, never `UNVERIFIED`.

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
- [ ] **WL3496-R2 (AC5) — the zone-layout WRITE surface is unchanged.** The WRITE surface is
      unchanged: `setZoneGap` / `setZoneChord` / `saveZoneLayout` / `deleteZoneLayout` /
      `getZoneLayoutSnapshot` keep their exported signatures and semantics (the resets still call
      `setZoneGap` / `setZoneChord`); the persisted `Fredo_layout_zones` document
      (`ZONE_LAYOUT_KEY`) keeps its schema — **no new persistence field**; the IPC surface is
      unchanged (no new command, no `get_setting` / `save_setting` payload change);
      `LAYOUT_NAV_ID = 'layout'` unchanged.
      **The ONE sanctioned additive exception — enumerated, not an exempted class (G-522):**
      (i) the additive read-failure export `getZoneLayoutHydrationFailure(): string | null` on
      `zoneLayoutStore.ts`; (ii) the optional host-read-failure channel on
      `settingsService.get`'s read helper (`applications/settings/index.tsx`) — existing callers'
      signature and return value are unchanged by construction; (iii) the read lever
      `SETTINGS_READ_FAIL_GLOBAL = '__fredoForceFailSettingRead'` (inert when absent/empty/
      non-string); and (iv) the retryability of a FAILED hydrate (a FAILED attempt re-reads on the
      next call while a SUCCESSFUL attempt stays once-only — `zoneLayoutStore.test.ts:435-436`
      remains the green-green control). Nothing else is added.
      **fails if:** a WRITE-surface signature or semantics changes, a new persistence field
      appears, the IPC surface changes, or an added store export/hook is NOT one of the four
      members enumerated above.
