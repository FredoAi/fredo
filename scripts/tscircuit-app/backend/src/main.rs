//! tscircuit-backend - the local HTTP/1.1 backend for the self-hosted tscircuit
//! Editor third-party app (Spec #3568, ST-1).
//!
//! CONTRACT (the plan's Binding Names Block; every item is implemented here):
//!
//! - binds `127.0.0.1:$FREDO_LOCAL_BACKEND_PORT` ONLY (loopback, never
//!   `0.0.0.0`, never `::`);
//! - every request except the CORS preflight (`OPTIONS`) must carry
//!   `Authorization: Bearer $FREDO_LOCAL_BACKEND_TOKEN`; a missing or wrong
//!   token answers `401 {"error":{"error_code":"unauthorized","message":"..."}}`;
//! - CORS origin `http://fredoapp.localhost` (Windows) / `fredoapp://localhost`
//!   (elsewhere), `Access-Control-Allow-Headers: authorization, content-type`,
//!   `OPTIONS` -> `204`;
//! - serves the `/api` routes the editor core calls (`/api/health`,
//!   `/api/files/{upsert,get,list}`, `/api/designs/{save,list,load}` (the
//!   saved-design library, Spec #3581 ST-1a), `POST /api/exports/write`
//!   (local fabrication export writes, Spec #3584 ST-1),
//!   `/api/events/{list,create}`, `/api/packages/*`,
//!   `/api/package_releases/*`, `/api/package_files/*`);
//! - an online-only family (orders, accounts, AI, github, datasheets, ...)
//!   answers `503 {"error":{"error_code":"offline_unavailable","message":"This
//!   feature needs the hosted tscircuit service and is unavailable offline."}}`;
//! - an unknown route answers `404 {"error":{"error_code":"not_found","message":"..."}}`;
//! - logs one `<method> <path> <status>` line per request to
//!   `$FREDO_LOCAL_BACKEND_DATA_DIR/backend-access.log` - never the token;
//! - persists designs under `$FREDO_LOCAL_BACKEND_DATA_DIR/designs/<designId>.json`
//!   and saved copies under `designs/saved/<designId>.json`, and writes
//!   fabrication exports under
//!   `$FREDO_LOCAL_BACKEND_DATA_DIR/exports/<designId>/<exportId>/<path>`
//!   (see `store.rs`).
//!
//! NON-GOALS / INVARIANTS: zero third-party crates (`std` only), no child
//! process, no external network, no write outside `FREDO_LOCAL_BACKEND_DATA_DIR`,
//! the token is never logged, zero warnings (no `#[allow]`).
//!
//! ASCII-only source.

mod store;

use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

use json::Json;
use store::{
    DesignSnapshot, ExportWriteResult, Package, PackageRelease, ReleaseDraft, ReleaseUpdate,
    SavedDesign, Store, StoreError, StoredFile,
};

const PORT_ENV: &str = "FREDO_LOCAL_BACKEND_PORT";
const TOKEN_ENV: &str = "FREDO_LOCAL_BACKEND_TOKEN";
const DATA_DIR_ENV: &str = "FREDO_LOCAL_BACKEND_DATA_DIR";

const CORS_ALLOW_HEADERS: &str = "authorization, content-type";
const CORS_ALLOW_METHODS: &str = "GET, POST, OPTIONS";
const CORS_MAX_AGE: &str = "600";

const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 64 * 1024 * 1024;
const READ_TIMEOUT_MS: u64 = 10_000;
const WRITE_TIMEOUT_MS: u64 = 10_000;

const OFFLINE_MESSAGE: &str =
    "This feature needs the hosted tscircuit service and is unavailable offline.";

/// `(status, content-type, body)`.
type HttpResponse = (u16, &'static str, Vec<u8>);

struct Shared {
    token: String,
    origin: &'static str,
    store: Mutex<Store>,
}

fn main() {
    let port = match env::var(PORT_ENV)
        .ok()
        .and_then(|value| value.trim().parse::<u16>().ok())
    {
        Some(port) if port > 0 => port,
        _ => {
            eprintln!("tscircuit-backend: missing or invalid {PORT_ENV}");
            std::process::exit(2);
        }
    };
    let token = env::var(TOKEN_ENV).unwrap_or_default();
    if token.trim().is_empty() {
        eprintln!("tscircuit-backend: missing {TOKEN_ENV}");
        std::process::exit(2);
    }
    let data_dir = match env::var(DATA_DIR_ENV) {
        Ok(value) if !value.trim().is_empty() => PathBuf::from(value),
        _ => env::current_dir().unwrap_or_else(|_| PathBuf::from(".")),
    };
    let store = match Store::open(&data_dir) {
        Ok(store) => store,
        Err(error) => {
            eprintln!(
                "tscircuit-backend: could not open data dir {}: {error}",
                data_dir.display()
            );
            std::process::exit(3);
        }
    };
    let listener = match TcpListener::bind(("127.0.0.1", port)) {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("tscircuit-backend: bind 127.0.0.1:{port} failed: {error}");
            std::process::exit(3);
        }
    };
    println!(
        "tscircuit-backend listening=127.0.0.1:{port} data_dir={}",
        data_dir.display()
    );
    let _ = std::io::stdout().flush();
    let shared = Arc::new(Shared {
        token,
        origin: allowed_origin(),
        store: Mutex::new(store),
    });
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let shared = Arc::clone(&shared);
                thread::spawn(move || {
                    let _ = handle_connection(stream, &shared);
                });
            }
            Err(_) => thread::sleep(Duration::from_millis(10)),
        }
    }
}

fn allowed_origin() -> &'static str {
    if cfg!(windows) {
        "http://fredoapp.localhost"
    } else {
        "fredoapp://localhost"
    }
}

fn lock_store(shared: &Shared) -> MutexGuard<'_, Store> {
    match shared.store.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    }
}

fn log_access(shared: &Shared, method: &str, target: &str, status: u16) {
    let store = lock_store(shared);
    store.log_access(method, target, status);
}

// ---------------------------------------------------------------------------
// Request parsing
// ---------------------------------------------------------------------------

