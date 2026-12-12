import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // Six pages: sheet popover, background page, dice overlay, token command window, round tracker and party panel.
      input: {
        main: resolve(__dirname, "index.html"),
        background: resolve(__dirname, "background.html"),
        dice: resolve(__dirname, "dice.html"),
        action: resolve(__dirname, "action.html"),
        tracker: resolve(__dirname, "tracker.html"),
        party: resolve(__dirname, "party.html"),
      },
    },
  },
  server: {
    port: 5173,
    // Owlbear Rodeo loads the extension inside an iframe from another origin.
    headers: { "Access-Control-Allow-Origin": "*" },
  },
});
