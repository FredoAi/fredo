# #3469 — Settings design direction

- **Issue:** #3469 — *Spike: research how operating systems, CMSs and large apps structure their settings, and pin a design direction for Fredo's Settings app*
- **Question answered:** What should Fredo's Settings app look like and how should it behave?
- **Outcome:** **One pinned direction — grouped-sidebar master–detail with an in-surface search and immediate apply.** Five task-based top-level groups place all nine surviving static Settings sections (Companion, Appearance, Telemetry, Apps, Background capture, Database, Layout, Installed applications, Credits) and every app-contributed settings page; #3468's removed Fredo Setup (`plugin-setup`) section is retired and is **not** reinstated. A 29-row retention map accounts for every current section, control group, mounted component and app contributor at the spec tip. All six Fredo constraint families are dispositioned, `ProfileSettingsComponent` is dispositioned as outside the current-Settings population, and a concrete per-app settings extensibility contract replaces the `hasSettings`/`renderSettings()` shape.
- **Retention inventory taken at:** `spec/3469` tip `2d7eeb95d29cc6f80668b6b6daac6921a1e0e97f`, dated **2026-12-16**. This is the tree the file:line citations and counts below were derived from.
- **Scope:** research and design record only. This spike changes no product code, UI, test or storage; it notes where the direction would require a backend/IPC change but decides none.

---

## 1. Exemplar comparison matrices

**Method.** Desk research across three families — operating systems, CMSs and large apps — inspecting published vendor documentation and design guidance. Eight axes are recorded for every family, each with a named exemplar and a source reference resolved in Section 2:

1. Information architecture / grouping
2. Navigation and search / findability
3. Progressive disclosure
4. Save / apply / reset semantics
5. Per-app vs global settings
6. Layout density
7. Accessibility
8. Empty / loading / error states

### 1.1 Operating systems

Products examined: **macOS System Settings** (and iPhone Settings), **Windows 11 Settings**, **GNOME Settings**, **KDE System Settings**, **Android Settings**.

| Axis | Observed patterns (named exemplars) | Sources |
|------|-------------------------------------|---------|
| Information architecture / grouping | macOS System Settings groups the sidebar into account, connectivity, notifications, system and per-app areas; Windows 11 Settings uses roughly eleven top-level categories (System, Bluetooth & devices, Network & internet, Personalisation, Apps, Accounts, Time & language, Gaming, Accessibility, Privacy & security, Windows Update); GNOME Settings lists system/hardware panels in a sidebar; KDE System Settings presents modules in a sidebar/category list; iPhone Settings groups account, connectivity, notifications, general and a per-app list at the bottom; Android Settings groups Network, Connected devices, Apps, Notifications, Battery, Storage, Sound, Display, Security, Privacy, Location, Accessibility and System | [OS1][OS3][OS4][OS5][OS7][OS8] |
| Navigation and search / findability | macOS, Windows 11, GNOME, KDE, iOS and Android all put a search field over the settings surface (macOS in the sidebar, Windows 11 at the top of Settings, GNOME and KDE in the window header, iOS and Android at the top of Settings); results navigate straight to the matching panel or setting | [OS1][OS3][OS4][OS5][OS7][OS8] |
| Progressive disclosure | Windows 11 keeps secondary controls behind "Advanced" / "More options" links inside a category; macOS uses drill-in sheets and "Advanced…" buttons; GNOME uses drill-in preference rows with advanced preferences separated; KDE opens per-module dialogs; iOS and Android push detail pages for nested options | [OS1][OS2][OS3][OS4][OS5][OS7] |
| Save / apply / reset semantics | macOS, Windows 11, GNOME, iOS and Android apply a change immediately on change with no Save button; KDE system-configuration dialogs historically use explicit Apply / OK / Cancel; iOS and Android expose a bulk "Reset" path (Reset options / reset device settings) rather than per-control undo | [OS1][OS3][OS4][OS5][OS7][OS8] |
| Per-app vs global settings | macOS has a per-app page (Settings > Apps); Windows 11 has per-app pages under Apps > Installed apps; iPhone Settings lists apps at the bottom of Settings; Android exposes per-app settings through Apps; GNOME and KDE keep most settings global and leave per-app preferences to the application (KDE also ships application-specific configuration modules) | [OS2][OS3][OS4][OS5][OS7][OS8] |
| Layout density | macOS HIG favours grouped inset forms in a sidebar + detail layout; Windows 11 uses full-width list rows with generous padding; iPhone Settings uses grouped inset lists with a 44 pt minimum tap target (Apple HIG); Material/Android recommends 48 dp touch targets; GNOME and KDE use compact desktop rows | [OS2][OS3][OS4][OS5][OS7][OS8] |
| Accessibility | Every platform places its accessibility settings inside the same Settings surface (macOS > Accessibility, Windows 11 > Accessibility, GNOME Settings, KDE System Settings, iPhone Settings > Accessibility, Android Settings > Accessibility) and publishes platform accessibility guidance (Apple HIG Accessibility, Microsoft accessibility guidance, GNOME HIG, Material accessibility) | [OS1][OS2][OS3][OS5][OS6][OS7][OS8] |
| Empty / loading / error states | Settings search shows a no-results empty state (iPhone Settings search shows "No Results"; Windows 11 Settings search reports no matches); dependent controls render a disabled or local "not available" state when their prerequisite is off (Windows 11 disables child controls of an off parent feature; Android shows a local unavailable state for options the device lacks); GNOME panels show local unavailable rows rather than replacing the pane | [OS3][OS5][OS7][OS8] |

### 1.2 CMSs

Products examined: **WordPress**, **Drupal**, **Ghost**, **Webflow**, **Sanity Studio / Contentful**.

| Axis | Observed patterns (named exemplars) | Sources |
|------|-------------------------------------|---------|
| Information architecture / grouping | WordPress groups core settings under one Settings menu (General, Writing, Reading, Discussion, Media, Permalinks, Privacy) and lets plugins register pages into it or add their own menus; Drupal groups configuration by functional category (System, Media, People, Search and metadata, Web services) under a single Configuration landing page; Ghost Admin groups settings in a left sidebar (General, Design, Members, Newsletter, Integrations, Labs); Webflow separates Site settings from Page settings with tabbed categories; Sanity Studio composes tools and panes from configuration (`sanity.config.ts` structure); Contentful separates space settings, content model and organization settings | [CMS1][CMS2][CMS4][CMS7][CMS8][CMS9][CMS10] |
| Navigation and search / findability | WordPress and Drupal core have no setting-level text search — navigation is category-first (WordPress's Settings menu and plugin pages; Drupal's Configuration categories plus the admin toolbar); Ghost Admin's settings is a left-sidebar list; Sanity Studio's navigation follows the configured structure tree; Contentful's settings area is a left-nav list | [CMS1][CMS2][CMS4][CMS7][CMS9][CMS10] |
| Progressive disclosure | WordPress plugin settings pages add only the sections and fields they register (Settings API `add_settings_section` / `add_settings_field`); Drupal puts each module's configuration on its own form reached from the Configuration category; Ghost hides risky or experimental settings under Integrations / Code injection and Labs; Webflow nests rarely-changed settings inside site-settings tabs; Sanity Studio reveals panes progressively through its configured structure | [CMS1][CMS2][CMS4][CMS7][CMS8][CMS9] |
| Save / apply / reset semantics | WordPress and Drupal use explicit save: settings pages post to `options.php` and render a "Save Changes" button, and Drupal configuration forms render "Save configuration"; the WordPress Settings API sanitizes on save and records settings errors; Ghost saves per pane; Webflow has a two-step model — edits are saved to the project but only go live on Publish; Sanity Studio and Contentful save per document/editor and separate drafts from publish | [CMS1][CMS2][CMS4][CMS7][CMS8][CMS9][CMS10] |
| Per-app vs global settings | WordPress per-plugin settings are site-level pages (multisite adds network-level settings); Drupal module configuration is site-wide alongside per-entity configuration; Ghost settings are site-level; Webflow separates site settings from per-page settings; Contentful separates organization-level from space-level settings; Sanity Studio configuration is per-studio | [CMS1][CMS2][CMS4][CMS7][CMS8][CMS9][CMS10] |
| Layout density | WordPress uses the admin `form-table` layout (label column, input column); Drupal's Claro admin theme uses a form layout with vertical tabs for sub-pages; Ghost, Webflow and Contentful use denser web forms with grouped fieldsets/cards; Sanity Studio uses pane-based forms | [CMS1][CMS4][CMS7][CMS8][CMS9][CMS10] |
| Accessibility | WordPress publishes an Accessibility Handbook and admin accessibility coding standards; Drupal publishes accessibility coding standards; Ghost, Webflow, Contentful and Sanity publish accessibility statements or WCAG conformance targets | [CMS3][CMS5][CMS7][CMS8][CMS9][CMS10] |
| Empty / loading / error states | WordPress surfaces validation failures as settings errors at the top of the page with field-level association; Drupal's Form API ties validation errors to the offending form element and renders them inline; Sanity Studio and Contentful render empty-state copy in list/pane views; Webflow shows empty and error states in its list panels | [CMS1][CMS6][CMS8][CMS9][CMS10] |

