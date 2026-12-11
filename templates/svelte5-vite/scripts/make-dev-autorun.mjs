#!/usr/bin/env node

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

function detectLanIp() {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal) {
        return entry.address;
      }
    }
  }
  return null;
}

function parseArgs(argv) {
  const args = { host: null, port: "5173", sd: null };
  const cleaned = argv.filter((token) => token !== "--");

  for (let i = 0; i < cleaned.length; i++) {
    const token = cleaned[i];
    if (token === "--host") args.host = cleaned[++i];
    else if (token === "--port") args.port = cleaned[++i];
    else if (token === "--sd") args.sd = cleaned[++i];
    else if (token === "-h" || token === "--help") {
      console.log(`
Generate a live-LAN development autorun.brs for your BrightSign player.

Usage:
  pnpm brightsign:dev-autorun [-- --host 192.168.1.20 --port 5173 --sd /Volumes/BRIGHTSIGN]
`);
      process.exit(0);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const host = args.host ?? detectLanIp();

  if (!host) {
    throw new Error("Could not detect a LAN IPv4 address. Pass one manually with `--host <ip>`.");
  }

  const templatePath = path.resolve(process.cwd(), "brightsign/autorun.dev.brs");
  const outPath = path.resolve(process.cwd(), "brightsign/autorun.dev.generated.brs");

  const template = await fs.readFile(templatePath, "utf8");
  const rendered = template
    .replaceAll("__DEV_HOST__", host)
    .replace(":5173", `:${args.port}`);

  await fs.writeFile(outPath, rendered, "utf8");
  console.log(`Generated ${path.relative(process.cwd(), outPath)} pointing to http://${host}:${args.port}`);

  if (args.sd) {
    const sdRoot = path.resolve(args.sd);
    const stat = await fs.stat(sdRoot).catch(() => null);
    if (!stat?.isDirectory()) {
      throw new Error(`SD card path "${sdRoot}" does not exist or is not a directory.`);
    }
    const sdAutorun = path.join(sdRoot, "autorun.brs");
    await fs.writeFile(sdAutorun, rendered, "utf8");
    console.log(`Copied dev launcher to ${sdAutorun}`);
  } else {
    console.log(`Copy this file to your SD card root as \`autorun.brs\`, then run \`pnpm dev\`.`);
  }
  console.log(`Remote Chrome DevTools will be available at http://<brightsign-ip>:2999`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
