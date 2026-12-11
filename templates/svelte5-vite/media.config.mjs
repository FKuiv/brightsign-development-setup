/**
 * Sharp media optimization config for BrightSign.
 *
 * Raw files in `media/` are processed into `public/media/` before Vite builds `dist/`.
 * To tune a single blurry image from the terminal and persist the override:
 *   pnpm media:tune -- hero.jpg --preset crisp --save
 *   pnpm media:tune -- maps/floorplan.png --quality 95 --max-width 2560 --save
 *   pnpm media:tune -- logo.png --preset lossless --save
 */

export default {
  inputDir: "media",
  outputDir: "public/media",
  cacheFile: ".media-cache.json",
  overridesFile: "media.overrides.json",

  // Warn when an image's decoded RGBA bitmap in Chromium RAM exceeds this (MB).
  // Remember: LS5 has ~1 GB total RAM shared by Linux + Chromium + decoded textures.
  ramWarningMb: 16,

  defaults: {
    format: "webp", // "webp" | "original"
    maxWidth: __SCREEN_WIDTH__,
    maxHeight: __SCREEN_HEIGHT__,
    quality: 86,
    effort: 4, // 0 (fastest) .. 6 (smallest file)
    smartSubsample: true, // sharper edges/text in WebP chroma subsampling
    lossless: false,
    nearLossless: false,
    sharpen: false, // true or { sigma: 0.7 }
    withoutEnlargement: true,
  },

  presets: {
    photo: {
      quality: 86,
      smartSubsample: true,
      lossless: false,
      nearLossless: false,
      sharpen: false,
    },
    crisp: {
      quality: 94,
      nearLossless: true,
      smartSubsample: true,
      sharpen: true,
    },
    lossless: {
      lossless: true,
      nearLossless: false,
      quality: 100,
      smartSubsample: false,
    },
    zoomable: {
      maxWidth: 2560,
      maxHeight: 2560,
      quality: 90,
      smartSubsample: true,
    },
    thumbnail: {
      maxWidth: 640,
      maxHeight: 640,
      quality: 82,
    },
  },

  /**
   * Optional per-file or glob overrides (merged with media.overrides.json).
   * Paths are relative to `media/` using forward slashes.
   *
   * Examples:
   *   "scans/**": { preset: "crisp", maxWidth: 2560, maxHeight: 2560 },
   *   "ui/logo.png": { preset: "lossless" },
   *   "hero.jpg": { quality: 92, sharpen: true },
   */
  overrides: {},
};
