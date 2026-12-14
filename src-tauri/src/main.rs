// AYAT desktop shell (Tauri 2, WebView2).
// The webview loads the verified dashboard frontend; the single Python brain
// (backend) is started by scripts/launch-ayat.ps1 and served on
// http://127.0.0.1:8765. This shell adds only a native window — no second
// brain, no duplicated services (PDF §5 performance law, brief: no Electron).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running AYAT");
}
