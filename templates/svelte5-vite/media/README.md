# Raw Media Folder

Put your raw high-resolution images, videos, SVGs, audio, and fonts here.

When you run `pnpm media` or `pnpm build`, `scripts/optimize-media.mjs` processes this folder into `public/media/`:
- Raster images (`.jpg`, `.jpeg`, `.png`, `.webp`, `.tif`, `.tiff`, `.avif`) are resized to fit BrightSign's safe display bounds and converted to WebP using `media.config.mjs` (plus any per-file overrides in `media.overrides.json`).
- Non-raster files (`.svg`, `.mp4`, `.webm`, `.mp3`, `.wav`, `.woff2`, etc.) are copied through untouched.

Reference files in your Svelte components using relative paths:
```svelte
<img src="./media/hero.webp" alt="Exhibit hero" />
```

## Fixing a blurry image
If a specific image looks too soft after the default pass, tune it directly:
```bash
pnpm media:tune -- hero.jpg --preset crisp --save
pnpm media:tune -- maps/archive-map.png --preset lossless --save
pnpm media:tune -- gallery/zoom.jpg --quality 94 --max-width 2560 --max-height 2560 --save
```
