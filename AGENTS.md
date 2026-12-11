# AGENTS.md

## What This Repo Is

`brightsign-development-setup` is a CLI scaffolder (`bin/cli.mjs`) that generates lightweight, offline-first **Svelte 5 + Vite + Tailwind CSS v4 + Sharp** web projects (`templates/svelte5-vite/`) tailored for **BrightSign** digital signage / museum media players.

- For installation, CLI flags, media tuning usage, and SD/LAN workflows, see `README.md` and `package.json`.
- For project-level scripts inside generated exhibits, see `templates/svelte5-vite/package.json` and `templates/svelte5-vite/media.config.mjs`.
- Template projects ship with their own `templates/svelte5-vite/AGENTS.md` so newly scaffolded exhibits inherit the BrightSign and Svelte 5 standards automatically.

---

## Core BrightSign Platform Knowledge

Keep these hardware and BrightSignOS constraints in mind whenever changing build config, `autorun.*.brs`, media scripts, or starter code:

- **OS & Boot Flow:** BrightSignOS is a locked-down embedded Linux OS on a read-only root filesystem. On boot, the player runs `autorun.brs` (BrightScript) from the SD card root, which instantiates an `roHtmlWidget` backed by an embedded Chromium engine (BOS 8.5/9.0 → Chromium 87, BOS 9.1 → Chromium 120, BOS 10.x → newer Chromium).
- **Hardware & Memory Limits (LS5 baseline):** Entry-level players like the LS5 have ~1 GB total system RAM shared across Linux, Chromium, JS heap, and GPU textures. Even on 4K video players, the **HTML5 graphics plane on LS5 is capped at 1920×1080**.
- **`file:///sd:/index.html` Security Constraints:** Production builds load offline directly off the SD card without an HTTP server. Because Chromium treats `file://` as an opaque `null` origin:
  - **No ES module script tags:** `<script type="module">` and `crossorigin` attributes are blocked by CORS and result in a blank screen. Production builds MUST emit relative `./` asset paths and a classic deferred IIFE bundle (enforced by `brightsignClassicBundle()` in `templates/svelte5-vite/vite.config.ts`).
  - **No runtime `fetch()` of local files:** Import JSON/data statically at build time so it is bundled in, or load assets via standard DOM elements (`<img>`, `<video>`, `<audio>`) using relative `./media/...` paths.
  - **No History API path routing (`pushState("/route")`):** Throws a `SecurityError` on `file://`. Use reactive Svelte state (or hash routing if needed) instead of path-based routing.
  - **No external network dependencies:** Fonts, icons, media, and libraries must all be local; exhibits run offline.
- **Image Memory & OOM Crashes:** Chromium decodes every rendered image into an uncompressed RGBA bitmap (`width × height × 4` bytes, plus GPU copies). File compression (WebP) reduces disk/load time, while **resizing pixel dimensions** prevents OOM crashes. Never bypass the Sharp media pipeline for raw high-res photos.
- **`autorun.brs` Production Rules:**
  - **Never enable `inspector_server` in `autorun.prod.brs`:** Chromium buffers inspector/console data in RAM even with no debugger attached, causing 24/7 museum players to OOM-crash. Keep `inspector_server` strictly in `autorun.dev.brs`.
  - **Always bind `htmlWidget.SetPort(msgPort)`** before the event loop so `roHtmlWidgetEvent` messages (`load-error`, etc.) actually arrive.

---

## Svelte 5 Standards

All template code and scaffolded exhibits use **Svelte 5** (runes mode). Follow modern Svelte 5 idioms consistently:

- **Use Runes for reactivity:**
  - `$state` for mutable reactive state, `$derived` / `$derived.by` for computed values, `$effect` only for genuine side effects (DOM listeners, canvas, timers — always return a cleanup function).
  - `$props()` with TypeScript interfaces for component props, `$bindable()` only when two-way binding is genuinely needed, and `{#snippet}` / `{@render ...}` instead of deprecated `<slot>`.
  - Place shared reactive state in `.svelte.ts` modules (see `src/lib/kiosk.svelte.ts` and `src/lib/i18n.svelte.ts`) instead of legacy `svelte/store`.
  - Use standard DOM event attributes (`onclick`, `onpointerdown`) and callback props instead of `on:click` or `createEventDispatcher`.
  - Mount the root component with `mount(App, { target })` in `src/main.ts`.
- **Use Svelte's built-in transitions & motion:**
  - Prefer `svelte/transition` (`fade`, `fly`, `scale`, `slide`), `svelte/animate` (`flip`), and `svelte/motion` (`Tween`, `Spring`) rather than adding external animation libraries.
  - Keep animations lightweight and compositor-friendly (`transform`, `opacity`) so they stay smooth on low-power BrightSign GPUs.
- **Avoid legacy Svelte 4 syntax:** Do not introduce `export let`, `$:` reactive labels, `createEventDispatcher`, `svelte/store`, or `new Component({ target })`.

---

## Single Source of Truth: Color Tokens, Components & Data

Every exhibit has its own visual identity, and changes must propagate cleanly without hunt-and-replace across files:

- **Color Palette as Semantic Tokens:**
  - Define the project's palette once in `src/app.css` inside Tailwind v4's `@theme` block using semantic tokens (e.g. `--color-canvas`, `--color-surface`, `--color-border`, `--color-ink`, `--color-ink-muted`, `--color-accent`).
  - Reference those semantic tokens everywhere (`bg-canvas`, `bg-surface`, `text-ink`, `text-accent`, or `var(--color-accent)` in CSS/canvas).
  - Do not hardcode raw hex/rgb values or scatter default Tailwind palette colors (`bg-slate-900`, `text-emerald-400`) inside components. Changing a token in `src/app.css` must re-theme every screen that uses it.
- **Minimize Duplication Across Components & Logic:**
  - Extract repeated UI patterns (buttons, cards, overlays, headers, language toggles, media viewers) into shared components under `src/components/` with clear props/variants instead of duplicating markup and classes.
  - Keep copy/translations in `src/locales/`, exhibit content/config in centralized `src/data/` or `src/lib/` modules, and shared utilities in `src/lib/helpers/`.
  - Before creating a new helper, style, or component, check if an existing one can be reused or cleanly parameterized so future edits only happen in one place.

---

## Making Changes to This Scaffolder

- Template files live verbatim in `templates/svelte5-vite/` (note `_gitignore` is renamed to `.gitignore` during scaffolding, and `__PROJECT_NAME__`, `__SCREEN_WIDTH__`, `__SCREEN_HEIGHT__` are substituted by `bin/cli.mjs`).
- Keep root `bin/cli.mjs` dependency-free (Node built-ins only) so global linking works immediately.
- After modifying `bin/cli.mjs` or anything under `templates/svelte5-vite/`, run the repo's smoke test script defined in `package.json` to verify scaffolding, `svelte-check`, Sharp optimization/tuning, and classic `file://`-safe production builds.