struct Request {
    method: String,
    target: String,
    path: String,
    query: Vec<(String, String)>,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

enum RequestError {
    Io(std::io::Error),
    TooLarge,
    Malformed,
}

fn find_head_end(buffer: &[u8]) -> Option<usize> {
    buffer
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
}

fn find_crlf(slice: &[u8]) -> Option<usize> {
    slice.windows(2).position(|window| window == b"\r\n")
}

fn read_more(stream: &mut TcpStream, buffer: &mut Vec<u8>) -> Result<(), RequestError> {
    let mut chunk = [0u8; 8192];
    match stream.read(&mut chunk) {
        Ok(0) => Err(RequestError::Malformed),
        Ok(read) => {
            buffer.extend_from_slice(&chunk[..read]);
            Ok(())
        }
        Err(error) => Err(RequestError::Io(error)),
    }
}

fn read_request(stream: &mut TcpStream) -> Result<Option<Request>, RequestError> {
    let mut buffer: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 4096];
    let head_end = loop {
        if let Some(index) = find_head_end(&buffer) {
            break index;
        }
        if buffer.len() > MAX_HEADER_BYTES {
            return Err(RequestError::TooLarge);
        }
        match stream.read(&mut chunk) {
            Ok(0) => {
                if buffer.is_empty() {
                    return Ok(None);
                }
                return Err(RequestError::Malformed);
            }
            Ok(read) => buffer.extend_from_slice(&chunk[..read]),
            Err(error) => return Err(RequestError::Io(error)),
        }
    };
    let head = String::from_utf8_lossy(&buffer[..head_end]).into_owned();
    let mut rest = buffer[head_end + 4..].to_vec();
    let mut lines = head.split("\r\n");
    let request_line = lines.next().ok_or(RequestError::Malformed)?;
    let mut parts = request_line.split_whitespace();
    let method = parts
        .next()
        .ok_or(RequestError::Malformed)?
        .to_ascii_uppercase();
    let target = parts.next().ok_or(RequestError::Malformed)?.to_string();
    let _ = parts.next();
    let mut headers: Vec<(String, String)> = Vec::new();
    for line in lines {
        if let Some(colon) = line.find(':') {
            let name = line[..colon].trim().to_ascii_lowercase();
            let value = line[colon + 1..].trim().to_string();
            headers.push((name, value));
        }
    }
    let mut content_length: Option<usize> = None;
    let mut chunked = false;
    for (name, value) in &headers {
        if name == "content-length" {
            match value.trim().parse::<usize>() {
                Ok(length) => content_length = Some(length),
                Err(_) => return Err(RequestError::Malformed),
            }
        } else if name == "transfer-encoding" && value.to_ascii_lowercase().contains("chunked") {
            chunked = true;
        }
    }
    let body = if chunked {
        read_chunked(stream, rest)?
    } else if let Some(length) = content_length {
        if length > MAX_BODY_BYTES {
            return Err(RequestError::TooLarge);
        }
        while rest.len() < length {
            read_more(stream, &mut rest)?;
        }
        rest.truncate(length);
        rest
    } else {
        Vec::new()
    };
    let (path, query) = match target.find('?') {
        Some(index) => (
            target[..index].to_string(),
            parse_query(&target[index + 1..]),
        ),
        None => (target.clone(), Vec::new()),
    };
    Ok(Some(Request {
        method,
        target,
        path,
        query,
        headers,
        body,
    }))
}

fn read_chunked(stream: &mut TcpStream, initial: Vec<u8>) -> Result<Vec<u8>, RequestError> {
    let mut buffer = initial;
    let mut body: Vec<u8> = Vec::new();
    let mut cursor: usize = 0;
    loop {
        let line_end = loop {
            if let Some(offset) = find_crlf(&buffer[cursor..]) {
                break cursor + offset;
            }
            if buffer.len() - cursor > 64 {
                return Err(RequestError::Malformed);
            }
            read_more(stream, &mut buffer)?;
        };
        let size_text = String::from_utf8_lossy(&buffer[cursor..line_end]).into_owned();
        let size_part = size_text.split(';').next().unwrap_or("").trim().to_string();
        let size = usize::from_str_radix(&size_part, 16).map_err(|_| RequestError::Malformed)?;
        cursor = line_end + 2;
        if size == 0 {
            while buffer.len() < cursor + 2 {
                read_more(stream, &mut buffer)?;
            }
            break;
        }
        if body.len() + size > MAX_BODY_BYTES {
            return Err(RequestError::TooLarge);
        }
        while buffer.len() < cursor + size + 2 {
            read_more(stream, &mut buffer)?;
        }
        body.extend_from_slice(&buffer[cursor..cursor + size]);
        cursor += size + 2;
    }
    Ok(body)
}

fn parse_query(query: &str) -> Vec<(String, String)> {
    let mut pairs = Vec::new();
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (key, value) = match pair.find('=') {
            Some(index) => (&pair[..index], &pair[index + 1..]),
            None => (pair, ""),
        };
        pairs.push((percent_decode(key), percent_decode(value)));
    }
    pairs
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        let byte = bytes[index];
        if byte == b'+' {
            out.push(b' ');
            index += 1;
        } else if byte == b'%' && index + 2 < bytes.len() {
            let high = hex_value(bytes[index + 1]);
            let low = hex_value(bytes[index + 2]);
            match (high, low) {
                (Some(high), Some(low)) => {
                    out.push(high * 16 + low);
                    index += 3;
                }
                _ => {
                    out.push(byte);
                    index += 1;
                }
            }
        } else {
            out.push(byte);
            index += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn query_value<'a>(query: &'a [(String, String)], key: &str) -> Option<&'a str> {
    query
        .iter()
        .find(|(name, _)| name == key)
        .map(|(_, value)| value.as_str())
}

fn is_authorized(request: &Request, token: &str) -> bool {
    for (name, value) in &request.headers {
        if name == "authorization" {
            let trimmed = value.trim();
            if trimmed.len() > 7 {
                if let Some(rest) = trimmed.get(..7) {
                    if rest.eq_ignore_ascii_case("bearer ") {
                        if let Some(supplied) = trimmed.get(7..) {
                            return supplied.trim() == token;
                        }
                    }
                }
            }
        }
    }
    false
}

// ---------------------------------------------------------------------------
// Connection handling
// ---------------------------------------------------------------------------

fn handle_connection(mut stream: TcpStream, shared: &Shared) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(READ_TIMEOUT_MS)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(WRITE_TIMEOUT_MS)));
    let request = match read_request(&mut stream) {
        Ok(Some(request)) => request,
        Ok(None) => return Ok(()),
        Err(RequestError::TooLarge) => {
            let (status, content_type, body) = error_response(
                413,
                "payload_too_large",
                "The request is larger than this local backend accepts.",
            );
            log_access(shared, "UNKNOWN", "/", status);
            return write_response(&mut stream, status, content_type, &body, shared.origin);
        }
        Err(RequestError::Malformed) => {
            let (status, content_type, body) = error_response(
                400,
                "invalid_request",
                "The request could not be parsed as HTTP/1.1.",
            );
            log_access(shared, "UNKNOWN", "/", status);
            return write_response(&mut stream, status, content_type, &body, shared.origin);
        }
        Err(RequestError::Io(error)) => return Err(error),
    };
    if request.method == "OPTIONS" {
        log_access(shared, &request.method, &request.target, 204);
        return write_preflight(&mut stream, shared.origin);
    }
    if !is_authorized(&request, &shared.token) {
        let (status, content_type, body) = error_response(
            401,
            "unauthorized",
            "The request is missing a valid Authorization: Bearer token.",
        );
        log_access(shared, &request.method, &request.target, status);
        return write_response(&mut stream, status, content_type, &body, shared.origin);
    }
    let (status, content_type, body) = route(&request, shared);
    log_access(shared, &request.method, &request.target, status);
    write_response(&mut stream, status, content_type, &body, shared.origin)
}

