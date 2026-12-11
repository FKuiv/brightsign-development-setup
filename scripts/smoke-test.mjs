#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "bin/cli.mjs");

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} failed with exit code ${code}`));
    });
  });
}

async function main() {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "brightsign-smoke-"));
  const projectDir = path.join(tmpRoot, "museum-demo");

  try {
    console.log(`\n1. Scaffolding test project in ${projectDir}...`);
    await run(
      "node",
      [CLI_PATH, projectDir, "--resolution", "1920x1080", "--no-git", "--yes"],
      REPO_ROOT
    );

    console.log("\n2. Running svelte-check...");
    await run("pnpm", ["check"], projectDir);

    console.log("\n3. Creating synthetic high-res test images in media/...");
    const projectRequire = createRequire(path.join(projectDir, "package.json"));
    const sharp = projectRequire("sharp");

    await fs.mkdir(path.join(projectDir, "media/scans"), { recursive: true });
    await sharp({
      create: {
        width: 3840,
        height: 2160,
        channels: 4,
        background: { r: 24, g: 96, b: 168, alpha: 1 },
      },
    })
      .png()
      .toFile(path.join(projectDir, "media/hero.png"));

    await sharp({
      create: {
        width: 2400,
        height: 1600,
        channels: 3,
        background: { r: 220, g: 210, b: 190 },
      },
    })
      .jpeg({ quality: 95 })
      .toFile(path.join(projectDir, "media/scans/archive-doc.jpg"));

    await fs.writeFile(
      path.join(projectDir, "media/icon.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"></svg>',
      "utf8"
    );

    console.log("\n4. Testing pnpm media (default Sharp optimization)...");
    await run("pnpm", ["media"], projectDir);

    const heroMeta = await sharp(path.join(projectDir, "public/media/hero.webp")).metadata();
    assert.equal(heroMeta.width, 1920, "hero.webp should be downscaled to 1920px wide");
    assert.equal(heroMeta.height, 1080, "hero.webp should be downscaled to 1080px high");

    console.log("\n5. Testing pnpm media:tune with --preset crisp --max-width 2400 --save...");
    await run(
      "pnpm",
      [
        "media:tune",
        "--",
        "scans/archive-doc.jpg",
        "--preset",
        "crisp",
        "--max-width",
        "2400",
        "--max-height",
        "1600",
        "--save",
      ],
      projectDir
    );

    const overridesJson = JSON.parse(
      await fs.readFile(path.join(projectDir, "media.overrides.json"), "utf8")
    );
    assert.equal(overridesJson["scans/archive-doc.jpg"].preset, "crisp");
    assert.equal(overridesJson["scans/archive-doc.jpg"].maxWidth, 2400);

    const docMeta = await sharp(
      path.join(projectDir, "public/media/scans/archive-doc.webp")
    ).metadata();
    assert.equal(docMeta.width, 2400, "tuned archive-doc.webp should keep 2400px width");

    console.log("\n6. Testing pnpm media:inspect...");
    await run("pnpm", ["media:inspect"], projectDir);

    console.log("\n7. Testing pnpm build (full BrightSign SD-ready output)...");
    await run("pnpm", ["build"], projectDir);

    const distHtml = await fs.readFile(path.join(projectDir, "dist/index.html"), "utf8");
    assert.ok(!/type=["']module["']/i.test(distHtml), "dist/index.html must not contain type=module");
    assert.ok(!/\bcrossorigin\b/i.test(distHtml), "dist/index.html must not contain crossorigin");
    assert.ok(/<script\s+defer\s+src="\.\/assets\/app-[^"]+\.js">/i.test(distHtml), "dist/index.html must load classic deferred IIFE script");
    assert.ok(/href="\.\/assets\/[^"]+\.css"/i.test(distHtml), "dist/index.html must load relative CSS");

    const distAutorun = await fs.readFile(path.join(projectDir, "dist/autorun.brs"), "utf8");
    assert.ok(!/^\s*inspector_server\s*:/m.test(distAutorun), "prod autorun.brs must not enable inspector_server");
    assert.ok(distAutorun.includes("htmlWidget.SetPort(msgPort)"), "prod autorun.brs must bind msgPort");
    assert.ok(distAutorun.includes("1920, 1080"), "prod autorun.brs must include configured resolution");

    console.log("\nGenerated dist/index.html:\n" + distHtml.trim());

    await fs.access(path.join(projectDir, "dist/media/hero.webp"));
    await fs.access(path.join(projectDir, "dist/media/scans/archive-doc.webp"));
    await fs.access(path.join(projectDir, "dist/media/icon.svg"));

    console.log("\n8. Testing pnpm brightsign:dev-autorun and pnpm deploy:sd...");
    await run("pnpm", ["brightsign:dev-autorun", "--", "--host", "192.168.1.50"], projectDir);
    const devAutorun = await fs.readFile(
      path.join(projectDir, "brightsign/autorun.dev.generated.brs"),
      "utf8"
    );
    assert.ok(devAutorun.includes("http://192.168.1.50:5173"));
    assert.ok(devAutorun.includes("inspector_server"));

    const fakeSdDir = path.join(tmpRoot, "FAKE_SD");
    await fs.mkdir(fakeSdDir, { recursive: true });
    await run("pnpm", ["deploy:sd", "--", fakeSdDir, "--no-build"], projectDir);
    await fs.access(path.join(fakeSdDir, "autorun.brs"));
    await fs.access(path.join(fakeSdDir, "index.html"));
    await fs.access(path.join(fakeSdDir, "media/hero.webp"));

    console.log("\nAll smoke tests passed!");
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\nSmoke test failed: ${err.message}`);
  process.exit(1);
});
