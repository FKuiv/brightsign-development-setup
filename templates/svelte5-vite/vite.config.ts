import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";

/**
 * BrightSign roHtmlWidget loads local apps via `file:///sd:/index.html`.
 * Chromium blocks `<script type="module">` and `crossorigin` attributes on `file://` URLs
 * due to opaque-origin CORS restrictions.
 *
 * This plugin ensures production builds:
 *   1. Emit classic `<script defer src="./assets/...">` (no `type="module"`, no `crossorigin`)
 *   2. Remove `crossorigin` from stylesheet links and drop `modulepreload` tags
 *   3. Copy `brightsign/autorun.prod.brs` -> `dist/autorun.brs` so `dist/` is SD-card ready
 */
function brightsignClassicBundle(): Plugin {
  return {
    name: "brightsign-classic-bundle",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        let output = html
          // Drop modulepreload links (not valid for classic IIFE scripts)
          .replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, "")
          // Convert <script type="module" crossorigin src="..."> -> <script defer src="...">
          .replace(/<script\b([^>]*)>/gi, (match, attrs: string) => {
            if (!/\btype=["']module["']/i.test(attrs)) return match;
            const cleaned = attrs
              .replace(/\s*\btype=["']module["']/gi, "")
              .replace(/\s*\bcrossorigin(?:=["'][^"']*["'])?/gi, "")
              .replace(/\s*\bdefer\b/gi, "")
              .trim();
            return `<script defer ${cleaned}>`;
          })
          // Remove crossorigin from <link rel="stylesheet" ...>
          .replace(/<link\b([^>]*)>/gi, (match, attrs: string) => {
            if (!/\bcrossorigin\b/i.test(attrs)) return match;
            const cleaned = attrs
              .replace(/\s*\bcrossorigin(?:=["'][^"']*["'])?/gi, "")
              .trim();
            return `<link ${cleaned}>`;
          });

        return output;
      },
    },
    closeBundle() {
      const distDir = path.resolve(process.cwd(), "dist");
      const prodAutorun = path.resolve(process.cwd(), "brightsign/autorun.prod.brs");
      const distAutorun = path.join(distDir, "autorun.brs");

      if (fs.existsSync(prodAutorun)) {
        fs.copyFileSync(prodAutorun, distAutorun);
      }

      const distIndex = path.join(distDir, "index.html");
      if (fs.existsSync(distIndex)) {
        const html = fs.readFileSync(distIndex, "utf8");
        if (/type=["']module["']/i.test(html) || /\bcrossorigin\b/i.test(html)) {
          throw new Error(
            "BrightSign build check failed: dist/index.html still contains type=\"module\" or crossorigin."
          );
        }
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [svelte(), tailwindcss(), brightsignClassicBundle()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    // Compatible with BrightSignOS 8.5/9.0 (Chromium 87), 9.1 (Chromium 120), and 10.x
    target: "chrome87",
    cssCodeSplit: false,
    sourcemap: false,
    rolldownOptions: {
      output: {
        format: "iife",
        name: "BrightSignApp",
        codeSplitting: false,
        entryFileNames: "assets/app-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
});