fn reason_phrase(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        404 => "Not Found",
        413 => "Payload Too Large",
        500 => "Internal Server Error",
        503 => "Service Unavailable",
        _ => "OK",
    }
}

fn write_response(
    stream: &mut TcpStream,
    status: u16,
    content_type: &str,
    body: &[u8],
    origin: &str,
) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nContent-Length: {length}\r\nAccess-Control-Allow-Origin: {origin}\r\nAccess-Control-Allow-Headers: {CORS_ALLOW_HEADERS}\r\nAccess-Control-Allow-Methods: {CORS_ALLOW_METHODS}\r\nAccess-Control-Max-Age: {CORS_MAX_AGE}\r\nVary: Origin\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        reason = reason_phrase(status),
        length = body.len(),
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

fn write_preflight(stream: &mut TcpStream, origin: &str) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nAccess-Control-Allow-Origin: {origin}\r\nAccess-Control-Allow-Headers: {CORS_ALLOW_HEADERS}\r\nAccess-Control-Allow-Methods: {CORS_ALLOW_METHODS}\r\nAccess-Control-Max-Age: {CORS_MAX_AGE}\r\nVary: Origin\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(head.as_bytes())?;
    stream.flush()
}

// ---------------------------------------------------------------------------
// Response helpers
// ---------------------------------------------------------------------------

fn json_body(status: u16, body: String) -> HttpResponse {
    (status, "application/json", body.into_bytes())
}

fn error_response(status: u16, code: &str, message: &str) -> HttpResponse {
    let mut body = String::from("{\"error\":{\"error_code\":\"");
    json::escape_into(code, &mut body);
    body.push_str("\",\"message\":\"");
    json::escape_into(message, &mut body);
    body.push_str("\"}}");
    json_body(status, body)
}

fn offline_response() -> HttpResponse {
    error_response(503, "offline_unavailable", OFFLINE_MESSAGE)
}

fn not_found_response(method: &str, path: &str) -> HttpResponse {
    error_response(
        404,
        "not_found",
        &format!("No route matches {method} {path}."),
    )
}

fn store_error(error: StoreError) -> HttpResponse {
    match error {
        StoreError::Invalid(message) => error_response(400, "invalid_request", &message),
        StoreError::NotFound(message) => error_response(404, "not_found", &message),
        StoreError::Conflict(code, message) => error_response(400, code, &message),
        StoreError::Io(message) => error_response(500, "internal_error", &message),
    }
}

fn parse_body_object(request: &Request) -> Result<Json, HttpResponse> {
    let text = String::from_utf8_lossy(&request.body).into_owned();
    if text.trim().is_empty() {
        return Ok(Json::Object(Vec::new()));
    }
    match json::parse(&text) {
        Ok(body) => Ok(body),
        Err(message) => Err(error_response(
            400,
            "invalid_request",
            &format!("The request body is not valid JSON: {message}"),
        )),
    }
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

fn route(request: &Request, shared: &Shared) -> HttpResponse {
    let method = request.method.as_str();
    let path = request.path.as_str();
    let mut store = lock_store(shared);
    match (method, path) {
        ("GET", "/api/health") => json_body(200, String::from("{\"ok\":true}")),
        ("POST", "/api/files/upsert") => files_upsert(request, &mut store),
        ("GET", "/api/files/get") => files_get(request, &store),
        ("GET", "/api/files/list") => files_list(&store),
        ("POST", "/api/designs/save") => designs_save(request, &store),
        ("GET", "/api/designs/list") => designs_list(&store),
        ("POST", "/api/designs/load") => designs_load(request, &mut store),
        ("POST", "/api/exports/write") => exports_write(request, &store),
        ("GET", "/api/events/list") => events_list(request, &store),
        ("POST", "/api/events/create") => json_body(200, String::from("{\"ok\":true}")),
        ("POST", "/api/packages/create") => packages_create(request, &mut store),
        ("GET", "/api/packages/get") => packages_get(request, &store),
        ("POST", "/api/packages/list") => packages_list(request, &store),
        ("GET", "/api/packages/list_latest") => packages_latest(request, &store),
        ("GET", "/api/packages/list_trending") => packages_trending(&store),
        ("POST", "/api/packages/search") => packages_search(request, &store),
        ("POST", "/api/packages/update") => packages_update(request, &mut store),
        ("POST", "/api/packages/delete") => packages_delete(request, &mut store),
        ("POST", "/api/package_releases/create") => releases_create(request, &mut store),
        ("POST", "/api/package_releases/get") => releases_get(request, &store),
        ("POST", "/api/package_releases/update") => releases_update(request, &mut store),
        ("GET", "/api/package_releases/get_preview_circuit_json") => {
            preview_circuit_json(request, &store)
        }
        ("POST", "/api/package_files/create_or_update") => {
            package_files_create_or_update(request, &mut store)
        }
        ("POST", "/api/package_files/delete") => package_files_delete(request, &mut store),
        ("GET", "/api/package_files/get") => package_files_get(request, &store),
        ("GET", "/api/package_files/list") => package_files_list(request, &store),
        ("GET", "/api/package_files/download") => package_files_download(request, &store),
        _ => {
            if is_offline_family(path) {
                offline_response()
            } else {
                not_found_response(method, path)
            }
        }
    }
}

/// The online-only tscircuit service families: answered `503 offline_unavailable`
/// (the binding names list).
fn is_offline_family(path: &str) -> bool {
    let prefixes: [&str; 10] = [
        "/api/orders",
        "/api/order_quotes",
        "/api/sessions",
        "/api/accounts",
        "/api/orgs",
        "/api/ai",
        "/api/aistream",
        "/api/github",
        "/api/datasheets",
        "/api/bug_reports",
    ];
    for prefix in prefixes {
        if let Some(rest) = path.strip_prefix(prefix) {
            if rest.is_empty() || rest.starts_with('/') {
                return true;
            }
        }
    }
    path == "/api/package_releases/get_render_image_file"
        || path == "/api/package_releases/rebuild"
        || path == "/api/packages/fork"
        || path == "/api/v1/package/npm/@tscircuit/eval"
        || path.starts_with("/api/@tscircuit/")
}

// ---------------------------------------------------------------------------
// File server + events (the design workspace)
// ---------------------------------------------------------------------------

fn files_upsert(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let file_path = match body.get("file_path").and_then(Json::as_str) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => {
            return error_response(400, "invalid_request", "file_path is required.");
        }
    };
    let text_content = match body.get("text_content") {
        Some(Json::String(value)) => value.clone(),
        Some(Json::Null) | None => String::new(),
        _ => {
            return error_response(400, "invalid_request", "text_content must be a string.");
        }
    };
    match store.upsert_file(&file_path, &text_content) {
        Ok(()) => json_body(200, file_response(&file_path, &text_content)),
        Err(error) => store_error(error),
    }
}

