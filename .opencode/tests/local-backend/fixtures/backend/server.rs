//! qa3504 fixture backend — a tiny std-only HTTP server for the Spec #3504 local-backend
//! fixtures. Compiled by `build-local-backend-fixtures.mjs` with
//! `rustc --edition 2021 -O --crate-type bin` into `backend/server.exe` inside the fixture
//! package (and the staged addon root). No crates, no external dependency, no cargo.
//!
//! CONTRACT (the product's own, `docs/authoring-applications.md` §3 and the plan's
//! Binding Names Block):
//!   - binds `127.0.0.1:$FREDO_LOCAL_BACKEND_PORT` ONLY (never 0.0.0.0, never ::);
//!   - requires `Authorization: Bearer $FREDO_LOCAL_BACKEND_TOKEN` on every request
//!     (a missing or wrong token answers 401 with marker QA3504-UNAUTHORIZED);
//!   - answers `GET /probe` with JSON `{marker:"QA3504-OK", port, requests, dataWrite,
//!     dataDir, packageDir}` and CORS for the app document's origin
//!     (`http://fredoapp.localhost` on Windows, `fredoapp://localhost` elsewhere);
//!   - answers the CORS preflight (`OPTIONS`) with the allow-origin / allow-headers /
//!     allow-methods trio, because `Authorization` is not a CORS-safelisted header;
//!   - writes a data-dir marker (`<data_dir>/qa3504-backend-marker.txt`) so the host
//!     can prove the per-app data dir exists and is writable by this process;
//!   - exits cleanly on kill (no child processes are spawned by this fixture).
//!
//! THREE COMPILE-TIME VARIANTS FROM ONE SOURCE. The generator substitutes the `MODE`
//! const in a temporary copy before compiling (no `--cfg` flags, so no `unexpected_cfgs`
//! noise on newer rustc):
//!   "ok"           — the healthy backend (default, committed value);
//!   "exit_early"   — exits 1 immediately, before reading any env: the host's readiness
//!                    poll sees the early exit and surfaces `start_failed` (F-28);
//!   "never_listen" — reads the env, then sleeps forever without binding: the host's
//!                    readiness poll times out at `LOCAL_BACKEND_READY_TIMEOUT_MS` and
//!                    kills the child, surfacing `start_failed` (F-29).
//!
//! ASCII-only source (the harness's ASCII-in-a-quoted-region guard).

use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::thread;
use std::time::Duration;

const MODE: &str = "ok";
const MARKER_OK: &str = "QA3504-OK";
const MARKER_UNAUTHORIZED: &str = "QA3504-UNAUTHORIZED";
const MARKER_NOT_FOUND: &str = "QA3504-NOT-FOUND";

fn json_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 8);
    for ch in value.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            other => out.push(other),
        }
    }
    out
}

fn main() {
    if MODE == "exit_early" {
        eprintln!("QA3504-BACKEND-FATAL mode=exit_early exits before reading env");
        std::process::exit(1);
    }

    let port: u16 = env::var("FREDO_LOCAL_BACKEND_PORT")
        .ok()
        .and_then(|value| value.trim().parse::<u16>().ok())
        .unwrap_or(0);
    let token = env::var("FREDO_LOCAL_BACKEND_TOKEN").unwrap_or_default();
    if port == 0 || token.is_empty() {
        eprintln!(
            "QA3504-BACKEND-FATAL missing FREDO_LOCAL_BACKEND_PORT or FREDO_LOCAL_BACKEND_TOKEN (port={})",
            port
        );
        std::process::exit(2);
    }

    if MODE == "never_listen" {
        // Binds nothing and never accepts: the host's readiness poll must time out at
        // LOCAL_BACKEND_READY_TIMEOUT_MS and kill this process (F-29).
        loop {
            thread::sleep(Duration::from_secs(3600));
        }
    }

    let data_dir = env::var("FREDO_LOCAL_BACKEND_DATA_DIR").unwrap_or_default();
    let package_dir = env::var("FREDO_LOCAL_BACKEND_PACKAGE_DIR").unwrap_or_default();
    let origin = if cfg!(windows) {
        "http://fredoapp.localhost"
    } else {
        "fredoapp://localhost"
    };

    // The data-dir write: the host created the per-app data dir and made it this
    // process's current_dir; this marker is the proof the fixture may write in it.
    let marker_path = format!("{}/qa3504-backend-marker.txt", data_dir);
    let marker_line = format!(
        "QA3504-DATA-WRITE port={} package_dir={} data_dir={}\n",
        port, package_dir, data_dir
    );
    let _ = std::fs::write(&marker_path, marker_line.as_bytes());

    // Loopback only. Never ("0.0.0.0", _) and never ("::", _).
    let listener = match TcpListener::bind(("127.0.0.1", port)) {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("QA3504-BACKEND-FATAL bind 127.0.0.1:{} failed: {}", port, error);
            std::process::exit(3);
        }
    };
    println!("QA3504-BACKEND listening=127.0.0.1:{}", port);

    let mut count: u64 = 0;
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                count += 1;
                let token = token.clone();
                let origin = origin.to_string();
                let data_dir = data_dir.clone();
                let package_dir = package_dir.clone();
                let request_number = count;
                thread::spawn(move || {
                    let _ = handle(
                        stream,
                        &token,
                        &origin,
                        &data_dir,
                        &package_dir,
                        port,
                        request_number,
                    );
                });
            }
            Err(_) => thread::sleep(Duration::from_millis(10)),
        }
    }
}

