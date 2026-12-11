# AGENTS.md

## Project Overview

This is an offline-first **Svelte 5 + Vite + Tailwind CSS v4** museum/kiosk application built for **BrightSign** media players (scaffolded with `svelte-brightsign-setup`).

- Refer to `package.json` for all build, dev, type-check, media optimization/tuning, and SD deployment scripts.
- Refer to `media.config.mjs` (and `media.overrides.json` when present) for Sharp image optimization defaults, presets, and per-file overrides.
- Refer to `media/README.md` for how raw assets in `media/` flow into `public/media/` and `dist/media/`.

---

## BrightSign Runtime Constraints (Non-Negotiable)

Production exhibits run offline on embedded BrightSign hardware (often an LS5 with ~1 GB shared RAM and a 1920×1080 HTML5 graphics plane) via `autorun.brs` → `roHtmlWidget` loading `file:///sd:/index.html`:

- **Classic bundle only (`file://` safe):** Never break the classic IIFE output or `brightsignClassicBundle()` in `vite.config.ts`. `<script type="module">` and `crossorigin` attributes are blocked by Chromium CORS on `file://` and cause a blank screen.
- **Offline & relative paths only:** No CDN links, external fonts, or runtime `fetch()` calls to local files (CORS fails on `file://`). Import JSON/data statically in TypeScript, and reference media with relative `./media/...` paths.
- **No History API path routing:** `history.pushState("/path")` throws a `SecurityError` on `file://`. Manage screens/views with reactive Svelte state (or hash state if needed).
- **Respect decoded image RAM:** Every rendered image decodes into an uncompressed RGBA bitmap (`width × height × 4` bytes) in Chromium/GPU memory. Always place raw images in `media/` so Sharp resizes and compresses them; if an individual image looks soft, tune it via the media tuning script in `package.json` rather than dropping raw multi-megabyte photos straight into `public/`.
- **Keep `autorun.prod.brs` clean:** Never add `inspector_server` to `brightsign/autorun.prod.brs` (causes 24/7 RAM leaks on BrightSign players). Keep `inspector_server` strictly in `brightsign/autorun.dev.brs`, and always keep `htmlWidget.SetPort(msgPort)` intact.
- **Kiosk UX defaults:** Touchscreens are unattended—preserve idle screensaver cleanup (`src/lib/kiosk.svelte.ts`), disable accidental text selection/scrollbars, and keep interactive hit targets generous for touch.

---

## Svelte 5 Guidelines

Use **Svelte 5** features consistently across the codebase:

- **Runes for all reactivity:**
  - `$state` for mutable state, `$derived` / `$derived.by` for derived values, `$effect` strictly for external side effects (with cleanup returns).
  - `$props()` with TypeScript types for component inputs; `$bindable()` only when explicit two-way binding is needed; `{#snippet}` / `{@render ...}` instead of `<slot>`.
  - Shared cross-component state belongs in `.svelte.ts` modules (like `src/lib/kiosk.svelte.ts` and `src/lib/i18n.svelte.ts`), not `svelte/store`.
  - Use standard event attributes (`onclick`, `onpointerdown`) and callback props rather than `on:click` or `createEventDispatcher`.
- **Built-in transitions & motion:**
  - Use `svelte/transition` (`fade`, `fly`, `scale`, `slide`), `svelte/animate` (`flip`), and `svelte/motion` (`Tween`, `Spring`) instead of adding heavy third-party animation packages.
  - Prefer GPU-friendly `transform` and `opacity` transitions for smooth playback on BrightSign hardware.
- **Do not use deprecated Svelte 4 patterns** (`export let`, `$:`, `createEventDispatcher`, `svelte/store`, `new App(...)`).

---

## Single Source of Truth: Color Tokens & DRY Architecture

- **Color Palette Tokens (`src/app.css`):**
  - Define this exhibit's full color palette once in `src/app.css` inside Tailwind v4's `@theme` block (`--color-canvas`, `--color-surface`, `--color-border`, `--color-ink`, `--color-ink-muted`, `--color-accent`, plus any exhibit-specific semantic roles).
  - Use semantic token utilities (`bg-canvas`, `bg-surface`, `text-ink`, `text-accent`, `border-border`, or `var(--color-*)`) everywhere in components.
  - Never hardcode hex/rgb colors or default Tailwind color scales (`bg-slate-900`, `text-emerald-400`) directly inside `.svelte` files—changing a color token in `src/app.css` should update every component that uses that role.
- **Minimize Duplication Everywhere:**
  - Extract repeated UI elements (buttons, cards, modals, headers, navigation controls, media containers) into reusable components under `src/components/` rather than copy-pasting markup and classes.
  - Keep all user-facing text in `src/locales/`, shared exhibit content/metadata in `src/data/`, and shared helpers in `src/lib/helpers/`.
  - When modifying or adding a feature, extend or reuse the single shared component/token/helper so every place referencing it stays in sync automatically.
