// thinkfleet — install the memory engine as an MCP server in
// developer agent tools.
//
// Each agent tool defines its own way to declare MCP servers:
//
//   Claude Code   ~/.claude.json                  (mcpServers map)
//   Cursor        ~/.cursor/mcp.json              (mcpServers map)
//   Codex         ~/.config/codex/config.toml     (mcp_servers table)
//   OpenClaw      ~/.openclaw/config.json         (mcpServers map, our shape)
//   Hermes        ~/.hermes/mcp.json              (servers list, our shape)
//
// Connection shape today: HTTP/SSE endpoint at <endpoint>/api/v1/mcp
// with a Bearer token. Local stdio mode will land once the desktop
// runtime ships a per-host MCP binary.

use anyhow::{anyhow, Context, Result};
use clap::{Parser, Subcommand, ValueEnum};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

const SERVER_NAME_DEFAULT: &str = "thinkfleet-memory";
const DEFAULT_ENDPOINT: &str = "http://localhost:3000";

#[derive(Parser, Debug)]
#[command(name = "thinkfleet", version, about = "Install the ThinkFleet memory engine as an MCP server.")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand, Debug)]
enum Command {
    /// Install the memory engine as an MCP server in the target tool.
    Install(InstallArgs),
    /// Print the MCP server config without writing it. Useful for
    /// piping into a custom location or for tools we don't natively
    /// support yet.
    Print(InstallArgs),
    /// Remove the memory engine from the target tool's MCP config.
    Uninstall(UninstallArgs),
}

#[derive(Parser, Debug)]
struct InstallArgs {
    /// Which agent tool to install into.
    #[arg(short, long)]
    target: Target,

    /// Engine endpoint URL. Defaults to the QA SaaS for quick trial;
    /// set to https://memory.thinkfleet.ai for prod or
    /// http://localhost:3000 for a local desktop engine.
    #[arg(short, long, default_value = DEFAULT_ENDPOINT)]
    endpoint: String,

    /// Bearer token used to authenticate against the engine. For SaaS
    /// this is the project API key from /platform/api-keys; for the
    /// local desktop engine it's the license JWT (or any value when
    /// the engine has no auth).
    #[arg(short = 'k', long)]
    token: Option<String>,

    /// MCP server name as it appears in the agent tool's UI.
    #[arg(short = 'n', long, default_value = SERVER_NAME_DEFAULT)]
    name: String,

    /// Optional project id, forwarded as a default for all MCP calls.
    /// Saves the agent from passing it on every tool invocation.
    #[arg(short = 'p', long)]
    project_id: Option<String>,
}

#[derive(Parser, Debug)]
struct UninstallArgs {
    #[arg(short, long)]
    target: Target,

    /// MCP server name to remove. Defaults to the same name install
    /// would have used.
    #[arg(short = 'n', long, default_value = SERVER_NAME_DEFAULT)]
    name: String,
}

#[derive(Copy, Clone, Debug, ValueEnum)]
enum Target {
    ClaudeCode,
    Cursor,
    Codex,
    Openclaw,
    Hermes,
}

impl Target {
    fn label(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "Claude Code",
            Self::Cursor => "Cursor",
            Self::Codex => "Codex",
            Self::Openclaw => "OpenClaw",
            Self::Hermes => "Hermes",
        }
    }
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    match cli.command {
        Command::Install(args) => install(&args, /*write=*/ true),
        Command::Print(args) => install(&args, /*write=*/ false),
        Command::Uninstall(args) => uninstall(&args),
    }
}

fn install(args: &InstallArgs, write: bool) -> Result<()> {
    let url = format!(
        "{}/api/v1/mcp",
        args.endpoint.trim_end_matches('/'),
    );
    let server = build_server_entry(args, &url);

    if !write {
        // Print mode — emit the entry as JSON and exit.
        let mut wrapper = BTreeMap::new();
        wrapper.insert(args.name.clone(), server);
        let out = serde_json::to_string_pretty(&wrapper)?;
        println!("{}", out);
        return Ok(());
    }

    match args.target {
        Target::ClaudeCode => install_claude_code(args, server)?,
        Target::Cursor => install_cursor(args, server)?,
        Target::Codex => install_codex(args, server)?,
        Target::Openclaw => install_openclaw(args, server)?,
        Target::Hermes => install_hermes(args, server)?,
    }

    eprintln!(
        "✓ Installed memory engine as MCP server '{}' in {}.",
        args.name,
        args.target.label(),
    );
    eprintln!("  Endpoint: {}", url);
    eprintln!("  Restart {} to pick up the new server.", args.target.label());
    Ok(())
}