fn file_response(file_path: &str, text_content: &str) -> String {
    let mut out = String::from("{\"file\":{\"file_path\":\"");
    json::escape_into(file_path, &mut out);
    out.push_str("\",\"text_content\":\"");
    json::escape_into(text_content, &mut out);
    out.push_str("\"}}");
    out
}

fn files_get(request: &Request, store: &Store) -> HttpResponse {
    let file_path = match query_value(&request.query, "file_path") {
        Some(value) if !value.is_empty() => value,
        _ => {
            return error_response(400, "invalid_request", "file_path is required.");
        }
    };
    match store.file(file_path) {
        Some(text) => json_body(200, file_response(file_path, text)),
        None => error_response(404, "not_found", &format!("No design file at {file_path}.")),
    }
}

fn files_list(store: &Store) -> HttpResponse {
    let mut body = String::from("{\"file_list\":[");
    for (index, file_path) in store.file_paths().iter().enumerate() {
        if index > 0 {
            body.push(',');
        }
        body.push_str("{\"file_path\":\"");
        json::escape_into(file_path, &mut body);
        body.push_str("\"}");
    }
    body.push_str("]}");
    json_body(200, body)
}

fn events_list(request: &Request, store: &Store) -> HttpResponse {
    let since = query_value(&request.query, "since");
    let mut body = String::from("{\"event_list\":[");
    for (index, event) in store.events_since(since).iter().enumerate() {
        if index > 0 {
            body.push(',');
        }
        body.push_str("{\"event_type\":\"");
        json::escape_into(&event.event_type, &mut body);
        body.push_str("\",\"file_path\":\"");
        json::escape_into(&event.file_path, &mut body);
        body.push_str("\",\"created_at\":\"");
        json::escape_into(&event.created_at, &mut body);
        body.push_str("\"}");
    }
    body.push_str("]}");
    json_body(200, body)
}

// ---------------------------------------------------------------------------
// Designs (the saved-design library; Spec #3581, ST-1a)
// ---------------------------------------------------------------------------

fn saved_design_json(design: &SavedDesign) -> String {
    let mut out = String::from("{\"design_id\":\"");
    json::escape_into(&design.design_id, &mut out);
    out.push_str("\",\"name\":\"");
    json::escape_into(&design.name, &mut out);
    out.push_str("\",\"updated_at\":\"");
    json::escape_into(&design.updated_at, &mut out);
    out.push_str("\",\"file_count\":");
    out.push_str(&design.file_count.to_string());
    out.push('}');
    out
}

fn design_snapshot_json(design: &DesignSnapshot) -> String {
    let mut out = String::from("{\"version\":");
    out.push_str(&design.version.to_string());
    out.push_str(",\"id\":\"");
    json::escape_into(&design.id, &mut out);
    out.push_str("\",\"name\":\"");
    json::escape_into(&design.name, &mut out);
    out.push_str("\",\"files\":{");
    for (index, (file_path, text)) in design.files.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push('"');
        json::escape_into(file_path, &mut out);
        out.push_str("\":\"");
        json::escape_into(text, &mut out);
        out.push('"');
    }
    out.push_str("},\"updatedAt\":\"");
    json::escape_into(&design.updated_at, &mut out);
    out.push_str("\"}");
    out
}

/// `POST /api/designs/save` - `{ "name"?: string }`; saves a copy of the
/// working design under `designs/saved/<design_id>.json`; 200
/// `{ "design": { "design_id", "name", "updated_at", "file_count" } }`.
fn designs_save(request: &Request, store: &Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let name = match body.get("name") {
        Some(Json::String(value)) => Some(value.as_str()),
        Some(Json::Null) | None => None,
        _ => {
            return error_response(400, "invalid_request", "name must be a string.");
        }
    };
    match store.save_design_copy(name) {
        Ok(saved) => json_body(
            200,
            format!("{{\"design\":{}}}", saved_design_json(&saved)),
        ),
        Err(error) => store_error(error),
    }
}

/// `GET /api/designs/list` - `{ "designs": [ { "design_id", "name",
/// "updated_at", "file_count" } ] }` ordered by `design_id` ascending.
fn designs_list(store: &Store) -> HttpResponse {
    let designs = match store.list_saved_designs() {
        Ok(designs) => designs,
        Err(error) => return store_error(error),
    };
    let mut body = String::from("{\"designs\":[");
    for (index, design) in designs.iter().enumerate() {
        if index > 0 {
            body.push(',');
        }
        body.push_str(&saved_design_json(design));
    }
    body.push_str("]}");
    json_body(200, body)
}

/// `POST /api/designs/load` - `{ "design_id": string }`; replaces the working
/// design's files + name from the saved copy, rewrites `designs/default.json`,
/// pushes `FILE_UPDATED` events for the loaded paths, and returns the working
/// design `{ "design": { "version", "id", "name", "files", "updatedAt" } }`.
fn designs_load(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let design_id = match body.get("design_id") {
        Some(Json::String(value)) if !value.is_empty() => value.as_str(),
        Some(Json::String(_)) | Some(Json::Null) | None => {
            return error_response(400, "invalid_request", "design_id is required.");
        }
        _ => {
            return error_response(400, "invalid_request", "design_id must be a string.");
        }
    };
    match store.load_design_copy(design_id) {
        Ok(design) => json_body(200, format!("{{\"design\":{}}}", design_snapshot_json(&design))),
        Err(error) => store_error(error),
    }
}

// ---------------------------------------------------------------------------
// Exports (local fabrication export writes; Spec #3584, ST-1)
// ---------------------------------------------------------------------------

fn export_result_json(result: &ExportWriteResult) -> String {
    let mut out = String::from("{\"design_id\":\"");
    json::escape_into(&result.design_id, &mut out);
    out.push_str("\",\"export_id\":\"");
    json::escape_into(&result.export_id, &mut out);
    out.push_str("\",\"files\":[");
    for (index, file_path) in result.files.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push('"');
        json::escape_into(file_path, &mut out);
        out.push('"');
    }
    out.push_str("],\"file_count\":");
    out.push_str(&result.file_count.to_string());
    out.push('}');
    out
}