### 1.3 Large apps

Products examined: **VS Code**, **Chrome**, **JetBrains IDEs**, **Slack**, **Discord**, **Figma**, **Notion**.

| Axis | Observed patterns (named exemplars) | Sources |
|------|-------------------------------------|---------|
| Information architecture / grouping | VS Code groups settings by category (Editor, Workbench, Window, Terminal, Extensions) and extensions contribute namespaced configuration; Chrome settings has a task-based left nav (You and Google, Autofill, Safety check, Privacy and security, Appearance, Search engine, Default browser, On startup, Languages, Downloads, Accessibility, System, Reset settings, Extensions); JetBrains uses a category tree (Appearance, Editor, Tools, Plugins…); Slack preferences are tabbed; Discord user settings are a sidebar category list; Figma preferences is a tabbed dialog; Notion "Settings & members" is a sidebar modal | [APP1][APP2][APP4][APP6][APP8][APP9][APP10][APP11] |
| Navigation and search / findability | VS Code's settings search supports filters (`@modified`, `@ext`, `@id`, `@lang`) and shows a no-results state; Chrome has a search box over settings; JetBrains has a search field that filters the category tree; Slack, Figma, Discord and Notion rely on tab/sidebar navigation (VS Code's `@modified` is the documented way to find changed settings) | [APP1][APP4][APP6][APP8][APP9][APP10][APP11] |
| Progressive disclosure | VS Code shows common settings per category and moves advanced/extension options into their own categories plus `settings.json`; Chrome moves rarely-changed controls under System, Accessibility and Advanced, and puts extension options on separate pages; JetBrains nests advanced settings in sub-categories; Slack exposes advanced options under an Advanced tab; Discord has an Advanced category | [APP1][APP4][APP5][APP6][APP8][APP9] |
| Save / apply / reset semantics | VS Code applies edits to settings immediately (with a JSON round-trip) and offers per-setting default restore; Chrome applies immediately and offers a confirmed "Reset settings to their original defaults"; JetBrains uses explicit OK / Apply / Cancel with Restore Defaults; Slack, Figma, Discord and Notion preferences apply immediately with explicit Save in a few sections; VS Code Settings Sync is a separate opt-in | [APP1][APP4][APP6][APP8][APP9][APP10][APP11] |
| Per-app vs global settings | VS Code scopes settings as User / Workspace / Remote and extensions contribute their own namespace; Chrome keeps extension settings on each extension's options page while browser settings are global; JetBrains separates IDE-level and project-level settings; Slack separates user preferences from workspace Admin settings; Discord separates user settings from per-server settings; Notion separates account from per-workspace settings; Figma separates user preferences from per-file settings | [APP1][APP2][APP5][APP6][APP8][APP9][APP10][APP11] |
| Layout density | VS Code uses a dense two-column settings editor (category nav + setting rows with inline controls); Chrome uses full-width setting rows in cards; JetBrains uses a dense tree + options pane; Slack, Discord and Notion use sidebar-modal layouts with grouped rows; Figma uses a compact preferences dialog | [APP1][APP4][APP6][APP8][APP9][APP10][APP11] |
| Accessibility | VS Code publishes accessibility documentation (screen-reader mode, keyboard navigation, high-contrast themes, accessible settings editor); JetBrains ships a screen-reader and accessibility mode; Slack, Notion and Discord publish accessibility conformance statements; Figma documents keyboard navigation and accessibility features | [APP3][APP7][APP8][APP9][APP10][APP11] |
| Empty / loading / error states | VS Code's settings search shows "No settings found" when nothing matches; Chrome shows empty states in settings lists (no extensions installed, no saved passwords) and inline errors; JetBrains shows a search-empty state in its settings dialog; Slack, Figma and Notion show empty-state copy in settings lists; extension options pages carry their own loading/error states | [APP1][APP4][APP5][APP6][APP8][APP10][APP11] |

### 1.4 What transfers to Fredo

