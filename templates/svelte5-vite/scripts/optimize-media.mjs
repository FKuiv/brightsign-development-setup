#!/usr/bin/env node

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const RASTER_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".tif",
  ".tiff",
  ".avif",
]);

const IGNORED_NAMES = new Set([".DS_Store", ".gitkeep", "README.md"]);

function printHelp() {
  console.log(`
BrightSign Sharp Media Pipeline

Usage:
  pnpm media                                   Optimize changed files in media/ -> public/media/
  pnpm media:force                             Re-process every file in media/
  pnpm media:inspect                           Inspect processed images & decoded RAM estimates
  pnpm media:tune -- <target> [options]        Tune specific image(s) or glob (e.g. scans/**)

Tune options:
  --preset <name>          Preset from media.config.mjs (photo, crisp, lossless, zoomable, thumbnail)
  --quality <1-100>        Output quality (default: 86)
  --max-width <px>         Max width in pixels
  --max-height <px>        Max height in pixels
  --effort <0-6>           WebP compression effort (0-6)
  --format <webp|original> Convert to WebP or keep original format
  --lossless               Enable lossless WebP (zero blur)
  --no-lossless            Disable lossless WebP
  --near-lossless          Enable near-lossless WebP (great for sharp text/scans)
  --no-near-lossless       Disable near-lossless WebP
  --sharpen                Apply light sharpening after resize
  --no-sharpen             Disable sharpening
  --save                   Save these settings for <target> into media.overrides.json
  --reset                  Remove saved override for <target> and re-process with defaults
`);
}

function parseCli(argv) {
  const opts = {
    help: false,
    force: false,
    inspect: false,
    tune: false,
    save: false,
    reset: false,
    target: null,
    override: {},
  };

  const rawArgs = argv.filter((arg) => arg !== "--");

  for (let i = 0; i < rawArgs.length; i++) {
    const token = rawArgs[i];
    if (token === "-h" || token === "--help") {
      opts.help = true;
    } else if (token === "--force") {
      opts.force = true;
    } else if (token === "--inspect") {
      opts.inspect = true;
    } else if (token === "--tune") {
      opts.tune = true;
    } else if (token === "--save") {
      opts.save = true;
    } else if (token === "--reset") {
      opts.reset = true;
    } else if (token === "--preset") {
      opts.override.preset = rawArgs[++i];
    } else if (token === "--quality") {
      opts.override.quality = parseNumberArg("--quality", rawArgs[++i], 1, 100);
    } else if (token === "--max-width") {
      opts.override.maxWidth = parseNumberArg("--max-width", rawArgs[++i], 16, 16384);
    } else if (token === "--max-height") {
      opts.override.maxHeight = parseNumberArg("--max-height", rawArgs[++i], 16, 16384);
    } else if (token === "--effort") {
      opts.override.effort = parseNumberArg("--effort", rawArgs[++i], 0, 6);
    } else if (token === "--format") {
      const value = rawArgs[++i];
      if (value !== "webp" && value !== "original") {
        throw new Error(`Invalid --format "${value}". Expected "webp" or "original".`);
      }
      opts.override.format = value;
    } else if (token === "--lossless") {
      opts.override.lossless = true;
      opts.override.nearLossless = false;
    } else if (token === "--no-lossless") {
      opts.override.lossless = false;
    } else if (token === "--near-lossless") {
      opts.override.nearLossless = true;
      opts.override.lossless = false;
    } else if (token === "--no-near-lossless") {
      opts.override.nearLossless = false;
    } else if (token === "--sharpen") {
      opts.override.sharpen = true;
    } else if (token === "--no-sharpen") {
      opts.override.sharpen = false;
    } else if (!token.startsWith("-") && !opts.target) {
      opts.target = token;
    } else {
      throw new Error(`Unknown argument: ${token}`);
    }
  }

  return opts;
}

function parseNumberArg(flag, raw, min, max) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new Error(`Invalid ${flag} value "${raw}". Expected a number between ${min} and ${max}.`);
  }
  return Math.round(num);
}

