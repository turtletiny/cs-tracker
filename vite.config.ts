import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command }) => ({
  // GitHub Pages serves the site from /cs-tracker/; dev stays at /.
  base: command === "build" ? "/cs-tracker/" : "/",
  plugins: [react()],
}));
