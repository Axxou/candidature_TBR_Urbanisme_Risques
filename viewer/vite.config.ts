import { defineConfig } from "vite";

export default defineConfig({
  // Chemins relatifs : le site est servi sous /candidature_TBR_Urbanisme_Risques/ par GitHub Pages
  base: "./",
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
