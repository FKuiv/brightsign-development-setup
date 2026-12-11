#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = path.resolve(__dirname, "../templates/svelte5-vite");

const RESOLUTION_PRESETS = {
  "1": { label: "1920x1080 (Full HD landscape — LS5 max HTML plane)", width: 1920, height: 1080 },
  "2": { label: "1080x1920 (Full HD portrait)", width: 1080, height: 1920 },
  "3": { label: "1280x720 (HD landscape)", width: 1280, height: 720 },
};

const TEXT_EXTENSIONS = new Set([
  ".json",
  ".html",
  ".css",
  ".ts",
  ".js",
  ".mjs",
  ".svelte",
  ".brs",
  ".md",
  ".txt",
  ".yaml",
  ".yml",
]);

function printHelp() {
  console.log(`
svelte-brightsign — Scaffold a Svelte 5 + Vite + Sharp project for BrightSign players

Usage:
  svelte-brightsign [project-dir] [options]

Options:
  -n, --name <name>           Project package name (defaults to target folder name)
  -r, --resolution <WxH>      Target display resolution, e.g. 1920x1080 or 1080x1920
  --no-install                Skip running pnpm install
  --no-git                    Skip git init + initial commit
  -f, --force                 Allow scaffolding into a non-empty directory
  -y, --yes                   Accept defaults without interactive prompts
  -h, --help                  Show this help message
`);
}

function parseArgs(argv) {
  const args = {
    targetDir: null,
    name: null,
    resolution: null,
    install: true,
    git: true,
    force: false,
    yes: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      args.help = true;
    } else if (token === "-y" || token === "--yes") {
      args.yes = true;
    } else if (token === "-f" || token === "--force") {
      args.force = true;
    } else if (token === "--no-install") {
      args.install = false;
    } else if (token === "--no-git") {
      args.git = false;
    } else if (token === "-n" || token === "--name") {
      args.name = argv[++i] ?? null;
    } else if (token === "-r" || token === "--resolution") {
      args.resolution = argv[++i] ?? null;
    } else if (!token.startsWith("-") && !args.targetDir) {
      args.targetDir = token;
    } else {
      console.error(`Unknown option: ${token}`);
      process.exit(1);
    }
  }

  return args;
}

function parseResolution(value) {
  const match = /^(\d{3,4})x(\d{3,4})$/i.exec(String(value).trim());
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width < 320 || height < 240) return null;
  return { width, height };
}

function sanitizePackageName(input) {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[._-]+|[._-]+$/g, "") || "brightsign-exhibit"
  );
}

