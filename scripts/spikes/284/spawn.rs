// Spike #284: confirms the recipe works from std::process::Command on Windows (no shell, JSON schema as one argv, prompt on stdin).
// Build+run: rustc spawn.rs -o spawn.exe && ./spawn.exe
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};

fn main() {
    let schema = r#"{"type":"object","properties":{"terms":{"type":"array","items":{"type":"string"}}},"required":["terms"]}"#;
    let mut child = Command::new("claude")
        .args(["-p", "--model", "haiku", "--output-format", "json", "--tools", "", "--disable-slash-commands", "--setting-sources", "project", "--no-session-persistence", "--json-schema", schema])
        .current_dir(std::env::temp_dir())
        .creation_flags(0x0800_0000)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn");
    child.stdin.take().expect("stdin").write_all(b"List the key terms of: Dijkstra uses a priority queue.").expect("write");
    let out = child.wait_with_output().expect("wait");
    println!("status={} bytes={}", out.status, out.stdout.len());
    let s = String::from_utf8_lossy(&out.stdout);
    println!("has structured_output: {}", s.contains("\"structured_output\":{\"terms\""));
}
