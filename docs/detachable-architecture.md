# Detachable Frontend/Backend Architecture — Locked Decisions

## 1. Scope and Authority

This document is the **locked target architecture record** for the detachable frontend/backend initiative — the durable requirement source for the initiative (slice 1 of 12). It records the decisions locked with the human at intake and states the locked target architecture; it is not a description of the currently shipped product. `docs/ARCHITECTURE.md` describes today's single-process desktop application, and where this record mentions current behaviour it points there.

Later specs may extend this record, but they must not contradict the locked decisions recorded here without a Product Owner amendment. Each locked decision is a numbered, checkable requirement `R-n.m`, grouped by the heading it sits under: §2 Roles and Ownership carries R-1.1–R-1.10; §3 Connection Contract carries R-2.1–R-2.8; §4 Security and Trust carries R-3.1–R-3.13; §5 Product and Rollout carries R-4.1–R-4.8; §6 Migration Phases carries R-4.9; §7 Repository-Side Android Enablement carries R-4.10; §8 Non-Goals carries R-4.11.

Every requirement below is a target requirement, written as a requirement — none of these requirements asserts that the split host/shell, remote serve, another shell or any other future feature already ships.

## 2. Roles and Ownership

- **R-1.1** The host is the resident main process: resident, always running, owning all state, routing, lifecycle and communication.
- **R-1.2** The host owns the tray (Open and Quit).
- **R-1.3** Frontends (desktop shell, Android shell, browser) hold no authoritative state and may crash and reconnect freely.
- **R-1.4** Each frontend has one active backend; several frontends can be attached to the same host, all showing the same host state adapted through their platform surfaces.
- **R-1.5** Packaging is one `fredo` binary with roles: host-default, and a shell role launched with a shell flag (`--shell`).
- **R-1.6** Tray Open is idempotent: it launches the desktop shell when none is attached, otherwise it focuses the existing shell.
- **R-1.7** Tray Quit cleanly stops attached shells, then shuts the host down.
- **R-1.8** The local desktop shell auto-pairs with the local host using a keychain credential — the same handshake and protocol as remote, minus the pairing ceremony.
- **R-1.9** The CLI keeps talking to the always-running host.
- **R-1.10** Chat/LLM streams are request-scoped — never a global broadcast shared across clients.

## 3. Connection Contract

- **R-2.1** A versioned `hello` handshake: the frontend reports its shell kind, the surfaces it can render, the tools/hardware capability providers it owns, the shell commands it implements, and bounded metadata.
- **R-2.2** The host replies to `hello` with the principal, scopes, feature profile, and the items it accepted.
- **R-2.3** Advertised never exceeds granted — a frontend's advertised capability providers are not granted automatically.
- **R-2.4** Providers live only while their frontend is attached: disconnect makes them typed `unavailable`; reconnect re-registers them.
- **R-2.5** Metadata is bounded, namespaced, validated, and treated as untrusted description — never authority or instructions.
- **R-2.6** The companion/agent's available-tool view is a live projection of connected frontends' providers plus host capabilities under consent.
- **R-2.7** Device hardware capability calls are routed via the host, which checks declaration, consent and scope, and then routes the call to the owning frontend.
- **R-2.8** This uniform provider model is how phone hardware (microphone and keyboard/text input) is reached.

## 4. Security and Trust

- **R-3.1** Remote serve is opt-in — a "Serve to devices" control that is off by default — and runs on its own listener.
- **R-3.2** The serve listener never exposes PostgreSQL, the OTLP ports, or the dev MCP bridge over the network.
- **R-3.3** Transport is TLS 1.3 (rustls).
- **R-3.4** The host identity key is generated at first serve enable and stored in the OS keychain; the host certificate is derived from that identity and pinned on the phone at pairing.
- **R-3.5** The device keypair (Android Keystore) performs a challenge-response bound to the TLS connection; there are no long-lived bearer tokens in URLs.
- **R-3.6** Pairing uses a one-time QR/token with expiry plus explicit host-side user approval, a single-use hashed token, and rate limiting.
- **R-3.7** Scopes are optional per-device narrowing, not a default cage.
- **R-3.8** Per-device revocation lives in Settings → Devices and drops live connections.
- **R-3.9** Host-side audit records connection, pairing, approval, revocation, and command-allowed/denied events without keys, tokens or payload bodies.
- **R-3.10** The remote command allowlist is derived from the command manifest; local-only commands are absent remotely.
- **R-3.11** Connectivity is tunnel-first (loopback bind + user tunnel); direct LAN is opt-in and requires TLS + pairing.
- **R-3.12** Paired frontends are full ecosystem members — companion, orders and apps work like local — subject to the existing order-confirmation gate for changing/destructive actions (confirmation on the frontend the user is using) with host audit.
- **R-3.13** The browser frontend uses the same pairing/TLS/scopes/revocation trust as any client, with strict CSP/CORS and tokens out of URLs — security first; there is no unauthenticated API.

## 5. Product and Rollout

- **R-4.1** Open-app, window and navigation actions are shell commands resolved by the attached frontend, not host-hardcoded.
- **R-4.2** Installed-app windows are hosted by the shell (which owns webviews/windows), while the host keeps authority, consent and verification.
- **R-4.3** Phone first run is onboarding sync — pair → "Syncing your Fredo apps..." → catalog + data — with permission requests in the same setup step.
- **R-4.4** Phone v1 directly reuses the current desktop UI (no mobile redesign yet); device capabilities are limited to microphone input and keyboard/text input.
- **R-4.5** Declining permissions leaves the app usable with voice honestly off (Android caveat: the microphone is a runtime permission prompt; the keyboard needs no permission).
- **R-4.6** Catalog trust is host-signed: the host signs the synced catalog with its paired key; the phone accepts only what the paired host signed and verifies blobs before install and at serve.
- **R-4.7** Phone updates come via GitHub Releases with user-confirmed install and a setting that turns updates off (default ON).
- **R-4.8** The companion stays host-side for now; phone-as-backup is not built.

## 6. Migration Phases

- **R-4.9** The migration order is four phases, in this order:
  1. Transport seam refactor in the UI — an explicit transport interface, the current Tauri adapter wrapped as the local transport, Tauri-specific code moved out of shared code, and request-scoped streams.
  2. A host command dispatch table keyed by command+principal, shared by the Tauri wrappers and the serve router, with a loopback host protocol while the host is still embedded in the Tauri process.
  3. Split into a host process plus a desktop shell.
  4. Remote trust plus other shells (Android and browser), installed-app sync, and the APK updater.

## 7. Repository-Side Android Enablement

- **R-4.10** The repo-side Android enablement items are: `pnpm tauri android init` (a committed `gen/android` Gradle project); `android` added to the capability platforms (all five capability JSON files currently list linux/macOS/windows only); an Android dev script passing `tauri.dev.conf.json`; a mobile entry point glue; and the MCP bridge on device via `adb forward` documented.

## 8. Non-Goals

- **R-4.11** The explicit non-goals are: no mobile UI redesign in v1; no phone-as-companion-backup; no second command path; no unauthenticated API; no exposure of internal services (PostgreSQL, OTLP, MCP) over the network.