fn uninstall(args: &UninstallArgs) -> Result<()> {
    let path = config_path_for(&args.target)?;
    if !path.exists() {
        eprintln!(
            "No {} MCP config at {}; nothing to remove.",
            args.target.label(),
            path.display(),
        );
        return Ok(());
    }

    match args.target {
        Target::Codex => remove_from_toml(&path, &args.name)?,
        _ => remove_from_json(&path, &args.name)?,
    }

    eprintln!(
        "✓ Removed MCP server '{}' from {}.",
        args.name,
        args.target.label(),
    );
    Ok(())
}

// ── Server entry shape ───────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
struct McpServer {
    /// "http" for HTTP/SSE transport (the only one we support today).
    /// "stdio" lands when the desktop runtime ships a local binary.
    transport: String,
    url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    headers: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    env: Option<BTreeMap<String, String>>,
}

fn build_server_entry(args: &InstallArgs, url: &str) -> McpServer {
    let mut headers = BTreeMap::new();
    if let Some(token) = &args.token {
        headers.insert("Authorization".to_string(), format!("Bearer {}", token));
    }
    if let Some(project_id) = &args.project_id {
        headers.insert("X-Project-Id".to_string(), project_id.clone());
    }
    McpServer {
        transport: "http".to_string(),
        url: url.to_string(),
        headers: if headers.is_empty() { None } else { Some(headers) },
        env: None,
    }
}

// ── Target-specific writers ──────────────────────────────────────

fn install_claude_code(args: &InstallArgs, server: McpServer) -> Result<()> {
    let path = home()?.join(".claude.json");
    upsert_mcp_servers_json(&path, &args.name, server, "mcpServers")
}

fn install_cursor(args: &InstallArgs, server: McpServer) -> Result<()> {
    let path = home()?.join(".cursor").join("mcp.json");
    upsert_mcp_servers_json(&path, &args.name, server, "mcpServers")
}

fn install_openclaw(args: &InstallArgs, server: McpServer) -> Result<()> {
    let path = home()?.join(".openclaw").join("config.json");
    upsert_mcp_servers_json(&path, &args.name, server, "mcpServers")
}

fn install_hermes(args: &InstallArgs, server: McpServer) -> Result<()> {
    // Hermes uses a `servers` array of named entries, not a map.
    let path = home()?.join(".hermes").join("mcp.json");
    upsert_mcp_servers_array(&path, &args.name, server)
}

fn install_codex(args: &InstallArgs, server: McpServer) -> Result<()> {
    // Codex uses TOML, not JSON. Different shape, different writer.
    let path = home()?.join(".config").join("codex").join("config.toml");
    upsert_codex_toml(&path, &args.name, &server)
}

// ── JSON helpers ─────────────────────────────────────────────────

fn upsert_mcp_servers_json(
    path: &PathBuf,
    name: &str,
    server: McpServer,
    key: &str,
) -> Result<()> {
    ensure_parent(path)?;

    let mut doc: serde_json::Value = if path.exists() {
        let raw = fs::read_to_string(path)
            .with_context(|| format!("read {}", path.display()))?;
        if raw.trim().is_empty() {
            serde_json::json!({})
        } else {
            serde_json::from_str(&raw)
                .with_context(|| format!("parse {} as JSON", path.display()))?
        }
    } else {
        serde_json::json!({})
    };

    let obj = doc
        .as_object_mut()
        .ok_or_else(|| anyhow!("{} root is not an object", path.display()))?;
    let entry = obj
        .entry(key.to_string())
        .or_insert_with(|| serde_json::json!({}));
    let map = entry
        .as_object_mut()
        .ok_or_else(|| anyhow!("{}.{} is not an object", path.display(), key))?;
    map.insert(name.to_string(), serde_json::to_value(server)?);

    write_json(path, &doc)
}

fn upsert_mcp_servers_array(
    path: &PathBuf,
    name: &str,
    server: McpServer,
) -> Result<()> {
    ensure_parent(path)?;

    let mut doc: serde_json::Value = if path.exists() {
        let raw = fs::read_to_string(path)?;
        if raw.trim().is_empty() {
            serde_json::json!({ "servers": [] })
        } else {
            serde_json::from_str(&raw)?
        }
    } else {
        serde_json::json!({ "servers": [] })
    };

    let arr = doc
        .get_mut("servers")
        .and_then(|v| v.as_array_mut())
        .ok_or_else(|| anyhow!("{} missing servers array", path.display()))?;

    let entry = serde_json::json!({
        "name": name,
        "config": server,
    });
    // Replace existing by name if present, else append.
    let existing = arr
        .iter()
        .position(|v| v.get("name").and_then(|n| n.as_str()) == Some(name));
    match existing {
        Some(i) => arr[i] = entry,
        None => arr.push(entry),
    }

    write_json(path, &doc)
}

