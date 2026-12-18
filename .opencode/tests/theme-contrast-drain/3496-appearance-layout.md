# theme-contrast-drain — #3496 Appearance + Layout extension

> Extension of the **theme-contrast-drain** feature domain for pipeline feature **#3496**. This
> domain owns the per-control contrast drain of Settings → Layout (and Database). The redesign
> moves Zone gap / Activation chord behind the Advanced disclosure and re-skins the section, so the
> drained controls (F-4/F-5) must be re-read at their NEW state and stay legible. Row ids
> `CD3496-n` are PROVISIONAL (G-549).
>
> Rows map to the `## QA Expert` QA Plan in `.opencode/tmp/3496/triage.md`. Owning sub-tasks: ST3
> (Layout section), ST4 (Layout editor).
>
> **Verification policy: live** — computed-style reads on the served tree at the `Tested commit:`,
> presets dark `classic` and `light-default` plus a custom accent.

## Re-drain at the new state (ST3, ST4)

- [ ] **CD3496-1 (L1.2 / ST3) — gap / chord legible after the move under Advanced.** Activate
      `layout-advanced-trigger`, then read the computed label + border/border-like contrast of
      `layout-gap-input` and `layout-chord-select`, and their resets, in dark and light.
      **Expected:** label ≥ 4.5:1, non-text UI ≥ 3:1; enabled ≠ disabled treatment is still visible.
      **fails if:** a control drops below its floor at the new state or the enabled/disabled
      treatments converge.
- [ ] **CD3496-2 (L1.4/L1.5/L1.6/L1.7 / ST3) — the new states are legible.** Read the copy of
      `layout-list-empty`, `layout-settings-loading` (skeleton) and `layout-settings-load-error`,
      and the shared destructive confirm's consequence + Cancel.
      **Expected:** each string ≥ 4.5:1 on its surface in both presets; the skeleton is a real
      surface, not transparent.
      **Error-copy reading (OWED this round — the arm is reachable for the first time):** the
      `layout-settings-load-error` copy could not be rendered before the read-failure channel
      shipped, so its contrast was never read. Set the read lever
      `window.__fredoForceFailSettingRead` (`SETTINGS_READ_FAIL_GLOBAL`) to a non-empty string,
      PROBE it landed, re-mount Settings → Layout so `layout-settings-load-error` renders, then
      read the computed colour of its title + detail text against the card surface at that state
      in dark AND light (≥ 4.5:1) — alongside the skeleton/empty halves named above. Clear the
      lever after the read (isolation, G-532).
      **fails if:** an error/empty string is below floor, the skeleton paints transparent, or the
      error-copy reading is omitted on the ground that the arm is unreachable.
- [ ] **CD3496-3 (L1.9 / ST4) — editor chrome legible on the shared patterns.** Read the editor's
      error line, labels and controls.
      **Expected:** ≥ floors in both presets; the error line is not the pre-redesign 1.08:1-class
      offender.
      **fails if:** a control/label is below its floor.

## Regression

- [ ] **CD3496-R1 (AC5) — drained rows re-pointed, verdicts preserved.** `functional.md` F-4/F-5
      are re-read at the new (Advanced) state; their prior PASS verdicts are preserved as history.
      **fails if:** F-4/F-5 are deleted or their subject is silently changed.
