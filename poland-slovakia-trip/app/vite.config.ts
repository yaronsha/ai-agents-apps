import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // In production a Pages Function passes /api to the worker; locally, `npm run dev:worker` runs it on 8787.
  server: { proxy: { "/api": "http://localhost:8787" } },
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      // Behind Cloudflare Access the manifest needs the sign-in cookie, or the app can't be installed.
      useCredentials: true,
      injectManifest: { globPatterns: ["**/*.{js,css,html,svg,png,webmanifest,woff2}"] },
      manifest: {
        name: "פולין וסלובקיה 2027",
        short_name: "פולין וסלובקיה",
        lang: "he",
        dir: "rtl",
        start_url: "/",
        // Lists itself, so navigator.getInstalledRelatedApps() can tell a browser tab it is installed.
        related_applications: [{ platform: "webapp", url: "/manifest.webmanifest" }],
        display: "standalone",
        background_color: "#e9eff5",
        theme_color: "#e9eff5",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
