# companion-overlay — ST-1 executed mechanism probe (receipts)

> The committed record of ONE run of the ST-1 mechanism probe (Spec #3383). The gate evidence is
> `.opencode/tmp/3383/probe-report.md`; this file is the receipt set: the exact call sequence, the
> observed readings, and one screenshot per leg. It is a record of a run, not a QA verdict.
>
> **Run:** product code `a5dd1e6a` (`spec/3383` tip) · probe binary built into
> `.opencode/state/cargo-target` · Vite `:5174` via `dev-env.ps1 -Action WebviewOnly -Spec 3383
> -EnvId spec3383` · **product app DOWN** · foreground owner at launch = the opencode editor ·
> machine otherwise idle · display scale 1.0.
>
> **Gate result: the mechanism is NOT falsified.** Legs (a) (b) (c) (d) (e) read consistent with the
> plan; leg (f) is measured for the window geometry only, with the avatar half recorded as a NAMED
> instrument gap.

## Call sequence (exact)

```text
# 1. Frontend-only serving (the product app holds the llama cache DLLs and blocks the example link)
powershell -File .opencode/scripts/dev-env.ps1 -Action Down   -EnvId spec3383 -Spec 3383
powershell -File .opencode/scripts/dev-env.ps1 -Action WebviewOnly -Spec 3383 -EnvId spec3383
  → WEBVIEW-ONLY SERVING port=5174 pid=2140 ; READY (http=200; app NOT started)

# 2. Build the example WITH its application manifest (see "Vehicle defect")
powershell -File .opencode/tests/companion-overlay/fixtures/build-probe-example.ps1
  → EXITCODE=0 RESULT=OK

# 3. Stage the engine DLLs beside the example (REQUIRED before any run)
powershell -File .opencode/tests/companion-overlay/fixtures/stage-probe-runtime.ps1 -TargetDir .opencode/state/cargo-target/debug
  → STAGED=2 SKIPPED=13 MISSING=none RESULT=OK

# 4. The legs (each run is one process, one leg)
powershell -File .opencode/tests/companion-overlay/fixtures/run-probe.ps1 \
  -ExePath .opencode/state/cargo-target/debug/examples/overlay_probe.exe \
  -ProbeArgs "<leg args>" -OutDir .opencode/tmp/3383/<leg>

# 5. The real OS click (interactive / tracking), while the probe waits for it
powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Click -X 480 -Y 310

# 6. The focus control + the visible-window move
powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Foreground -ProcessName overlay_probe -TitleMatch "Fredo Overlay Probe Target"
powershell -File .opencode/tests/companion-overlay/fixtures/window-control.ps1 -Action Move -ProcessName overlay_probe -TitleMatch "Tauri App" -X 520 -Y 420

# 7. Native captures (no agent tool captures the desktop)
powershell -File .opencode/tests/companion-overlay/fixtures/capture-screen.ps1 -X 260 -Y 160 -Width 440 -Height 300 -OutDir <dir> -Prefix <p>
```

## Reading 1 — focus ownership (verbatim)

Control `--report` (overlay created `focused(false)` + `visible(false)`, **no action**):

```text
TARGET_FOCUS_EVENTS=Focused(true)@755ms
TARGET_FOCUSED_BEFORE=false   TARGET_FOCUSED_AFTER=false
OVERLAY_VISIBLE_BEFORE=false  OVERLAY_VISIBLE_AFTER=false
OVERLAY_FOCUSED_BEFORE=false  OVERLAY_FOCUSED_AFTER=false
FOREGROUND_BEFORE=none        FOREGROUND_AFTER=none
ACTION_CALL_MS=1159           ACTION_RETURNED_MS=1159
```

Subject `--show`:

```text
TARGET_FOCUS_EVENTS=Focused(true)@538ms
TARGET_FOCUSED_BEFORE=false   TARGET_FOCUSED_AFTER=false
OVERLAY_VISIBLE_BEFORE=true   OVERLAY_VISIBLE_AFTER=true
OVERLAY_FOCUSED_BEFORE=false  OVERLAY_FOCUSED_AFTER=false
FOREGROUND_BEFORE=none        FOREGROUND_AFTER=none
ACTION_CALL_MS=943            ACTION_RETURNED_MS=944
```

Reproduced identically on four `--show` runs (hold 9 s / 40 s / 45 s / 60 s).

**Discriminating control** (so "not focused" is not a foreground-lock artefact):

```text
window-control.ps1 -Action Foreground -ProcessName overlay_probe -TitleMatch "Fredo Overlay Probe Target"
→ TARGET_HWND=0x2F0DEC   FOREGROUND_IS_TARGET=True   RESULT=OK
```

**Leg (a): PASS** — `show()` does not move the OS foreground; the overlay is visible and **not**
focused; no Fredo window holds the foreground.
**Leg (b): PASS for the shipped `focused(false)`+`visible(false)` → `show()` path**; the
`visible(true)` creation variant has **no leg** in the vehicle (NAMED GAP).

Disclosed instrument semantics: for non-click legs the probe's `BEFORE` read is taken **after** the
action, so the before-show state is the `--report` control, not the `--show` run's `BEFORE` keys.

## Reading 2 — OS hit-testing with a REAL injected click (verbatim)

Same screen point both runs — `READY_FOR_CLICK 300,200,360,220`, `CLICK_AT 480,310`.

`--interactive` (`IGNORE_CURSOR_EVENTS=false`):

```text
CLICK_RECEIVED=overlay
CLICK_RESULT=overlay   CLICK_CHANNEL=scheme   CLICK_WAIT_MS=5759   CLICK_AT_MS=7266
OVERLAY_FOCUSED_BEFORE=false   OVERLAY_FOCUSED_AFTER=true
FOREGROUND_AFTER=companion-overlay;hwnd=HWND(0x540726);title=Tauri_App
harness: WINDOW_UNDER_CURSOR=0x540726 title=[Tauri App]   SENDINPUT_SENT=2 of 2
```

`--tracking` (`IGNORE_CURSOR_EVENTS=true`):

```text
CLICK_RECEIVED=target
CLICK_RESULT=target    CLICK_CHANNEL=scheme   CLICK_WAIT_MS=4272   CLICK_AT_MS=5777
OVERLAY_FOCUSED_BEFORE=false   OVERLAY_FOCUSED_AFTER=false
FOREGROUND_AFTER=none
harness: WINDOW_UNDER_CURSOR=0x8206AE title=[Fredo Overlay Probe Target]   SENDINPUT_SENT=2 of 2
```

**Leg (d): PASS.** The OS hit test follows the flag. **The overlay ships INTERACTIVE while the
companion is shown** (AC-2 needs the user to address a turn there and see the reply on that surface);
click-through is only a candidate where the surface must not own input. The flag reading alone is
`[structural]` and is not reported here as "click-through works".

## Leg (c) — flash

Cold run: `LOAD_STARTED_MS=565`, `PAINT_MS=unobserved`, window already `visible` at
`rect=300,200,360,220` while the screen at that rect showed **the editor** — the window painted
nothing (transparent), no white/opaque frame.
Warm runs: `LOAD_STARTED_MS≈606–639`, `PAINT_MS≈1449–1493`; `show()` at `≈943–1024 ms` → the window
is shown before the document finishes and is invisible (transparent) for that interval.

**Leg (c): PASS** — no white/unpainted frame. Residual disclosed: a visible-but-unpainted interval
exists (~0.4–0.5 s), invisible only because `transparent(true)` — the state ST-3's paint gate exists
to prevent. The painted body is **opaque** (the launcher's `--body-bg`), i.e. ST-4's body-paint
obligation is visibly un-done at ST-1.

## Leg (e) — `set_position` while visible (disclosed substitution)

The example has no show+move leg, so the move was issued by the harness on the visible window:

```text
BEFORE_RECT=300,200,360,220
CALL=SetWindowPos(hwnd,0,520,420,0,0,0x15)      # NOSIZE|NOZORDER|NOACTIVATE
AFTER_RECT=520,420,360,220        RESULT=OK
```

A 200-frame burst (≈45 ms cadence) spanning the move: painted at the old rect before, painted at the
new rect after, nothing left behind, **no white/opaque frame in the sampled set**.
**PASS (disclosed)** — `SetWindowPos` is the same Win32 operation `set_position` performs, but it is
not the seam's `position()`, and the transient frame is sampled, not exhaustive.

## Leg (f) — seat-derived origin

Measured: `--rect 300 200 360 220` → harness `rect=300,200,360,220` (physical px, scale 1.0); move
to `520,420` reads back exactly `520,420,360,220`. The seam's `position`/`inner_size` are exact — no
offset. Double-offset discriminator: a `rect.origin + anchor` origin with the target at `(80,80)` and
anchor `(120,80)` would read `(200,160)`, i.e. `(100,40)` off the requested `(300,200)`; the measured
origin equals the request.
**PASS for the window geometry.** The avatar-landing half is a **NAMED GAP**: `?view=overlay` has no
route yet (ST-4), so the overlay renders the launcher and there is no away-seat avatar to measure.
ST-3 owns the seat arithmetic; F-1/F-3 own the avatar-position reading.

## Screenshots (this run)

Each file is committed beside this document under `probe/`. Named in prose without an extension
(G-104); the exact file names:

```text
probe/unpainted-visible.png   visible window at 300,200,360,220 painting NOTHING (editor shows through) — leg (c) cold
probe/painted-overlay.png     the same box after PAINT: the styled Fredo bundle (launcher) inside 360x220 — leg (c)/(f)
probe/before-move.png         overlay painted at 300,200 over the probe target — leg (e) before
probe/moved-painted.png       overlay painted at 520,420 after the harness move, nothing left behind — leg (e) after
```

## Vehicle defect (found here; link-only repair)

`cargo build --example overlay_probe` yields a binary that cannot load:
`EXITCODE=-1073741511` (`0xC0000139 STATUS_ENTRYPOINT_NOT_FOUND`) — it dies before `main()`, so not
even the argument-refusal path prints.

Cause: `tauri-build` emits the Common-Controls v6 assembly dependency via `cargo:rustc-link-arg-bins`
(**bins only**). An `--example` target links without it, so the loader resolves `comctl32.dll` to the
legacy v5.82 in System32, which does not export `TaskDialogIndirect` (imported by `tao`/`rfd`).

Evidence: `fredo.exe --version` prints `fredo 0.2.5` on the same DLL set; a PE import/export diff over
17 images finds no missing symbol in the engine chain; `System32\comctl32.dll` lacks
`TaskDialogIndirect`; adding `/MANIFEST:EMBED` + `/MANIFESTINPUT:<v6 manifest>` makes the binary run.

Repair (committed, no product change): `fixtures/overlay-probe.manifest` +
`fixtures/build-probe-example.ps1` (`cargo rustc --example overlay_probe -- -C
link-arg=/MANIFEST:EMBED -C link-arg=/MANIFESTINPUT:<manifest>`).

**Recommendation:** ST-1's vehicle should ship runnable — either the developer adds
`cargo:rustc-link-arg-examples` for the same manifest, or this build fixture is the sanctioned step.

## Also noticed

- `stage-probe-runtime.ps1`'s header documents `cargo-isolated.ps1 -Verb run …`; `run` is **not** in
  that wrapper's closed verb set (`check|clippy|test|nextest|build`) — the documented command is
  refused.
- `window-control.ps1` can *set* the foreground but cannot *name* the foreign foreground owner; run
  conditions had to be read off a native capture.
