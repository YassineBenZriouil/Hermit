// no extra console window on Windows in release; don't remove
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    hermit_lib::run()
}
