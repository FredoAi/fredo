# model-config-attribution - Functional

Durable test suite for **model-configuration attribution of agent turns**: the plugin stamps
`fredo.model_config.version` (a deterministic digest of the active model configuration),
`gen_ai.request.reasoning.level` (the resolved effort string) and `gen_ai.agent.name` (the
registry agent-role key) on every `fredo.llm` span, and omits the version when the configuration
cannot be resolved. Seeded by Spec #3342 at `origin/main` `f1687c3` (row ids PROVISIONAL — re-read
this file before promoting a later spec's rows into the `F-` tail).

Plan mapping: **F-1 ↔ R-1 (AC1)**, **F-2 ↔ R-2 (AC2)**, **F-3 ↔ R-3 (AC3)**, **F-4 ↔ R-4 (AC4)**,
**F-5 ↔ R-4 doc / copy contract**, **F-6 ↔ R-5 (AC5)**. F-7 is the cross-cutting emitted-key census.

> **Drive (see the plan's "The drive" for the exact command block).** The lever for every leg is the
> plugin's `FREDO_MODEL_CONFIG_PATH` seam, injected at a COLD `dev-env.ps1 -Action Up ... -EnvVar
> "FREDO_MODEL_CONFIG_PATH=<abs path>"`. The committed fixtures live at
> `apps/opencode-plugin/src/fixtures/model-config/`. **Never edit `opencode.json`** — it is
> human-owned. Copy a fixture's CONTENT into the scratch active file under `.opencode/tmp/<issue>/`
> and open a NEW Terminal session per leg: a new session is a new `opencode` process, hence a fresh
> plugin init and a fresh read.
>
> **Read:** `telemetry-query.ps1 -Manifest .opencode/tmp/envs/spec<N>/manifest.json`, against a
> CLOSED span (`end_time_ns IS NOT NULL`). Record the port the evidence came from. `ports.pg` = `0`
> means re-resolve (never guess). The password is the OS-keychain one — the loopback fallback fails.

- [ ] **F-1 (R-1 / AC1): a resolved-config turn carries a 12-hex version, stably.**
  Drive one turn under the `era-a.json` fixture (seam active), then a second turn in the same
  session. Read the turn's `fredo.llm` span.
  **Expected:** `jsonb_exists(attributes_json::jsonb,'fredo.model_config.version')` is `true` and
  the value matches `^[0-9a-f]{12}$`; the second turn carries the SAME value.
  **Control (must redden):** the pre-change tree has no such key; a `"unknown"`/`null`/`""`
  placeholder is a FAIL, not a pass.
  **Data:** `era-a.json` + the seam (ST-1); the plugin rebuilt from the spec tip and re-installed
  through the app's native path (ST-2).

- [ ] **F-2 (R-2 / AC2): the version follows the configuration, and only the keys it reads.**
  Three sequential sessions swapping the active file's content: `era-a.json` → `era-b-effort-max.json`
  → `era-a.json`; read the three versions. Then a fourth with `era-a-perms-only.json`.
  **Expected:** V1 ≠ V2, V3 = V1, V4 = V1 — all matching the regex.
  **Control (must redden):** V1 = V2 means the digest ignores effort (the rejected payload route);
  V3 ≠ V1 means a non-deterministic digest; V4 ≠ V1 means a whole-file digest.
  **Data:** `era-a.json`, `era-b-effort-max.json`, `era-a-perms-only.json` (all ST-1). The
  canonical-JSON half (key reorder + whitespace ⇒ same digest) is the ST-1 unit pin
  `model-config.test.ts`, run with `pnpm --filter @fredo/fredo-opencode-plugin test`.
  **Note:** the era-b leg proves the DIGEST follows the config — the turn itself ran under the real
  model, not at `max`. Do not read `max` off it as an attribution claim.

- [ ] **F-3 (R-3 / AC3): the resolved effort is recoverable, exact, and omitted when unresolvable.**
  Read `gen_ai.request.reasoning.level` off the era-a, era-b, `legacy-agent-singular` and
  `era-c-no-effort` turns; then run the ST-3 recipe's version→effort read.
  **Expected:** `high`, `max`, `high` (from the legacy per-agent field), and ABSENT respectively —
  the configuration's exact strings, never normalised or translated. The `era-c-no-effort` turn
  still carries `fredo.model_config.version`. The recipe returns a version→effort mapping row.
  **Control (must redden):** a normalised value (`max` → `high`/`medium`), an `"unknown"` placeholder,
  or a version dropped because only the effort was unresolved.
  **Data:** `era-a.json`, `era-b-effort-max.json`, `legacy-agent-singular.json`,
  `era-c-no-effort.json` (ST-1); the recipe in `.opencode/skills/telemetry-query/SKILL.md` (ST-3).

- [ ] **F-4 (R-4 / AC4): the record is queryable by version × agent role.**
  Run the ST-3 SELECT (one statement) over `telemetry_spans` filtered to `span_name = 'fredo.llm'`
  and the round's window.
  **Expected:** one row per (version × `gen_ai.agent.name` × reasoning level) for the captured
  turns; `config_version` matches the regex (never `(unresolved)`); `agent_role` is never
  `(unknown)` and EQUALS the flat `agent` value on the same span — the grouping key is the REGISTRY
  key `gen_ai.agent.name`, not the flat `agent`; `turns` ≥ 1; `input_tokens` / `output_tokens` /
  `reasoning_tokens` / `cost_usd` are non-null sums.
  **Control A (non-vacuity):** grouping by `gen_ai.agent.role` (a key the plugin never emits) reads
  `(unknown)` — so a non-unknown reading is meaningful.
  **Control B (COALESCE is load-bearing):** on a group whose turns all omit
  `gen_ai.usage.reasoning.output_tokens`, the recipe reads `0` and the un-COALESCEd variant reads
  NULL / drops the group. Paste both.
  **Population:** every `fredo.llm` span in the window — quote the count.

- [ ] **F-5 (R-4 doc / copy contract) `[NEW]`: the reference doc names the three keys honestly.**
  Read `docs/telemetry-reference.md` §1.2 and the ST-3 recipe; quote the sentences read.
  **Expected:** `fredo.model_config.version` in the Fredo-native table and
  `gen_ai.request.reasoning.level` in the conformant table, each marked available in Fredo; the
  `gen_ai.agent.name` row says it is also stamped on `fredo.llm` (it said "Subagent name (agent
  spans)" only) and stays a registry key in the CONFORMANT table; the version row does not inherit
  the "added by the adapter" provenance (it is plugin-emitted); no `gen_ai.*` name is used for the
  version.
  **Dispositions:** `gen_ai.prompt.version` (the registry's prompt-TEMPLATE key) is benign if a later
  edit documents it. Judge the quoted sentence's polarity, not a hit count.
  **Control (must redden):** the pre-change tree carries none of the three.

- [ ] **F-6 (R-5 / AC5): an unresolvable configuration OMITS the version — never fabricates it.**
  Four legs, each in a NEW session: (a) the active file removed (an explicit path that does not
  exist); (b) content = `malformed.json`; (c) content = `no-agent-model.json`; (d) a file whose
  `agents` does not declare the turn's agent.
  **Expected:** on each leg's `fredo.llm` span `jsonb_exists(...)` is `false` and `->>` returns
  NULL — an ABSENT KEY, never `null` / `"unknown"` / `""`. Leg (a) also proves no fall-through to
  the default search (a fall-through would emit a version).
  **Control (must be read in the same boot):** the era-a span DOES carry the key and the same query
  returns its row — the absence is discriminating, not a broken query.
  **Data:** the seam + `malformed.json` + `no-agent-model.json` (ST-1); `Remove-Item` for leg (a).

- [ ] **F-7 (census): exactly three attributes were added to `fredo.llm`, and the flat keys are
  untouched.**
  Read the T1 span's key set plus both frozen assertions in `apps/opencode-plugin/src/contract.test.ts`
  (completed `:592-627`, failed `:629-647`).
  **Expected:** `gen_ai.agent.name`, `fredo.model_config.version` and
  `gen_ai.request.reasoning.level` are present; exactly ONE key begins `fredo.model_config.`; no key
  left either frozen set; the ≤0/`unknown` omission assertions (`:623-626`) still pass; the flat
  `agent` / `agent.type` / `model` / `provider` keys keep their values and sites.
  **Do NOT** assert a total key count on the persisted span: `raw.rs:80-84` merges RESOURCE
  attributes into `attributes_json`, so the persisted count legitimately exceeds the plugin's set.
  **Data:** the ST-2 stamp + the two frozen sets; the run
  `pnpm --filter @fredo/fredo-opencode-plugin test` and `... typecheck` (CI runs neither).