- **Task-based top-level groups** (OS and Chrome practice) beat a flat list of every component; five groups fit a working-memory chunk.
- **In-surface search** is universal across OS settings and VS Code/Chrome/JetBrains — but it is always a field inside the settings surface, never a global shortcut.
- **Immediate apply** is the dominant model (OS settings, VS Code, Chrome, Slack, Discord, Figma, Notion); explicit Save survives where a batch is costly or commits a document (CMSs, JetBrains, Webflow's publish step).
- **Advanced disclosure** is a labelled, in-page level (Windows 11 "Advanced", Chrome "Advanced", VS Code categories), never a hidden gesture.
- **Per-app settings live on the app's own page**, entered from the applications area — the direction adopts this for built-in and installed app contributions.
- **Reset is per-setting where the platform supports it, and bulk/destructive reset is confirmed** (Chrome, iOS/Android bulk reset, WordPress/Drupal save-and-reset).
- **Local, actionable error states** (a disabled child control, an inline form error, a "not available" row) are the norm; whole-pane failure is not.

---

## 2. Sources

Every citation in Section 1 resolves here; a source may support several related patterns in the same row (the attribution is unambiguous in the matrix).

### Operating systems

- **[OS1]** Apple Support — *Change System Settings on Mac* (macOS User Guide): https://support.apple.com/guide/mac-help/change-system-settings-mchlp1046/mac — macOS sidebar groups, search, immediate apply, drill-in sheets, per-app settings area.
- **[OS2]** Apple Human Interface Guidelines — *Settings* (and the HIG Accessibility / Layout pages): https://developer.apple.com/design/human-interface-guidelines/settings — grouped inset forms, sidebar + detail, drill-in patterns, per-app settings, 44 pt minimum tap target, accessibility.
- **[OS3]** Microsoft Support — *Windows 11 Settings* help topics (Windows 11 help centre): https://support.microsoft.com/en-us/windows — Windows 11 category list, search box, Advanced/More options links, child controls disabled when a parent feature is off, accessibility category.
- **[OS4]** KDE — *System Settings Handbook* (docs.kde.org): https://docs.kde.org/ — System Settings module navigation, per-module dialogs, explicit Apply / OK / Cancel and Restore Defaults conventions.
- **[OS5]** GNOME — *GNOME Help: Settings* (help.gnome.org): https://help.gnome.org/users/gnome-help/stable/ — GNOME Settings sidebar, search in the window header, drill-in preference panels, local unavailable rows.
- **[OS6]** GNOME Human Interface Guidelines — *Preferences* and accessibility guidance (developer.gnome.org/hig): https://developer.gnome.org/hig/ — preferences window structure, advanced preference separation, accessibility guidance.
- **[OS7]** Apple Support — *iPhone User Guide: Settings* and *Search settings on iPhone*: https://support.apple.com/guide/iphone/ — grouped inset lists, per-app list at the bottom, search with "No Results", 44 pt targets, Accessibility settings.
- **[OS8]** Google Support / Material Design — *Android Settings help* and *Material Design accessibility* (48 dp touch targets, accessibility guidance): https://support.google.com/android and https://m3.material.io/foundations/accessible-design/accessibility-basics — Android category grouping, per-app settings, touch targets, accessibility, local unavailable states.

### CMSs

- **[CMS1]** WordPress Developer Resources — *Settings API*: https://developer.wordpress.org/plugins/settings/settings-api/ — sections/fields registration, sanitize callbacks, settings errors, explicit save to `options.php`.
- **[CMS2]** WordPress Plugin Handbook — *Creating Options Pages / Custom Settings Page*: https://developer.wordpress.org/plugins/settings/custom-settings-page/ — `add_options_page`, Settings menu placement, Save Changes button.
- **[CMS3]** WordPress Accessibility Handbook: https://make.wordpress.org/accessibility/handbook/ — admin accessibility standards.
- **[CMS4]** Drupal User Guide — *Configuration* and *Configuration management*: https://www.drupal.org/docs/user_guide/en/config-index.html — Configuration landing page grouped by functional category, "Save configuration" explicit save.
- **[CMS5]** Drupal Accessibility Coding Standards: https://www.drupal.org/docs/develop/standards/accessibility-coding-standards — admin accessibility standards.
- **[CMS6]** Drupal Form API documentation: https://www.drupal.org/docs/develop/drupal-apis/form-api — form validation and inline error association.
- **[CMS7]** Ghost Help — *Admin settings* (General, Design, Members, Newsletter, Integrations, Code injection, Labs): https://ghost.org/help/ — left-sidebar settings, saved per pane, advanced/labs separation.
- **[CMS8]** Webflow University — *Site settings* and *Publish*: https://university.webflow.com/ — Site vs Page settings, tabbed categories, edit-then-Publish model, empty/error list panels.
- **[CMS9]** Sanity Documentation — *Studio configuration* and *Structure builder*: https://www.sanity.io/docs/studio — configured tools/panes, document-editor save/draft-publish, pane-based forms.
- **[CMS10]** Contentful Help — *Settings* and content model documentation: https://www.contentful.com/help/ — space vs organization settings, left-nav settings, per-document save, list empty states.

### Large apps

- **[APP1]** Visual Studio Code Documentation — *User and workspace settings*: https://code.visualstudio.com/docs/configure/settings — category grouping, search filters (`@modified`, `@ext`, `@id`, `@lang`), User/Workspace/Remote scopes, JSON round-trip, immediate apply, default restore, "No settings found".
- **[APP2]** Visual Studio Code Extension API — *Contribution Points: `contributes.configuration`*: https://code.visualstudio.com/api/references/contribution-points#contributes.configuration — extension-contributed settings namespaces.
- **[APP3]** Visual Studio Code Documentation — *Accessibility*: https://code.visualstudio.com/docs/configure/accessibility/accessibility — screen-reader mode, keyboard navigation, high-contrast themes, accessible settings editor.
- **[APP4]** Google Chrome Help — *Change your settings* and *Reset Chrome settings to default*: https://support.google.com/chrome/ — task-based settings left nav, search box, immediate apply, confirmed reset, empty list states.
- **[APP5]** Chrome for Developers — *Extension options page*: https://developer.chrome.com/docs/extensions/reference/manifest/options-page — per-extension settings pages separate from browser settings.
- **[APP6]** JetBrains Documentation — *Settings / Preferences dialog*: https://www.jetbrains.com/help/idea/settings-preferences-dialog.html — category tree, settings search, OK/Apply/Cancel, Restore Defaults, project vs IDE level.
- **[APP7]** JetBrains Documentation — *Accessibility*: https://www.jetbrains.com/help/idea/accessibility.html — screen-reader mode, keyboard navigation.
- **[APP8]** Slack Help Center — *Set your Slack preferences*: https://slack.com/help/ — tabbed preferences dialog, user vs workspace settings, Advanced tab, accessibility statement.
- **[APP9]** Discord Support — *User Settings*: https://support.discord.com/ — sidebar category settings, Advanced category, user vs server settings, accessibility settings.
- **[APP10]** Figma Help Center — *Preferences* and accessibility documentation: https://help.figma.com/ — tabbed preferences dialog, user vs file settings, keyboard navigation.
- **[APP11]** Notion Help — *Settings & members*: https://www.notion.so/help/settings — sidebar-modal settings, account vs workspace settings, immediate apply, empty states.

---

## 3. Pinned design direction (exactly ONE)

> **Recommendation — the pinned direction for Fredo's Settings app is: grouped-sidebar master–detail with an in-surface search and immediate apply.**
>
> One model, applied everywhere: a five-group sidebar (with a Settings-local search field at its top) drives a single content pane that owns section chrome and padding; every control commits immediately through one save model with inline per-control feedback, destructive changes are confirmed, and section content is rendered through one safe contribution contract for built-in and installed apps.

### 3.1 Proposed information architecture / grouping

Five task-based top-level groups. Every surviving static section is placed in exactly one group; every app-contributed settings page lives inside the **Applications** group.

| Top-level group | Sections in the group (current id → rendered label) | Mental model (what the group answers) |
|-----------------|----------------------------------------------------|----------------------------------------|
| **General** | `appearance` → Appearance; `layout` → Layout | How Fredo looks and arranges itself |
| **Companion** | `companion` → Companion | The desktop companion: engine, behaviour, voice |
| **Agent & data** | `telemetry` → Telemetry; `ingest` → Background capture; `postgres` → Database | How agent activity is captured, stored and retained |
| **Applications** | `apps` → Apps; `installed-apps` → Installed applications; plus app-contributed pages under an "Application settings" sub-list (**built-in tier**: Database client, Terminal; **installed tier**: any installed app that declares settings) | How each application opens, is managed and is configured |
| **About** | `credits` → Credits | Legal and reference information |

**Placement rules.**

- Every one of the nine current static sections keeps its existing nav id (`companion`, `appearance`, `telemetry`, `apps`, `ingest`, `postgres`, `layout` via `LAYOUT_NAV_ID`, `installed-apps`, `credits`) so existing tests and testids do not churn; grouping is a sidebar-structure change, not an id rename.
- The default section remains `companion` (as today, `SettingsSurface.tsx:131`).
- App-contributed pages are never top-level sidebar items beside the static sections: built-in app settings appear under **Applications** as a labelled "Application settings" sub-list after Apps and Installed applications; installed-app contributions appear in the same sub-list with an "Installed application" marker, visibly separated as a second trust tier (Section 6).
- A section with no natural group home would be handled by widening the nearest task group, never by creating a single-section group — there is no such section in the current nine.
- **Fredo Setup / `plugin-setup` is retired by #3468 and is not reinstated.** It has no place in this IA (`plugin-setup|PluginSetup` → 0 matches in `apps/ui/src` at the inventory tip).

### 3.2 Navigation and search model

**One navigation model: grouped sidebar master–detail.** The left sidebar lists the five groups (group label as a plain text header, then its section rows), with the existing `NavItem` semantics: the active section is visibly selected and carries `aria-current="page"`. Clicking a section swaps the content pane to that section; the sidebar stays reachable and the content pane scrolls to the top. The shell has no tabs, no top navigation bar and no second navigation surface.

**One search model: a Settings-local search field at the top of the sidebar.**

- **Scope:** Settings only — it searches section titles, section keywords and setting labels declared by Settings sections; it never searches telemetry data, files, app content or a global index.
- **What is matched:** section titles (current nav labels and the proposed group-aware title), declared synonym/alias keywords (e.g. "theme" for Appearance, "port" for Database, "autostart" for Background capture), and setting labels declared by each section (e.g. "Auto-return after inactivity", "Default session type"). Matching is case-insensitive, token-prefix/substring on each query word; matching sections are shown, and within a matching section the first matching setting label is scrolled into view and focused when that section is opened from a result.
- **Filter rendering:** while a query is non-empty, the sidebar renders only matching sections (each under its group header, with empty groups omitted) and the matching setting labels as sub-lines under the section they belong to.
- **Zero-result behaviour:** the sidebar shows an inline empty-state message ("No settings match "<query>"") with a "Clear search" button; the content pane keeps rendering the active section; focus stays in the search field so the query can be edited.
- **Active section hidden by the filter:** the first matching section becomes the active section and its content renders (safe because immediate apply means no dirty edit can be lost on section change). If the query matches nothing, the active section stays rendered — the content pane is never left blank or unexplained.
- **Keyboard order:** sidebar search field → sidebar section rows in visual order (group by group) → content pane controls in document order. `Tab` / `Shift+Tab` move through this order natively; arrow-key roving is not added to the nav list. `Escape` in the search field clears the query and returns focus to the field.
- **Focus placement on section change:** focus moves to the active section's `<h2>` heading (`tabIndex={-1}`), which announces the section name; the content pane scrolls to the top. After a dialog closes, focus returns to the control that opened it (or, after an item is removed from a list, to the next row's control and otherwise to the section's first action, as the installed-apps pane already does).
- **No new global shortcut.** Fredo has exactly three platform chords (`primary+space`, `primary+tab`, `primary+shift+tab`) with a fixed suppression precedence `terminal > modal > text-entry`. Settings search is an in-surface text-entry input: it introduces no chord, no bare-key activation and no fourth platform shortcut. Being a text-entry surface, focus in it suppresses the platform chords through the existing classifier.
- **Section addressing:** deep-linking to a section is *not* required by this direction (Settings is single-window). If a later slice opens Settings at a specific section, the stable section id is the address.

### 3.3 Save / apply / reset semantics

**One save model across Settings: immediate apply.**

- A control writes its change when the user changes or commits it (toggle flips, select change, number input commit on blur/Enter/stepper, text input commit on blur/Enter); the control acknowledges synchronously (optimistic where safe) and shows pending, applied or failed state itself. There is no shell Save button and no per-section Save button.
- **Feedback is synchronous and perceptible:** the control's own state reflects the interaction in the same frame (< 100 ms where the change is local; never awaiting a backend round-trip to show pressed/selected), with persistence outcome delivered asynchronously and echoed at the control (< 400 ms when a write is involved).
- **Failure feedback at the failing control:** a failed write reverts an optimistic value (or keeps the draft for a corrected retry) and renders an inline error next to the control plus a section-local live-region announcement; errors are associated with the control (`aria-invalid` + `aria-describedby`) and never a vanishing toast.
- **The SettingsSaveProvider wrapper is retired:** `SettingsSaveProvider` (`applications/settings/SettingsSaveContext.tsx:29-58`), `useSettingsSave` and the unified `SaveFooter` (`SettingsSurface.tsx:84-116, 227, 272`) are removed once the two panels that register a save function (`database-client`, `terminal`) migrate to immediate apply. No new panel may register a save function; while migration is incomplete the provider may remain as a compatibility shim only for those two panels.
- **One declared deferred-commit exception class — restart-bound batches.** Database configuration (`postgres`) keeps a single explicit **Apply** for the fields that are applied together by restarting the embedded PostgreSQL cluster (password, port mode/port, log verbosity). Applying per keystroke would restart the cluster on every character; the batch keeps one atomic Apply, and the pane shows dirty state, disables Apply when clean or invalid, and reports success/failure inline. No other section may introduce a second Apply/Save button.
- **Reset-to-default:**
  - **Per control:** every control whose value differs from its default shows a small "Reset to default" affordance (icon button with an accessible name, as ThemingSettings already does per colour row); activating it writes the default immediately and announces the reset.
  - **Per section:** each section exposes one "Reset section to defaults" action in a section-level more-actions control (or the section's footer row); it names the section and requires confirmation when it discards data (it is refused/absent where no meaningful default exists — e.g. Credits has no settings to reset).
  - Reset-to-default is distinct from the destructive **Reset database** action in Database: that button re-initializes the cluster and is never a default-restore control.
- **Undo / irreversibility:** an immediate change is reversible by setting it back or resetting to default; the UI does not claim undo for destructive operations. Destructive or hard-to-reverse changes are confirmed in a dialog that names the consequence and states irreversibility where true: Reset database (deletes all data, no backup), Purge All Telemetry (permanently deletes stored telemetry), Remove installed application (states what is kept — stored data), Delete layout (windows return to free float), changing Terminal's window mode when a live terminal host exists (ends live sessions, resumable), and Reset theme defaults. Confirmation dialogs place initial focus on Cancel (never on the destructive confirm) and return focus to the trigger on close; the destructive confirm stays disabled until any explicit acknowledgement is checked where the action is irreversible (as Database's reset dialog does with its acknowledgement checkbox).
- **Precedence rule:** where the direction and a current section conflict (e.g. a section that bypassed the footer with its own Apply, or a section with an explicit dirty-edit prompt), the pinned rule above wins and the section adapts as recorded in Section 5.

### 3.4 Progressive disclosure and state patterns

**Disclosure is bounded to at most two levels: Normal and Advanced.**

- **Normal (level 1):** the controls a user comes to the section to change. Every section keeps its primary control visible without expanding anything.
- **Advanced (level 2):** an inline "Advanced" disclosure (a labelled disclosure control in the normal surface, e.g. an "Advanced" section that expands in place) holds engineering/secondary knobs. It is discoverable by a labelled control in the normal surface — never by an undocumented gesture, hidden hover or keyboard secret. What is Advanced is named per section in the retention map (Section 4): Companion engine backend, Telemetry Min Log Level / Aggregation, Database Log verbosity, Layout Zone gap / Activation chord, Appearance per-token colour and font rows.
- No third level: a control is either normal or advanced, never nested deeper. A sub-component opened in place (the Layout editor, the Companion setup wizard) is a state of the section, not a third disclosure level; it has an obvious close/back action.

**State rule (applies to every section) — a section never renders as a blank pane.**

- **Loading:** when a section or a section-local read is expected to take time and its structure is known, render skeleton rows matching the row structure (as Installed applications and Apps already do) — never a spinner alone and never an empty pane while initial data loads.
- **Empty:** an empty state states what the section is for and what populates it, and offers the next action where one exists.
- **Error:** an error state is local to the failing part and actionable; a single unhealthy control or read never blanks the whole pane.
- **Credits** is static content with no loading or empty state; its only error state is the per-link refusal beneath the button (already shipped).

Per-section state content under the pinned IA:

| Section | Loading | Empty | Error |
|---------|---------|-------|-------|
| Companion | Readiness probe in flight shows a skeleton/checking state; the setup wizard replaces the ready body while not ready | No-companion state: the setup wizard names prerequisites and the next action | Section-local error on a failed readiness probe or failed backend-mode save; the failing control shows the error |
| Appearance | Skeleton for the desktop-background chooser while the background store hydrates; theme values render from the active theme with no fetch placeholder | Zero user presets: the preset selector lists the built-in presets and "Default / None"; no user preset prompt is armed | Local error on a failed theme write or background write; the colour row or tile stays interactive |
| Telemetry | Skeleton rows while the initial settings read resolves (replaces today's blank while `loadingInitial`) | No telemetry stored: stats read zero and the pane remains usable; purge stays available | Failed toggle or purge shows an inline error at that control; stats-unavailable is a local muted line |
| Apps | Skeleton rows while app presentation hydrates (already shipped) | "No apps can be configured yet." when no showable apps exist | Failed save shows the status live-region error; the row stays selectable to retry |
| Background capture | Skeleton for the login-entry switch while reading; capture status placeholder while the first probe resolves | Login entry unavailable on this platform renders the neutral unavailable state ("available on Windows only for now"), not an error | Persistent inline error naming the failed write; the capture-status line carries its own reason sentence |
| Database | Skeleton in the status strip while config and supervisor state load | Not applicable (the embedded cluster always has a config); supervisor not ready shows "Database is not ready." | Supervisor unavailable / password drift / port-in-use / apply failure shown in the status strip and at the failing field (port error names the port) |
| Layout | Layouts render from the module store with no fetch placeholder; empty-state copy before the first layout exists | "No layouts yet — create one to get started."; "Define a layout first" when no layout exists to activate | Failed save or invalid gap shows a section-local error/status line; the editor surfaces its validation error in place |
| Installed applications | Three skeleton rows while the list read resolves (already shipped) | "No applications installed yet. Install a package (.zip) to add one." | List-load failure, install refusal and action refusal each render in the verdict slot; every control stays live |
| Credits | None (static import; content renders on first paint) | None (a missing entry is a generator failure, not a runtime state) | Per-link refusal inline beneath the clicked upstream button |

### 3.5 Accessibility requirements (binding on the direction)

All seven are pinned requirements, not a later audit:

1. **Keyboard reachability and order:** every control is reachable by keyboard in the DOM order stated in 3.2 (search → nav → content), with no keyboard trap except a modal dialog's own focus containment while open; each section's internal order follows its visual reading order.
2. **Visible focus indicator in BOTH light and dark themes via theme tokens:** a 2 px focus ring drawn from the theme tokens (`var(--accent-primary)` / `var(--accent-strong)`, or a themed `_focusVisible` ring), never a fixed hex/rgba value. The ring is a UI/focus contrast pair under the theme contract, so it must clear the contract's UI floor of 3:1 on every light and dark preset (see requirement 6).
3. **Focus placement on section change and after dialogs:** section change moves focus to the section's `<h2>` heading (`tabIndex={-1}`); a dialog receives focus inside itself on open (initial focus on Cancel for destructive confirms), returns focus to its trigger on close, and list removals hand focus to the next row's control or the section's first action.
4. **Reduced motion:** respect `prefers-reduced-motion`; any state transition is 150–300 ms transform/opacity only, or none; no state change may require motion to be understood, and no control animates in a way that delays operability. (The desktop background already turns motion off under the OS preference and surfaces that as a status line.)
5. **Minimum target size:** interactive controls are at least 24×24 CSS px (WCAG 2.5.8 AA); primary buttons and switches are at least 32 px tall in the dense desktop layout; no control relies on a sub-24 px hit area.
6. **Contrast via the theme contract / tokens:** text clears the theme contract's `BODY_FLOOR` of **4.5:1** and UI, borders and focus rings clear the `UI_FLOOR` of **3:1** (`apps/ui/src/app/theme/contract/surfaces.ts:59-60`) on both light and dark presets. Colours come only from the theming application's semantic tokens / CSS variables: **no hardcoded hex/rgba**, **no alpha-append onto a `var()` reference**, and tints use the shared `tint()` helper (`apps/ui/src/shared/utils/colorTint.ts`).
7. **Screen-reader semantics:** the sidebar is a navigation landmark (`<nav aria-label="Settings sections">`) with the active row carrying `aria-current="page"`; each section has one `<h2>` heading naming it (and its group label is a plain label, not a heading); every control has a programmatic label (Chakra `Field.Label` / `aria-label`); errors are associated with their control (`aria-describedby` / `aria-invalid` / `Field.ErrorText`); save/apply/reset outcomes are announced in a section-local polite live region (`role="status" aria-live="polite"`), errors that the user did not cause use `role="alert"`; state is never carried by colour alone (word + shape + tint).

**Component system:** Chakra UI v3 only — compound components (`Field.Root`, `Dialog.Root`, etc.). `NativeSelect` is avoided because it does not inherit Chakra theme tokens; select controls use `chakra.select` with the shared token recipe (`shared/utils/selectStyles.ts`), as the shipped Postgres, Layout, Telemetry, Theming and Companion panes already do.

### 3.6 Fredo Setup is retired (#3468)

The former `plugin-setup` / "Fredo Setup" section was removed by #3468 and is **not** part of this direction, is not placed in any of the five groups and must not be reinstated. At the retention-inventory tip `plugin-setup|PluginSetup` has 0 matches in `apps/ui/src`. It is recorded as a retired row in the retention map so the map is closed-world.

---

## 4. Retention map

### 4.1 Derivation record

**Inventory tip:** `spec/3469` @ `2d7eeb95d29cc6f80668b6b6daac6921a1e0e97f`, dated **2026-12-16**. Re-derived in the implementation worktree at that tip (base `origin/main` = `2d7eeb95d29cc6f80668b6b6daac6921a1e0e97f`); the spike is docs-only, so the product tree is unchanged from this tip.

**Executed searches over `apps/ui/src` at the tip** (run with the repository Grep tool; equivalent to `rg <pattern> apps/ui/src`):

| Search | Result at the tip |
|--------|-------------------|
| `<NavItem id=` in `applications/settings-app/components/SettingsSurface.tsx` | **9** matches — lines 166 `companion`, 169 `appearance`, 172 `telemetry`, 175 `apps`, 183 `ingest`, 186 `postgres`, 189 `layout` (`LAYOUT_NAV_ID`), 196 `installed-apps`, 201 `credits` |
| `hasSettings = true` in `apps/ui/src` | **2** matches — `database-client/DatabaseClientFeature.tsx:670`, `terminal/TerminalFeature.tsx:15` |
| `renderSettings\(\)` in `apps/ui/src` | **3** feature declarations — `DatabaseClientFeature.tsx:676`, `TerminalFeature.tsx:43`, `ThemingFeature.tsx:23` (the last with `hasSettings = false` at `:17`, a non-discovered override); remaining hits are test-helper `renderSettings()` calls |
| `plugin-setup` and `PluginSetup` in `apps/ui/src` | **0** matches — #3468 has landed; the static census is 9 sections |
| `VoiceInputSettings` in `CompanionSettingsPanel.tsx` | **3** matches — import `:26`, a prose comment naming the component `:895`, and render `:898` (one nested group inside Companion) |
| `ProfileSettingsComponent` in `apps/ui/src` | **2** matches — definition `applications/home/components/ProfileSettingsComponent.tsx:39` and export `applications/home/index.ts:2`; **0** mounts in `SettingsSurface` (outside the retention population, Section 5.2) |
| Read of `SettingsSurface.tsx` imports `:4-15` and render sites `:230-270`, plus each mounted component's source | **12** mounted settings components + **1** nested `VoiceInputSettings`; **3** nested/sub-components (`CompanionSetupWizard`, `ZoneLayoutEditor`, `RemoveInstalledAppDialog`) |

**Row count:** the retention map in 4.2 has **29 data rows**. The 29 rows are: 9 static-section rows; 12 mounted-settings-component entries (including the `database-client`/`DatabaseClientSettings` and `terminal`/`TerminalSettings` rows, each of which is both a contributor declaration and a mounted component); 1 nested-group row (`VoiceInputSettings`); 3 nested sub-component rows (`CompanionSetupWizard`, `ZoneLayoutEditor`, `RemoveInstalledAppDialog`); 1 further app-level contributor row (the theming override); 1 shell save-plumbing row (`SettingsSaveProvider` / `useSettingsSave` / `SaveFooter`); 1 shell row (`SettingsSurface`); and 1 retired-section row (Fredo Setup / `plugin-setup`). Every row has a non-empty proposed home or an explicit retirement disposition.

### 4.2 Retention map

| Current id / path | Owner | Current location (file:line) | Current controls / groups | Proposed home under pinned IA | Disposition | Notes |
|---|---|---|---|---|---|---|
| `companion` (static section) | settings-app static id | `settings-app/components/SettingsSurface.tsx:166`; mounts `CompanionSettingsPanel` (`:230-231`) | Section nav "Companion"; Companion pane body | **Companion › Companion** | move | Default section stays `companion` (`SettingsSurface.tsx:131`) |
| `appearance` (static section) | settings-app static id | `SettingsSurface.tsx:169`; renders `BackgroundSettings` then `ThemingSettings` (`:239-240`) | Section nav "Appearance"; Desktop background group + Theme group | **General › Appearance** | move | Shell owns the section padding (the current `p={0}` wrapper is normalised) |
| `telemetry` (static section) | settings-app static id | `SettingsSurface.tsx:172`; mounts `TelemetrySettings` (`:244`) | Section nav "Telemetry"; see `TelemetrySettings` row | **Agent & data › Telemetry** | move | — |
| `apps` (static section) | settings-app static id | `SettingsSurface.tsx:175`, testid `settings-nav-apps`; mounts `AppPresentationSettings` (`:247`) | Section nav "Apps"; per-app Main window / Own window rows | **Applications › Apps** | move | First item of the Applications group |
| `ingest` (static section, rendered "Background capture") | settings-app static id | `SettingsSurface.tsx:183`, testid `settings-nav-ingest`; mounts `IngestAutostartSettings` (`:250`) | Section nav "Background capture"; see `IngestAutostartSettings` row | **Agent & data › Background capture** | move | Label and id unchanged |
| `postgres` (static section, rendered "Database") | settings-app static id | `SettingsSurface.tsx:186`, testid `settings-nav-postgres`; mounts `PostgresSettings` (`:253`) | Section nav "Database"; see `PostgresSettings` row | **Agent & data › Database** | move | — |
| `layout` (static section, nav id `LAYOUT_NAV_ID = 'layout'`) | settings-app static id | `SettingsSurface.tsx:189`, testid `settings-nav-layout`; `LayoutSettings.tsx:68`; mounts `LayoutSettings` (`:256`) | Section nav "Layout"; see `LayoutSettings` row | **General › Layout** | move | `LAYOUT_NAV_ID` stays `'layout'` (no id churn) |
| `installed-apps` (static section, rendered "Installed applications") | settings-app static id | `SettingsSurface.tsx:196`, testid `settings-nav-installed-apps`; mounts `InstalledAppsSettings` (`:259`) | Section nav "Installed applications"; see `InstalledAppsSettings` row | **Applications › Installed applications** | move | Stays a STATIC section — the installed trust tier never joins auto-discovery (`SettingsSurface.tsx:191-196`) |
| `credits` (static section) | settings-app static id | `SettingsSurface.tsx:201`, testid `settings-nav-credits`; mounts `CreditsSettings` (`:262`) | Section nav "Credits"; see `CreditsSettings` row | **About › Credits** | move | Last item of the About group |
| `CompanionSettingsPanel` | shared companion component (`shared/components/companion/`) | `CompanionSettingsPanel.tsx:621`; mounted `SettingsSurface.tsx:4, 230-231` | Companion engine group (Companion backend segmented control Automatic / GPU / CPU, running-on readout); Behavior group (Show Fredo Companion switch, Auto-return after inactivity seconds, Sending while Fredo is replying select, Keep replies open after pointer leaves seconds, commit announcers); Teleport tip; embeds `CompanionSetupWizard` and `VoiceInputSettings` | **Companion › Companion** | retain | Component stays in its owning module; padding owned by the shell; engine backend becomes an Advanced-disclosure group |
| `CompanionSetupWizard` | shared companion component (nested) | `CompanionSetupWizard.tsx:237`; rendered `CompanionSettingsPanel.tsx:607` | Prerequisite rows with run actions and Re-check; optional steps; hand-off card (`companion-setup-wizard`, `companion-setup-summary`, `companion-setup-optional`, `companion-setup-handoff`) | **Companion › Companion — not-ready gate** | retain | A readiness gate, not a setting; its actions keep their own error feedback |
| `VoiceInputSettings` (nested in CompanionSettingsPanel) | shared companion component (nested) | `VoiceInputSettings.tsx:384-635`; import `CompanionSettingsPanel.tsx:26`, render `:898` | Voice input group: Hold Space to dictate switch (`aria-label="Enable voice input"`), Model audio status row (`companion-voice-model-audio-row`) with Change model / Try again, Input device select (`companion-voice-device-select`) with Re-scan, settings announcer (`companion-voice-settings-announcer`) | **Companion › Companion — Voice input group** | retain | Third group inside Companion, not a nav item; the nested trap is explicitly mapped here |
| `BackgroundSettings` | home app (`applications/home/components/background/`) | `BackgroundSettings.tsx:93-288`; mounted `SettingsSurface.tsx:7, 239` | Desktop Background radiogroup (`desktop-background-chooser`): None + procedural recipes + Life; motion status line; Life CC BY-SA attribution notice | **General › Appearance — Desktop background group** | retain | Immediate apply stays; first group in Appearance |
| `ThemingSettings` | theming app (`applications/theming/components/`) | `ThemingSettings.tsx:203-457`; mounted via `ThemingFeature` override at `SettingsSurface.tsx:6, 240` | Theme Presets select; Accent Colors (Primary, Secondary, Border); Backgrounds (App background, Surface / cards, Header / sidebar); Text (Primary, Muted); Status (Success, Warning, Error, Info); Fonts (Heading, Subheading, Body); per-row colour picker, read-only hex field and per-row Reset; "Reset to theme defaults"; NewPresetPrompt (save/discard) | **General › Appearance — Theme group** | split | Preset selector and reset stay level 1; per-token colour and font rows move under the Appearance Advanced disclosure; user-chosen colour literals are user data, all chrome remains token-only |
| `TelemetrySettings` | home app (`applications/home/components/settings/`) | `TelemetrySettings.tsx:59-440`; mounted `SettingsSurface.tsx:7, 244` | Tracing switch; Metrics switch; Logging switch; Retention select (7 / 14 / 30 days); Min Log Level select; Aggregation select; Purge All Telemetry button + confirm dialog; compact stats line | **Agent & data › Telemetry** | split | Tracing, Metrics, Logging, Retention and Purge stay level 1; Min Log Level and Aggregation move under Advanced |
| `AppPresentationSettings` | settings-app | `AppPresentationSettings.tsx:239-454`; mounted `SettingsSurface.tsx:11, 247` | Per-showable-app row (`app-presentation-row-<id>`), Main window / Own window radiogroup (`app-presentation-mode-<id>`), multi-window disabled note, status live region (`app-presentation-status`), Terminal confirm dialog (Cancel / Change and end sessions), loading skeleton, empty state | **Applications › Apps** | retain | The Main/Own control stays here; per-app internal preferences live on the app's own settings page |
| `IngestAutostartSettings` | ingest app (`applications/ingest/`) | `IngestAutostartSettings.tsx:170-410`; mounted `SettingsSurface.tsx:8, 250` | "Start background capture when I sign in" switch (`settings-ingest-autostart-toggle`); capture status line (`settings-ingest-capture-status`) + detail; timing / unavailable / error line (`settings-ingest-autostart-timing`) | **Agent & data › Background capture** | retain | Two-register copy separation (capture vs login entry) kept verbatim |
| `PostgresSettings` | settings-app | `PostgresSettings.tsx:161-692`; mounted `SettingsSurface.tsx:14, 253` | Database password input; Port mode Automatic / Fixed radiogroup + port number input; Log verbosity select; Apply button; Reset database… button + alertdialog (acknowledgement checkbox, Cancel, Reset database); status strip; apply result | **Agent & data › Database** | retain | Single Apply batch is the one declared deferred-commit exception; Log verbosity moves under Advanced; write-only password clearing stays |
| `LayoutSettings` | settings-app | `LayoutSettings.tsx:114-491`; mounted `SettingsSurface.tsx:13, 256` | Enable layout management switch (`layout-enabled-toggle`); Active layout select (`layout-active-select`); Zone gap input (`layout-gap-input`); Activation chord select (`layout-chord-select`); New layout button; per-layout Use / Edit / Delete; inline delete confirm; status line | **General › Layout** | split | Enable, Active layout and the layout list stay level 1; Zone gap and Activation chord move under Advanced; the editor opens in place |
| `ZoneLayoutEditor` | settings-app (nested) | `ZoneLayoutEditor.tsx:105`; rendered `LayoutSettings.tsx:65, 440-448` | Layout name input; template preset (Columns / Rows / Grid / Main + side); count / main-fraction controls; preview zone selection + split; Save / Cancel; inline error | **General › Layout — in-place editor card** | retain | Editor stays in place (not modal, no focus trap); reached from New layout / Edit |
| `InstalledAppsSettings` | settings-app | `InstalledAppsSettings.tsx:526-1104`; mounted `SettingsSurface.tsx:12, 259` | Install application package… button; Load development build… button; per-entry Turn off / Turn on and Remove; grants section Allow / Revoke per high-risk capability; empty / loading / list-failed / action-refusal / consent-refusal states; v1 limitations block | **Applications › Installed applications** | retain | Static section, second trust tier; row controls stay in the row and consent controls stay in their own section |
| `RemoveInstalledAppDialog` | settings-app (nested) | `RemoveInstalledAppDialog.tsx:80-175`; rendered `InstalledAppsSettings.tsx:1096-1101` | Cancel (initial focus); Remove application confirm; data-treatment disclosure sentence | **Applications › Installed applications — removal confirmation dialog** | retain | Destructive confirmation per the single confirmation rule; focus hand-off contract kept |
| `CreditsSettings` | settings-app (`settings-app/credits/`) | `CreditsSettings.tsx:419-565`; mounted `SettingsSurface.tsx:15, 262` | Licence-body accordion triggers (`credits-body-*`); upstream link buttons (`credits-link-*`); canonical source footer; static groups Third-party components, Fredo's own licence, Design references, Trademarks | **About › Credits** | retain | Static content: no loading/empty state; the per-link refusal inline stays |
| `database-client` — app settings contributor (`DatabaseClientSettings`) | feature app id `database-client` | `DatabaseClientFeature.tsx:670` (`hasSettings = true`), `:676` (`renderSettings()` → `DatabaseClientSettings`); panel `DatabaseClientSettings.tsx:33-176` | Default row limit input (`db-settings-default-row-limit`); Page size input (`db-settings-page-size`); Confirm destructive statements switch (`db-settings-confirm-destructive`); save status (`db-settings-status`); registers `useSettingsSave` at `:79` | **Applications › Database client** (built-in app settings page) | move | Declared contribution under Applications (Section 6); migrate from footer save to immediate apply |
| `terminal` — app settings contributor (`TerminalSettings`) | feature app id `terminal` | `TerminalFeature.tsx:15` (`hasSettings = true`), `:43` (`renderSettings()` → `TerminalSettings`); panel `TerminalSettings.tsx:26-106` | Default session type radiogroup (shell, opencode, copilot); Working directory input; save status; registers `useSettingsSave` at `:55` | **Applications › Terminal** (built-in app settings page) | move | Declared contribution under Applications (Section 6); migrate from footer save to immediate apply; presentation control stays in Applications › Apps |
| `theming` — non-discovered override | feature app id `theming` | `ThemingFeature.tsx:17` (`hasSettings = false`), `:23` (`renderSettings()` → `ThemingSettings`); content mounted directly inside `appearance` at `SettingsSurface.tsx:6, 240` | ThemingSettings content (see the ThemingSettings row) | **General › Appearance — Theme group (in-section contribution)** | split | Acknowledged as an OVERRIDE, not auto-discovered: the registry filter `hasSettings && typeof renderSettings === 'function'` (`SettingsSurface.tsx:123-124`) excludes it; convert to a declared in-section contribution (Section 6) |
| Settings save plumbing — `SettingsSaveProvider`, `useSettingsSave`, `SaveFooter` | settings-app shell | `applications/settings/SettingsSaveContext.tsx:29-58`; `SettingsSurface.tsx:84-116, 227, 272` | Unified Save button rendered only when a panel registered a save function; provider re-keyed per section (`key={activeSection}`) | **Retired by the pinned save model — no shell Save footer; each control commits immediately** | retire-with-reason | Only `terminal` and `database-client` register a save function today; remove the provider/footer once both migrate |
| Settings shell — `SettingsSurface` (sidebar, section mount) | settings-app | `SettingsSurface.tsx:118-278` | Fixed 220 px sidebar `NavItem` list, default `companion`, section content mapping (`:230-270`), "Applications" header for discovered tabs, `SettingsSaveProvider key={activeSection}` | **New grouped sidebar (5 groups) + in-surface search + one padded content region** | split | Shell refactor belongs to the follow-up implementation slice (out of scope here); static nav ids preserved; discovered tabs become the Applications group's "Application settings" sub-list |
| Fredo Setup / `plugin-setup` (retired section) | n/a — retired by #3468 | Absent from `apps/ui/src` at the tip (`plugin-setup` and `PluginSetup` → 0 matches) | None (removed) | **None — retired by #3468, not reinstated** | retire-with-reason | Recorded so the map is closed-world; must not reappear in the proposed IA |

---

## 5. Edge / negative dispositions

### 5.1 Fredo constraint families — explicit disposition + recommendation

| Constraint family | Conflict? | Disposition | Recommendation |
|---|---|---|---|
| **Chakra UI v3 only** | No conflict — the direction uses only Chakra v3 compound components (`Field.Root`, `Dialog.Root`, `Switch.Root`, `RadioCard.Root`, `SegmentGroup`, `Accordion`, etc.) | Conforms | Keep Chakra UI v3 as the only component system; the follow-up slice extends the existing token-literal audit (`SettingsSurface.theming.test.tsx` `AUDITED_FILES`) to every Settings file it adds or rewrites |
| **Theme-token colours (no hardcoded hex/rgba, no alpha-append onto `var()`, use `tint()`)** | One documented boundary: the theming colour picker stores user-chosen colour literals (user data). Everything else — all chrome, focus rings, status colours, tints — comes from semantic tokens / CSS variables | Conforms; boundary retained | Chrome stays token-only; tints use `tint()`; never append alpha onto a `var()` reference (invalid CSS); the colour-picker values are stored as user data in the theme store, never as component chrome |
| **Theme contract / contrast and composition gates** | No conflict — the direction pins focus rings and contrast to the theme contract's floors (`BODY_FLOOR = 4.5`, `UI_FLOOR = 3` in `apps/ui/src/app/theme/contract/surfaces.ts:59-60`) on both light and dark presets | Conforms | The follow-up slice adds any new shell surfaces/states to the contract and contrast gate and pre-validates each new pair on all shipped presets; colour is never the sole carrier of state (word + shape + tint) |
| **Keyboard / a11y (exactly three platform chords; suppression precedence `terminal > modal > text-entry`)** | No conflict — the search field is an in-surface text-entry input; no chord, bare key or fourth shortcut is introduced; focus in a text-entry field suppresses the platform chords through the existing classifier | Conforms | Keep the three chords and the fixed precedence; do not add a global Settings shortcut; the sidebar search is reached by `Tab` inside Settings |
| **Multi-window app model** | No conflict — Settings stays a single-window app (`SettingsFeature.tsx`: `isMultiWindow = false`); per-app presentation (Main window / Own window) remains in Applications › Apps; section deep-link is optional and, if added, uses the stable section id | Conforms | Do not give Settings multiple windows; do not change the window model in the redesign; keep app presentation as the one place a window mode is chosen |
| **Per-app extensibility** | Potential conflict if installed apps were folded into the auto-discovered built-in registry (they are a second trust tier) | Conforms under the Section 6 contract | Built-in app contributions are auto-discovered via the declared contract; installed-app contributions live in a separate, validated tier with safe rendering; the settings shell never auto-discovers an installed app as a built-in feature tab |

### 5.2 Non-fitting current settings and patterns — disposition + recommendation

| Non-fitting item | Why it does not fit | Disposition | Recommendation |
|---|---|---|---|
| **Per-section save split** — Save footer (`terminal`, `database-client`) vs local Apply (`postgres`) vs immediate write-through (others) | The split is the inconsistency this spike removes; the same kind of control behaves differently in different sections | Retire the split | One immediate-apply model (3.3); `postgres`'s single Apply batch is the one declared deferred-commit exception (restart-bound); all other sections write per control; `SettingsSaveProvider`/`SaveFooter` retire after the two contributors migrate |
| **`ThemingFeature` hidden override** (`hasSettings = false` yet `renderSettings()` defined; content mounted directly in `appearance`) | A hidden special case bypassing the discovery contract; a third pattern alongside static sections and discovered tabs | Adapt | Convert to a declared in-section contribution to Appearance under the Section 6 contract; `ThemingSettings` keeps rendering inside Appearance; retire the `hasSettings=false` + `renderSettings()` override shape |
| **Inconsistent section padding wrappers** (`p={5}` on most sections; `p={0}`/unstyled on companion, appearance, layout, installed-apps) | Layout inconsistency is part of the "messy" premise; padding owned by each component prevents one consistent surface | Adapt | The shell owns one padded content region; section components supply content only and drop their own outer padding hacks |
| **TelemetrySettings swallows write failures and renders nothing while loading** (`loadingInitial ? null`; IPC failures caught with no feedback) | Violates the local error-state and loading-skeleton rules; a failed toggle silently reverts with no explanation | Adapt | Add a skeleton loading state and inline error feedback at the failing control (with a section-local live-region announcement) in the follow-up slice; the write path must surface failure (see backend/IPC note below) |
| **`settingsService.set` swallows write errors** (observed in the settings path used by Telemetry/Companion comments) | Per-control failure feedback at the failing control cannot be built on a write path that hides failures | Adapt (frontend write path) | Settings panels use a write path that returns failure so the failing control can show it; no backend storage redesign is decided here — this is a frontend/IPC-surface note |
| **Reset-to-default absent from most controls** (only Theming has per-row reset and "Reset to theme defaults"; other sections have none) | The direction requires reset per control and per section where a default exists | Adapt | Add the per-control reset affordance and the per-section "Reset section to defaults" action (3.3); Database's **Reset database** stays a destructive action and is not re-labelled as a default reset |
| **Dialogs/confirmations vary** (Postgres alertdialog with acknowledgement, RemoveInstalledAppDialog focus contract, AppPresentation terminal confirm, Layout inline alertdialog, Telemetry purge dialog) | The confirmation pattern is inconsistent across destructive actions | Adapt (unify the pattern, keep each confirmation's content) | All destructive/hard-to-reverse actions confirm with initial focus on Cancel, focus return to trigger, explicit acknowledgement where irreversible, and copy naming the consequence; keep each dialog's shipped task-specific copy |
| **Select chrome uses `chakra.select`, never `NativeSelect`** (Postgres, Layout, Telemetry, Theming, Companion) | `NativeSelect` does not inherit Chakra theme tokens; a regression would break the theme contract | Retain as documented convention | Keep the shared `selectStyles.ts` recipe on `chakra.select` for every select; `NativeSelect` is avoided across Settings |
| **Theming dirty-edit prompt (`NewPresetPrompt`)** | It is a dirty-edit gate that exists only because editing a preset token diverges from the preset; under immediate apply the edit is already applied | Adapt | Keep the token edit applying immediately; convert the prompt into a non-blocking "Save as a preset?" affordance rather than a blocking save/discard gate; keep "Reset to theme defaults" as the section reset action |
| **Desktop background motion status line** (display-only; OS reduced motion is the only off switch) | There is no in-app motion switch — intentional, not an omission | Retain as documented behaviour | Keep the status line and the OS-reduced-motion behaviour; do not add a new motion setting in the redesign |
| **Installed-app management is a static section, not a contribution** (with its own deploy/trust semantics) | Installed apps are a second trust tier and must never join the built-in auto-discovery registry (`SettingsSurface.tsx:191-196`) | Retain as documented exception | Keep Installed applications a static section; installed-app *settings contributions* use a separate validated tier (Section 6) |
| **`ProfileSettingsComponent` boundary (R-4a)** — `apps/ui/src/applications/home/components/ProfileSettingsComponent.tsx`, exported at `apps/ui/src/applications/home/index.ts:2` | An Azure DevOps PAT panel (`validatePAT`, `storePAT`, profile display) that is **not mounted by `SettingsSurface`** at this tip: a grep for `ProfileSettingsComponent` over `apps/ui/src` returns only the definition (`ProfileSettingsComponent.tsx:39`) and the export (`home/index.ts:2`) — zero mounts in the Settings shell | **Outside the current-Settings retention population** (not mounted by `SettingsSurface` at the base tip), so it is not a retention-map row and no working Settings control is dropped | Do not mount it directly from `SettingsSurface` in the redesign. If the Azure DevOps integration is revived, contribute it through the Section 6 contract as a per-app settings page (or retire it in a separate spec if the integration is abandoned) |

**Backend / IPC notes the direction would require (not decided by this spike):**

- Surfacing write failures from the settings write path so a failing control can show an error.
- Exposing each control's default value (or a documented default read) for reset-to-default where defaults live only on the backend.
- A declaration in the installed-app manifest for an installed app's settings contribution (plus host-side validation) — an installed-app settings contribution is not expressible without it.
- A settings search needs each section to declare its setting labels/keywords on the frontend (a static registry); no backend storage change is required for it.

---

## 6. Recommended per-app settings extensibility model

### 6.1 The contribution contract

Replace `hasSettings` + `renderSettings()` with one declared contribution descriptor on the application class (built-in apps) and on the install manifest (installed apps):

```text
SettingsContribution {
  id: string                     // required — stable, namespaced `<appId>.<slug>`
  title: string                  // required — nav label and section heading (e.g. "SQL Studio", "Terminal")
  group: SettingsGroupId         // required — one of the five top-level groups, e.g. 'applications'
  placement: 'section' | 'in-section'  // required — 'section' adds a nav row; 'in-section' targets an existing section id
  targetSectionId?: string       // required when placement = 'in-section' (e.g. 'appearance')
  order: number                  // required — ascending within the group; ties broken by title, then id
  keywords?: readonly string[]   // OPTIONAL — extra search synonyms, matched alongside title and setting labels
  saveSemantics: 'immediate'     // required — must declare compatibility with the one save model
  render(): ReactElement         // required — panel content rendered inside the shell's section wrapper
}
```

- **What a contribution declares:** stable id, group/target placement, title, order, optional search keywords, and save-semantics compatibility. `keywords` and `targetSectionId` (except for in-section placements) are optional; `id`, `title`, `group`, `placement`, `order`, `saveSemantics` and `render` are required.
- **Placement:** `placement: 'section'` renders a nav row inside its `group` (built-in app pages: `applications`; installed app contributions: marked as the installed tier). `placement: 'in-section'` renders inside `targetSectionId` (the theming override becomes `{ id: 'theming.appearance', group: 'general', placement: 'in-section', targetSectionId: 'appearance' }`). Placement inside a section is an inline group, never a third disclosure level.
- **Save-semantics compatibility:** a contribution declares `saveSemantics: 'immediate'` and commits per control; the shell offers no save registration. The one deferred-commit batch is a static-section concern (Database), not open to contributions; a contribution that genuinely needs a batch must not be added without a direction amendment.

### 6.2 Ordering, namespacing, validation, safe rendering and trust tiers

- **Ordering / grouping:** contributions are placed by `group` then `order` (ascending), ties broken by `title` then `id`; there is no registry-insertion-order dependence.
- **Namespacing / collision rule:** a contribution's `id` must be `<appId>.<slug>` where `<appId>` equals the owning application's id (built-in or installed). App ids are already unique in the application registry and in the installed-app list, so two apps cannot collide. Reserved built-in static ids (`companion`, `appearance`, `telemetry`, `apps`, `ingest`, `postgres`, `layout`, `installed-apps`, `credits`) are rejected as contribution ids.
- **Validation:** at registration, the shell validates required fields, id shape (`<appId>.<slug>`), reserved-id avoidance, `group` membership, `targetSectionId` existence for in-section placements, and `order` being a finite number. An invalid contribution is refused with a named reason (recorded once, surfaced to the maintainer), is not rendered as a nav item, and never crashes the shell; a duplicate id is first-registered-wins with the later one refused by name.
- **Safe rendering:** every contribution is wrapped in a React error boundary inside the content pane. A contribution that throws renders a local error card in its own section ("This app's settings could not be displayed") while the shell, sidebar, search and every other section stay functional — a section never takes the shell down, and a failed contribution is never a blank pane.
- **Trust tiers:** **built-in tier** = applications shipped in the bundled registry (discovered from the declarative contribution declaration; no central-list edits needed). **Installed tier** = applications the user installed from a package; their contributions are read from the install manifest, validated by the host before registration, displayed in the same Applications group under a labelled installed sub-list with an "Installed application" marker, and never merge into the built-in auto-discovery registry. An installed contribution that fails validation is simply not offered (no partial rendering).

### 6.3 Trade-offs against the current `hasSettings`/`renderSettings()` contract

| Area | Current contract | Recommended contract | Trade-off |
|---|---|---|---|
| **Discovery** | `hasSettings` boolean + optional `renderSettings()`, filtered from the built-in registry (`SettingsSurface.tsx:122-127`); a feature with `hasSettings` but no `renderSettings` creates no nav item (and is silently ignored) | Auto-discovery of built-ins stays, but via a declarative contribution descriptor (id, placement, group, order, keywords) | HasSettings's "boolean + method" is the smallest possible contract; the descriptor adds fields. Gain: placement, ordering, search keywords, validation and a named refusal in place of a silent ignore |
| **Ordering / grouping** | Discovered tabs are appended under one fixed "Applications" header in registry/insertion order — the shell decides the grouping; a contributor cannot say where it belongs | Contribution declares `group`, `order`, and `placement`/`targetSectionId`; the shell places it deterministically | Contributors can be placed into the new IA and the in-section override becomes a legal declaration; the shell no longer needs a special-case mount for theming |
| **Save registration** | Panel calls `useSettingsSave(fn)` to register with the shell's `SaveFooter` (guidance in `FredoApplicationClass.ts:155-172`); panels may also bypass it | No save registration; one immediate-apply model; `saveSemantics` declares compatibility | Removes per-panel save plumbing and the footer; requires the two existing panels to move to per-control commit (small, local change) |
| **Installed-app trust tier** | Installed apps cannot contribute settings at all; the installed tier is a static section only (`SettingsSurface.tsx:191-196`) | A separate installed tier reads contributions from the install manifest, validates them, marks them, and error-boundaries their render | Opens settings contribution to installed apps without weakening the built-in tier's discovery path; adds manifest/validation work on the host (noted as a future backend slice) |
| **Theming override case** | `ThemingFeature.tsx:17` sets `hasSettings = false` while defining `renderSettings()` at `:23`; `ThemingSettings` is mounted directly inside Appearance at `SettingsSurface.tsx:240` — a hidden special case | Expressed as an in-section contribution declaring `placement: 'in-section', targetSectionId: 'appearance'` | Removes the hidden override; the theming feature still owns its panel and remains mounted inside Appearance |

### 6.4 Migration impact for the existing contributors

- **`database-client`** (`DatabaseClientFeature.tsx:670, 676` → `DatabaseClientSettings`): replace `hasSettings = true` + `renderSettings()` with a contribution descriptor (`id: 'database-client.preferences'`, `title: 'SQL Studio'`, `group: 'applications'`, `placement: 'section'`, declared order); drop the `useSettingsSave` registration and commit each field immediately; no change to its storage keys or defaults.
- **`terminal`** (`TerminalFeature.tsx:15, 43` → `TerminalSettings`): replace `hasSettings = true` + `renderSettings()` with a contribution descriptor (`id: 'terminal.defaults'`, `title: 'Terminal'`, `group: 'applications'`, `placement: 'section'`, declared order); drop the `useSettingsSave` registration and commit each field immediately; the window-mode control is not moved back into this panel — it stays in Applications › Apps.
- **`theming`** (`ThemingFeature.tsx:17, 23` → `ThemingSettings`): replace the `hasSettings = false` override with an in-section contribution targeting `appearance`; keep `ThemingSettings` mounted inside Appearance; map "Reset to theme defaults" to the section reset action and the per-row reset to the per-control reset.

---

## Decision summary

- **IA:** five task-based groups (General, Companion, Agent & data, Applications, About) placing all nine surviving static sections and all app-contributed settings pages; Fredo Setup / `plugin-setup` retired by #3468 and not reinstated.
- **Navigation + search:** grouped-sidebar master–detail with a Settings-local search field (scope, matching, zero-result, keyboard order, focus placement and hidden-active behaviour specified in 3.2); no new global shortcut.
- **Save / apply / reset:** one immediate-apply model with per-control feedback, per-control and per-section reset, confirmed destructive actions, and the Database restart-bound batch as the single declared deferred-commit exception; `SettingsSaveProvider`/`SaveFooter` retired after migration.
- **Disclosure + states:** at most two levels (Normal + Advanced with a labelled discovery control); every section has defined loading/empty/error states and never renders a blank pane.
- **Accessibility:** seven binding requirements, Chakra UI v3 only, `NativeSelect` avoided, theme-contract floors (`BODY_FLOOR = 4.5`, `UI_FLOOR = 3`), token-only colours, `tint()` for tints.
- **Extensibility:** declarative `SettingsContribution` contract with required id/title/group/placement/order/saveSemantics, optional keywords, `<appId>.<slug>` namespacing, registration validation, error-boundary safe rendering, and separate built-in and installed trust tiers — with migration impact named for `database-client`, `terminal` and `theming`.

*Authored by Developer*