function toPosix(filePath) {
  return filePath.split(path.sep).join("/");
}

function normalizeTargetPattern(pattern, inputDirName) {
  let clean = toPosix(pattern.trim()).replace(/^\.\//, "");
  const prefix = `${toPosix(inputDirName).replace(/\/$/, "")}/`;
  if (clean.startsWith(prefix)) {
    clean = clean.slice(prefix.length);
  }
  return clean;
}

function globToRegExp(pattern) {
  let regex = "^";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        // Handle `**/` and `**`
        if (pattern[i + 2] === "/") {
          regex += "(?:.*/)?";
          i += 2;
        } else {
          regex += ".*";
          i += 1;
        }
      } else {
        regex += "[^/]*";
      }
    } else if (ch === "?") {
      regex += "[^/]";
    } else {
      regex += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  regex += "$";
  return new RegExp(regex);
}

function matchesPattern(relPosixPath, pattern) {
  return globToRegExp(pattern).test(relPosixPath);
}

async function readJsonSafe(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function walkFiles(dir, baseDir = dir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }

  const files = [];
  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(fullPath, baseDir)));
    } else if (entry.isFile()) {
      files.push({
        fullPath,
        relPosix: toPosix(path.relative(baseDir, fullPath)),
      });
    }
  }
  return files;
}

function resolveFileOptions(relPosix, config, savedOverrides, transientTarget, transientOverride) {
  const presets = config.presets ?? {};
  let resolved = { ...config.defaults };
  let appliedPreset = null;

  const applyLayer = (layer) => {
    if (!layer || typeof layer !== "object") return;
    if (layer.preset) {
      const preset = presets[layer.preset];
      if (!preset) {
        const available = Object.keys(presets).join(", ");
        throw new Error(`Unknown preset "${layer.preset}". Available presets: ${available}`);
      }
      resolved = { ...resolved, ...preset };
      appliedPreset = layer.preset;
    }
    const { preset: _ignored, ...rest } = layer;
    resolved = { ...resolved, ...rest };
  };

  // 1. Config file overrides
  for (const [pattern, layer] of Object.entries(config.overrides ?? {})) {
    if (matchesPattern(relPosix, pattern)) applyLayer(layer);
  }

  // 2. Saved JSON overrides (from `pnpm media:tune -- ... --save`)
  for (const [pattern, layer] of Object.entries(savedOverrides ?? {})) {
    if (matchesPattern(relPosix, pattern)) applyLayer(layer);
  }

  // 3. One-off CLI tune overrides
  if (transientTarget && matchesPattern(relPosix, transientTarget)) {
    applyLayer(transientOverride);
  }

  return { resolved, appliedPreset };
}

