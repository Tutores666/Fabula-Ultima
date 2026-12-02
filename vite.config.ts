import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Owlbear Rodeo loads the extension inside an iframe from another origin.
    headers: { "Access-Control-Allow-Origin": "*" },
  },
});
