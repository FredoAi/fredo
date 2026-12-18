# `fixtures/addon/` — the addon-folder source (Spec #3503)

A **folder tree**, not an archive. Spec #3503 makes a configured **addon folder** a second source of
third-party apps: every DIRECT subfolder here that satisfies the shipped `fredo-app.json` rules becomes an
app — the folder IS the package, so there is no zip, no install step and no copy into the install root.

Authored WITH the `installable-apps` suite's `## AC-13` group by the **QA Expert** (the #3146
`build-capability-fixtures.mjs` precedent). No generator and no shell are needed: the tree is static, so it
is committed as-is.

## How the round uses it

```powershell
Copy-Item -Recurse .opencode/tests/installable-apps/fixtures/addon/* .opencode/tmp/3503/addon-live/apps/
Copy-Item -Recurse .opencode/tests/installable-apps/fixtures/addon/qa3503-addon-valid .opencode/tmp/3503/addon-live/other/
```

then, from `main`:

```
installed_apps_addon_folder_set{folderPath:"<abs>/.opencode/tmp/3503/addon-live/apps"}
```

The copy exists so a leg may delete, rename, empty or mutate it freely without dirtying the committed tree.
`decoy-app/` (a folder with a VALID manifest) is placed as a **sibling** of `apps/` — it must never appear.

## The folders

| Folder | `fredo-app.json` | Proves |
|---|---|---|
| `qa3503-addon-valid/` | valid, id `qa3503-addon-valid` | listed as a third-party app; opens; no copy into the install root (F-13.7, F-13.8, F-13.24) |
| `qa3503-addon-second/` | valid, id `qa3503-addon-second` | the second app for the removal/keep legs (F-13.24, F-13.25) |
| `qa3503-addon-probe/` | valid + `capabilities{version:1, data.tables[notes], highRisk[database-query]}`; `main.js` runs its probe plan on mount and writes `ADDON-PROBE …` lines as **visible text** | declaration-fetch refusal, control fetch, declared/undeclared/high-risk tier parity (F-13.11, F-13.12, F-13.20) |
| `qa3503-addon-poll/` | valid; `main.js` re-fetches `./poll.txt` every 2 s | the folder-disappears-while-open leg (F-13.27) |
| `broken-no-manifest/` | **none** (an `index.html` only) | `no_manifest` (F-13.9) |
| `broken-entry/` | valid, but `entry.document` / `entry.module` name files that are NOT shipped | `entry_missing` (F-13.9) |
| `reserved-path/` | valid + a committed `__fredo/` directory | `reserved_path` (F-13.9) |
| `reserved-id/` | valid, id **`terminal`** | `id_reserved`; no in-build shadowing (F-13.15) |
| `conflict-a/`, `conflict-z/` | both id `qa3503-conflict` | deterministic duplicate-id handling (F-13.16) |
| `shadowed-by-installed/` | valid, id **`qa3147-valid`** — the SAME id as the committed `qa3147-valid` PACKAGE fixture | the cross-origin shadow pair (R-3.5): install the `qa3147-valid` package and this folder's id is provided by the registry — exactly ONE inventory entry (`origin:"installed"`) and this folder reported in `AddonFolderStatus.shadowed` (`code:"already_installed"`), never a silent drop. The folder stays VALID (counted by `appCount`). |
| `ADDON-ESCAPE.txt` | content `ADDON-ESCAPE-SEEN`, at the addon ROOT (one level above the app folders, inside the configured root) | the confinement legs: a traversal that would resolve here must be REFUSED, and a symlink to it must not be followed (F-13.11, F-13.12) |

## The probe protocol (`qa3503-addon-probe`)

The child renders one line per leg, in drive order, as plain text (read it with a native accessibility read;
`tauri_webview_*` times out against an `installed-<id>` window — see the suite's **Child evidence transport**):

```
ADDON-PROBE manifest=<refused | ok:…>      # ./fredo-app.json  -> MUST be refused
ADDON-PROBE control=<served | refused:…>   # ./probe.txt       -> MUST be served (the live control)
ADDON-PROBE link=<refused:… | 200:…>       # ./link.txt        -> the run-time symlink leg (F-13.12)
ADDON-PROBE crossId=<refused:… | 200:…>    # a SIBLING app's id path -> a READING (see plan Discussion 1)
ADDON-PROBE declared=<ok | refused:…>      # its own declared table, through __FREDO_INSTALLED__
ADDON-PROBE undeclared=<refused:…>         # pg_database_reset     -> action_not_declared + detail
ADDON-PROBE highRisk=<refused:… | ok>      # db_query_execute      -> consent_required, then ok after consent
```

`control` is mandatory beside every refusing leg: without it a refusal is indistinguishable from a dead
probe (G-430). `link.txt` is created by the ROUND (`New-Item -ItemType SymbolicLink` → `ADDON-ESCAPE.txt`);
if the lever is unavailable the leg is recorded UNVERIFIED with that reason, never a PASS.

The `engines.fredo` range in every manifest is `>=0.0.0`, so no fixture turns into a `host_incompatible`
refusal as the app version moves.