/// `POST /api/exports/write` - `{ "export_id": string, "files": [ { "path":
/// string, "content": string } ] }`; validates the export id, the files shape
/// and every path before writing, writes each file under
/// `exports/<designId>/<exportId>/<path>`, and answers 200
/// `{ "export": { "design_id", "export_id", "files", "file_count" } }`.
fn exports_write(request: &Request, store: &Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let export_id = match body.get("export_id").and_then(Json::as_str) {
        Some(value) => value,
        None => {
            return error_response(400, "invalid_request", "export_id is required.");
        }
    };
    let entries = match body.get("files").and_then(Json::as_array) {
        Some(entries) => entries,
        None => {
            return error_response(400, "invalid_request", "files must be an array.");
        }
    };
    let mut files: Vec<(String, String)> = Vec::new();
    for entry in entries {
        let path = match entry.get("path").and_then(Json::as_str) {
            Some(value) => value.to_string(),
            None => {
                return error_response(
                    400,
                    "invalid_request",
                    "Each files entry must carry a string path.",
                );
            }
        };
        let content = match entry.get("content").and_then(Json::as_str) {
            Some(value) => value.to_string(),
            None => {
                return error_response(
                    400,
                    "invalid_request",
                    "Each files entry must carry a string content.",
                );
            }
        };
        files.push((path, content));
    }
    match store.write_export(export_id, &files) {
        Ok(result) => json_body(200, format!("{{\"export\":{}}}", export_result_json(&result))),
        Err(error) => store_error(error),
    }
}

// ---------------------------------------------------------------------------
// Packages
// ---------------------------------------------------------------------------

fn optional_string_json(value: Option<&str>) -> String {
    match value {
        Some(text) => format!("\"{}\"", json::escape(text)),
        None => String::from("null"),
    }
}

fn bool_json(value: bool) -> &'static str {
    if value {
        "true"
    } else {
        "false"
    }
}

fn package_json(package: &Package) -> String {
    let mut out = String::from("{\"package_id\":\"");
    json::escape_into(&package.package_id, &mut out);
    out.push_str("\",\"name\":\"");
    json::escape_into(&package.name, &mut out);
    out.push_str("\",\"unscoped_name\":\"");
    json::escape_into(&package.unscoped_name, &mut out);
    out.push_str("\",\"description\":\"");
    json::escape_into(&package.description, &mut out);
    out.push_str("\",\"is_private\":");
    out.push_str(bool_json(package.is_private));
    out.push_str(",\"is_unlisted\":");
    out.push_str(bool_json(package.is_unlisted));
    out.push_str(",\"is_public\":");
    out.push_str(bool_json(!package.is_private && !package.is_unlisted));
    out.push_str(",\"org_id\":");
    out.push_str(&optional_string_json(package.org_id.as_deref()));
    out.push_str(",\"owner_org_id\":");
    out.push_str(&optional_string_json(package.org_id.as_deref()));
    out.push_str(",\"creator_account_id\":null,\"owner_github_username\":null");
    out.push_str(",\"org_owner_tscircuit_handle\":null");
    out.push_str(",\"latest_package_release_id\":");
    out.push_str(&optional_string_json(
        package.latest_package_release_id.as_deref(),
    ));
    out.push_str(",\"latest_version\":");
    out.push_str(&optional_string_json(package.latest_version.as_deref()));
    out.push_str(",\"last_built_release_id\":");
    out.push_str(&optional_string_json(
        package.last_built_release_id.as_deref(),
    ));
    out.push_str(",\"created_at\":\"");
    json::escape_into(&package.created_at, &mut out);
    out.push_str("\",\"updated_at\":\"");
    json::escape_into(&package.updated_at, &mut out);
    out.push_str("\"}");
    out
}

fn release_json(release: &PackageRelease) -> String {
    let mut out = String::from("{\"package_release_id\":\"");
    json::escape_into(&release.package_release_id, &mut out);
    out.push_str("\",\"package_id\":\"");
    json::escape_into(&release.package_id, &mut out);
    out.push_str("\",\"package_name\":\"");
    json::escape_into(&release.package_name, &mut out);
    out.push_str("\",\"version\":\"");
    json::escape_into(&release.version, &mut out);
    out.push_str("\",\"package_name_with_version\":\"");
    json::escape_into(&release.package_name, &mut out);
    out.push('@');
    json::escape_into(&release.version, &mut out);
    out.push_str("\",\"is_latest\":");
    out.push_str(bool_json(release.is_latest));
    out.push_str(",\"commit_sha\":");
    out.push_str(&optional_string_json(release.commit_sha.as_deref()));
    out.push_str(",\"ready_to_build\":");
    out.push_str(bool_json(release.ready_to_build));
    out.push_str(",\"created_at\":\"");
    json::escape_into(&release.created_at, &mut out);
    out.push_str("\"}");
    out
}

fn package_file_json(file: &StoredFile, include_content: bool) -> String {
    let mut out = String::from("{\"package_file_id\":\"");
    json::escape_into(&file.package_file_id, &mut out);
    out.push_str("\",\"file_path\":\"");
    json::escape_into(&file.file_path, &mut out);
    out.push_str("\",\"is_text\":true");
    if include_content {
        out.push_str(",\"content_text\":\"");
        json::escape_into(&file.content_text, &mut out);
        out.push('"');
    }
    out.push('}');
    out
}

fn packages_response(packages: Vec<&Package>) -> HttpResponse {
    let mut body = String::from("{\"packages\":[");
    for (index, package) in packages.iter().enumerate() {
        if index > 0 {
            body.push(',');
        }
        body.push_str(&package_json(package));
    }
    body.push_str("]}");
    json_body(200, body)
}

fn packages_create(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let name = match body.get("name").and_then(Json::as_str) {
        Some(value) if !value.trim().is_empty() => value.trim().to_string(),
        _ => {
            return error_response(400, "invalid_request", "name is required.");
        }
    };
    let description = body
        .get("description")
        .and_then(Json::as_str)
        .unwrap_or("")
        .to_string();
    let is_private = body
        .get("is_private")
        .and_then(Json::as_bool)
        .unwrap_or(false);
    let is_unlisted = body
        .get("is_unlisted")
        .and_then(Json::as_bool)
        .unwrap_or(false);
    let org_id = body
        .get("org_id")
        .and_then(Json::as_str)
        .map(str::to_string);
    match store.create_package(&name, &description, is_private, is_unlisted, org_id) {
        Ok(package) => json_body(200, format!("{{\"package\":{}}}", package_json(package))),
        Err(error) => store_error(error),
    }
}

fn packages_get(request: &Request, store: &Store) -> HttpResponse {
    let package = match query_value(&request.query, "package_id") {
        Some(id) if !id.is_empty() => store.package_by_id(id),
        _ => match query_value(&request.query, "name") {
            Some(name) if !name.is_empty() => store.package_by_name(name),
            _ => None,
        },
    };
    match package {
        Some(package) => json_body(200, format!("{{\"package\":{}}}", package_json(package))),
        None => error_response(404, "not_found", "No local package matches the request."),
    }
}

fn packages_list(request: &Request, store: &Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let limit = body.get("limit").and_then(Json::as_usize);
    packages_response(store.list_packages(limit))
}

fn packages_latest(request: &Request, store: &Store) -> HttpResponse {
    let limit = query_value(&request.query, "limit").and_then(|value| value.parse::<usize>().ok());
    packages_response(store.list_packages(limit))
}