fn remove_from_json(path: &PathBuf, name: &str) -> Result<()> {
    let raw = fs::read_to_string(path)?;
    let mut doc: serde_json::Value = serde_json::from_str(&raw)?;

    // Try mcpServers map first.
    if let Some(map) = doc.get_mut("mcpServers").and_then(|v| v.as_object_mut()) {
        map.remove(name);
    }
    // Try servers array (Hermes shape).
    if let Some(arr) = doc.get_mut("servers").and_then(|v| v.as_array_mut()) {
        arr.retain(|v| v.get("name").and_then(|n| n.as_str()) != Some(name));
    }
    write_json(path, &doc)
}

// ── TOML helper for Codex ────────────────────────────────────────

fn upsert_codex_toml(path: &PathBuf, name: &str, server: &McpServer) -> Result<()> {
    ensure_parent(path)?;

    // Hand-rolled TOML serialization keeps us dependency-light. The
    // file format we emit is `[mcp_servers.NAME]` with simple
    // key=value pairs — Codex tolerates additional keys.
    let existing = if path.exists() {
        fs::read_to_string(path)?
    } else {
        String::new()
    };

    // Strip any prior [mcp_servers.NAME] block by simple scan.
    let block_header = format!("[mcp_servers.{}]", name);
    let mut out = String::new();
    let mut skipping = false;
    for line in existing.lines() {
        if line.trim_start().starts_with(&block_header) {
            skipping = true;
            continue;
        }
        if skipping {
            // End block at next [section] header or blank-line gap.
            if line.trim_start().starts_with('[') {
                skipping = false;
            } else {
                continue;
            }
        }
        out.push_str(line);
        out.push('\n');
    }
    if !out.is_empty() && !out.ends_with('\n') {
        out.push('\n');
    }
    out.push_str(&format!("\n{}\n", block_header));
    out.push_str(&format!("transport = \"{}\"\n", server.transport));
    out.push_str(&format!("url = \"{}\"\n", server.url));
    if let Some(headers) = &server.headers {
        for (k, v) in headers {
            out.push_str(&format!("headers.{:?} = {:?}\n", k, v));
        }
    }

    fs::write(path, out)?;
    Ok(())
}

fn remove_from_toml(path: &PathBuf, name: &str) -> Result<()> {
    let raw = fs::read_to_string(path)?;
    let block_header = format!("[mcp_servers.{}]", name);
    let mut out = String::new();
    let mut skipping = false;
    for line in raw.lines() {
        if line.trim_start().starts_with(&block_header) {
            skipping = true;
            continue;
        }
        if skipping && line.trim_start().starts_with('[') {
            skipping = false;
        }
        if !skipping {
            out.push_str(line);
            out.push('\n');
        }
    }
    fs::write(path, out)?;
    Ok(())
}

// ── Filesystem helpers ───────────────────────────────────────────

fn home() -> Result<PathBuf> {
    dirs::home_dir().ok_or_else(|| anyhow!("could not resolve home directory"))
}

fn ensure_parent(path: &PathBuf) -> Result<()> {
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .with_context(|| format!("create {}", parent.display()))?;
        }
    }
    Ok(())
}

fn write_json(path: &PathBuf, value: &serde_json::Value) -> Result<()> {
    let pretty = serde_json::to_string_pretty(value)?;
    fs::write(path, pretty + "\n")?;
    Ok(())
}

