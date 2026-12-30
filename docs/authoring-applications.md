# Building a Fredo application

This guide is for a developer who wants to build an application that installs into Fredo and runs in
its own window. It states what your application may rely on, what it may not, what each capability
grants, how to declare your own data, and what a third-party app cannot do.

It describes the **authoring kit**: two generated packages — a theme package and an authoring
surface — plus this document. The kit is made of committed, generated files you can copy and run.
There is no registry: nothing here is installed from a package registry, and no command in this
guide downloads anything. <!-- claim:C-01 -->

You need Node.js to run the kit's two commands. They use only Node's built-in modules, so no other
toolchain and no dependency install is needed. <!-- claim:C-02 -->

> **Where the kit lives.** The kit is three items **in the Fredo repository**,
> `https://github.com/FredoAi/fredo`: the `packages/fredo-theme/` package directory, the
> `packages/fredo-authoring/` package directory, and this guide, `docs/authoring-applications.md`.
> There is no registry, so obtaining the kit means taking those three items from that repository —
> clone it, or download its archive
> (`https://github.com/FredoAi/fredo/archive/refs/heads/main.tar.gz`) and extract them — and putting
> them in one folder, which is `<kit>` for every command below. Acquiring the kit is a one-time copy:
> it is not running a step against a checkout, and the six steps below still need none.
> <!-- claim:C-59 -->

---

## Build and load your first application

The six steps below are the whole documented path. Every command names a file under `<kit>` or a
path inside your own working folder; no step needs a Fredo source checkout. <!-- claim:C-03 -->

### S1-help — confirm the kit runs with no install

```
node <kit>/fredo-authoring/bin/fredo-app.mjs --help
```

Expected: exit code `0`, with usage that lists exactly two verbs, `check` and `pack`. There is no
`init`, `new` or `scaffold` verb: the kit validates and packs, it never writes an application for
you. <!-- claim:C-04 -->

### S2-author — write your application, then vendor the theme

Create three files in `my-app/`; a minimal pair is below. Then copy the published theme into your
application so that it becomes part of the package:

```
node --eval "require('node:fs').cpSync('<kit>/fredo-theme/dist', 'my-app/vendor/fredo-theme', { recursive: true })"
```

Copy the **contents** of `fredo-theme/dist/` into `my-app/vendor/fredo-theme/`, and import the theme
only by that relative path:

```js
// my-app/main.js
import { cssVar } from './vendor/fredo-theme/index.mjs';

export function mount(ctx) {
  const panel = document.createElement('section');
  panel.style.background = cssVar('bg.surface');
  panel.style.color = cssVar('fg.default');
  panel.style.border = '1px solid ' + cssVar('border.default');
  panel.textContent = 'Hello from ' + ctx.appId;
  ctx.root.appendChild(panel);
}
```

```html
<!-- my-app/index.html -->
<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>My application</title></head>
  <body></body>
</html>
```

```json
{
  "manifestVersion": 1,
  "id": "com-example-my-app",
  "displayName": "My application",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.1.0" },
  "entry": { "document": "index.html", "module": "main.js" }
}
```

**Why vendoring, and not a package import.** A published file becomes reachable at runtime only by
being **part of the installed package**: the host's `fredoapp` handler serves a file only when the
install record pins it, so a file outside your package has no URL. A bare package specifier has no
meaning in the child document — there is no bundler, no import map and no registry resolution, and the
document's own script policy admits only same-origin files. `vendor/` is the only shape that works,
and `pack` archives it like any other file. <!-- claim:C-05 -->

### S3-check — validate before you package

```
node <kit>/fredo-authoring/bin/fredo-app.mjs check my-app --fredo <your Fredo version> --json
```

Expected: exit code `0` and a JSON document whose `violations` array is empty. On a violation the
command prints one record per problem — `{ "code", "field"?, "detail" }` — using the same refusal
codes the product uses, and exits non-zero. `field` is the exact dotted path of the manifest value
that broke a rule. <!-- claim:C-06 -->

The document carries `valid` (a boolean), `violations` (the refusal records) and `notChecked` (the
rules this run could not perform). <!-- claim:C-63 -->

Without `--fredo`, the `engines.fredo` range is **not** checked — the command says so in
`notChecked`; a package whose range excludes your Fredo therefore passes `check` unless you pass the
flag. <!-- claim:C-64 -->

### S4-pack — produce the package, twice

```
node <kit>/fredo-authoring/bin/fredo-app.mjs pack my-app --out out/my-app.zip
node <kit>/fredo-authoring/bin/fredo-app.mjs pack my-app --out out/my-app-b.zip
```

`pack` validates first, so a package the product would refuse is never emitted. The archive is
deterministic: the same input produces byte-identical bytes, so the two packs must report the same
SHA-256 digest. Use a **second path** for the second pack; re-writing `out/my-app.zip` after you have
measured it replaces the artifact you measured. <!-- claim:C-07 -->

### S5-install — install through the normal path

S5 assumes a **running Fredo** — the build you targeted with `engines.fredo`. There is no
command-line install; the install path exists only inside the app. <!-- claim:C-65 -->

Open **Settings → Third-party apps**, choose **Install application package…**, and acknowledge the
third-party insecurity warning. Fredo then runs an advisory companion security check on the package
you pick (`out/my-app.zip` — the native picker opens once) and shows a brief report before you
decide: the result as a text word (`Pass` or `Not pass`, or `Could not complete` when the check could
not run — never a pass), plain-language findings, and a legend stating this is only a small-model
security check, not a guarantee or a full audit, and that the install decision is yours. The report
is advisory and never blocks an install: choose **Install** to continue (the same package is
installed, with no second picker) or **Don't install** to stop with nothing installed. A valid
package shows the success strip, appears on the launcher's **Third-party apps** shelf, and opens in
its own window with your UI painted inside it. This is the same install path any user takes; there
is no author-only install. <!-- claim:C-08 -->

### S6-specifiers — confirm the package is self-contained

Every `import` and `export … from` in your application must be a **relative** path that resolves to
a file inside the package — including `./vendor/fredo-theme/index.mjs`. Relative imports of files
you ship are fine; imports of host-internal modules and bare package names are not, and a package
that uses them fails to load. <!-- claim:C-09 -->

Run the check:

```
node <kit>/fredo-authoring/bin/fredo-app.mjs check my-app --specifiers --json
```

Expected: exit code `0` and a JSON document whose `specifiers` object is
`{ "ok": true, "imports": [ … ], "problems": [] }`. On a problem it exits `1`, and each entry in
`specifiers.problems` names a `file`, a `specifier`, and one of three kinds —
`specifier_not_relative` (a bare package name or host-internal alias), `specifier_unresolved` (a
relative path with no file behind it), or `specifier_host_internal` (the source names a
host-internal shape). <!-- claim:C-66 -->

---

## 1. What your application may rely on

The published surface is small by design. These are the things that will not change under you while
the major version is `1`. <!-- claim:C-61 -->

### 1.1 The package artifact

