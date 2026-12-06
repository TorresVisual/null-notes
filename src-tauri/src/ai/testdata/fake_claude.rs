// Stand-in for the `claude` binary, compiled by the tests in `ai/claude.rs`.
// It records what it was given next to itself and answers from files there.
use std::io::Read;

fn main() {
    let dir = std::env::current_exe()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf();
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).unwrap();
    let args: Vec<String> = std::env::args().skip(1).collect();
    std::fs::write(dir.join("argv.txt"), args.join("\n")).unwrap();
    std::fs::write(dir.join("stdin.txt"), &input).unwrap();
    let cwd = std::env::current_dir().unwrap();
    std::fs::write(dir.join("cwd.txt"), cwd.display().to_string()).unwrap();
    let entries = std::fs::read_dir(&cwd).unwrap().count();
    std::fs::write(dir.join("cwd_entries.txt"), entries.to_string()).unwrap();
    if let Ok(early) = std::fs::read_to_string(dir.join("early.txt")) {
        print!("{early}");
        std::io::Write::flush(&mut std::io::stdout()).unwrap();
    }
    if let Ok(ms) = std::fs::read_to_string(dir.join("sleep_ms")) {
        std::thread::sleep(std::time::Duration::from_millis(ms.trim().parse().unwrap()));
    }
    std::fs::write(dir.join("finished.txt"), "").unwrap();
    print!(
        "{}",
        std::fs::read_to_string(dir.join("stdout.txt")).unwrap_or_default()
    );
    let code = std::fs::read_to_string(dir.join("exit.txt")).unwrap_or_default();
    std::process::exit(code.trim().parse().unwrap_or(0));
}
