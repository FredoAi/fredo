#!/usr/bin/env rust-script
//! ```cargo
//! [dependencies]
//! ```
//!
//! pipeline-state.rs — the stable entry point for the pipeline state machine.
//!
//! This file is a DEPENDENCY-FREE SHIM and nothing else. The machine itself is a
//! real cargo crate at `.opencode/scripts/pipeline/` (one module per concern).
//! Do NOT add logic here, do NOT add a `mod` declaration, and do NOT add a
//! third-party crate: `rust-script` caches on THIS file's content, so a `mod`
//! tree resolved through it serves stale submodules (the failure this packaging
//! exists to remove — see `.opencode/tmp/3202/mechanism-proof.md`).
//!
//! Contract: docs/agentic-pipeline/state-machine.md
//! Invocation: `rust-script .opencode/scripts/pipeline-state.rs <args>` (unchanged).

use std::env;
use std::path::{Path, PathBuf};
use std::process::{exit, Command};

/// `.opencode/scripts/pipeline/Cargo.toml`, relative to a candidate root.
fn manifest_under(root: &Path) -> PathBuf {
    root.join(".opencode")
        .join("scripts")
        .join("pipeline")
        .join("Cargo.toml")
}

/// Walk `cwd` and its ancestors — the documented resolution (repo root, or a
/// `.worktrees/<N>-*` developer worktree).
fn from_cwd() -> Option<PathBuf> {
    let cwd = env::current_dir().ok()?;
    let mut cursor: Option<&Path> = Some(cwd.as_path());
    while let Some(dir) = cursor {
        let candidate = manifest_under(dir);
        if candidate.is_file() {
            return Some(candidate);
        }
        cursor = dir.parent();
    }
    None
}

/// `git rev-parse --show-toplevel` from the cwd, then the same relative path.
fn from_git_root() -> Option<PathBuf> {
    let output = Command::new("git")
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let root = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if root.is_empty() {
        return None;
    }
    let candidate = manifest_under(Path::new(&root));
    if candidate.is_file() {
        return Some(candidate);
    }
    None
}

/// This script's OWN directory — the last resort, for an invocation whose cwd is
/// outside the repository (a fixture repo, a scratch directory) and whose git root
/// is therefore not the repository either. `rust-script` compiles the script at the
/// path it was handed, so `file!()` names the checkout that owns this entry point.
fn from_script() -> Option<PathBuf> {
    let script = Path::new(file!());
    let dir = script.parent()?;
    let candidate = manifest_under(dir.parent()?.parent()?);
    if candidate.is_file() {
        return Some(candidate);
    }
    None
}

fn find_manifest() -> Option<PathBuf> {
    from_cwd().or_else(from_git_root).or_else(from_script)
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let manifest = match find_manifest() {
        Some(path) => path,
        None => {
            eprintln!(
                "pipeline-state: cannot locate .opencode/scripts/pipeline/Cargo.toml (walked up from cwd, tried `git rev-parse --show-toplevel`, and fell back to this script's own directory)"
            );
            exit(2);
        }
    };
    let status = Command::new("cargo")
        .arg("run")
        .arg("--quiet")
        .arg("--manifest-path")
        .arg(&manifest)
        .arg("--")
        .args(&args)
        .status();
    match status {
        Ok(status) => exit(status.code().unwrap_or(2)),
        Err(error) => {
            eprintln!("pipeline-state: cannot run cargo: {}", error);
            exit(2);
        }
    }
}