A package is a **zip** with `fredo-app.json` at the archive root. `entry.document` and `entry.module`
are relative POSIX paths naming files the zip carries. The path segment `__fredo/` is reserved for
the host and may not appear in your archive. <!-- claim:C-10 -->

Inside the reserved `__fredo/` host surface the host serves the bootstrap (`/__fredo/bootstrap.js`)
and, since Spec #3244, a bounded **outline uplink** (`/__fredo/beacon`): while a companion turn is in
flight the host may `eval` a reporter into your document, which loads a same-origin sub-resource
carrying a text-only outline of your current screen so Fredo can read it. This is host-driven and
needs **no cooperation from your application** — you declare nothing and install nothing for it — and
it is permitted by the document's existing policy (`img-src 'self'`). The reserved segment is still
host-owned in both directions: your archive may not claim `__fredo/`, and the uplink is granted by no
command and no capability.

`fredo-app.json` has exactly eight top-level keys: `manifestVersion`, `id`, `displayName`,
`version`, `engines`, `entry`, `description`, `capabilities`. Any other key is refused. An optional
value you do not use is an **absent key**, never `null`. <!-- claim:C-11 -->

`description` is optional in the schema, but it is how Fredo understands your application: the
companion reads it (together with the current screen) to work in an application it was never taught.
An application that declares no description still installs and still opens — a missing description is
**not** one of the refusals in section 7 — but Fredo's companion cannot work inside it until it
declares one.

| Key | Rule |
|---|---|
| `manifestVersion` | `1`, `2`, `3` or `4` — this build accepts all four; `2` adds the `capabilities.orderActions` declaration block, `3` adds its optional `hostAction` routing key (section 3.1), and `4` adds the `capabilities.localBackend` declaration (section 3.2) |
| `id` | lowercase letters, digits and hyphens — **no dots**; at most 96 characters; the id becomes part of your window's label; not one of Fredo's in-build application ids |
| `displayName` | 1–64 characters |
| `version` | SemVer 2.0.0, with no `v` prefix |
| `engines.fredo` | a SemVer **range** string such as `">=0.1.0"`; `"*"` and an empty string are refused |
| `entry.document` | relative POSIX path ending `.html` |
| `entry.module` | relative POSIX path ending `.js` |
| `description` | optional in the schema, at most 280 characters — Fredo reads it to understand what your application is for; one that declares none cannot be worked in by Fredo's companion |
| `capabilities` | optional; see section 3 |

These seven ids belong to Fredo and are refused as `id_reserved`: `wireframe`, `terminal`,
`mission-monitor`, `database-client`, `theming`, `settings`, `dev-mode`. <!-- claim:C-67 -->

### 1.2 The child document and the mount contract

The host serves your `entry.document`, injects its own bootstrap and its theme stylesheet, writes the
theme's CSS custom properties onto `document.documentElement`, creates the root element
`[data-testid="installed-app-root"]`, loads `entry.module` with a dynamic `import()`, and calls its
exported `mount(ctx)`. There is no `unmount`: closing the window destroys the document, and that
destruction is how your application stops. <!-- claim:C-12 -->

`ctx` has four fields: `appId`, `version`, `theme`, and `root` (the root element). `mount` may
return a promise; the host keeps the loading panel visible until it settles. <!-- claim:C-13 -->

### 1.3 The one call route

`window.__FREDO_INSTALLED__` carries `appId`, `version`, `theme` and an `invoke(action, args)`
function. `invoke` is the only way your application reaches the backend, and its first argument is an
**action name**, never a command name. The host decides the call against your package's declared
capabilities; you cannot name a command directly. <!-- claim:C-14 -->

The dispatchable actions, in the order the host lists them, are:

```
application_data_read      application_data_write     application_data_delete
application_data_declare   db_query_execute           db_result_page
pg_database_reset          spawn_terminal_session
```

The list is closed. Anything not in it is refused as `action_not_grantable`, and an action whose
capability your package did not declare is refused as `action_not_declared`. <!-- claim:C-15 -->

A declared local backend (section 3.2) is **not** an action in this list: your window cannot start,
stop or restart it, and declaring one adds nothing to the eight actions above.

A refused call rejects with a typed refusal carrying one of six codes: `action_not_declared`,
`action_not_grantable`, `consent_required`, `scope_denied`, `caller_unknown`, `app_not_installed`.
The `capability` field is present only when the refusal concerns a capability. <!-- claim:C-16 -->

### 1.4 Colour: names, never values

Every colour your application paints is a CSS custom property that the host writes onto your
document's root, before your code runs. Your application writes the **name**; the host supplies the
**value**. Light and dark appearances are different values of the same names, so an application that
writes names once follows both. <!-- claim:C-17 -->

A theme change updates those properties in an open window without reloading it — including a
third-party app framed in a Fredo-app window, where the change reaches the framed document live
through the host→frame relay (a `window.postMessage` exchange from the host bundle document to the
framed `fredoapp` document). `ctx.theme` is a **mount-time snapshot**; the live colour state is the
CSS variables. Do not paint from `ctx.theme`. <!-- claim:C-18 -->

The kit's `cssVar(name)` returns the CSS `var()` expression for a token name, or the published
`color-mix()` expression for the five name-only aliases. `theme.css` is a convenience stylesheet of
the same references; including it is optional, because the values are already on your document.
<!-- claim:C-19 -->

The published token names, their CSS variables or expressions, and their classes (see section 5 for
the table and the class legend) are the whole colour contract. Names may be **added** within major
`1`; none is renamed, removed or re-pointed. <!-- claim:C-20 -->

### 1.5 Which Fredo your package targets

`engines.fredo` is a SemVer range checked against the running Fredo's version — the crate version the
build stamps, which is the same string a packaged release carries. Declare the range you have tested
against. <!-- claim:C-21 -->

### 1.6 The addon folder — the second way in