function runCommand(cmd, cmdArgs, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, {
      cwd,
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

async function isDirectoryEmpty(dirPath) {
  try {
    const entries = await fs.readdir(dirPath);
    return entries.filter((entry) => entry !== ".DS_Store").length === 0;
  } catch (err) {
    if (err.code === "ENOENT") return true;
    throw err;
  }
}

async function copyTemplateDir(srcDir, destDir, replacements) {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destName = entry.name === "_gitignore" ? ".gitignore" : entry.name;
    const destPath = path.join(destDir, destName);

    if (entry.isDirectory()) {
      await copyTemplateDir(srcPath, destPath, replacements);
      continue;
    }

    const ext = path.extname(destName).toLowerCase();
    const isText = TEXT_EXTENSIONS.has(ext) || destName.startsWith(".");

    if (isText) {
      let content = await fs.readFile(srcPath, "utf8");
      for (const [token, value] of Object.entries(replacements)) {
        content = content.replaceAll(token, value);
      }
      await fs.writeFile(destPath, content, "utf8");
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function promptConfig(args) {
  const interactive = !args.yes && process.stdin.isTTY && process.stdout.isTTY;
  const rl = interactive
    ? createInterface({ input: process.stdin, output: process.stdout })
    : null;

  try {
    let targetDirInput = args.targetDir;
    if (!targetDirInput && rl) {
      const answer = await rl.question("Project directory ('.' for current folder): ");
      targetDirInput = answer.trim() || ".";
    }
    targetDirInput = targetDirInput || ".";

    const targetDir = path.resolve(process.cwd(), targetDirInput);
    const defaultName = sanitizePackageName(path.basename(targetDir));

    let projectName = args.name ? sanitizePackageName(args.name) : defaultName;
    if (!args.name && rl) {
      const answer = await rl.question(`Project name (${defaultName}): `);
      if (answer.trim()) projectName = sanitizePackageName(answer);
    }

    let resolution = args.resolution ? parseResolution(args.resolution) : null;
    if (args.resolution && !resolution) {
      throw new Error(`Invalid resolution "${args.resolution}". Expected format like 1920x1080.`);
    }

    if (!resolution && rl) {
      console.log("\nTarget screen resolution:");
      for (const [key, preset] of Object.entries(RESOLUTION_PRESETS)) {
        console.log(`  ${key}) ${preset.label}`);
      }
      console.log("  Or type custom WxH (e.g. 1920x1080)");
      const answer = (await rl.question("Choice (1): ")).trim() || "1";

      if (RESOLUTION_PRESETS[answer]) {
        resolution = {
          width: RESOLUTION_PRESETS[answer].width,
          height: RESOLUTION_PRESETS[answer].height,
        };
      } else {
        resolution = parseResolution(answer);
        if (!resolution) {
          console.log("Could not parse custom resolution, defaulting to 1920x1080.");
          resolution = { width: 1920, height: 1080 };
        }
      }
    }

    if (!resolution) {
      resolution = { width: 1920, height: 1080 };
    }

    const empty = await isDirectoryEmpty(targetDir);
    if (!empty && !args.force) {
      if (!rl) {
        throw new Error(
          `Target directory "${targetDir}" is not empty. Pass --force to scaffold anyway.`
        );
      }
      const confirm = await rl.question(
        `\nDirectory "${targetDir}" is not empty. Continue and overwrite matching files? (y/N): `
      );
      if (!/^y(es)?$/i.test(confirm.trim())) {
        console.log("Aborted.");
        process.exit(0);
      }
    }

    return {
      targetDir,
      projectName,
      width: resolution.width,
      height: resolution.height,
      install: args.install,
      git: args.git,
    };
  } finally {
    rl?.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  console.log("\nBrightSign Svelte 5 + Vite + Sharp Scaffolder\n");

  const config = await promptConfig(args);

  const replacements = {
    __PROJECT_NAME__: config.projectName,
    __SCREEN_WIDTH__: String(config.width),
    __SCREEN_HEIGHT__: String(config.height),
  };

  console.log(`\nScaffolding "${config.projectName}" (${config.width}x${config.height}) in ${config.targetDir}...`);
  await copyTemplateDir(TEMPLATE_DIR, config.targetDir, replacements);

  // Ensure empty media/ directory exists for raw source images & videos
  await fs.mkdir(path.join(config.targetDir, "media"), { recursive: true });

  console.log("Template files created.");

  if (config.install) {
    console.log("\nInstalling dependencies with pnpm...");
    try {
      await runCommand("pnpm", ["install"], config.targetDir);
    } catch (err) {
      console.error(`\npnpm install failed: ${err.message}`);
      console.error("Make sure pnpm is installed (https://pnpm.io/installation), then run `pnpm install` manually.");
      process.exitCode = 1;
      return;
    }
  }

  if (config.git) {
    const gitDir = path.join(config.targetDir, ".git");
    let hasGit = false;
    try {
      await fs.access(gitDir);
      hasGit = true;
    } catch {
      hasGit = false;
    }

    if (!hasGit) {
      console.log("\nInitializing git repository...");
      try {
        await runCommand("git", ["init"], config.targetDir);
        await runCommand("git", ["add", "."], config.targetDir);
        await runCommand("git", ["commit", "-m", "Initial BrightSign Svelte 5 scaffold"], config.targetDir);
      } catch (err) {
        console.warn(`\nSkipped git initial commit: ${err.message}`);
      }
    }
  }

  const relativeDir = path.relative(process.cwd(), config.targetDir);
  const cdHint = relativeDir && relativeDir !== "." ? `  cd ${relativeDir}\n` : "";

  console.log(`
Done! Next steps:

${cdHint}${config.install ? "" : "  pnpm install\n"}  pnpm dev                     # Local dev server (LAN-accessible for live LS5 testing)
  pnpm media                   # Optimize raw media/ -> public/media/ with Sharp
  pnpm media:tune -- <file>    # Fine-tune specific blurry images (quality/size/lossless)
  pnpm build                   # Optimize media + build BrightSign SD-ready dist/
  pnpm deploy:sd -- /Volumes/SD  # Copy dist/ straight to a mounted SD card
`);
}

main().catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
});
