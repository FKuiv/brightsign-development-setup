# BrightSign Svelte 5 Development Setup

CLI scaffolder for lightweight, offline-first **Svelte 5 + Vite + Tailwind CSS v4 + Sharp** projects built specifically for **BrightSign** media players (tested for entry-level players like the LS5).

## Why this setup works reliably on BrightSign

- **Classic non-ESM bundle (`file:///sd:/index.html` safe):** Vite builds with `base: "./"` and `format: "iife"`, stripping `type="module"` and `crossorigin` from `dist/index.html` so BrightSign's embedded Chromium loads everything cleanly from the SD card without CORS errors or a local web server.
- **Fixed `autorun.brs` for production & dev:**
  - `brightsign/autorun.prod.brs` omits `inspector_server` (avoiding Chromium's 24/7 DevTools RAM leak on ~1 GB players) and properly binds `htmlWidget.SetPort(msgPort)`.
  - `brightsign/autorun.dev.brs` enables remote Chrome DevTools (`:2999`) and points at your local Vite dev server for live HMR testing on a physical player over LAN.
- **Automated Sharp image optimization + manual per-image tuning:**
  - Automatically resizes oversized raw images to display bounds and converts them to WebP before `vite build`, reporting estimated decoded RGBA bitmap RAM per image.
  - Any image that looks too soft can be tuned individually via CLI (`pnpm media:tune`) with optional `--save` persistence to `media.overrides.json`.

---

## Global Setup (pnpm)

Link this CLI globally once from this repository:

```bash
pnpm add --global link:.
```

Or run `pnpm link:global`. Verify the link:

```bash
pnpm list -g --depth=0
```

---

## Creating a New Exhibit Project

Run the interactive scaffolder:

```bash
svelte-brightsign
```

Or pass flags directly:

```bash
svelte-brightsign my-exhibit --resolution 1920x1080
svelte-brightsign my-portrait-kiosk --resolution 1080x1920 --yes
```

Available flags:

| Flag | Description |
| :--- | :--- |
| `-n, --name <name>` | Package name (defaults to folder name) |
| `-r, --resolution <WxH>` | Screen resolution for `autorun.brs` and default image bounds (e.g. `1920x1080`, `1080x1920`) |
| `--no-install` | Skip running `pnpm install` |
| `--no-git` | Skip `git init` and initial commit |
| `-f, --force` | Allow scaffolding into a non-empty directory |
| `-y, --yes` | Accept defaults without interactive prompts |

---

## Workflow Inside a Generated Project

```bash
pnpm dev                     # Start Vite dev server (LAN-accessible on port 5173)
pnpm check                   # TypeScript & Svelte type checking
pnpm build                   # Optimize media/ with Sharp + build SD-ready dist/
pnpm build:app               # Rebuild app only (skip media pass)
pnpm deploy:sd -- /Volumes/SD  # Build and copy dist/ to a mounted SD card
```

### Live Testing on a Physical BrightSign (No SD Card Swapping)

1. Generate a dev `autorun.brs` pointing at your machine's LAN IP:
   ```bash
   pnpm brightsign:dev-autorun -- --sd /Volumes/BRIGHTSIGN
   ```
   (Or omit `--sd` and copy `brightsign/autorun.dev.generated.brs` to the SD card root as `autorun.brs`.)
2. Boot the BrightSign player on the same network and run:
   ```bash
   pnpm dev
   ```
3. Inspect logs/DOM/memory in Chrome DevTools at `http://<brightsign-ip>:2999`.

### Sharp Media Optimization & Fixing Blurry Images

Put all raw exhibit assets (images, videos, SVGs, audio) in `media/`. Running `pnpm media` or `pnpm build` writes optimized outputs to `public/media/` (which Vite serves in dev and copies to `dist/media/` in prod).

Reference them with relative paths in Svelte:

```svelte
<img src="./media/hero.webp" alt="Exhibit" />
```

Default settings live in `media.config.mjs` (default quality `86`, `smartSubsample: true`, bounded to your screen resolution).

If a specific image (like an archival scan, map, or text graphic) looks blurry, tune it directly:

```bash
# Try a sharper preset right away (preview in `pnpm dev` before saving)
pnpm media:tune -- scans/document.png --preset crisp

# Save the override to media.overrides.json so future builds always keep it
pnpm media:tune -- scans/document.png --preset crisp --save

# Lossless WebP (zero blur, pixel-exact)
pnpm media:tune -- ui/logo.png --preset lossless --save

# Higher resolution + custom quality for zoomable gallery photos
pnpm media:tune -- gallery/panorama.jpg --quality 94 --max-width 2560 --max-height 2560 --save

# Keep original format (e.g. PNG/JPG instead of WebP)
pnpm media:tune -- badges/seal.png --format original --save

# Tune an entire folder with a glob
pnpm media:tune -- "scans/**" --preset crisp --save

# Reset a saved override back to defaults
pnpm media:tune -- scans/document.png --reset

# Inspect all processed images & their decoded RAM footprint
pnpm media:inspect
```

Built-in presets in `media.config.mjs`:
- `photo` — balanced default (`quality: 86`, `smartSubsample: true`)
- `crisp` — sharp text/scans/diagrams (`quality: 94`, `nearLossless: true`, light `sharpen`)
- `lossless` — pixel-exact WebP (`lossless: true`)
- `zoomable` — higher resolution (`2560×2560`, `quality: 90`)
- `thumbnail` — small preview cards (`640×640`, `quality: 82`)

---

## Verifying This Repo

Run the end-to-end smoke test (scaffolds a temp project, installs with `pnpm`, tests Sharp tuning + `svelte-check` + production BrightSign build):

```bash
pnpm test:smoke
```