fn packages_trending(store: &Store) -> HttpResponse {
    packages_response(store.list_packages(None))
}

fn packages_search(request: &Request, store: &Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let query = body.get("query").and_then(Json::as_str).unwrap_or("");
    packages_response(store.search_packages(query))
}

fn packages_update(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let package_id = match body.get("package_id").and_then(Json::as_str) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => {
            return error_response(400, "invalid_request", "package_id is required.");
        }
    };
    let name = body.get("name").and_then(Json::as_str);
    let description = body.get("description").and_then(Json::as_str);
    let is_private = body.get("is_private").and_then(Json::as_bool);
    let is_unlisted = body.get("is_unlisted").and_then(Json::as_bool);
    match store.update_package(&package_id, name, description, is_private, is_unlisted) {
        Ok(package) => json_body(200, format!("{{\"package\":{}}}", package_json(package))),
        Err(error) => store_error(error),
    }
}

fn packages_delete(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let package_id = match body.get("package_id").and_then(Json::as_str) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => {
            return error_response(400, "invalid_request", "package_id is required.");
        }
    };
    match store.delete_package(&package_id) {
        Ok(()) => json_body(200, String::from("{\"ok\":true}")),
        Err(error) => store_error(error),
    }
}

// ---------------------------------------------------------------------------
// Package releases
// ---------------------------------------------------------------------------

fn releases_create(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let package_name_with_version = body
        .get("package_name_with_version")
        .and_then(Json::as_str)
        .map(str::to_string);
    let package_id = body
        .get("package_id")
        .and_then(Json::as_str)
        .map(str::to_string);
    let version = body
        .get("version")
        .and_then(Json::as_str)
        .map(str::to_string);
    let is_latest = body
        .get("is_latest")
        .and_then(Json::as_bool)
        .unwrap_or(true);
    let commit_sha = body
        .get("commit_sha")
        .and_then(Json::as_str)
        .map(str::to_string);
    let ready_to_build = body
        .get("ready_to_build")
        .and_then(Json::as_bool)
        .unwrap_or(false);
    let draft = ReleaseDraft {
        package_id: package_id.as_deref(),
        package_name_with_version: package_name_with_version.as_deref(),
        version: version.as_deref(),
        is_latest,
        commit_sha: commit_sha.as_deref(),
        ready_to_build,
    };
    match store.create_release(&draft) {
        Ok(release) => json_body(
            200,
            format!("{{\"package_release\":{}}}", release_json(release)),
        ),
        Err(error) => store_error(error),
    }
}

fn releases_get(request: &Request, store: &Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let release = store.resolve_release(
        body.get("package_release_id").and_then(Json::as_str),
        body.get("package_name_with_version").and_then(Json::as_str),
        body.get("package_name").and_then(Json::as_str),
        body.get("package_id").and_then(Json::as_str),
    );
    match release {
        Some(release) => json_body(
            200,
            format!("{{\"package_release\":{}}}", release_json(release)),
        ),
        None => error_response(404, "not_found", "No local package release matches the request."),
    }
}

fn releases_update(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let update = ReleaseUpdate {
        package_release_id: body.get("package_release_id").and_then(Json::as_str),
        package_name_with_version: body.get("package_name_with_version").and_then(Json::as_str),
        package_id: body.get("package_id").and_then(Json::as_str),
        is_latest: body.get("is_latest").and_then(Json::as_bool),
        commit_sha: body.get("commit_sha").and_then(Json::as_str),
        ready_to_build: body.get("ready_to_build").and_then(Json::as_bool),
    };
    match store.update_release(&update) {
        // The editor's `use-update-package-release-mutation` reads `data.ok`
        // and throws "Failed to update package release" when it is falsy, so
        // the 200 body carries `"ok":true` alongside the existing
        // `package_release` object (additive; no key removed).
        Ok(release) => json_body(
            200,
            format!("{{\"ok\":true,\"package_release\":{}}}", release_json(release)),
        ),
        Err(error) => store_error(error),
    }
}

fn find_circuit_json_file(files: &[StoredFile]) -> Option<&StoredFile> {
    if let Some(file) = files.iter().find(|file| file.file_path == "dist/circuit.json") {
        return Some(file);
    }
    files
        .iter()
        .find(|file| file.file_path == "circuit.json" || file.file_path.ends_with("/circuit.json"))
}

fn preview_circuit_json(request: &Request, store: &Store) -> HttpResponse {
    let release = store.resolve_release(
        query_value(&request.query, "package_release_id"),
        query_value(&request.query, "package_name_with_version"),
        query_value(&request.query, "package_name"),
        query_value(&request.query, "package_id"),
    );
    let release = match release {
        Some(release) => release,
        None => {
            return error_response(404, "not_found", "No local package release matches the request.")
        }
    };
    let parsed = find_circuit_json_file(&release.files)
        .and_then(|file| match json::parse(&file.content_text) {
            Ok(value) if value.as_array().is_some() => Some((file, value)),
            _ => None,
        });
    match parsed {
        Some((file, value)) => {
            let mut body =
                String::from("{\"preview_circuit_json_response\":{\"circuit_json\":");
            json::write_value(&value, &mut body);
            body.push_str(",\"component_path\":\"");
            json::escape_into(&file.file_path, &mut body);
            body.push_str("\",\"circuit_json_found\":true}}");
            json_body(200, body)
        }
        None => json_body(
            200,
            String::from(
                "{\"preview_circuit_json_response\":{\"circuit_json\":[],\"component_path\":null,\"circuit_json_found\":false}}",
            ),
        ),
    }
}

// ---------------------------------------------------------------------------
// Package files
// ---------------------------------------------------------------------------

fn package_files_create_or_update(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let file_path = match body.get("file_path").and_then(Json::as_str) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => {
            return error_response(400, "invalid_request", "file_path is required.");
        }
    };
    let text_content = match body.get("content_text") {
        Some(Json::String(value)) => value.clone(),
        Some(Json::Null) | None => String::new(),
        _ => {
            return error_response(400, "invalid_request", "content_text must be a string.");
        }
    };
    match store.upsert_file(&file_path, &text_content) {
        Ok(()) => {
            let mut out = String::from("{\"package_file\":{\"file_path\":\"");
            json::escape_into(&file_path, &mut out);
            out.push_str("\",\"is_text\":true,\"content_text\":\"");
            json::escape_into(&text_content, &mut out);
            out.push_str("\"}}");
            json_body(200, out)
        }
        Err(error) => store_error(error),
    }
}

fn package_files_delete(request: &Request, store: &mut Store) -> HttpResponse {
    let body = match parse_body_object(request) {
        Ok(body) => body,
        Err(response) => return response,
    };
    let file_path = match body.get("file_path").and_then(Json::as_str) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => {
            return error_response(400, "invalid_request", "file_path is required.");
        }
    };
    match store.delete_file(&file_path) {
        Ok(()) => json_body(200, String::from("{\"ok\":true}")),
        Err(error) => store_error(error),
    }
}

