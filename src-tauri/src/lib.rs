use tauri::command;
use std::fs::File;
use std::io::BufWriter;

// Only import what you use from docx_rs
use docx_rs::{Docx, Paragraph, Run};

#[command]
async fn generate_docx_from_html(html: String, title: String, save_path: String) -> Result<(), String> {
    // Convert HTML to plain text (simple)
    let plain_text = html2text::from_read(html.as_bytes(), 80);

    // Build a very simple docx
    let mut doc = Docx::new();
    doc = doc.add_paragraph(Paragraph::new().add_run(Run::new().add_text(plain_text)));

    let file = File::create(&save_path).map_err(|e| e.to_string())?;
    let writer = BufWriter::new(file);

    doc.build().pack(writer).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![generate_docx_from_html])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