fn handle(
    mut stream: TcpStream,
    token: &str,
    origin: &str,
    data_dir: &str,
    package_dir: &str,
    port: u16,
    request_number: u64,
) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(2000)));

    let mut buffer = [0u8; 8192];
    let mut filled = 0usize;
    loop {
        match stream.read(&mut buffer[filled..]) {
            Ok(0) => break,
            Ok(read) => {
                filled += read;
                let terminator: &[u8] = &[13u8, 10, 13, 10];
                if buffer[..filled].windows(4).any(|window| window == terminator) {
                    break;
                }
                if filled >= buffer.len() {
                    break;
                }
            }
            Err(_) => break,
        }
    }

    let head = String::from_utf8_lossy(&buffer[..filled]).to_string();
    let mut lines = head.split("\r\n");
    let request_line = lines.next().unwrap_or("");
    let mut request_parts = request_line.split_whitespace();
    let method = request_parts.next().unwrap_or("").to_ascii_uppercase();
    let request_path = request_parts.next().unwrap_or("/").to_string();

    let mut authorization = String::new();
    for line in lines {
        if let Some(colon) = line.find(':') {
            let name = line[..colon].trim().to_ascii_lowercase();
            let value = line[colon + 1..].trim().to_string();
            if name == "authorization" {
                authorization = value;
            }
        }
    }

    let expected = format!("Bearer {}", token);
    let authorized = authorization == expected;

    let (status, body): (u16, String) = if method == "OPTIONS" {
        (204, String::new())
    } else if request_path == "/probe" || request_path.starts_with("/probe?") {
        if authorized {
            let marker_file = format!("{}/qa3504-backend-marker.txt", data_dir);
            let data_write = std::path::Path::new(&marker_file).is_file();
            (
                200,
                format!(
                    "{{\"marker\":\"{}\",\"port\":{},\"requests\":{},\"dataWrite\":{},\"dataDir\":\"{}\",\"packageDir\":\"{}\"}}",
                    MARKER_OK,
                    port,
                    request_number,
                    data_write,
                    json_escape(data_dir),
                    json_escape(package_dir)
                ),
            )
        } else {
            (
                401,
                format!("{{\"marker\":\"{}\",\"code\":\"unauthorized\"}}", MARKER_UNAUTHORIZED),
            )
        }
    } else if request_path == "/marker" {
        if authorized {
            (200, MARKER_OK.to_string())
        } else {
            (401, MARKER_UNAUTHORIZED.to_string())
        }
    } else {
        (404, format!("{{\"marker\":\"{}\"}}", MARKER_NOT_FOUND))
    };

    let reason = match status {
        200 => "OK",
        204 => "No Content",
        401 => "Unauthorized",
        _ => "Not Found",
    };
    let body_bytes = body.as_bytes();
    let head_response = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Authorization, Content-Type\r\nAccess-Control-Max-Age: 600\r\nVary: Origin\r\nConnection: close\r\n\r\n",
        status,
        reason,
        body_bytes.len(),
        origin
    );
    stream.write_all(head_response.as_bytes())?;
    if status != 204 {
        stream.write_all(body_bytes)?;
    }
    stream.flush()?;
    Ok(())
}
