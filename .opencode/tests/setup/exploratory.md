# setup — Exploratory

> Unscripted edge/failure probes for the Fredo Setup surface RETIREMENT (Spec #3468 — the
> standalone app, launcher tile, Settings → Fredo Setup section and in-app `SetupWizard` are
> removed) and the kept CLI/backend setup flow.
> A confirmed finding **promotes** to `functional.md` (with the origin note). Live policy.

## E-1 — First-launch chrome with no wizard

- [ ] E-1: Probe a first launch on a wiped/fresh store (settings reset lever) — does the idle
      desktop/launcher chrome (notch + avatar + command bar + ticks + grid) render correctly with
      NO wizard auto-opened, and does it stay correct after ≥10 s idle? Any auto-open, blank
      surface, or console error is a finding.

## E-2 — Tile open while the launcher is in each engagement state

- [ ] E-2: Probe the grid from the resting, engaged, and query-filtered states, and with another
      feature window already open. Is a `Fredo Setup` tile absent in every state with the 5
      surviving showable tiles intact and no duplicate window, lost focus, or clipped surface?
      Any `Fredo Setup` tile or wizard window is a finding.

## E-3 — Settings has no Fredo Setup section

- [ ] E-3: Probe Settings with another section active and a feature window open. Is the
      `plugin-setup` nav item / `Fredo Setup` label absent and no `SetupWizard` rendered, with the
      9 surviving static sections switching cleanly back and forth? Any duplicate, stale, or blank
      surface is a finding.

## E-4 — CLI/companion `open-app setup`

- [ ] E-4: Probe `fredo open-app setup` / companion `open setup` on a booted env. The `setup` id
      is retired (#3468), so this must resolve unknown and open nothing (no Fredo Setup window or
      wizard on any path). Any window opened by the retired id is a finding.

## E-5 — Reload / re-theme stability

- [ ] E-5: Probe repeated `Ctrl+R`, light↔dark switches, and reduced-motion while the surviving
      tiles are visible and a feature window is open. Do the tiles and window re-render
      token-native with no stale color, no clip, and no console error? Any regression is a finding.

## #3198 probes — version gate / plugin install / retired env writer

> Seeded at triage for Spec #3198. Unscripted probes beyond F-9..F-22. A confirmed finding
> PROMOTES to `functional.md` (keep the origin note).

- [ ] E-6: **Version-string shapes.** Point the gate at a shim whose `--version` prints
      `v2.0.0`, `opencode 2.4.1`, a bare `2`, and a two-line banner + version. Does
      `parse_major()` read every shape the constant's contract claims ("first semver-ish
      token, stdout+stderr")? A shape the parser cannot read, or a wrong major, promotes to
      F-9/F-11. **Lever:** write each shape's `opencode.cmd` into its own directory under
      `.opencode/tmp/3198/` and reach the gate with
      `powershell -File .opencode/scripts/setup-version-shim.ps1 -Mode Cli -ShimDir <that dir>
      -Args "--check"` — the forwarder drops the installed binaries, and the drive gate is the
      product's own `binary_path` resolving inside your shim dir (see F-9), so a shape probe is
      never confounded by a real `opencode.exe`. Never name a shim `opencode.exe`: a `.cmd`
      renamed `.exe` is not a PE image and `CreateProcessW` refuses it (round-2 Fix Plan, L-1).
- [ ] E-7: **Half-retired variable set.** With only `OPENCODE_OTLP_PROTOCOL=grpc` still set
      (the other two removed by the user), boot + install + run a session. Does setup stay
      green, and does the session still land in `telemetry_spans`? A setup that re-writes the
      missing variables (or a session that stops capturing) is a finding (F-16/F-17).
- [ ] E-8: **Install destination is a file, not a dir / dangling case.** Replace
      `~\.config\opencode\plugins\fredo.js` with a directory of the same name, then run
      `--install-plugin`. Is the failure loud and cause-naming (no silent skip, no partial
      write)? A silent success promotes to F-14. **Non-destructive shape first (G-462):** the
      destination is a *derived* file (its bytes are `apps/opencode-plugin/dist/index.js`), so the
      pre-state to record is the file's hash — never a user-authored file — and it is restored by
      re-running `fredo setup --install-plugin` (a real write, since the directory made it absent)
      with no data loss. Restore the file afterwards either way.
