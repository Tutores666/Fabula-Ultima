import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // Three pages: the sheet popover, the always-on background page and the dice overlay.
      input: {
        main: resolve(__dirname, "index.html"),
        background: resolve(__dirname, "background.html"),
        dice: resolve(__dirname, "dice.html"),
      },
    },
  },
  server: {
    port: 5173,
    // Owlbear Rodeo loads the extension inside an iframe from another origin.
    headers: { "Access-Control-Allow-Origin": "*" },
  },
});