Your application can also be **read from a folder** instead of installed as a package (Spec #3503):
the user points Fredo at an **addon folder** in Settings, and every app folder directly inside it is
read in place — no archive, no copy into Fredo's install root, and nothing for you to build. The
rules that matter to you as an author:

- **Your identity is the `id` in your `fredo-app.json`.** A folder app is discovered and listed under
  the `id` its manifest declares, exactly as a package is; the folder's own name is not the identity.
- **Only the addon folder's DIRECT subfolders are read.** Fredo reads each one's `fredo-app.json` and
  checks that its two entry files exist — it never recurses into a sub-subfolder looking for more
  apps, never follows a symlinked subfolder, and never reads outside the configured folder. Put each
  app in its own folder directly inside the addon folder.
- **A reserved id is refused, and the app is not listed.** A folder declaring one of Fredo's seven
  in-build application ids (section 1.1) is refused with `id_reserved` and left out of the list, so a
  folder app can never shadow or override an app Fredo ships with.
- **A folder app is third-party on exactly the same terms as a package.** It is served only from its
  own folder inside the addon folder, it must declare what it needs and is refused the rest until the
  user allows it, its `installed-<id>` window is a Fredo-bundle host route framing its `fredoapp`
  document with the ordered eight-entry named companion-host permission set that the framed document
  shares (everything outside that named set stays ACL-refused), and opening it presents the same
  third-party insecurity warning and recorded acknowledgement a package does. **Reading from a folder
  grants it no more reach than an installed package.**

**The trust premise, stated plainly.** A folder you choose is **user-managed**: the app's bytes are
yours and the user is their author, so there is **no whole-file hash pin for the app's own files —
and none is claimed**. The per-file SHA-256 record that applies to the package source does not apply
here — with ONE exception (Spec #3504): a folder-sourced app's declaration (`fredo-app.json`) is
pinned when the user grants it `high-risk.local-backend` (section 3.2). Fredo records the SHA-256 of
your `fredo-app.json` bytes in `<app_data_dir>/installed-apps-declaration-pins.json` at consent
grant, verifies that digest on every read of the declaration while a pin is recorded — a mismatch is
refused `integrity_mismatch` and grants zero reach — and drops the pin when the user revokes the
capability; a later grant re-pins the current bytes. What does apply is stated as what Fredo does:
confinement to the app's own folder (the relative-traversal rule — a request is served only when its
**own** path resolves, with no traversal, to a regular file inside that app's own folder, and the
app's own `fredo-app.json` is never served), single-root resolution (app folders are read from the
configured folder only), and a declaration that is re-read and re-validated at every surface and
**fails closed to zero reach** when it cannot be read. This is **not** per-caller isolation and none
is claimed: the serve handler is id-keyed, so a same-origin request naming *another* app id resolves
to *that* app's own files — the same shared-origin model a package has.

---

## 2. What your application may not rely on

Fredo's internal modules are not part of the contract. This list is a promise: none of these is
published, and none will be kept stable for a package. An application that imports one does not load.
<!-- claim:C-22 -->

| Not published | What it is | What happens if you import it |
|---|---|---|
| `FredoApplicationClass` and its field names | the base class Fredo's own in-window applications extend | the module is not served, so the import rejects and the host renders its failure panel instead of your UI |
| `registerApplication()` | the seam that registers an in-build application with the host | same: not served, the import rejects, no application UI |
| `@/shared/*` imports (the row store and stream internals) | Fredo's frontend module aliases | same: the alias does not resolve in your package, the import rejects |
| the ingest classifier's row shapes | the internal typed rows Fredo derives from agent telemetry | not a package surface; nothing in the installed-application tier exposes it |
| the `application_data_*` command signatures and the caller-supplied `applicationId` | the internal command surface | you do not call commands at all; you call the actions in section 1.3 and the host derives your identity from your window |
| the keyboard and navigation surface | the host window's own interaction surface | a third-party app cannot join it (section 6) |

These are enforced by the load path, not by a warning: each of the three import shapes above is a
package that fails to load. <!-- claim:C-23 -->

---

## 3. Capabilities — what you can declare, and what each grants

A third-party app declares **capabilities**, never backend commands. Capabilities live in the
optional `capabilities` object of `fredo-app.json`: <!-- claim:C-62 -->

```json
{
  "capabilities": {
    "version": 1,
    "data": {
      "tables": [
        { "name": "notes", "primaryKey": ["id"],
          "columns": [
            { "name": "id", "type": "TEXT", "nullable": false, "owner": "application" },
            { "name": "body", "type": "TEXT", "nullable": true, "owner": "application" }
          ] }
      ]
    },
    "highRisk": []
  }
}
```

`capabilities.version` is the capability-contract major; this Fredo implements `1`. A different
major is refused at install rather than ignored, because a declaration this build does not understand
must never look accepted. <!-- claim:C-24 -->

**Absent means zero reach.** If your manifest has no `capabilities` key, your application reaches
nothing — there is no permissive default. <!-- claim:C-25 -->

| Capability id | What it grants, in user terms | Consent |
|---|---|---|
| `data.tables` | read, write, delete and declare the application's **own declared tables** — declared by including a `data` object with your table declarations | no separate consent: installing the package is the review |
| `high-risk.database-query` | run SQL against the user's own configured database connections, through the database actions | required, per application |
| `high-risk.database-reset` | re-initialise Fredo's database — a destructive reset | required, per application |
| `high-risk.process-spawn` | start a terminal session on the user's machine | required, per application |
| `high-risk.local-backend` | run the application's own declared local backend — a program from the application's package — on this computer while the app is open, reachable only from the app's own window on loopback | required, per application |

<!-- claim:C-26 -->

A high-risk capability that is declared but not consented to is refused at call time as
`consent_required`; the grant is per application and re-read on every call. A grant to one
application never enables another. <!-- claim:C-27 --> `high-risk.local-backend` is the exception
to *at call time*: its gate is at start — an application declaring it opens in the
`consent_required` state with no backend running until the user allows it for that application
(section 3.2).

Your package can never add an action. There is no capability that installs a package, opens a window,
grants consent, changes settings or creates a window — those are the user's actions, not an
application's. <!-- claim:C-28 -->

**The one capability that lets your application write files is the declared local backend — and the manifest pin is already in place (Spec #3504).** The actions available to you are still the eight in section 1.3, and `data.tables` writes rows into your own declared tables, not files; the one program Fredo runs for your application is its declared local backend (section 3.2), and that program runs as the user, with the user's own OS privileges, and there is no OS sandbox. Your declaration is trusted at all only because Fredo writes it — `<id>/manifest.json` is produced by the host during the install, not by your package — and the files you ship are recorded separately, as per-file SHA-256 digests. That is why the manifest-integrity precondition was met in the same change that added the local backend: for a package, `record.json` carries `manifestSha256` (the SHA-256 of the canonical `manifest.json` bytes) and the manifest digest is verified before the manifest is read (verify-then-parse over one buffer; a mismatch is `integrity_mismatch`); for a folder-sourced app, `fredo-app.json` is pinned at consent grant in `installed-apps-declaration-pins.json` and verified on every declaration read while the pin is recorded. The rule still holds for anything later: a future capability that lets a third-party app **write files** — a general file or asset capability, a writable resource directory, a per-app cache path — must, in the same change, integrity-pin the canonical `<id>/manifest.json`: cover it in the install record's digest set and verify that digest **before** the manifest is read. Without that pin the declaration would be authored by the code it constrains, and every guarantee in this guide about what your package may reach would rest on your own word.
<!-- claim:C-71 -->

### 3.1 Order actions — what Fredo may carry out in your application

A third-party app may declare the **order actions** its own UI exposes, so the user can ask
Fredo's companion to carry something out in the app the user is in. The declaration is
`capabilities.orderActions`, legal from `manifestVersion: 2`; at `manifestVersion: 3` each row may also
name the host action it relays to. Declaring an action grants nothing by itself — a capability-bearing
step still passes the dispatch handler inside the ordered eight-entry named companion-host capability
set the installed window and its framed document share, and the user's per-application consent, on
every call.

```json
{
  "manifestVersion": 3,
  "id": "com-example-notes",
  "displayName": "Notes",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.1.0" },
  "entry": { "document": "index.html", "module": "main.js" },
  "capabilities": {
    "version": 1,
    "orderActions": [
      {
        "id": "notes.create",
        "label": "Create a note",
        "risk": "changing",
        "undoable": true,
        "args": [ { "name": "title", "type": "string", "required": true } ],
        "hostAction": "application_data_write"
      },
      {
        "id": "notes.focus",
        "label": "Focus the note list",
        "risk": "changing",
        "undoable": true
      }
    ]
  }
}
```

Each row is validated at install against the one declarability rule (`risk` is one of `read`,
`changing` or `destructive` — `unknown` is never declarable; `undoable` is required; a row that is not a
`read` and not `undoable` must state its `consequence`; ids are unique and arguments are typed), and a row
that breaks it is refused as `manifest_invalid_field` at its exact dotted path — for the routing key,
`capabilities.orderActions[i].hostAction` — with no new refusal code.

**`hostAction` is the optional routing key.** It is read from your declaration, never from the turn, so a
caller cannot route a step by naming a host action in a payload.

- **Present** — it names one of the eight dispatchable actions in section 1.3 (`application_data_read`,
  `application_data_write`, `application_data_delete`, `application_data_declare`, `db_query_execute`,
  `db_result_page`, `pg_database_reset`, `spawn_terminal_session`). The step is **capability-bearing**:
  Fredo hands it to your code, and your code relays it through your own call route. A name outside that
  table is refused as `manifest_invalid_field` at `capabilities.orderActions[i].hostAction`, and an empty
  value is refused there too.
- **Absent** — the step is **app-local**: your own code applies it and no host action is involved.

`hostAction` is legal only at `manifestVersion: 3`; a `manifestVersion: 2` package that carries it is
refused as `manifest_unknown_field` at `capabilities.orderActions[i].hostAction`.

#### 3.1.1 The instruction Fredo sends

When the companion carries out a run — the ordered actions of one turn — the host dispatches **one
`fredo-order-step` DOM event per step** onto your document's root element
(`[data-testid="installed-app-root"]`, or the document body when that element is absent). The event
bubbles. Its `detail` is the instruction, built by the host from your own declaration:

| Field | Meaning |
|---|---|
| `runId` | the run's identity on this carrier — one request carries exactly one run |
| `index` | the step's 0-based position in the ordered run |
| `actionId` | the declared action this step applies |
| `mode` | `invoke` when the declaration names a `hostAction`; `local` when it does not |
| `hostAction` | the routing target your declaration named, or `null` for an app-local step |
| `source` | always `'agent'` — the attribution that tells your code this instruction came from the companion, not from the user's own interaction |
| `args` | the declared arguments, as applied (a `{ name: value }` object of string values) |
| `respond` | the **one outcome callback** — call it once with the step's outcome (section 3.1.3) |

Steps arrive **in order, one at a time**: the next `fredo-order-step` is not dispatched until your code
has answered the current one. A step that neither performed nor left the run's state unchanged **halts**
the run — no later step is dispatched, and an unattempted step produces no outcome at all. Calling
`respond` a second time for the same step is ignored, so a handler cannot move the run's position twice.
A handler that throws while answering is recorded as a `failed` step, never a silent skip.

#### 3.1.2 Applying a step

Listen for the event and branch on `mode`:

```js
window.addEventListener('fredo-order-step', (event) => {
  const step = event.detail;
  if (step.mode === 'invoke') {
    // capability-bearing: relay the host action your declaration named
    window.__FREDO_INSTALLED__
      .invoke(step.hostAction, step.args)
      .then(() => step.respond({ status: 'performed' }))
      .catch((refusal) => step.respond({ status: 'refused', detail: refusal.code }));
    return;
  }
  // app-local: apply the step in your own code
  applyLocally(step.actionId, step.args);
  step.respond({ status: 'performed' });
});
```

A **capability-bearing step** (`mode: 'invoke'`) is carried out by relaying `hostAction` and `args`
through the one call route `window.__FREDO_INSTALLED__.invoke(action, args)` from section 1.3 — the same
route every other call uses, decided by the host against your declared capabilities and the user's
consent on every call. Relay the `hostAction` your declaration named; do not substitute an action name.

An **app-local step** (`mode: 'local'`) is yours to apply: Fredo has no host action to run for it, so your
code does the work. It has still passed the same one-per-run gate and the confirmation the user saw, so
keep it to what the declaration's `risk` promised.

Nothing in this carrier reads or writes your document's state: Fredo dispatches the steps, it does not
seed them, so a run cannot manufacture the premise it measures.

#### 3.1.3 Answering a step — the outcome

Answer each step by calling `respond({ status, detail })` exactly once:

| `status` | When to report it |
|---|---|
| `performed` | the step carried out and something changed |
| `unchanged` | the step carried out and nothing needed to change (a read that found the same state, an action already in the desired state) |
| `failed` | the step was attempted and did not carry out (an exception, or a rejected call that is not a refusal) |
| `refused` | the step was refused before it took effect — by the tier, or by your own code |

`detail` is optional and, when present, is a short string. When the **tier** refuses a capability-bearing
step, relay the refusal's own **code** in `detail` — one of the six codes in section 1.3:
`action_not_declared`, `action_not_grantable`, `consent_required`, `scope_denied`, `caller_unknown`,
`app_not_installed`. A status outside the four above is recorded as `failed`; an unset `detail` is an
absent key, never `null`. The host writes one record entry per attempted action; an unattempted step (the
run halted before it) has no entry.

#### 3.1.4 App mode — the companion's control prompt and live context

<!-- claim:C-72 -->

When Fredo's companion is bound to your application, its bound turns can carry your application's
**app-mode** control prompt and a live context provider — the same seam a built-in Fredo application
uses. Your application declares it on one app-exposed global, `window.__FREDO_APP_MODE__`:

```js
window.__FREDO_APP_MODE__ = {
  prompt: 'Use this application only through its declared actions.',
  context: () => ({
    version: 1,
    appId: 'com-example-notes',
    entries: [{ key: 'openNotes', value: '3' }]
  })
};
```

- **The declaration.** `prompt` is required — a non-blank string of at most **4096 UTF-8 bytes**
  (`APP_MODE_PROMPT_MAX_BYTES`). `context` is optional: a function returning
  `{ version: 1, appId, entries }`, where `version` is `1`, `entries` is an array of `{ key, value }`
  string pairs, and an entry flagged `hidden: true` or `secret: true` is dropped before serialization
  and before the cap is measured — a surviving entry is serialized as `{ key, value }` only, so a
  flag never crosses the wire.
- **Read fresh, never cached.** The host-authored reporter reads `window.__FREDO_APP_MODE__` on every
  installed-agent report and invokes your context provider on every report; there is no cached
  context across reports or turns.
- **Caps are UTF-8 bytes.** The prompt is bounded at **4096**; the serialized `{ version: 1, appId,
  entries }` context is bounded at **8192** (`APP_MODE_CONTEXT_MAX_BYTES`) — an over-cap context is
  omitted (prompt-only; never truncated, and no `CONTEXT OMITTED` marker is emitted on the installed
  path); and the whole beacon payload is guarded at **16384** (`BEACON_MAX_BYTES`), where the reporter
  drops the context first and then the whole `appMode` key so the snapshot leg still lands.
- **The additive `appMode` key.** The declaration crosses the shipped installed-agent contract as the
  additive `appMode` key on the beacon payload and on the installed-agent reply, as
  `{ prompt, context? }`. The key is **absent when you declare none** — never `null` — and `context`
  is absent when it is none, empty, malformed or over cap. The host re-validates the app-supplied
  value as untrusted data (a non-blank prompt within 4096 UTF-8 bytes, an optional non-blank context
  string within 8192) and drops a malformed value rather than failing the read; the reply's
  `snapshot` is always exactly `{ appId, components }`. No new host command, capability, CSP directive
  or transport is added — the carrier is the shipped `/__fredo/beacon` uplink and the installed-agent
  reply.
- **Degradation is deterministic.** An absent, non-object, blank-prompt, over-cap or malformed
  declaration, a non-function, throwing or null context provider, a wrong `version` or a non-array
  `entries` list degrades to no app mode (or prompt-only for a bad context) — the turn is never
  blocked and the read never fails.
- **Data, never authority.** The app-mode prompt and context are context/data for the companion, not
  permission: they cannot add an action, alter a declared action's risk class, mint a confirmation,
  name a host action outside your declaration, or bypass per-app consent. The companion still acts
  only through your declared, risk-classified order actions and the existing order safety gate, and
  the app-mode message carries no `RULE:` line and no declared action id — the declared action
  catalogue remains the sole declared-action list.

### 3.2 The local backend — `capabilities.localBackend` (manifestVersion 4)

Your application can declare a **local backend**: a program from its own package that Fredo starts for
it while the app is open, bound to loopback, and stops with the app (Spec #3504). It is a
**capability**, not a command — you declare it in your manifest, the user allows it per application,
and the host runs it.

```json
{
  "manifestVersion": 4,
  "id": "com-example-editor",
  "displayName": "Editor",
  "version": "1.0.0",
  "engines": { "fredo": ">=0.1.0" },
  "entry": { "document": "index.html", "module": "main.js" },
  "capabilities": {
    "version": 1,
    "localBackend": { "entry": "backend/server.exe" }
  }
}
```

**The declaration.** `capabilities.localBackend` is an object whose closed key set is `["entry"]` —
an unknown key inside it is refused `manifest_unknown_field` at `capabilities.localBackend.<key>`,
and a `capabilities.localBackend` that is not an object is refused `manifest_invalid_field` at
`capabilities.localBackend`. It is legal at `manifestVersion: 4` only: this build accepts
`manifestVersion` `1`, `2`, `3` and `4`, and a v1–v3 manifest carrying `capabilities.localBackend` is
refused `manifest_unknown_field` at `capabilities.localBackend`. `capabilities.version` stays `1`. A
`manifestVersion: 4` manifest with no `localBackend` key is a valid v4 package that declares no
backend.

**`capabilities.localBackend.entry`.** A string naming the program inside your package: a relative
POSIX path — no backslash, no leading `/`, no `:` drive or scheme prefix, no `..` segment, no empty
segment, no NUL, no shell metacharacter (`` & | ; $ > < ` " ' ^ % ! ( ) { } [ ] ``), and not the
host-reserved `__fredo` segment. On Windows it must end with `.exe`; on other platforms it must not
end with a script extension (`.bat`, `.cmd`, `.ps1`, `.psm1`, `.sh`, `.bash`, `.js`, `.mjs`, `.cjs`,
`.py`, `.rb`, `.pl`, `.php`, `.vbs`, `.wsf`). A violation is refused `manifest_invalid_field` at
`capabilities.localBackend.entry` (the detail names the rule); a missing or non-string `entry` is the
same code at the same field. The entry must exist as a regular file in your package — the archive at
install, or the app folder for a folder-sourced app — or the install is refused `entry_missing` at
`capabilities.localBackend.entry`.

**The capability id and its ONE declaration route.** The presence of `capabilities.localBackend`
declares the capability id `high-risk.local-backend` — and that is its **only** declaration route.
Listing `high-risk.local-backend` in `capabilities.highRisk` is refused `manifest_invalid_field` at
`capabilities.highRisk[i]`. The capability is consent-gated per application: Fredo starts no backend
for your app until the user allows `high-risk.local-backend` for that application in **Settings →
Third-party apps**, and the grant is re-read on every open. A grant to one application never enables
another. The gate is a **start-time** gate: granting never starts a live window's backend — the next
open does; revoking stops a running backend and reloads your open window so it re-serves in the
`consent_required` state, and a later open does not restart the backend without a fresh grant.

**What Fredo runs, and how.** Fredo launches the resolved absolute path of your entry inside the
package's own serve root (`<id>/files/<entry>` for a package; your app folder for a folder-sourced
app) **directly** — no shell, no command string, no interpreter and no `PATH` lookup; the program is
never a bare name. The host-owned manager (`local_backend.rs`) keeps at most one instance per
application id and owns the lifecycle: the backend starts when the app opens (a re-open while the
window exists focuses it and reuses the running instance; a re-open after the window closed starts a
single fresh instance with a new port and a new token) and stops — killing its process tree — when
the window closes, the app is turned off or removed, the `high-risk.local-backend` consent is
revoked, or Fredo exits. Before any process exists Fredo verifies the declaration: for a package, the
canonical `manifest.json` against the record's `manifestSha256` pin and the entry against the
package's recorded file pin; for a folder-sourced app, `fredo-app.json` against the declaration pin
recorded at consent grant (`<app_data_dir>/installed-apps-declaration-pins.json`) and the entry as a
regular file inside the folder.

**The environment contract.** Your backend process receives exactly four environment variables and
runs with its `current_dir` set to the per-app data directory
`<app_data_dir>/installed-apps-backend-data/<id>/`:

| Variable | Meaning |
|---|---|
| `FREDO_LOCAL_BACKEND_PORT` | the host-chosen ephemeral port to bind — bound on `127.0.0.1` only |
| `FREDO_LOCAL_BACKEND_TOKEN` | a fresh 122-bit per-instance bearer token (`Uuid::new_v4()`, a 36-character simple string) |
| `FREDO_LOCAL_BACKEND_DATA_DIR` | the per-app data directory your backend writes under (its `current_dir`) |
| `FREDO_LOCAL_BACKEND_PACKAGE_DIR` | your package's own serve root — read your own files from here (read-only by convention) |

Every request must carry the header `Authorization: Bearer <token>` — the token is the per-instance
secret, exposed only to your own document and your backend's environment and never logged. Your
backend should allow the app document's own origin (`INSTALLED_APP_ORIGIN`): `http://fredoapp.localhost`
on Windows and `fredoapp://localhost` elsewhere. Fredo waits up to 8 seconds
(`LOCAL_BACKEND_READY_TIMEOUT_MS` = 8_000, inside the bootstrap's 10 s mount watchdog) for the backend
to accept a loopback connection; a spawn error, an exit before ready, or a timeout is reported
`start_failed`.

**The document contract — `__fredo-config.backend`.** For a declaring app, the served
`__fredo-config` carries a `backend` object, and `window.__FREDO_INSTALLED__.backend` is the same
object. Its `state` is one of three values:

| `state` | Optional keys present | Meaning |
|---|---|---|
| `running` | `port` (number) and `token` (string) | the backend is running; your document reaches it at `http://127.0.0.1:<port>` with `Authorization: Bearer <token>` |
| `consent_required` | none | the app was opened without the `high-risk.local-backend` grant; no backend was started |
| `failed` | `code` (`LocalBackendRefusalCode`) and `detail` (string) | the backend could not be started; the app is open without it |

An unset optional key is **absent**, never `null`. `LocalBackendRefusalCode` is the closed set
`entry_missing`, `manifest_not_pinned`, `integrity_mismatch`, `start_failed` — reported in the
`backend` document's `code`, never as an `InstalledAppRefusalCode`. For `consent_required` and
`failed`, the host-authored bootstrap renders a note (`data-testid="installed-app-backend-note"`,
`role="status"`, `aria-live="polite"`, `data-backend-state`, and `data-backend-code` when failed)
explaining the state; for `running` no note renders. A non-declaring app's document carries no
`backend` key and no note.

**The per-document Content-Security-Policy.** While your backend runs, **every `Route::App`
response of the running app id** — your entry document, your module, your chunks and your
eval-worker script — gets the port-bearing policy: the baseline's eight directives in the same
order, with exactly two changes. `connect-src` gains `connect-src ipc: http://ipc.localhost
http://127.0.0.1:<port>` — the exact host-chosen port, never a wildcard port (`:*`) and never a
second origin — and `script-src` gains the **conditional `'unsafe-eval'` allowance**: it is present
iff the live probe in a running installed-app window proved the shipped baseline `script-src 'self'`
refuses the circuit-evaluation path (`Function()`); when a probe proves no allowance is needed, the
port-bearing policy is the baseline with only `connect-src` gaining the exact port.
`'wasm-unsafe-eval'` is added only if the probe separately proves a core path needs it. No other
directive is widened. Every other document keeps `INSTALLED_APP_CSP`
byte-identically: a non-declaring app, another application's document, the bootstrap and the beacon.
Your document therefore fetches your backend with the token header, for example
`fetch('http://127.0.0.1:' + backend.port + '/probe', { headers: { Authorization: 'Bearer ' + backend.token } })`.

**The limits — stated plainly.** The backend runs as you, with your own OS privileges, and there is
**no OS sandbox**: containment is package-contained code, loopback-only reachability, the
per-instance bearer token, the per-document CSP and the host-owned lifecycle — not process isolation.
Your document reaches it on loopback only, and it is never reachable from another machine. Your
application cannot start, stop or restart the backend itself — there is no dispatch action, no
command and no capability for it, and the eight dispatchable actions in section 1.3 are unchanged.
Declaring a local backend adds no command to `COMMAND_MANIFEST`, no permission to
`permissions/app/default.toml`, no capability file and no `core:*` grant; `high-risk.local-backend`
is a host-only capability with no dispatch row, and `capabilities/installed-app-commands.json` is
unchanged. A legacy package record without `manifestSha256` still lists and reads its manifest, and
the local-backend start refuses it `manifest_not_pinned`.

---

## 4. Your own data

Declare your tables once, in the manifest. The host materialises them idempotently and persists them;
they are yours, and another application cannot read or write them. <!-- claim:C-29 -->

Each table declaration has:

- `name` — the logical table name;
- `primaryKey` — one or more declared column names;
- `columns` — every column, with `name`, `type`, `nullable`, and `owner`;
- `retention` — optional bounds (`maxRows`, `ttlDays`).

**Four limits apply to your declared data.** Each is checked when you install, and a package that
breaks one is refused **before anything is set up on your machine** — the message names the limit
and the table, and your installed-applications folder is left exactly as it was.

- **Tables.** You may declare at most **16** tables. Declaring exactly 16 is fine; 17 is refused.
- **Rows per table.** A table's `retention.maxRows` may be at most **10,000**. Declaring exactly
  10,000 is fine; 10,001 is refused. A table that declares no `retention` gets the 10,000-row
  default, so it is bounded whether or not you say anything.
- **Rows in total.** Across all your declared tables, the declared row bounds — 10,000 for each
  table that declares none — may total at most **100,000**. Exactly 100,000 is fine; 100,001 is
  refused.

The first two are separate from the third, and the third is usually the one you meet first:
16 tables of 10,000 rows each is 160,000, which passes the table count and the per-table limit but
is refused by the total. So the table count bounds how many tables you may declare, and the total
bounds how much data you may declare across them — obeying one does not imply the other.
- **No unbounded table.** If you write a `retention` object it must carry `maxRows`.
  `"maxRows": null` and a `ttlDays`-only retention are both refused, because either one leaves the
  table with no row bound at all.

These are bounds on what you **declare**. Once you are installed, Fredo keeps each table at its
declared `maxRows` by retiring that table's oldest rows on its normal prune cycle, so your tables
stay within the total you declared. Three things the limits do **not** cover: the number of
**bytes** (one row may hold a large value — the limits count rows, not size); the few minutes
between prune cycles, when a table's live row count can sit above its declared ceiling until the
next pass; and a table that declares **no** `retention`, whose ceiling follows the user's own
`application_data.default_max_rows` setting should they change it.
<!-- claim:C-68 -->

Column `type` is one of `TEXT`, `INTEGER`, `REAL`, `BOOLEAN`, `JSON`. Column `owner` is
`application` for columns you write, or `backend` for columns the host maintains. Column and table
names must be valid identifiers (letters, digits and underscores, not starting with a digit).
`_row_version` and `_updated_at` are backend-managed and may not be declared. <!-- claim:C-30 -->

Declared data is **additive within major `1`**: capability ids and their meanings are not renamed or
re-pointed within the major, so a package built against an earlier minor keeps working.
<!-- claim:C-31 -->

**`source` is refused.** A table declaration may not carry a `source` key. A source projection reads
Fredo's canonical tables — the user's own sessions and tool activity — and a third-party app
may never declare one. The refusal names the exact path, for example
`capabilities.data.tables[0].source`. <!-- claim:C-32 -->

Because an installed table must always carry a row bound, a `retention` object is the one place a
package cannot opt out of one: `"maxRows": null`, a `retention` with only `ttlDays`, and a
`retention` with no `maxRows` key are all refused at install, naming the exact path
(`capabilities.data.tables[i].retention.maxRows`). <!-- claim:C-69 -->

Writes are scoped to your own tables and cannot see backend-managed columns; a call that names
another application's table, an undeclared table, or a canonical table is refused as `scope_denied`.
<!-- claim:C-33 -->

---

## 5. The published colour contract

**Class legend.** `A` = authored by a theme record (a preset value). `D` = derived by the host
engine and written as its own CSS variable. `N` = **name-only alias**: no variable of its own;
published as the `color-mix()` expression shown, and `cssVar(name)` returns that expression.
<!-- claim:C-34 -->

The 38 names below are the whole contract. The table is generated from the published package, not
hand-typed; the package's `tokens.json` carries exactly these names. <!-- claim:C-35 -->

| Token name | CSS variable or published expression | Class |
|---|---|---|
| `bg.canvas` | `--body-bg` | A |
| `bg.surface` | `--card-bg` | A |
| `bg.subtle` | `--header-bg` | A |
| `bg.muted` | `--card-hover-bg` | A |
| `bg.hover` | `--hover-bg` | D |
| `fg.default` | `--text-primary` | A |
| `fg.muted` | `--text-secondary` | A |
| `fg.subtle` | `--text-subtle` | D |
| `fg.onAccent` | `--accent-contrast` | D |
| `border.default` | `--border-strong` | D |
| `border.subtle` | `--border-color` | A |
| `overlay.scrim` | `--overlay-bg` | A |
| `accent.default` | `--accent-primary` | A |
| `accent.solid` | `--accent-primary` | A |
| `accent.fg` | `--accent-primary` | A |
| `accent.emphasized` | `--accent-secondary` | A |
| `accent.strong` | `--accent-strong` | D |
| `accent.focusRing` | `--accent-strong` | D |
| `accent.border` | `--accent-strong` | D |
| `accent.contrast` | `--accent-contrast` | D |
| `accent.subtle` | `color-mix(in srgb, var(--accent-primary) 8%, transparent)` | N |
| `accent.muted` | `color-mix(in srgb, var(--accent-primary) 15%, transparent)` | N |
| `accent.tint` | `color-mix(in srgb, var(--accent-primary) 10%, var(--body-bg) 90%)` | N |
| `accent.subagent` | `--accent-subagent` | A |
| `accent.nestedSubagent` | `--accent-nested-subagent` | A |
| `status.success` | `--status-success` | A |
| `status.warning` | `--status-warning` | A |
| `status.error` | `--status-error` | A |
| `status.info` | `--status-info` | A |
| `status.onSolids` | `--status-on-solids` | D |
| `status.errorTint` | `color-mix(in srgb, var(--status-error) 15%, var(--body-bg) 85%)` | N |
| `status.errorStrong` | `color-mix(in srgb, var(--status-error) 50%, var(--text-primary) 50%)` | N |
| `avatar.interior` | `--fredo-avatar-interior` | D |
| `scrollbar.thumb` | `--scrollbar-thumb` | D |
| `scrollbar.thumbHover` | `--scrollbar-thumb-hover` | D |
| `life.neutral` | `--life-neutral` | D |
| `life.cell` | `--life-cell` | D |
| `life.dim` | `--life-dim` | D |

Thirty-three of those names carry their own CSS variable (mapping onto twenty-eight distinct
properties, because three share the primary accent, three share the strengthened accent and two share
the contrast label); the remaining five are the name-only aliases. <!-- claim:C-36 -->

### 5.1 The zero-colour panel

This recipe uses names only. It is the shape the host's own enumerated surface/state pairs describe:
a default label and border, a hover fill with the deepened accent boundary, a selected fill with the
contrast label, a focus ring, and a disabled label with the soft boundary. An application that stays
on these pairs inherits the host's contrast floors; an application that invents a pairing does not.
<!-- claim:C-37 -->

```css
html, body { background: var(--body-bg); color: var(--text-primary); }
.panel { background: var(--card-bg); border: 1px solid var(--border-strong); }
.panel :focus-visible { outline: 2px solid var(--accent-strong); outline-offset: 2px; }
.panel .row:hover { background: var(--hover-bg); border-color: var(--accent-strong); }
.panel .row[aria-selected="true"] { background: var(--accent-strong); color: var(--accent-contrast); }
.panel button:disabled { color: var(--text-subtle); border-color: var(--border-color); }
```

`--card-bg` may carry transparency in some presets, so paint `--body-bg` on your document's body and
put the panel on top of it. A panel over a backdrop of your own choosing is not the same composite
the host's own surfaces use. <!-- claim:C-38 -->

### 5.2 Seven forbidden shapes, and what each breaks

1. **A hand-written colour value instead of a token** — a hex value, a functional colour notation, or
   a colour keyword used to "match" Fredo. It looks right in the preset you were looking at and wrong
   in the next one; the contract has a name for every surface you need. <!-- claim:C-39 -->
2. **An alpha suffix appended to a variable reference** — for example `var(--accent-primary)22`.
   This is invalid CSS: the substitution splices tokens without re-lexing, so the suffix stays a
   separate token and the **whole declaration is dropped**. The symptom is not "slightly off" — the
   border or fill **disappears** and the inherited or initial value takes over. Nothing in a child
   document warns you. The valid forms are a `color-mix()` over variables, or the published
   `accent.subtle` / `accent.muted` names. <!-- claim:C-40 -->
3. **Mixing a derived variable** — for example mixing the strengthened accent in a further
   `color-mix()`. It is legal CSS, but the result is outside every enumerated pair, so its contrast is
   not checked, and mixing toward a luminance extreme is a darken/lighten rather than a tint. Tints
   compose from an **authored** variable plus `transparent` or `--body-bg`; the five alias names are
   the pre-made tints. <!-- claim:C-41 -->
4. **Redefining a published variable on your root or body.** Your document is yours, so it appears to
   work — but the push carries the host's resolved values, so a derived value may arrive already
   substituted: redefining the primary accent will not re-derive the strengthened accent, and the app
   half-follows the theme. Application-private custom properties are welcome under your own prefix;
   the published names are read-only. <!-- claim:C-42 -->
5. **A raw colour for chrome** — a scrim, a label, an icon drawn with a hand-written value to "match"
   Fredo. Use `overlay.scrim`, `fg.onAccent` and the `status.*` names instead. <!-- claim:C-43 -->
6. **Branching your palette on `colorScheme`** (or a media query) and picking colours from it. The
   variables already carry the values; the branch duplicates the host's decision and drifts on a
   preset that is neither. `colorScheme` exists for native widget and scrollbar rendering, and the
   host already sets `color-scheme` on your document, so do not re-declare it. <!-- claim:C-44 -->
7. **Painting from `ctx.theme` at paint time.** It is the mount-time snapshot; the live state is the
   CSS variables. Reading it for colour is how an application stops following a theme change.
   <!-- claim:C-45 -->

### 5.3 Not part of the contract

The host's document also declares properties that are **readable but unpromised** — they are not
contract tokens and no guarantee attaches to them: `--footer-bg`, `--gradient-text`,
`--gradient-button`, `--node-bg`, `--node-box-shadow`, `--edge-gradient`, `--shadow-dialog` and
`--font-family`. One sharper case: `--font-mono` is never written by the host at all (the host's own
panel stylesheet reads it with a fallback), so treating it as a token would be false at every theme.
None of these is part of the contract; do not paint from them.
<!-- claim:C-46 -->

---

## 6. Accepted limitations

These are deliberate limits of a third-party app. They are not defects, and they will not be
removed within major `1`. <!-- claim:C-47 -->

- **Own window only.** A third-party app opens in its own window and never inside the
  main window. <!-- claim:C-48 -->
- **Cold start on first open.** Closing the window destroys the document; re-opening fetches and
  evaluates your module again, so the first-open cost is paid on every open. <!-- claim:C-49 -->
- **The module is never unloaded while the window is open.** There is no `unmount`; destroying the
  window is the stop. <!-- claim:C-50 -->
- **No keyboard or navigation participation.** The installed document is a separate document in its
  own window; nothing your application does reaches the host window's keyboard handling. The host's
  keyboard surface is documented in `docs/ARCHITECTURE.md` (the limitation row: an installed app
  cannot join the keyboard/navigation dispatch tree). <!-- claim:C-51 -->
- **The only program Fredo runs for your application is its declared local backend (section 3.2).**
  Your application can invoke only the eight dispatchable actions, and only those its package's
  capabilities cover. It cannot add a command, add a capability, or declare one it was not granted.
  The declared local backend is host-started and host-stopped — your window cannot start, stop or
  restart it — and it adds no action, no command and no permission to the installed tier.
  <!-- claim:C-52 -->
- **No colour values of its own.** Every painted colour comes from a published token name
  (section 5). <!-- claim:C-53 -->
- **Packages are unsigned.** There is no signature and no registry; trust in a package is the user's
  judgement at install time. The per-file SHA-256 record detects **post-install tampering**, which is
  a different guarantee from proving who authored the bytes. <!-- claim:C-54 -->
- **No updates.** There is no update path in this slice: installing a package does not replace an
  existing one with the same id. <!-- claim:C-55 -->
- **No cross-application data.** Your tables are yours; another application cannot read or write
  them, and you cannot read another application's. <!-- claim:C-56 -->

---

## 7. When Fredo refuses

The product and the kit share one refusal vocabulary. `check` prints these codes before you package;
the Settings pane prints the same code when the user installs. Each refusal carries a human detail,
and a `field` naming the exact dotted manifest path when one field is at fault. <!-- claim:C-57 -->

| Code | Field it names | What to change |
|---|---|---|
| `not_a_zip` | — | the package must be a zip file |
| `no_manifest` | — | put `fredo-app.json` at the archive root, not in a subfolder |
| `manifest_malformed` | — | make `fredo-app.json` valid JSON whose top level is an object |
| `manifest_unknown_field` | the unknown key's dotted path | remove it, or use one of the eight top-level keys (a `capabilities.localBackend` on a `manifestVersion` 1–3 manifest is refused here too; so is an unknown key inside `capabilities.localBackend`) |
| `manifest_invalid_field` | the failing field's dotted path | follow the rule for that field (type, length, table declaration shape, the `capabilities.localBackend.entry` path rule, listing `high-risk.local-backend` in `capabilities.highRisk`, or an absent optional instead of `null`, or a declared-data limit: at most 16 tables, 10,000 rows in any table's `retention.maxRows`, 100,000 rows in total across the package, and every `retention` object must carry `maxRows`) |
| `unsupported_manifest_version` | `manifestVersion` | use a supported version — `1`, `2`, `3` or `4` |
| `id_invalid` | `id` | use lowercase letters, digits and hyphens — no dots — at most 96 characters |
| `id_reserved` | `id` | choose an id outside Fredo's seven in-build application ids (section 1.1) |
| `version_invalid` | `version` | use SemVer 2.0.0 with no `v` prefix |
| `engines_range_invalid` | `engines.fredo` | write a SemVer range such as `">=0.1.0"`; `"*"` and an empty string are refused |
| `host_incompatible` | `engines.fredo` | widen the range so it includes the running Fredo version (the detail names both the declared range and the running version) |
| `entry_missing` | `entry.document`, `entry.module` or `capabilities.localBackend.entry` | ship the file the entry names, at the exact relative path |
| `entry_invalid` | `entry.document` or `entry.module` | make it a relative POSIX path ending `.html` or `.js`, with no `..` |
| `unsafe_path` | — | remove the archive entry: names may not be absolute, carry a drive or UNC prefix, use backslashes, contain `..`, or be links |
| `reserved_path` | — | rename the path segment that claims `__fredo/` |
| `archive_too_large` | — | reduce the entry count or the size (the budget is 4,096 entries, 256 MiB total, 64 MiB per file) |
| `already_installed` | `id` | an application with that id is already installed; nothing was changed |
| `io_error` | — | retry; the install did not finish |
| `integrity_mismatch` | — | the files changed after install; reinstall from a package you trust |
| `integrity_record_corrupt` | — | the install record is unreadable; reinstall |
| `id_not_installed` | — | the application is not installed any more; install it again |
| `id_is_installed_app` | — | that id belongs to an application Fredo ships with |

Two of these are deliberately distinct: `engines_range_invalid` means the range cannot be read, while
`host_incompatible` means it is a well-formed range that excludes the running Fredo. Collapsing them
would tell you your range is malformed when it is simply too narrow.
<!-- claim:C-58 -->

The four declared-data limits are **not** a separate refusal code. They arrive as
`manifest_invalid_field` — the same code the table declaration's shape rules already use — with the
exact failing path in `field` (`capabilities.data.tables` for the table count and for the row
total, `capabilities.data.tables[i].retention.maxRows` for one table's ceiling) and the limit, the
table and the declared value in the detail. The code vocabulary is closed: a limit breach is one
more way a declared field fails the format Fredo requires, not a new kind of refusal.
<!-- claim:C-70 -->

The local backend (section 3.2) reuses the same codes for its declaration: `manifest_invalid_field`
at `capabilities.localBackend.entry` for an unsafe or wrong-extension entry, and at
`capabilities.highRisk[i]` for listing `high-risk.local-backend` in `capabilities.highRisk`;
`manifest_unknown_field` at `capabilities.localBackend` on a `manifestVersion` 1–3 manifest, or at
`capabilities.localBackend.<key>` for an unknown key inside the object; and `entry_missing` at
`capabilities.localBackend.entry` when the declared entry is not a regular file in the package. Its
runtime outcomes are a separate, closed vocabulary carried in the served document's `backend` object
— **not** an `InstalledAppRefusalCode`: the states `running`, `consent_required` and `failed`
(`LocalBackendState`), and the refusal codes `entry_missing`, `manifest_not_pinned`,
`integrity_mismatch`, `start_failed` (`LocalBackendRefusalCode`, in the `backend` document's `code`).
The frozen 22-code `InstalledAppRefusalCode` and the six-code `CapabilityRefusalCode` are unchanged.

A missing `description` is **not** a refusal — it stays optional in the schema above and never appears
in this table. Its consequence is elsewhere: Fredo's companion cannot work inside an application that
declares none, and the Settings pane shows a "No description" marker on its row.

---

## Where to go next

- `docs/ARCHITECTURE.md` — the third-party tier: the `fredoapp` origin, the install path,
  the window, and what a third-party app does not do.
- `docs/SECURITY.md` — the four containment mechanisms and their limits.
- The kit's `fredo-theme/tokens.json` and `fredo-authoring/schema/fredo-app.schema.json` — the
  generated artifacts behind this document. <!-- claim:C-60 -->