function computeOutputRelPosix(relPosix, isRaster, resolvedOptions) {
  if (!isRaster || resolvedOptions.format === "original") {
    return relPosix;
  }
  const parsed = path.posix.parse(relPosix);
  return path.posix.join(parsed.dir, `${parsed.name}.webp`);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function estimateDecodedRamMb(width, height) {
  return (width * height * 4) / (1024 * 1024);
}

function hashState(stat, resolvedOptions) {
  return crypto
    .createHash("sha1")
    .update(
      JSON.stringify({
        mtimeMs: Math.round(stat.mtimeMs),
        size: stat.size,
        resolvedOptions,
      })
    )
    .digest("hex");
}

async function processRasterImage(srcPath, destPath, options) {
  await fs.mkdir(path.dirname(destPath), { recursive: true });

  const inputMeta = await sharp(srcPath).metadata();
  let pipeline = sharp(srcPath).rotate();

  if (options.maxWidth || options.maxHeight) {
    pipeline = pipeline.resize({
      width: options.maxWidth || undefined,
      height: options.maxHeight || undefined,
      fit: "inside",
      withoutEnlargement: options.withoutEnlargement !== false,
    });
  }

  if (options.sharpen) {
    if (options.sharpen === true) {
      pipeline = pipeline.sharpen({ sigma: 0.7 });
    } else if (typeof options.sharpen === "object") {
      pipeline = pipeline.sharpen(options.sharpen);
    }
  }

  const ext = path.extname(destPath).toLowerCase();
  if (options.format === "webp" || ext === ".webp") {
    pipeline = pipeline.webp({
      quality: options.quality,
      effort: options.effort ?? 4,
      lossless: Boolean(options.lossless),
      nearLossless: Boolean(options.nearLossless),
      smartSubsample: options.smartSubsample !== false,
    });
  } else if (ext === ".jpg" || ext === ".jpeg") {
    pipeline = pipeline.jpeg({ quality: options.quality, mozjpeg: true });
  } else if (ext === ".png") {
    pipeline = pipeline.png({ compressionLevel: 9 });
  } else if (ext === ".avif") {
    pipeline = pipeline.avif({ quality: options.quality });
  }

  const outputInfo = await pipeline.toFile(destPath);
  return {
    inputWidth: inputMeta.width ?? 0,
    inputHeight: inputMeta.height ?? 0,
    outputWidth: outputInfo.width,
    outputHeight: outputInfo.height,
    outputBytes: outputInfo.size,
  };
}

async function removeEmptyDirs(dir, rootDir) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      await removeEmptyDirs(path.join(dir, entry.name), rootDir);
    }
  }

  if (dir !== rootDir) {
    const remaining = await fs.readdir(dir);
    if (remaining.length === 0) {
      await fs.rmdir(dir);
    }
  }
}

async function inspectOutputDir(outputDir, ramWarningMb) {
  const files = await walkFiles(outputDir);
  if (files.length === 0) {
    console.log(`No processed media found in ${path.relative(process.cwd(), outputDir)}. Run \`pnpm media\` first.`);
    return;
  }

  let totalDiskBytes = 0;
  let totalDecodedMb = 0;
  let imageCount = 0;
  let warnings = 0;

  console.log("\nProcessed Media Report (public/media/)\n");

  for (const file of files) {
    const stat = await fs.stat(file.fullPath);
    totalDiskBytes += stat.size;
    const ext = path.extname(file.fullPath).toLowerCase();

    if (RASTER_EXTENSIONS.has(ext)) {
      const meta = await sharp(file.fullPath).metadata();
      const width = meta.width ?? 0;
      const height = meta.height ?? 0;
      const ramMb = estimateDecodedRamMb(width, height);
      totalDecodedMb += ramMb;
      imageCount++;

      const warnFlag = ramMb > ramWarningMb ? " [HIGH RAM]" : "";
      if (warnFlag) warnings++;

      console.log(
        `  ${file.relPosix.padEnd(36)} ${String(`${width}x${height}`).padEnd(12)} ${formatBytes(stat.size).padStart(10)}   ~${ramMb.toFixed(1)} MB RAM${warnFlag}`
      );
    } else {
      console.log(
        `  ${file.relPosix.padEnd(36)} ${"(passthrough)".padEnd(12)} ${formatBytes(stat.size).padStart(10)}`
      );
    }
  }

  console.log(
    `\nSummary: ${files.length} file(s) (${imageCount} raster images), ${formatBytes(totalDiskBytes)} on disk, ~${totalDecodedMb.toFixed(1)} MB total decoded RGBA bitmap RAM.`
  );
  if (warnings > 0) {
    console.log(
      `Warning: ${warnings} image(s) exceed the ${ramWarningMb} MB decoded RAM threshold. On a 1 GB LS5, avoid displaying multiple large decoded images simultaneously.`
    );
  }
}

