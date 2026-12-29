# companion-overlay-retirement — Smoke

Standard smoke cases every feature's `smoke.md` starts from, adapted to a **static retirement**
slice (Issue #3563 — the superseded #3383 `companion-overlay` window class). There is no app to
boot: the slice deletes a window class and re-cuts the capability surface, so the smoke is the
build + the guard census, not a rendered window.

- [ ] S-1: **The app still builds** — `powershell -File .opencode/scripts/run-exitcode.ps1
  -Command "powershell -File .opencode/scripts/cargo-isolated.ps1 -Verb check"` prints `EXITCODE=0`
  and zero warnings. (A deleted module still referenced, or a stale `use
  crate::infrastructure::companion_overlay::…` import, fails here.)
- [ ] S-2: **The UI still typechecks and builds** —
  `powershell -File .opencode/scripts/run-exitcode.ps1 -Command "pnpm --filter @fredo/ui build"`
  prints `EXITCODE=0`.
- [ ] S-3: **The class's surfaces are gone** — Q-1 (three `Test-Path` readings `False`, the UI
  directory absent, the capability listing = four files).
- [ ] S-4: **No retired token in production source** — Q-8 (five roots, `HITS: 0`,
  `EXITCODE=0`).
- [ ] S-5: **The shipped capability surface is intact** — the four capability files present,
  `installed-app-commands.json` carries the ordered eight-entry named companion-host set,
  `app-commands.json` targets `["main","terminal","doom","app-*"]` (Q-6).
