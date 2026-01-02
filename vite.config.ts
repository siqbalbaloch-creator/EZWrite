import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],

  // ✅ Force Vite to always run on port 1420 (Tauri expects this)
  server: {
    port: 1420,
    strictPort: true,     // ⛔ do not auto-switch to 5173, 5174, 5177...
    host: true            // required on Windows for Tauri
  },

  // ✅ Exclude pdfjs-dist from Vite's dependency optimization
  optimizeDeps: {
    exclude: ['pdfjs-dist']
  }
});
