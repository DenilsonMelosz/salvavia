import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
        globIgnores: ["**/*.pmtiles"],
      },
      manifest: {
        name: "SalvaVia — Mapa colaborativo de Salvador",
        short_name: "SalvaVia",
        description:
          "Mapa colaborativo de alagamento, trânsito e infraestrutura urbana em Salvador, BA.",
        theme_color: "#12312B",
        background_color: "#F6F3EC",
        display: "standalone",
        lang: "pt-BR",
        icons: [
          {
            src: "/favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
  },
});
