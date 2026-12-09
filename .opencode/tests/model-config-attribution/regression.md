# model-config-attribution - Regression

The "must not change" baseline for Spec #3342. Each case asserts a surface the slice does NOT build
but can break; every one is owned by the sub-task able to break it.

> Row ids here are REGRESSION ids (`R-<n>`) and are independent of the plan's requirement ids
> (`R-1`..`R-5`). Seeded at `origin/main` `f1687c3`; the range is PROVISIONAL.

## The frozen span shape (owner: ST-2)

- [ ] R-1: The completed `fredo.llm` frozen attribute-key set changes by ADDITION ONLY —
      `apps/opencode-plugin/src/contract.test.ts:592-627` passes with `gen_ai.agent.name`,
      `fredo.model_config.version` and `gen_ai.request.reasoning.level` added and NO key removed.
- [ ] R-2: The failed `fredo.llm` frozen attribute-key set likewise — `contract.test.ts:629-647`.
- [ ] R-3: The omission assertions survive — `contract.test.ts:623-626` still shows the ≤0 token
      families and the `unknown` sentinel OMITTED, never emitted as placeholders.
- [ ] R-4: The session and tool frozen sets are untouched — `contract.test.ts:572-590`, `:649-…`
      (the `gen_ai.agent.name` key was already on both; this spec must not move it).
- [ ] R-5: The flat keys keep their values and sites — `agent`, `agent.type`, `model`, `provider`
      (`handlers/message.ts:137-140`, `:379-380`); `message.test.ts` still asserts
      `span.attributes["agent"]`.

## The row pipeline / classifier (owner: ST-2 — must stay untouched)

- [ ] R-6: `is_internal_tool_execution_agent` still reads the FLAT `agent` key
      (`crates/telemetry-domain/src/classifier/relationship.rs:45-50`) and keeps its outcome: the
      added registry key must not flip it. The LLM span's flat `agent` value is unchanged (R-5).
- [ ] R-7: `is_subagent_span` (`crates/telemetry-domain/src/attrs.rs:265-275`) keeps its outcome.
- [ ] R-8: No row-model change — `CHAT_FIELDS` (`rows.rs:60-79`), the `merge.rs` totality tables,
      `ChatPatch` (`merge.rs:285`) and the classifier patch (`classifier/agent.rs:382-401`) are
      byte-identical to `origin/main`. An EMPTY diff over `apps/tauri/src-tauri/src/infrastructure/rtdb/`
      and the `telemetry-domain` crate between `origin/main` and the spec tip, with a command control:
      the same diff over `apps/opencode-plugin/src/` prints a NON-EMPTY reading.

## The config surfaces (owner: ST-1 / ST-2)

- [ ] R-9: `apps/opencode-plugin/src/config.ts` is untouched — the opt-out precedence
      (plugin option → `FREDO_TELEMETRY` → `OPENCODE_ENABLE_TELEMETRY`, `config.ts:95-106`) and the
      endpoint resolution (`:118-137`) are byte-identical. The seam lives in `model-config.ts`, not here.
- [ ] R-10: The opt-out path stays silent — an opted-out host emits NO span at all, hence no version
      (`setup` returns before any provider exists, `index.ts:322-324`). Precondition: read the
      installed plugin's registration first; an install-level `options.enabled: true` WINS over the
      env (`config.test.ts:80`) and makes the env leg unproducible — record it UNVERIFIED, do not
      report a product FAIL.
- [ ] R-11: `opencode.json` is BYTE-IDENTICAL to `origin/main` — it is human-owned and this spec
      never edits it (the second configuration comes from the seam + committed fixtures only).
- [ ] R-12: No new dependency and no new outbound network call — the derivation reads local files
      and hashes locally (`node:crypto` + `node:fs`); `package.json` dependencies are unchanged.

## The plugin's own suite is the only pin (owner: ST-2)

- [ ] R-13: `pnpm --filter @fredo/fredo-opencode-plugin test` AND `... typecheck` both exit 0, both
      shown in the posted `## Developer ST-2 — verification` comment. CI runs `bun build` only
      (`validate.yml:111-112`) and its `typecheck` leg is `@fredo/ui`-scoped, so a green PR proves
      neither.

## Overlapping prior suites (run these too when the surface is touched)

- `.opencode/tests/otlp-genai/` — the Rust OTLP surface: attribute persistence, renamed-key
  mapping, `events_json`. Any change to what reaches `attributes_json` overlaps it.
- `.opencode/tests/opencode-plugin/` — the plugin's emission surface generally.
- `.opencode/tests/telemetry-domain-crate/` — the classifier / attrs crate (R-6/R-7's home).
- `.opencode/tests/event-persistence/` and `.opencode/tests/rtdb-provider-attribution/` — the
  span→row path downstream of this slice's attribute.
