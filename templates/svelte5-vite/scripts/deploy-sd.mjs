#!/usr/bin/env node

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";

const PROTECTED_ENTRIES = new Set([
  ".Spotlight-V100",
  ".fseventsd",
  ".Trashes",
  ".TemporaryItems",
  "System Volume Information",
]);

function parseArgs(argv) {
  const args = { target: null, build: true, clean: false };
  const cleaned = argv.filter((token) => token !== "--");

  for (const token of cleaned) {
    if (token === "--no-build") args.build = false;
    else if (token === "--clean") args.clean = true;
    else if (token === "-h" || token === "--help") {
      console.log(`
Deploy built dist/ files to a mounted BrightSign SD card.

Usage:
  pnpm deploy:sd -- /Volumes/BRIGHTSIGN [--no-build] [--clean]

Options:
  --no-build   Skip running \`pnpm build\` before copying
  --clean      Remove existing app files on the SD card before copying
`);
      process.exit(0);
    } else if (!token.startsWith("-") && !args.target) {
      args.target = token;
    } else {
      throw new Error(`Unknown option: ${token}`);
    }
  }
  return args;
}

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, {
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${cmdArgs.join(" ")} exited with code ${code}`));
    });
  });
}

async function copyRecursive(srcDir, destDir) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      await copyRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.target) {
    throw new Error("Missing SD card path. Example: pnpm deploy:sd -- /Volumes/BRIGHTSIGN");
  }

  const sdPath = path.resolve(args.target);
  const blocked = new Set(["/", "/Volumes", os.homedir(), process.cwd()]);
  if (blocked.has(sdPath)) {
    throw new Error(`Refusing to deploy to protected path "${sdPath}".`);
  }

  const stat = await fs.stat(sdPath).catch(() => null);
  if (!stat?.isDirectory()) {
    throw new Error(`Target path "${sdPath}" does not exist or is not a directory.`);
  }

  if (args.build) {
    console.log("Building production bundle...");
    await run("pnpm", ["build"]);
  }

  const distDir = path.resolve(process.cwd(), "dist");
  const distIndex = path.join(distDir, "index.html");
  const distAutorun = path.join(distDir, "autorun.brs");

  for (const required of [distIndex, distAutorun]) {
    const exists = await fs.stat(required).catch(() => null);
    if (!exists) {
      throw new Error(`Missing ${path.relative(process.cwd(), required)}. Run \`pnpm build\` first.`);
    }
  }

  if (args.clean) {
    console.log(`Cleaning existing files in ${sdPath}...`);
    const existing = await fs.readdir(sdPath);
    for (const name of existing) {
      if (PROTECTED_ENTRIES.has(name)) continue;
      await fs.rm(path.join(sdPath, name), { recursive: true, force: true });
    }
  }

  console.log(`Copying dist/ -> ${sdPath}...`);
  await copyRecursive(distDir, sdPath);

  console.log(`\nDeploy complete! Eject "${sdPath}" safely and insert into your BrightSign player.`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