async function main() {
  const cli = parseCli(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return;
  }

  const cwd = process.cwd();
  const configPath = path.resolve(cwd, "media.config.mjs");
  const configMod = await import(pathToFileURL(configPath).href);
  const config = configMod.default;

  const inputDir = path.resolve(cwd, config.inputDir ?? "media");
  const outputDir = path.resolve(cwd, config.outputDir ?? "public/media");
  const cachePath = path.resolve(cwd, config.cacheFile ?? ".media-cache.json");
  const overridesPath = path.resolve(cwd, config.overridesFile ?? "media.overrides.json");
  const ramWarningMb = config.ramWarningMb ?? 16;

  if (cli.inspect) {
    await inspectOutputDir(outputDir, ramWarningMb);
    return;
  }

  const savedOverrides = await readJsonSafe(overridesPath, {});
  const cache = cli.force ? {} : await readJsonSafe(cachePath, {});

  let normalizedTarget = null;
  if (cli.tune) {
    if (!cli.target) {
      throw new Error(
        "Missing target for `pnpm media:tune`. Example: pnpm media:tune -- hero.jpg --preset crisp --save"
      );
    }
    normalizedTarget = normalizeTargetPattern(cli.target, config.inputDir ?? "media");

    if (cli.reset) {
      if (normalizedTarget in savedOverrides) {
        delete savedOverrides[normalizedTarget];
        if (Object.keys(savedOverrides).length === 0) {
          await fs.rm(overridesPath, { force: true });
        } else {
          await fs.writeFile(overridesPath, `${JSON.stringify(savedOverrides, null, 2)}\n`, "utf8");
        }
        console.log(`Removed saved override for "${normalizedTarget}".`);
      } else {
        console.log(`No saved override found for "${normalizedTarget}".`);
      }
    } else if (cli.save) {
      if (Object.keys(cli.override).length === 0) {
        throw new Error("Nothing to save. Pass at least one tuning flag (e.g. --preset crisp or --quality 94).");
      }
      // Validate preset name before saving
      if (cli.override.preset && !config.presets?.[cli.override.preset]) {
        const available = Object.keys(config.presets ?? {}).join(", ");
        throw new Error(`Unknown preset "${cli.override.preset}". Available presets: ${available}`);
      }
      savedOverrides[normalizedTarget] = {
        ...(savedOverrides[normalizedTarget] ?? {}),
        ...cli.override,
      };
      await fs.writeFile(overridesPath, `${JSON.stringify(savedOverrides, null, 2)}\n`, "utf8");
      console.log(`Saved override for "${normalizedTarget}" in ${path.basename(overridesPath)}.`);
    }
  }

  const sourceFiles = await walkFiles(inputDir);
  if (sourceFiles.length === 0) {
    // Clean stale outputs if all sources were removed
    await fs.rm(outputDir, { recursive: true, force: true });
    await fs.rm(cachePath, { force: true });
    console.log(`[media] No media files in ${config.inputDir ?? "media"}/ (skipping).`);
    return;
  }

  const filesToProcess = cli.tune
    ? sourceFiles.filter((file) => matchesPattern(file.relPosix, normalizedTarget))
    : sourceFiles;

  if (cli.tune && filesToProcess.length === 0) {
    throw new Error(
      `No files in ${config.inputDir ?? "media"}/ matched "${normalizedTarget}".`
    );
  }

  await fs.mkdir(outputDir, { recursive: true });

  const nextCache = cli.tune ? { ...cache } : {};
  const expectedOutputs = new Set();

  let processedCount = 0;
  let cachedCount = 0;
  let copiedCount = 0;
  let totalInputBytes = 0;
  let totalOutputBytes = 0;

  for (const file of filesToProcess) {
    const ext = path.extname(file.fullPath).toLowerCase();
    const isRaster = RASTER_EXTENSIONS.has(ext);
    const stat = await fs.stat(file.fullPath);

    const { resolved, appliedPreset } = resolveFileOptions(
      file.relPosix,
      config,
      savedOverrides,
      cli.tune && !cli.save && !cli.reset ? normalizedTarget : null,
      cli.tune && !cli.save && !cli.reset ? cli.override : null
    );

    const outRelPosix = computeOutputRelPosix(file.relPosix, isRaster, resolved);
    const destPath = path.join(outputDir, ...outRelPosix.split("/"));
    expectedOutputs.add(outRelPosix);

    const fingerprint = hashState(stat, isRaster ? resolved : { passthrough: true });
    const prevEntry = cache[file.relPosix];
    let destExists = false;
    try {
      await fs.access(destPath);
      destExists = true;
    } catch {
      destExists = false;
    }

    if (!cli.force && !cli.tune && prevEntry?.hash === fingerprint && prevEntry?.outRelPosix === outRelPosix && destExists) {
      nextCache[file.relPosix] = prevEntry;
      cachedCount++;
      continue;
    }

    // If format changed (e.g. .webp -> original .png), remove old output file
    if (prevEntry?.outRelPosix && prevEntry.outRelPosix !== outRelPosix) {
      const oldDest = path.join(outputDir, ...prevEntry.outRelPosix.split("/"));
      await fs.rm(oldDest, { force: true });
    }

    if (isRaster) {
      const info = await processRasterImage(file.fullPath, destPath, resolved);
      totalInputBytes += stat.size;
      totalOutputBytes += info.outputBytes;
      processedCount++;

      const ramMb = estimateDecodedRamMb(info.outputWidth, info.outputHeight);
      const pct = stat.size > 0 ? Math.round(((info.outputBytes - stat.size) / stat.size) * 100) : 0;
      const pctLabel = pct <= 0 ? `${pct}%` : `+${pct}%`;
      const modeLabel = resolved.lossless
        ? "lossless"
        : resolved.nearLossless
          ? `nearLossless q=${resolved.quality}`
          : `q=${resolved.quality}`;
      const presetTag = appliedPreset ? ` [${appliedPreset}]` : "";
      const warnTag = ramMb > ramWarningMb ? `  ! >${ramWarningMb}MB RAM` : "";

      console.log(
        `[media] ${file.relPosix} -> ${outRelPosix} | ${info.inputWidth}x${info.inputHeight} -> ${info.outputWidth}x${info.outputHeight} | ${formatBytes(stat.size)} -> ${formatBytes(info.outputBytes)} (${pctLabel}) | ~${ramMb.toFixed(1)} MB RAM | ${modeLabel}${presetTag}${warnTag}`
      );

      nextCache[file.relPosix] = {
        hash: fingerprint,
        outRelPosix,
      };
    } else {
      await fs.mkdir(path.dirname(destPath), { recursive: true });
      await fs.copyFile(file.fullPath, destPath);
      copiedCount++;
      console.log(`[media] copied ${file.relPosix} (${formatBytes(stat.size)})`);
      nextCache[file.relPosix] = {
        hash: fingerprint,
        outRelPosix,
      };
    }
  }

  // In full runs, remove orphaned outputs that no longer exist in media/
  if (!cli.tune) {
    const existingOutputs = await walkFiles(outputDir);
    for (const outFile of existingOutputs) {
      if (!expectedOutputs.has(outFile.relPosix)) {
        await fs.rm(outFile.fullPath, { force: true });
        console.log(`[media] removed stale ${outFile.relPosix}`);
      }
    }
    await removeEmptyDirs(outputDir, outputDir);
  }

  // Only persist cache when not running an unsaved preview tune
  if (!cli.tune || cli.save || cli.reset) {
    await fs.writeFile(cachePath, `${JSON.stringify(nextCache, null, 2)}\n`, "utf8");
  } else {
    console.log(
      `\nTip: Preview the updated image in \`pnpm dev\`. If it looks sharp, re-run with \`--save\` to keep this override across future builds.`
    );
  }

  if (processedCount > 0 || copiedCount > 0) {
    const savedSummary =
      processedCount > 0
        ? `, ${formatBytes(totalInputBytes)} -> ${formatBytes(totalOutputBytes)}`
        : "";
    console.log(
      `[media] Done: ${processedCount} optimized, ${copiedCount} copied, ${cachedCount} cached${savedSummary}.`
    );
  } else {
    console.log(`[media] Up to date (${cachedCount} cached).`);
  }
}

main().catch((err) => {
  console.error(`[media] Error: ${err.message}`);
  process.exit(1);
});
