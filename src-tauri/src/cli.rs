//! `hermit ctl`: the control API from a terminal, for scripts and for checking it by hand
//! (ARCHITECTURE.md §9). Any other arguments start the app as usual.

use std::io::Write;

use serde_json::Value;

use crate::control::client::Client;

const USAGE: &str = "\
Usage: hermit ctl <method> [params as a JSON object]

Talks to the running Hermit. Methods without a dot are terminal methods; `info` is hermit.info.

  hermit ctl info
  hermit ctl list
  hermit ctl create '{\"placement\": \"grid\", \"name\": \"tests\", \"command\": \"npm test\"}'
  hermit ctl create '{\"cwd\": \"~/code\", \"placement\": \"right\"}'
  hermit ctl arrange '{\"columns\": 3}'
  hermit ctl write '{\"id\": 3, \"text\": \"ls\", \"enter\": true}'
  hermit ctl read '{\"id\": 3}'
  hermit ctl wait '{\"id\": 3, \"until\": \"quiet\", \"quietMs\": 1000}'
  hermit ctl close '{\"id\": 3}'
  hermit ctl fullscreen            (or '{\"on\": false}' to leave it)

Placement: tab (default), right, down, or grid: added to your own tab, which is kept as a grid
of equal cells. Several agents side by side: create each with \"placement\": \"grid\".

Methods: info, list, create, write, interrupt, read, wait, status, close, focus, rename, arrange,
fullscreen.
";

/// Runs `hermit ctl …` and returns its exit code, or `None` for a normal app start.
pub fn run(args: &[String]) -> Option<i32> {
    if args.get(1).map(String::as_str) != Some("ctl") {
        return None;
    }
    Some(ctl(&args[2..]))
}

fn ctl(args: &[String]) -> i32 {
    let Some(method) = args.first().filter(|m| !m.starts_with('-')) else {
        print!("{USAGE}");
        return if args.is_empty() { 2 } else { 0 };
    };
    let method = match method.as_str() {
        "info" => "hermit.info".to_string(),
        "fullscreen" => "window.fullscreen".to_string(),
        m if m.contains('.') => m.to_string(),
        m => format!("terminal.{m}"),
    };
    let params = match args.get(1) {
        None => Value::Null,
        Some(text) => match serde_json::from_str::<Value>(text) {
            Ok(value @ Value::Object(_)) => value,
            _ => {
                eprintln!("hermit ctl: params must be a JSON object");
                return 2;
            }
        },
    };
    let result = Client::connect("hermit-ctl").and_then(|mut client| client.call(&method, params));
    match result {
        Ok(value) => {
            let text = serde_json::to_string_pretty(&value).unwrap_or_default();
            let _ = writeln!(std::io::stdout(), "{text}");
            0
        }
        Err(error) => {
            eprintln!("hermit ctl: {error} ({})", error.kind);
            1
        }
    }
}
