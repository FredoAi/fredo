# `fixtures/addon/` — the addon-folder source (Spec #3503)

A **folder tree**, not an archive. Spec #3503 makes a configured **addon folder** a second source of
third-party apps: every DIRECT subfolder here that satisfies the shipped `fredo-app.json` rules becomes an
app — the folder IS the package, so there is no zip, no install step and no copy into the install root.

Authored WITH the `installable-apps` suite's `## AC-13` group by the **QA Expert** (the #3146
`build-capability-fixtures.mjs` precedent). No generator and no shell are needed: the tree is static, so it
is committed as-is.

**Every `fredo-app.json` here is a valid package per the SHIPPED discovery rules** — and the rule the claim
rests on is stated so it can be CHECKED, not merely asserted: the field rules in
`.opencode/tests/installable-apps/README.md:107-117`, including **`description` ≤ 280 characters**
(`apps/tauri/src-tauri/src/applications/installed_apps/manifest.rs:118`, enforced by `chars().count()` at
`:490-496`). `description` is validated LAST in the parse (`:487`), so a refusal that names the description
proves every earlier field of that manifest already passed. Exactly ONE folder here breaks the rule, and it
breaks it **deliberately**: `bad-field/` (FIX-6a). `functional.md` **F-13.35** reads the committed tree's
validity directly (the configured folder points at a copy of this tree and the invalid set is asserted by
SET-EQUALITY), so a fixture that silently drifts invalid reddens at suite entry instead of burning a live round.

## The intended discovery result (assert SET-EQUALITY, never a count)

Over the committed tree, `installed_apps_addon_folder_set` must read **`appCount: 7`** and an
`invalidFolders` set **equal to exactly these five** (folder → code), in folder-name ascending order:

| Folder | Code |
|---|---|
| `bad-field` | `manifest_invalid_field` |
| `broken-entry` | `entry_missing` |
| `broken-no-manifest` | `no_manifest` |
| `reserved-id` | `id_reserved` |
| `reserved-path` | `reserved_path` |

An OPEN-ENDED "one row per invalid folder … plus one of the frozen 22 codes" is satisfied by an extra invalid
folder (that is the round-1 defect this note closes, G-520): name the folders AND their codes, or the row
cannot detect a fixture that became invalid. `qa3503-addon-probe` and `shadowed-by-installed` are VALID and
must be ABSENT from `invalidFolders`.

## How the round uses it

```powershell
Copy-Item -Recurse .opencode/tests/installable-apps/fixtures/addon/* .opencode/tmp/3503/addon-root/
Copy-Item -Recurse .opencode/tests/installable-apps/fixtures/addon/qa3503-addon-valid .opencode/tmp/3503/addon-other/
```

then, from `main`:

```
installed_apps_addon_folder_set{folderPath:"<abs>/.opencode/tmp/3503/addon-root"}
```

**The live copy ROOT is the ROUND's own choice.** Round 1 used `.opencode/tmp/3503/addon-root` (a copy of
this tree) plus `.opencode/tmp/3503/addon-other` (one valid app) for the change leg; the pre-fix plan text
named `addon-live/apps`. Either path is fine: what every row depends on is that the configured folder is a
**COPY** of the committed tree, so a leg may mutate it freely without dirtying the committed tree.
`decoy-app/` (a folder with a VALID manifest) is placed as a **sibling** of that copy root — it must never appear.

**Mutating the live copy — the levers the TESTER actually holds (round 1's F-3).** The tester's sandbox
matches the typed command STRING (never a file), so the sanctioned spelling puts the `.opencode/` PATH FIRST:
`Remove-Item .opencode/tmp/3503/<path> -Recurse`, `Copy-Item <src> .opencode/tmp/3503/<path>`,
`Set-Content .opencode/tmp/3503/<path> …`, `New-Item .opencode/tmp/3503/<path> -ItemType Directory`.
`Rename-Item` is genuinely ABSENT — use `Copy-Item` + `Remove-Item`, or the **configured-folder** lever
(point the addon folder at a different root), which needs no filesystem verb at all. A row must not be
re-cut to dodge a lever the round holds; probe once before declaring a lever absent (a resource-pattern rule
reaches a running session on its next attempt, #3356).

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
| `bad-field/` | **deliberately INVALID**: a 316-char `description` past the shipped 280-char cap (`manifest.rs:118`); every other field — and `index.html`/`main.js` — is valid | `manifest_invalid_field` (F-13.9, F-13.35); keeps that code's folder-context refusal sentence live-verified (FIX-6a) |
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
probe (G-430). `link.txt` is created by the ROUND (`New-Item .opencode/tmp/3503/<path> -ItemType SymbolicLink`
→ `ADDON-ESCAPE.txt`; the SANCTIONED spelling puts the `.opencode/` path first); if the lever is unavailable
on that tree — record the attempt verbatim — the leg is recorded UNVERIFIED with that reason, never a PASS.

The `engines.fredo` range in every manifest is `>=0.0.0`, so no fixture turns into a `host_incompatible`
refusal as the app version moves.
