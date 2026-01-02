fn main() {
    // This emits the cfg(desktop)/cfg(mobile) lines you see.
    // If the config/capabilities are invalid for v2, this is the step that fails.
    tauri_build::build();
}