fn config_path_for(target: &Target) -> Result<PathBuf> {
    let home = home()?;
    Ok(match target {
        Target::ClaudeCode => home.join(".claude.json"),
        Target::Cursor => home.join(".cursor").join("mcp.json"),
        Target::Codex => home.join(".config").join("codex").join("config.toml"),
        Target::Openclaw => home.join(".openclaw").join("config.json"),
        Target::Hermes => home.join(".hermes").join("mcp.json"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;
    use std::sync::Mutex;

    // Tests touch HOME, so we serialize them via this mutex to avoid
    // cross-test interference.
    static HOME_LOCK: Mutex<()> = Mutex::new(());

    fn temp_home() -> PathBuf {
        use std::sync::atomic::{AtomicU32, Ordering};
        static COUNTER: AtomicU32 = AtomicU32::new(0);
        let n = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = env::temp_dir().join(format!(
            "thinkfleet-install-{}-{}",
            std::process::id(),
            n,
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn run_with_home<R>(home: &PathBuf, f: impl FnOnce() -> R) -> R {
        let _guard = HOME_LOCK.lock().unwrap();
        let orig = env::var_os("HOME");
        env::set_var("HOME", home);
        let result = f();
        match orig {
            Some(v) => env::set_var("HOME", v),
            None => env::remove_var("HOME"),
        }
        result
    }

    #[test]
    fn build_server_entry_with_token_adds_authorization_header() {
        let args = InstallArgs {
            target: Target::ClaudeCode,
            endpoint: "https://example.com".into(),
            token: Some("sk_test_123".into()),
            name: "thinkfleet-memory".into(),
            project_id: None,
        };
        let entry = build_server_entry(&args, "https://example.com/api/v1/mcp");
        assert_eq!(entry.transport, "http");
        assert_eq!(entry.url, "https://example.com/api/v1/mcp");
        let headers = entry.headers.unwrap();
        assert_eq!(
            headers.get("Authorization").unwrap(),
            "Bearer sk_test_123",
        );
    }

    #[test]
    fn install_claude_code_writes_mcp_servers_map() {
        let home = temp_home();
        run_with_home(&home, || {
            let args = InstallArgs {
                target: Target::ClaudeCode,
                endpoint: "https://example.com".into(),
                token: Some("tok".into()),
                name: "thinkfleet-memory".into(),
                project_id: None,
            };
            install(&args, true).unwrap();
        });

        let raw = fs::read_to_string(home.join(".claude.json")).unwrap();
        let doc: serde_json::Value = serde_json::from_str(&raw).unwrap();
        let entry = &doc["mcpServers"]["thinkfleet-memory"];
        assert_eq!(entry["transport"], "http");
        assert_eq!(entry["url"], "https://example.com/api/v1/mcp");
    }

    #[test]
    fn install_then_uninstall_round_trips() {
        let home = temp_home();
        run_with_home(&home, || {
            let install_args = InstallArgs {
                target: Target::ClaudeCode,
                endpoint: "https://example.com".into(),
                token: None,
                name: "thinkfleet-memory".into(),
                project_id: None,
            };
            install(&install_args, true).unwrap();
            assert!(home.join(".claude.json").exists());

            let uninstall_args = UninstallArgs {
                target: Target::ClaudeCode,
                name: "thinkfleet-memory".into(),
            };
            uninstall(&uninstall_args).unwrap();

            let raw = fs::read_to_string(home.join(".claude.json")).unwrap();
            let doc: serde_json::Value = serde_json::from_str(&raw).unwrap();
            // Map should still exist but the entry is gone.
            assert!(
                doc["mcpServers"]
                    .as_object()
                    .map(|m| !m.contains_key("thinkfleet-memory"))
                    .unwrap_or(true)
            );
        });
    }

    #[test]
    fn install_preserves_existing_unrelated_mcp_servers() {
        let home = temp_home();
        // Pre-seed a claude config with another MCP server.
        let pre = serde_json::json!({
            "mcpServers": {
                "other": { "transport": "stdio", "command": "ls" },
            },
        });
        fs::write(home.join(".claude.json"), serde_json::to_string_pretty(&pre).unwrap()).unwrap();

        run_with_home(&home, || {
            let args = InstallArgs {
                target: Target::ClaudeCode,
                endpoint: "https://example.com".into(),
                token: None,
                name: "thinkfleet-memory".into(),
                project_id: None,
            };
            install(&args, true).unwrap();
        });

        let raw = fs::read_to_string(home.join(".claude.json")).unwrap();
        let doc: serde_json::Value = serde_json::from_str(&raw).unwrap();
        // Both entries must be present.
        assert_eq!(doc["mcpServers"]["other"]["command"], "ls");
        assert_eq!(doc["mcpServers"]["thinkfleet-memory"]["transport"], "http");
    }

    #[test]
    fn codex_toml_writes_block_header_and_keys() {
        let home = temp_home();
        run_with_home(&home, || {
            let args = InstallArgs {
                target: Target::Codex,
                endpoint: "https://example.com".into(),
                token: Some("tok".into()),
                name: "thinkfleet-memory".into(),
                project_id: None,
            };
            install(&args, true).unwrap();
        });

        let raw = fs::read_to_string(home.join(".config/codex/config.toml")).unwrap();
        assert!(raw.contains("[mcp_servers.thinkfleet-memory]"));
        assert!(raw.contains("url = \"https://example.com/api/v1/mcp\""));
        assert!(raw.contains("transport = \"http\""));
    }
}
