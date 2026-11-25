// no extra console window on Windows in release; don't remove
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(code) = hermit_lib::cli::run(&args) {
        std::process::exit(code);
    }
    hermit_lib::run()
}