fn package_files_get(request: &Request, store: &Store) -> HttpResponse {
    let file = store.find_package_file(
        query_value(&request.query, "package_file_id"),
        query_value(&request.query, "package_release_id"),
        query_value(&request.query, "package_name_with_version"),
        query_value(&request.query, "package_id"),
        query_value(&request.query, "file_path"),
    );
    match file {
        Some(file) => json_body(
            200,
            format!("{{\"package_file\":{}}}", package_file_json(file, true)),
        ),
        None => error_response(404, "not_found", "No local package file matches the request."),
    }
}

fn package_files_list(request: &Request, store: &Store) -> HttpResponse {
    let release = store.resolve_release(
        query_value(&request.query, "package_release_id"),
        query_value(&request.query, "package_name_with_version"),
        query_value(&request.query, "package_name"),
        query_value(&request.query, "package_id"),
    );
    let release = match release {
        Some(release) => release,
        None => {
            return error_response(404, "not_found", "No local package release matches the request.")
        }
    };
    let mut body = String::from("{\"package_files\":[");
    for (index, file) in release.files.iter().enumerate() {
        if index > 0 {
            body.push(',');
        }
        body.push_str(&package_file_json(file, false));
    }
    body.push_str("]}");
    json_body(200, body)
}

fn package_files_download(request: &Request, store: &Store) -> HttpResponse {
    let file = match query_value(&request.query, "package_file_id") {
        Some(id) if !id.is_empty() => store.find_package_file(Some(id), None, None, None, None),
        _ => None,
    };
    match file {
        Some(file) => (
            200,
            "text/plain; charset=utf-8",
            file.content_text.clone().into_bytes(),
        ),
        None => error_response(404, "not_found", "No local package file matches the request."),
    }
}

// ---------------------------------------------------------------------------
// Minimal JSON value, parser and serializer (std only, no third-party crate)
// ---------------------------------------------------------------------------

mod json {
    pub(crate) enum Json {
        Null,
        Bool(bool),
        Number(f64),
        String(String),
        Array(Vec<Json>),
        Object(Vec<(String, Json)>),
    }

    impl Json {
        pub(crate) fn get(&self, key: &str) -> Option<&Json> {
            match self {
                Json::Object(entries) => entries
                    .iter()
                    .find(|(name, _)| name == key)
                    .map(|(_, value)| value),
                _ => None,
            }
        }

        pub(crate) fn as_str(&self) -> Option<&str> {
            match self {
                Json::String(value) => Some(value.as_str()),
                _ => None,
            }
        }

        pub(crate) fn as_bool(&self) -> Option<bool> {
            match self {
                Json::Bool(value) => Some(*value),
                _ => None,
            }
        }

        pub(crate) fn as_usize(&self) -> Option<usize> {
            match self {
                Json::Number(value) if *value >= 0.0 && value.fract() == 0.0 => Some(*value as usize),
                _ => None,
            }
        }

        pub(crate) fn as_array(&self) -> Option<&[Json]> {
            match self {
                Json::Array(items) => Some(items.as_slice()),
                _ => None,
            }
        }
    }

    pub(crate) fn escape(value: &str) -> String {
        let mut out = String::with_capacity(value.len() + 8);
        escape_into(value, &mut out);
        out
    }

    pub(crate) fn escape_into(value: &str, out: &mut String) {
        for ch in value.chars() {
            match ch {
                '"' => out.push_str("\\\""),
                '\\' => out.push_str("\\\\"),
                '\n' => out.push_str("\\n"),
                '\r' => out.push_str("\\r"),
                '\t' => out.push_str("\\t"),
                '\u{08}' => out.push_str("\\b"),
                '\u{0c}' => out.push_str("\\f"),
                other if (other as u32) < 0x20 => {
                    out.push_str(&format!("\\u{:04x}", other as u32));
                }
                other => out.push(other),
            }
        }
    }

