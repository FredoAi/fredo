---
name: telemetry-query
description: Query Fredo's telemetry store (the embedded PostgreSQL cluster) to inspect spans, diagnose errors, monitor performance, and check retention. Load when an agent needs to query telemetry data, export span data, or debug the tracing subsystem.
---

# Telemetry Query — Read-Only Interface to the PostgreSQL Store

## Related Skills

- **dev-environment**: Dev instance lifecycle (start/stop/status/restart) and process logs. Use when you need to check if the app is running, resolve the ephemeral PostgreSQL port, or debug startup issues.

## How It Works

`telemetry-query.ps1` → managed `psql` (database `fredo`) at the env's ephemeral PostgreSQL port → formatted output (JSON / markdown / table).

PostgreSQL is the **only** persistence system (Spec #3005). The telemetry subsystem stores OpenTelemetry-compatible spans in a `telemetry_spans` table inside the embedded PostgreSQL cluster — the same store used by the settings KV, the canonical RTDB `*_rows` tables, and `telemetry_metrics` / `telemetry_logs`. This skill provides a read-only query interface — no mutations, no DDL, no DML.

Span lifecycle:
- **Init** → span created with `start_time_ns`, `status_code='UNSET'`
- **Update** → span enriched with attributes (latest only — streaming deltas coalesced)
- **Response** → span closed with `status_code='OK'`, `end_time_ns` set
- **Error** → span closed with `status_code='ERROR'`, `status_message` recorded

## Connecting to the Store

The store is the managed embedded PostgreSQL cluster. It has **no fixed file path** — connect through the managed `psql` at the running cluster's loopback port:

1. **Port:** read it from the app's `pg_supervisor_status` (the `port` field), or the env manifest's `ports.pg` (`-Manifest`). **When `ports.pg` reads `0` (G-307) the wrapper repairs it itself** from `<env-root>/postgres/postmaster.pid` — the server-written file whose **line 1 is the postmaster PID and line 4 is the bound port** (line 8 is `ready`). So `-Manifest <env-root>/manifest.json` is enough on a stale manifest; a live round does not hand-read that file. Only when *neither* the manifest nor the pid file yields a port does the wrapper refuse (`PostgreSQL port unresolved (0)`) — never guess, never scan.
2. **Database / user:** database **`fredo`** (the Fredo application database, Spec #3036 — `-d postgres` fails with `database "postgres" does not exist`, which reads like an auth failure and is not one), user `postgres` (the unchanged bootstrap superuser role), host `127.0.0.1`.
3. **Password — the wrapper resolves it, in this order:** `-PgPassword` (its default is `$env:PGPASSWORD`) → the first non-blank line of `$env:FREDO_PG_PASSWORD_FILE` → **the OS keychain** (service `fredo.postgres`, account `loopback:password`; Windows target name `loopback:password.fredo.postgres`, read through the committed `.opencode/scripts/pg-credential.psm1`) → the documented loopback-only fallback. **The keychain rung is committed — never hand-roll `CredRead`/P-Invoke/`cmdkey` code** (that hand-roll is exactly what G-375's six recurrences were). The wrapper prints the resolved **channel** to stderr as `PG_PASSWORD_SOURCE=<explicit|password-file|keychain|fallback>` (plus `PG_PORT_SOURCE=` when the port came from the manifest or the pid file) so a receipt can name it; the secret itself is never printed or logged. `FREDO_PG_KEYCHAIN_DISABLED=1` forces the fallback path (the product's own test seam).
   - **A `password-file` or `fallback` source is a named caveat, not a silent substitution:** a cluster that generated its own keychain password rejects the fallback (`password authentication failed`). Read the `PG_PASSWORD_SOURCE` line before concluding anything about the store, and report a genuinely unreachable keychain as a tooling gap (env id/slot + the exact command) rather than falling back to an unquoted substitute.

> **`-SelfTest`:** both this wrapper and `.opencode/scripts/wait-telemetry.ps1` expose `-SelfTest`, which runs the credential/port resolver's hermetic controls (precedence ladder, keychain-before-fallback, the `postmaster.pid` line-4 rung in both directions, the absent-target P/Invoke, and a sentinel proving the secret is never printed). No psql, no cluster, no secret. Use it to prove the instrument before trusting a `fallback` reading.

> **G-307:** the ephemeral port can read `0` on a stale manifest/status. The wrapper now repairs that from the pid file (step 1); if it still reports `0`, re-resolve with `dev-env.ps1 -Action Up` (or `-Action Status`) and pass the fresh `-PgPort`. Never guess a port.

The wrapper locates the managed `psql` automatically (under the shared PostgreSQL install dir, or on `PATH`) and bounds the connect with `PGCONNECT_TIMEOUT=10`.

## Isolated Environments (Spec #2944)

An isolated dev environment runs its own PostgreSQL cluster on its own ephemeral port, recorded as `ports.pg` in that environment's process manifest `<env-root>/manifest.json`. Pass `-Manifest` to resolve `ports.pg`; never read a sibling environment's cluster. When `ports.pg` reads `0`, the wrapper reads that env's `postgres/postmaster.pid` line 4 itself, so the same `-Manifest` invocation still works (G-307).

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT session_id, span_name FROM telemetry_spans" `
  -Manifest ".opencode/tmp/envs/spec3005/manifest.json"

# Equivalent with an explicit port (from pg_supervisor_status or the manifest):
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT count(*) FROM telemetry_spans" `
  -PgPort 64217
```

Always state which store (and port) produced the evidence. If `ports.pg` reads `0` (G-307) the wrapper repairs it from the env's `postmaster.pid` line 4 — disclose the resolved `PG_PORT_SOURCE=` channel. If the app pool holds all server connections and `psql` is refused (`too many clients`), use the named app-pool fallback (`telemetry_get_stats` / `feature_data_read`) and disclose the substitution.

## CLI Reference

```
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "<SQL SELECT statement>" `
  [-Format json|md|table] `
  [-Limit 1000] `
  [-Manifest <env-root>/manifest.json] `
  [-PgPort <env pg port>] [-PgHost 127.0.0.1] [-PgUser postgres] [-PgDatabase fredo] [-PgPassword <pw>]
  [-SelfTest]

# Prove the credential/port resolver before trusting a reading (no cluster needed):
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 -SelfTest
```

### Parameters

| Parameter | Required | Default | Description |
|-----------|----------|---------|-------------|
| `-Query`  | Yes (except `-SelfTest`) | — | SQL SELECT query (without trailing LIMIT — appended automatically). Must be read-only. |
| `-Format` | No       | `table` | Output format: `json` (JSON array), `md` (markdown table), `table` (psql aligned table) |
| `-Limit`  | No       | `1000`  | Maximum rows returned. Appended as `LIMIT N` unless query already contains `LIMIT`. |
| `-Manifest` | No     | (empty) | Env process-manifest path (`<env-root>/manifest.json`). Resolves `ports.pg`; its own directory is the env root whose `postgres/postmaster.pid` line 4 repairs a stale `0`. Explicit `-PgPort` wins. |
| `-PgPort` | No       | `0`     | PostgreSQL loopback port (G-284/G-307). `>0` selects the managed-`psql` engine. `0` ⇒ the `-Manifest` `ports.pg`, then that env's `postmaster.pid` line 4; else a usage error (re-resolve). |
| `-PgHost` / `-PgUser` / `-PgDatabase` / `-PgPassword` | No | `127.0.0.1` / `postgres` / `fredo` / `$env:PGPASSWORD` | PostgreSQL connection fields (the database default is `fredo` — the Fredo application database, Spec #3036; the user stays the unchanged `postgres` role). Password resolution: param → `$env:PGPASSWORD` → `FREDO_PG_PASSWORD_FILE` → the OS keychain → loopback fallback (see [Connecting to the Store](#connecting-to-the-store)). |
| `-SelfTest` | No     | off | Run the credential/port resolver's hermetic self-test (no psql, no cluster, no secret printed). |

### Guardrails (enforced by the wrapper)

- ❌ **DDL/DML rejected**: `CREATE`, `ALTER`, `DROP`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `GRANT`, `REVOKE`, `COPY`, `VACUUM`, `REINDEX`, `CLUSTER`, `REFRESH` — the script scans the query and refuses to execute if any of these keywords appear (case-insensitive, whole-word).
- ✅ **Allowed**: queries must start with `SELECT` or `WITH` (CTE).
- ✅ **Default LIMIT**: If the query has no `LIMIT` clause, `LIMIT 1000` is appended automatically. Override with `-Limit N`.
- ✅ **Read-only mode**: the connection sets `default_transaction_read_only=on` (via `PGOPTIONS`) and `ON_ERROR_STOP=1`, so the `telemetry_spans` READ-ONLY invariant holds even if DML somehow passed the keyword check.
- ✅ **No prompt**: `psql` runs `-w` (never prompts for a password) and `PGCONNECT_TIMEOUT=10`.

---

## Query Recipes

All recipes use PostgreSQL syntax. `ingested_at` / `timestamp` are stored as RFC3339 `TEXT`; cast with `::timestamptz` for date arithmetic. `labels_json` / `attributes_json` are `TEXT`; cast with `::jsonb` for key access.

### Recipe 1: Recent Error Spans

Find all spans that ended with an error in the last hour.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT span_id, span_name, status_message, to_timestamp(start_time_ns / 1000000000.0) AS started_at, provider, transport FROM telemetry_spans WHERE status_code = 'ERROR' AND start_time_ns > (EXTRACT(EPOCH FROM now()) - 3600) * 1000000000 ORDER BY start_time_ns DESC" `
  -Format table
```

→ Use this to diagnose recent agent errors. `status_message` contains the error text from the FredoEvent.

### Recipe 2: Latency Percentiles

Compute average/min/max latency in milliseconds for completed spans.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT span_name, COUNT(*) AS count, ROUND(AVG((end_time_ns - start_time_ns) / 1000000.0)::numeric, 1) AS avg_ms, ROUND(MIN((end_time_ns - start_time_ns) / 1000000.0)::numeric, 1) AS min_ms, ROUND(MAX((end_time_ns - start_time_ns) / 1000000.0)::numeric, 1) AS max_ms FROM telemetry_spans WHERE end_time_ns IS NOT NULL GROUP BY span_name ORDER BY avg_ms DESC" `
  -Format json
```

→ JSON output for programmatic consumption. Latency metrics help identify slow agent operations.

### Recipe 3: Session Trace

Get the full trace of spans for a specific session — follow parent-child relationships.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT span_id, parent_span_id, span_name, span_kind, status_code, to_timestamp(start_time_ns / 1000000000.0) AS started_at, CASE WHEN end_time_ns IS NOT NULL THEN to_char((end_time_ns - start_time_ns) / 1000000.0, 'FM999990.0') || 'ms' ELSE 'open' END AS duration FROM telemetry_spans WHERE session_id = '<session-id>' ORDER BY start_time_ns ASC" `
  -Format md
```

→ Replace `<session-id>` with the actual session UUID. Markdown output renders nicely in GitHub issue comments. The `parent_span_id` column shows the span hierarchy — the first span in a session has `parent_span_id = NULL`.

### Recipe 4: Span Counts by Event Type

Aggregate span counts and error rates by event type.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT event_type, provider, transport, COUNT(*) AS total, SUM(CASE WHEN status_code = 'ERROR' THEN 1 ELSE 0 END) AS errors, ROUND(100.0 * SUM(CASE WHEN status_code = 'ERROR' THEN 1 ELSE 0 END) / COUNT(*), 1) AS error_pct FROM telemetry_spans GROUP BY event_type, provider, transport ORDER BY total DESC" `
  -Format md
```

→ Identify which event types produce the most errors. High `error_pct` on a specific `event_type` + `provider` combination suggests an adapter issue.

### Recipe 5: Storage Usage

Check how much space the telemetry tables consume, and row counts by status.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT status_code, COUNT(*) AS count, to_char(COUNT(*) * 0.001, 'FM999999.00') || ' MB (rough)' AS est_size FROM telemetry_spans GROUP BY status_code ORDER BY count DESC" `
  -Format table
```

```powershell
# Accurate on-disk size of a table (indexes included):
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT pg_total_relation_size('telemetry_spans') AS bytes, pg_size_pretty(pg_total_relation_size('telemetry_spans')) AS pretty" `
  -Format json
```

→ `pg_total_relation_size` returns the exact bytes for the table plus its indexes/toast. The `est_size` column in the first query is a rough row-count-based approximation.

### Recipe 6: Retention Status

See how old your oldest and newest spans are.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT MIN(ingested_at) AS oldest_span, MAX(ingested_at) AS newest_span, COUNT(*) AS total_spans, ROUND((EXTRACT(EPOCH FROM (now() - MIN(ingested_at)::timestamptz)) / 86400.0)::numeric, 1) AS age_days FROM telemetry_spans" `
  -Format md
```

→ Retention is configured via `tracing.retention_days` (settings KV, default 7). Spans older than this threshold are deleted on Fredo startup. If spans are unexpectedly missing, check the retention setting.

### Recipe 7: Table Schema Inspection

View the full schema and indexes of the `telemetry_spans` table.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT ordinal_position, column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'telemetry_spans' ORDER BY ordinal_position" `
  -Format table
```

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'telemetry_spans'" `
  -Format table
```

→ Use `information_schema.columns` to check column names, types, and nullability. Use `pg_indexes` to verify which indexes exist.

---

## Metric Query Recipes

The `telemetry_metrics` table stores pre-aggregated metric data derived from the FredoEvent stream by the `MetricCollector` background task:

| Column | Type | Description |
|--------|------|-------------|
| `id` | BIGINT | Identity primary key |
| `metric_name` | TEXT | Metric identifier: `span_count`, `events_received`, `orphan_spans`, `active_sessions`, `span_duration_ms` |
| `metric_type` | TEXT | One of `counter` (monotonically increasing), `gauge` (snapshot value), or `histogram` (bucket count) |
| `labels_json` | TEXT | JSON dimension labels: `{"span_name":"...","status":"ok"}` for counters, `{"span_name":"...","bucket_le":"50"}` for histogram buckets |
| `value` | DOUBLE PRECISION | The aggregated metric value: counter total, gauge reading, or histogram bucket count |
| `timestamp` | TEXT | RFC3339 timestamp of the aggregation window end |
| `aggregation_window_s` | BIGINT | Aggregation interval in seconds (configurable 10–300) |

Metric data is written in batch every N seconds (default 60). All metric queries are read-only — the `telemetry-query.ps1` wrapper handles connection and guardrails automatically.

### Recipe 8: Latency Percentiles from Histogram Buckets

Compute p50, p90, and p99 latency boundaries for each span name using accumulated histogram bucket counts. Each row stores the count of spans whose duration fell within that bucket's upper-bound range.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "WITH bucket_bounds(bucket_le, sort_order) AS (VALUES (1,1),(5,2),(10,3),(25,4),(50,5),(100,6),(250,7),(500,8),(1000,9),(2500,10),(5000,11),(10000,12)), hist_counts AS (SELECT (labels_json::jsonb ->> 'span_name') AS span_name, ((labels_json::jsonb ->> 'bucket_le'))::int AS bucket_le, SUM(value) AS cnt FROM telemetry_metrics WHERE metric_name = 'span_duration_ms' AND metric_type = 'histogram' GROUP BY span_name, ((labels_json::jsonb ->> 'bucket_le'))::int), span_total AS (SELECT span_name, SUM(cnt) AS total FROM hist_counts GROUP BY span_name), cumulative AS (SELECT h.span_name, h.bucket_le AS le, h.cnt, SUM(h.cnt) OVER (PARTITION BY h.span_name ORDER BY h.bucket_le) AS cum, t.total FROM hist_counts h JOIN span_total t ON h.span_name = t.span_name) SELECT span_name, MIN(CASE WHEN cum * 100.0 / total >= 50 THEN le END) AS p50_ms, MIN(CASE WHEN cum * 100.0 / total >= 90 THEN le END) AS p90_ms, MIN(CASE WHEN cum * 100.0 / total >= 99 THEN le END) AS p99_ms, MAX(total) AS span_count FROM cumulative GROUP BY span_name ORDER BY span_name" `
  -Format json
```

→ JSON output for programmatic consumption. Latency percentiles reveal the distribution tail — if p99 is much higher than p50, there are sporadic slow operations worth investigating alongside the span traces.

### Recipe 9: Throughput Over Time

Aggregate `span_count` counter values by hourly windows to visualize throughput trends for each span name.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT to_char(date_trunc('hour', timestamp::timestamptz), 'YYYY-MM-DD\"T\"HH24:00:00\"Z\"') AS hour_bucket, (labels_json::jsonb ->> 'span_name') AS span_name, SUM(value) AS span_count FROM telemetry_metrics WHERE metric_name = 'span_count' AND metric_type = 'counter' GROUP BY hour_bucket, span_name ORDER BY hour_bucket DESC, span_count DESC" `
  -Format md
```

→ Use this to correlate throughput spikes with agent activity. A sudden drop in `span_count` may indicate a pipeline blockage; a sustained high count may indicate a runaway loop generating excessive tool calls.

### Recipe 10: Error Rates

Compute error rate by span name by comparing `span_count{status="error"}` to `span_count{status="ok"}` counter values.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "WITH ok_counts AS (SELECT (labels_json::jsonb ->> 'span_name') AS span_name, SUM(value) AS ok_total FROM telemetry_metrics WHERE metric_name = 'span_count' AND metric_type = 'counter' AND (labels_json::jsonb ->> 'status') = 'ok' GROUP BY span_name), error_counts AS (SELECT (labels_json::jsonb ->> 'span_name') AS span_name, SUM(value) AS error_total FROM telemetry_metrics WHERE metric_name = 'span_count' AND metric_type = 'counter' AND (labels_json::jsonb ->> 'status') = 'error' GROUP BY span_name) SELECT COALESCE(o.span_name, e.span_name) AS span_name, COALESCE(o.ok_total, 0) AS ok_count, COALESCE(e.error_total, 0) AS error_count, COALESCE(o.ok_total, 0) + COALESCE(e.error_total, 0) AS total, ROUND((100.0 * COALESCE(e.error_total, 0) / NULLIF(COALESCE(o.ok_total, 0) + COALESCE(e.error_total, 0), 0))::numeric, 1) AS error_pct FROM ok_counts o FULL OUTER JOIN error_counts e ON o.span_name = e.span_name ORDER BY error_pct DESC" `
  -Format md
```

→ Markdown table sorted by error percentage descending. High error rates on specific span names point to adapter or tool issues — investigate further by querying the `status_message` in `telemetry_spans` for those span names.

### Recipe 11: Top-N Slowest Spans by Histogram Aggregation

Estimate total accumulated duration per span name by weighting histogram bucket counts by their midpoint value, then rank by total duration.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "WITH bucket_midpoints(bucket_le, midpoint, sort_order) AS (VALUES (1,0.5,1),(5,3,2),(10,7.5,3),(25,17.5,4),(50,37.5,5),(100,75,6),(250,175,7),(500,375,8),(1000,750,9),(2500,1750,10),(5000,3750,11),(10000,7500,12)), hist_counts AS (SELECT (labels_json::jsonb ->> 'span_name') AS span_name, ((labels_json::jsonb ->> 'bucket_le'))::int AS bucket_le, SUM(value) AS cnt FROM telemetry_metrics WHERE metric_name = 'span_duration_ms' AND metric_type = 'histogram' GROUP BY span_name, ((labels_json::jsonb ->> 'bucket_le'))::int) SELECT h.span_name, SUM(h.cnt * b.midpoint) AS est_total_duration_ms, SUM(h.cnt) AS span_count, ROUND((SUM(h.cnt * b.midpoint) / SUM(h.cnt))::numeric, 1) AS avg_ms FROM hist_counts h JOIN bucket_midpoints b ON h.bucket_le = b.bucket_le GROUP BY h.span_name ORDER BY est_total_duration_ms DESC LIMIT 10" `
  -Format json
```

→ JSON output listing the top 10 span names by estimated total duration. Use this to identify which operations consume the most aggregate time, even if individual spans are fast — a high-count medium-latency span may dominate total runtime.

---

## Log Query Recipes

The `telemetry_logs` table stores structured log records captured from the Rust `tracing` subscriber via the LogBridgeLayer:

| Column | Type | Description |
|--------|------|-------------|
| `id` | BIGINT | Identity primary key |
| `timestamp` | TEXT | RFC3339 timestamp of the log event |
| `level` | TEXT | Log level: `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR` |
| `target` | TEXT | Module path (e.g., `fredo::infrastructure::otlp`) |
| `message` | TEXT | Formatted log message |
| `attributes_json` | TEXT | JSON object of structured key=value attributes |
| `trace_id` | TEXT | Parent span's trace_id (nullable, from active span context) |
| `span_id` | TEXT | Parent span's span_id (nullable, from active span context) |
| `session_id` | TEXT | Associated session identifier (nullable) |

### Recipe 12: Recent Error Logs

Find all ERROR-level log entries from the last hour, showing the module target and structured attributes.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT timestamp, level, target, message, attributes_json FROM telemetry_logs WHERE level = 'ERROR' AND timestamp::timestamptz > now() - interval '1 hour' ORDER BY timestamp DESC" `
  -Format md
```

→ Markdown table of recent errors. Use `attributes_json` to inspect structured context (e.g., error details, event IDs). Filter by `target` to narrow to a specific module (e.g., `WHERE target = 'fredo::infrastructure::otlp'`).

### Recipe 13: Log Count by Level

Aggregate log entry counts grouped by level over the last 24 hours.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT level, COUNT(*) AS count, ROUND((100.0 * COUNT(*) / (SELECT COUNT(*) FROM telemetry_logs WHERE timestamp::timestamptz > now() - interval '24 hours'))::numeric, 1) AS pct FROM telemetry_logs WHERE timestamp::timestamptz > now() - interval '24 hours' GROUP BY level ORDER BY CASE level WHEN 'ERROR' THEN 1 WHEN 'WARN' THEN 2 WHEN 'INFO' THEN 3 WHEN 'DEBUG' THEN 4 WHEN 'TRACE' THEN 5 END" `
  -Format md
```

→ Markdown table showing log volume distribution by severity. High ERROR or WARN counts indicate issues worth investigating. Zero DEBUG/TRACE counts when level is set to INFO is expected.

### Recipe 14: Trace-Correlated Logs

Find all log entries associated with a specific trace_id, ordered by timestamp. Use this to correlate operational logs with telemetry spans.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT timestamp, level, target, message, span_id FROM telemetry_logs WHERE trace_id = '<trace-id>' ORDER BY timestamp ASC" `
  -Format md
```

→ Replace `<trace-id>` with the actual trace ID (usually a session UUID). This provides a complete operational timeline for a specific trace — errors, warnings, and info messages that occurred during that trace's lifecycle. Join with `telemetry_spans` on `trace_id` for full correlation: `SELECT s.span_name, l.level, l.message FROM telemetry_spans s JOIN telemetry_logs l ON s.trace_id = l.trace_id WHERE s.trace_id = '<trace-id>' ORDER BY l.timestamp ASC`.

### Recipe 15: Log Timeline

View the most recent log entries in chronological order with level-based severity context.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT timestamp, level, target, message, CASE WHEN trace_id IS NOT NULL THEN substr(trace_id, 1, 8) || '...' ELSE '-' END AS trace FROM telemetry_logs ORDER BY timestamp DESC LIMIT 50" `
  -Format table
```

→ Recent log entries with trace ID preview. The `trace` column shows the first 8 characters of the trace_id (or `-` if no trace context). Use `-Format md` for GitHub issue paste. To focus on a specific module, add `WHERE target LIKE '%otlp%'`.

### Recipe 16: Error Frequency Timeline

Track error occurrence frequency over time, grouped by hour and module target.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT to_char(date_trunc('hour', timestamp::timestamptz), 'YYYY-MM-DD\"T\"HH24:00:00\"Z\"') AS hour, target, COUNT(*) AS error_count FROM telemetry_logs WHERE level = 'ERROR' AND timestamp::timestamptz > now() - interval '7 days' GROUP BY hour, target ORDER BY hour DESC, error_count DESC" `
  -Format json
```

→ JSON output showing error frequency by hour and module. Spikes in a specific hour+target combination point to deployment issues or configuration changes. Cross-reference with `telemetry_spans` status_code='ERROR' for the same time window to correlate span failures with log errors.

---

## Model-Configuration Attribution (Spec #3342)

Every `fredo.llm` turn span carries the identity of the model configuration that produced it
(`fredo.model_config.version`), the reasoning effort in effect (`gen_ai.request.reasoning.level`)
and the agent role (`gen_ai.agent.name`). "Before vs after a model-config change" is therefore a
**filter over the stored spans — not a re-run**: the version changes when the configuration's
content changes, so grouping by it splits the record at the change.

Both keys are **absent** (never `null`, `"unknown"` or a placeholder) when the configuration does
not resolve — that is the plugin's omission rule. The `(unresolved)` / `(unknown)` strings in the
recipe below are **read-side display labels for the SELECT only**; the plugin never emits them, so
do not search `attributes_json` for them.

### Recipe 17: Turns by model-configuration version and agent role

One row per (`config_version` × `agent_role` × `reasoning_level`) for the window, with per-role
token totals and a cost total.

```powershell
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "SELECT COALESCE(attributes_json::jsonb ->> 'fredo.model_config.version', '(unresolved)') AS config_version, COALESCE(attributes_json::jsonb ->> 'gen_ai.agent.name', '(unknown)') AS agent_role, attributes_json::jsonb ->> 'gen_ai.request.reasoning.level' AS reasoning_level, COUNT(*) AS turns, COALESCE(SUM((attributes_json::jsonb ->> 'gen_ai.usage.input_tokens')::bigint), 0) AS input_tokens, COALESCE(SUM((attributes_json::jsonb ->> 'gen_ai.usage.output_tokens')::bigint), 0) AS output_tokens, COALESCE(SUM((attributes_json::jsonb ->> 'gen_ai.usage.reasoning.output_tokens')::bigint), 0) AS reasoning_tokens, COALESCE(SUM((attributes_json::jsonb ->> 'cost_usd')::numeric), 0) AS cost_usd FROM telemetry_spans WHERE span_name = 'fredo.llm' AND start_time_ns > (EXTRACT(EPOCH FROM now()) - 86400 * 7) * 1000000000 GROUP BY 1, 2, 3 ORDER BY 1, 2, 3" `
  -Format md
```

→ Two correctness notes that make the read honest rather than merely plausible. The per-turn token
families are **omitted when the count is zero** (the plugin never emits a zero count), so each `SUM`
is `COALESCE`d to `0` — a `SUM` over an all-`NULL` group is `NULL` and would silently drop a real
turn. And `attributes_json` is `TEXT`, so every read casts `::jsonb` (the idiom of every recipe
above). Widen the window by editing the `86400 * 7` factor; `agent_role` is the **registry** key
`gen_ai.agent.name`, not the flat `agent` key, and its value equals the span's flat `agent` value.

---

## Token Attribution by Spec, Agent Role and Phase (Spec #3361)

Which **spec, agent role and phase** consumed the tokens a run spent. The span carries the session
(`telemetry_spans.session_id`) and the usage attributes; the machine's dispatch record carries the
session **and** the (issue, role, phase) it belongs to. The join key is the session id, matched by
**exact string equality** — never by role, phase, time window or prefix, because any inference from
an unmatched span back to a spec would be a fabricated attribution.

**Get the join fragment from the machine, never by hand.** `--action tokens --issue <N>` prints a
paste-ready `dispatch_join(session_id, role, phase, stream)` block built from the issue's dispatch
records; paste it **verbatim** into the recipe below. A hand-written fragment is a second derivation
of the record and cannot be audited. The dispatch record is keyed by `(role, stream)` (Spec #3613):
two concurrent dispatches of the same role are two records
(`.opencode/tmp/<issue>/dispatch-<role>.<stream>.json`) and each is its own row here, so the
`stream` column is what keeps them separately attributable. Records whose `session` is
`unattributed` or `pending` have no row in the fragment **by construction** — they cannot be summed,
and the machine reports them as an unmeasured bucket, never as zero, beside the one
`unattributable: <n> of <m> records (unattributed=<a> pending=<p> unreadable=<u>) — role/stream:
<comma list | none>` coverage line that names each unattributable record's role/stream.

### Recipe 18: Token sums per (role, phase, stream), joined on the dispatch session

One row per (`role` × `phase` × `stream`) for the window, with the token families **separately** and
the provider-reported cost. The `dispatch_join` block below is the shape `--action tokens` prints;
the values are the issue's own records.

```sql
WITH dispatch_join(session_id, role, phase, stream) AS (
  VALUES ('ses_abc123', 'developer', 'implementation', 'default'),
         ('ses_def456', 'tester',    'testing',        'default')
)
SELECT j.role, j.phase, j.stream,
       COUNT(*) FILTER (WHERE s.attributes_json::jsonb ? 'gen_ai.usage.input_tokens') AS spans,
       SUM((s.attributes_json::jsonb ->> 'gen_ai.usage.input_tokens')::bigint)        AS input_tokens,
       SUM((s.attributes_json::jsonb ->> 'gen_ai.usage.output_tokens')::bigint)       AS output_tokens,
       SUM((s.attributes_json::jsonb ->> 'gen_ai.usage.reasoning.output_tokens')::bigint) AS reasoning_tokens,
       SUM((s.attributes_json::jsonb ->> 'cost_usd')::numeric)                        AS cost_usd
FROM telemetry_spans s
JOIN dispatch_join j ON s.session_id = j.session_id
WHERE s.span_name = 'fredo.llm'
  AND s.start_time_ns > (EXTRACT(EPOCH FROM now()) - 86400 * 7) * 1000000000
GROUP BY j.role, j.phase, j.stream
ORDER BY 1, 2, 3
```

→ Three rules make this read honest, and each is deliberate:

- **No `COALESCE(…, 0)` on any token sum.** The plugin omits a zero token count, so a `SUM` over an
  all-`NULL` group **is** the reading "no token-bearing span in this bucket" — `absent`. Coalescing
  it to `0` (Recipe 17's shape, correct for ITS per-turn total) would make "we measured nothing"
  and "nothing was spent" the same bytes. **A `0` in a token column is a fabricated reading; a
  `NULL` is the honest one.** `spans` is a separate measured COUNT and may legitimately read `0`.
- **`output_billed = output + reasoning`.** Reasoning tokens bill as output, so the billed-output
  total is the sum of the two columns — reported separately AND stated, never folded silently into
  `output`. Total tokens = `input + output_billed`.
- **`cost_usd` is read straight from the span** (`attributes_json::jsonb ->> 'cost_usd'`, the
  provider-reported per-turn cost) with **no arithmetic** on it. It sums to `NULL` when no joined
  span carries the attribute, and that `NULL` is the AC's `cost: unconfigured` — there is no price
  literal, no per-token rate and no currency conversion anywhere in this read.

Widen the window by editing the `86400 * 7` factor (seconds). `start_time_ns` is nanoseconds, so
the window's epoch bound is multiplied by `1000000000`.

### Recipe 18b: the unjoinable remainder (the coverage form)

Spend whose session matches **no** dispatch record is surfaced, never assigned and never dropped.
The same window and the same `dispatch_join` block, inverted — report this count beside the joined
`spans` so `joined + remainder == window total`, and quote all three numbers:

```sql
WITH dispatch_join(session_id, role, phase, stream) AS (
  VALUES ('ses_abc123', 'developer', 'implementation', 'default')
)
SELECT COUNT(*) AS unattributed_spans
FROM telemetry_spans s
LEFT JOIN dispatch_join j ON s.session_id = j.session_id
WHERE s.span_name = 'fredo.llm'
  AND s.start_time_ns > (EXTRACT(EPOCH FROM now()) - 86400 * 7) * 1000000000
  AND j.session_id IS NULL
```

A remainder of `0` is a legitimate measured reading **only** when the joined count equals the
window's total `fredo.llm` span count — otherwise it is a coverage gap, and the machine's
`unattributed` bucket (records, with `reason=declared`/`reason=legacy`) is what names it.

### Recipe 18f: per-session token sums (the `--token-export` input for `--action families`)

The `families` read (#3592) rolls token spend up per **feature family**, but the machine holds no
PostgreSQL client and never contacts the store — so it takes the token figures as an INPUT artifact:
**this recipe's own `-Format json` output, passed via `--token-export <path>`**. Recipe 18 sums the
same four figures per (`role`, `phase`, `stream`) by joining the dispatch session; this recipe sums them
**ungrouped from the dispatch join and grouped by the span's own session** (`GROUP BY s.session_id`),
so the machine can fold each session into the family that owns it — a family's attributed sessions are
the ones its members' dispatch records name, matched by **exact session-id equality**.

```sql
SELECT s.session_id,
       SUM((s.attributes_json::jsonb ->> 'gen_ai.usage.input_tokens')::bigint)            AS input_tokens,
       SUM((s.attributes_json::jsonb ->> 'gen_ai.usage.output_tokens')::bigint)           AS output_tokens,
       SUM((s.attributes_json::jsonb ->> 'gen_ai.usage.reasoning.output_tokens')::bigint) AS reasoning_tokens,
       SUM((s.attributes_json::jsonb ->> 'cost_usd')::numeric)                            AS cost_usd
FROM telemetry_spans s
WHERE s.span_name = 'fredo.llm'
  AND s.start_time_ns > (EXTRACT(EPOCH FROM now()) - 86400 * <days>) * 1000000000
GROUP BY s.session_id
```

Run it through the wrapper with `-Format json` into a file, then **pass that output file to
`--token-export`**:

```
powershell -File .opencode/skills/telemetry-query/telemetry-query.ps1 `
  -Query "<the SELECT above>" `
  -Format json | Set-Content -Path <export.json>

rust-script .opencode/scripts/pipeline-state.rs --action families --issue <N> --token-export <export.json>
```

→ The rules that make this read honest, carried from Recipe 18:

- **No `COALESCE(…, 0)` on any token sum.** The plugin omits a zero token count, so a `SUM` over an
  all-`NULL` group **is** the reading "no token-bearing span in this session" — the export emits `null`
  for that column and `families` renders it `absent`. Coalescing it to `0` (Recipe 17's shape, correct
  for ITS per-turn total) would make "we measured nothing" and "nothing was spent" the same bytes. A
  `0` in a token column is a fabricated reading; a `NULL` is the honest one.
- **`output_billed = output + reasoning`.** Reasoning tokens bill as output, so the three sums
  (`input + output + reasoning`) ARE the token total `families` divides by story points — reported
  separately, never folded silently into `output`.
- **`cost_usd` is read straight from the span** (the provider-reported per-turn cost) with **no
  arithmetic** on it; it sums to `NULL` when no span carries the attribute, and that `NULL` is the
  honest `absent` — there is no price literal, no per-token rate and no currency conversion.

**The export's shape (`-Format json`).** A bare **JSON array** of row objects (see "Output Formats"),
each object's keys matching the SELECT columns above:

| key | required | meaning |
|---|---|---|
| `session_id` | **yes** (non-empty string) | the join key; matched to a dispatch record's `session` by exact string equality |
| `input_tokens` | no | `SUM(gen_ai.usage.input_tokens)` for that session |
| `output_tokens` | no | `SUM(gen_ai.usage.output_tokens)` |
| `reasoning_tokens` | no | `SUM(gen_ai.usage.reasoning.output_tokens)` |
| `cost_usd` | no | `SUM(cost_usd)` — provider-reported, no arithmetic on it |

An absent optional key or a JSON `null` is the honest NULL (`absent` for that column); extra keys are
ignored; a row missing or blank `session_id` is surfaced (counted `unreadable`, never dropped). The
path is read as given (relative to the process CWD). Widen the window by editing the `86400 * <days>`
factor (seconds) — `start_time_ns` is nanoseconds, so the window's epoch bound is multiplied by
`1000000000`.

---

## Output Formats

### JSON (`-Format json`)

```json
[
  {
    "span_id": "abc-123",
    "span_name": "tool_use.Bash",
    "status_code": "OK",
    "duration_ms": "45.2"
  }
]
```

A JSON array built from `psql --csv` output. Each object's keys match the column names in the SELECT statement. Useful for programmatic consumption by the agent.

### Markdown (`-Format md`)

```
| span_id | span_name | status_code | duration_ms |
|---------|-----------|-------------|-------------|
| abc-123 | tool_use.Bash | OK | 45.2 |
| def-456 | chat.assistant | OK | 120.0 |
```

The wrapper post-processes `psql --csv` output into a GitHub-flavored markdown table with aligned columns. Best for pasting into GitHub issue comments and PR reviews.

### Table (`-Format table`)

```
 span_id |   span_name    | status_code | duration
---------+----------------+-------------+----------
 abc-123 | tool_use.Bash  | OK          | 45.2ms
 def-456 | chat.assistant | OK          | 120.0ms
```

Raw `psql` aligned output (`-P pager=off`). Best for quick terminal inspection.

---

## Error Handling

The wrapper script provides clear error messages for common failure modes:

| Condition | Error Message |
|-----------|---------------|
| `psql` not found | `ERROR: psql CLI not found (managed embedded PostgreSQL or PATH).` |
| PG port unresolved (`0`) | `ERROR: PostgreSQL port unresolved (0). Re-resolve it (G-307): read pg_supervisor_status, or re-run dev-env.ps1 -Action Up / Status, then pass the fresh -PgPort ...` |
| Env manifest missing/invalid | `ERROR: env manifest not found: <path>` / `ERROR: env manifest is not valid JSON: <path>` (`-Manifest` only) |
| DDL/DML in query | `ERROR: Query rejected: contains forbidden keyword: <keyword>. Only SELECT and WITH permitted.` |
| Query execution failure | `ERROR: PostgreSQL query failed (exit code <n>).` |
| `telemetry_logs` table missing | `ERROR: relation "telemetry_logs" does not exist`. Ensure the Fredo application has been run at least once with logging enabled. |

---

## Test Isolation

When querying telemetry data during e2e tests, use a unique session ID prefix to separate test spans from real agent activity:

```powershell
$testSessionId = "e2e-" + (New-Guid).ToString().Substring(0, 8)
```

Then filter queries by `session_id LIKE '$testSessionId%'` to isolate test spans.