    pub(crate) fn write_value(value: &Json, out: &mut String) {
        match value {
            Json::Null => out.push_str("null"),
            Json::Bool(true) => out.push_str("true"),
            Json::Bool(false) => out.push_str("false"),
            Json::Number(number) => write_number(*number, out),
            Json::String(text) => {
                out.push('"');
                escape_into(text, out);
                out.push('"');
            }
            Json::Array(items) => {
                out.push('[');
                for (index, item) in items.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    write_value(item, out);
                }
                out.push(']');
            }
            Json::Object(entries) => {
                out.push('{');
                for (index, (key, item)) in entries.iter().enumerate() {
                    if index > 0 {
                        out.push(',');
                    }
                    out.push('"');
                    escape_into(key, out);
                    out.push_str("\":");
                    write_value(item, out);
                }
                out.push('}');
            }
        }
    }

    fn write_number(number: f64, out: &mut String) {
        if !number.is_finite() {
            out.push_str("null");
        } else if number.fract() == 0.0 && number.abs() < 9.0e15 {
            out.push_str(&format!("{}", number as i64));
        } else {
            out.push_str(&format!("{number}"));
        }
    }

    pub(crate) fn parse(text: &str) -> Result<Json, String> {
        let mut parser = Parser {
            bytes: text.as_bytes(),
            index: 0,
            depth: 0,
        };
        parser.skip_whitespace();
        let value = parser.parse_value()?;
        parser.skip_whitespace();
        if parser.index != parser.bytes.len() {
            return Err(format!(
                "unexpected trailing content at byte {}",
                parser.index
            ));
        }
        Ok(value)
    }

    struct Parser<'a> {
        bytes: &'a [u8],
        index: usize,
        depth: usize,
    }

    impl<'a> Parser<'a> {
        fn skip_whitespace(&mut self) {
            while let Some(byte) = self.peek() {
                if byte == b' ' || byte == b'\t' || byte == b'\n' || byte == b'\r' {
                    self.index += 1;
                } else {
                    break;
                }
            }
        }

        fn peek(&self) -> Option<u8> {
            self.bytes.get(self.index).copied()
        }

        fn parse_value(&mut self) -> Result<Json, String> {
            self.depth += 1;
            if self.depth > 64 {
                return Err("JSON nesting is too deep".to_string());
            }
            self.skip_whitespace();
            let value = match self.peek() {
                Some(b'{') => self.parse_object()?,
                Some(b'[') => self.parse_array()?,
                Some(b'"') => Json::String(self.parse_string()?),
                Some(b't') => {
                    self.expect_literal("true")?;
                    Json::Bool(true)
                }
                Some(b'f') => {
                    self.expect_literal("false")?;
                    Json::Bool(false)
                }
                Some(b'n') => {
                    self.expect_literal("null")?;
                    Json::Null
                }
                Some(byte) if byte == b'-' || byte.is_ascii_digit() => self.parse_number()?,
                _ => return Err(format!("unexpected JSON value at byte {}", self.index)),
            };
            self.depth -= 1;
            Ok(value)
        }

        fn expect_literal(&mut self, literal: &str) -> Result<(), String> {
            let bytes = literal.as_bytes();
            if self.bytes.len() - self.index < bytes.len()
                || &self.bytes[self.index..self.index + bytes.len()] != bytes
            {
                return Err(format!("expected '{literal}' at byte {}", self.index));
            }
            self.index += bytes.len();
            Ok(())
        }

        fn parse_object(&mut self) -> Result<Json, String> {
            self.index += 1;
            let mut entries: Vec<(String, Json)> = Vec::new();
            self.skip_whitespace();
            if self.peek() == Some(b'}') {
                self.index += 1;
                return Ok(Json::Object(entries));
            }
            loop {
                self.skip_whitespace();
                if self.peek() != Some(b'"') {
                    return Err(format!("expected an object key at byte {}", self.index));
                }
                let key = self.parse_string()?;
                self.skip_whitespace();
                if self.peek() != Some(b':') {
                    return Err(format!("expected ':' at byte {}", self.index));
                }
                self.index += 1;
                let value = self.parse_value()?;
                entries.push((key, value));
                self.skip_whitespace();
                match self.peek() {
                    Some(b',') => {
                        self.index += 1;
                    }
                    Some(b'}') => {
                        self.index += 1;
                        return Ok(Json::Object(entries));
                    }
                    _ => return Err(format!("expected ',' or '}}' at byte {}", self.index)),
                }
            }
        }

        fn parse_array(&mut self) -> Result<Json, String> {
            self.index += 1;
            let mut items: Vec<Json> = Vec::new();
            self.skip_whitespace();
            if self.peek() == Some(b']') {
                self.index += 1;
                return Ok(Json::Array(items));
            }
            loop {
                let value = self.parse_value()?;
                items.push(value);
                self.skip_whitespace();
                match self.peek() {
                    Some(b',') => {
                        self.index += 1;
                    }
                    Some(b']') => {
                        self.index += 1;
                        return Ok(Json::Array(items));
                    }
                    _ => return Err(format!("expected ',' or ']' at byte {}", self.index)),
                }
            }
        }

        fn parse_string(&mut self) -> Result<String, String> {
            self.index += 1;
            let mut out = String::new();
            while let Some(byte) = self.peek() {
                match byte {
                    b'"' => {
                        self.index += 1;
                        return Ok(out);
                    }
                    b'\\' => {
                        self.index += 1;
                        let escape = self
                            .peek()
                            .ok_or_else(|| "unterminated JSON escape".to_string())?;
                        self.index += 1;
                        match escape {
                            b'"' => out.push('"'),
                            b'\\' => out.push('\\'),
                            b'/' => out.push('/'),
                            b'b' => out.push('\u{08}'),
                            b'f' => out.push('\u{0c}'),
                            b'n' => out.push('\n'),
                            b'r' => out.push('\r'),
                            b't' => out.push('\t'),
                            b'u' => out.push(self.parse_unicode_escape()?),
                            _ => {
                                return Err(format!(
                                    "invalid JSON escape at byte {}",
                                    self.index
                                ))
                            }
                        }
                    }
                    _ if byte < 0x80 => {
                        out.push(byte as char);
                        self.index += 1;
                    }
                    _ => {
                        let width = if byte >= 0xF0 {
                            4
                        } else if byte >= 0xE0 {
                            3
                        } else {
                            2
                        };
                        if self.index + width > self.bytes.len() {
                            return Err("unterminated UTF-8 sequence in JSON string".to_string());
                        }
                        let text = std::str::from_utf8(&self.bytes[self.index..self.index + width])
                            .map_err(|_| "invalid UTF-8 in JSON string".to_string())?;
                        out.push_str(text);
                        self.index += width;
                    }
                }
            }
            Err("unterminated JSON string".to_string())
        }

        fn parse_unicode_escape(&mut self) -> Result<char, String> {
            let unit = self.parse_hex4()?;
            if (0xD800..=0xDBFF).contains(&unit) {
                // High surrogate: combine with a following low surrogate when present.
                if self.peek() == Some(b'\\') {
                    let saved = self.index;
                    self.index += 1;
                    if self.peek() == Some(b'u') {
                        self.index += 1;
                        let low = self.parse_hex4()?;
                        if (0xDC00..=0xDFFF).contains(&low) {
                            let value = 0x10000
                                + (((unit as u32) - 0xD800) << 10)
                                + ((low as u32) - 0xDC00);
                            return Ok(char::from_u32(value).unwrap_or('\u{FFFD}'));
                        }
                        return Ok(char::from_u32(unit as u32).unwrap_or('\u{FFFD}'));
                    }
                    self.index = saved;
                }
                return Ok('\u{FFFD}');
            }
            Ok(char::from_u32(unit as u32).unwrap_or('\u{FFFD}'))
        }

        fn parse_hex4(&mut self) -> Result<u16, String> {
            if self.index + 4 > self.bytes.len() {
                return Err("truncated \\u escape in JSON string".to_string());
            }
            let mut value: u16 = 0;
            for offset in 0..4 {
                let digit = hex_digit(self.bytes[self.index + offset])
                    .ok_or_else(|| "invalid \\u escape in JSON string".to_string())?;
                value = (value << 4) | u16::from(digit);
            }
            self.index += 4;
            Ok(value)
        }

        fn parse_number(&mut self) -> Result<Json, String> {
            let start = self.index;
            if self.peek() == Some(b'-') {
                self.index += 1;
            }
            while matches!(self.peek(), Some(byte) if byte.is_ascii_digit()) {
                self.index += 1;
            }
            if self.peek() == Some(b'.') {
                self.index += 1;
                while matches!(self.peek(), Some(byte) if byte.is_ascii_digit()) {
                    self.index += 1;
                }
            }
            if matches!(self.peek(), Some(b'e') | Some(b'E')) {
                self.index += 1;
                if matches!(self.peek(), Some(b'+') | Some(b'-')) {
                    self.index += 1;
                }
                while matches!(self.peek(), Some(byte) if byte.is_ascii_digit()) {
                    self.index += 1;
                }
            }
            let text = std::str::from_utf8(&self.bytes[start..self.index])
                .map_err(|_| "invalid JSON number".to_string())?;
            let value: f64 = text
                .parse()
                .map_err(|_| format!("invalid JSON number at byte {start}"))?;
            Ok(Json::Number(value))
        }
    }

    fn hex_digit(byte: u8) -> Option<u8> {
        match byte {
            b'0'..=b'9' => Some(byte - b'0'),
            b'a'..=b'f' => Some(byte - b'a' + 10),
            b'A'..=b'F' => Some(byte - b'A' + 10),
            _ => None,
        }
    }
}
