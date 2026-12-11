<script lang="ts">
  import { onMount } from "svelte";
  import { fade } from "svelte/transition";
  import { createKioskController } from "./lib/kiosk.svelte";
  import { i18n, type Locale } from "./lib/i18n.svelte";

  const kiosk = createKioskController(5 * 60 * 1000);
  const locales: Locale[] = ["et", "en"];

  let taps = $state(0);
  let viewport = $state(`${window.innerWidth}×${window.innerHeight}`);
  const protocol = window.location.protocol;

  onMount(() => {
    const stopKiosk = kiosk.start();
    const onResize = () => {
      viewport = `${window.innerWidth}×${window.innerHeight}`;
    };
    window.addEventListener("resize", onResize);

    return () => {
      stopKiosk();
      window.removeEventListener("resize", onResize);
    };
  });
</script>

<main class="relative flex h-screen w-screen flex-col justify-between bg-slate-950 p-12 text-slate-100">
  <header class="flex items-center justify-between">
    <div>
      <p class="text-xs font-semibold tracking-widest text-emerald-400 uppercase">
        __PROJECT_NAME__
      </p>
      <h1 class="mt-2 text-5xl font-bold tracking-tight">{i18n.t.title}</h1>
      <p class="mt-3 text-xl text-slate-400">{i18n.t.subtitle}</p>
    </div>

    <div class="flex gap-3">
      {#each locales as locale}
        <button
          type="button"
          onclick={() => i18n.setLocale(locale)}
          class="rounded-xl border px-6 py-3 text-lg font-semibold uppercase transition-colors {i18n.locale ===
          locale
            ? 'border-emerald-400 bg-emerald-400/20 text-emerald-300'
            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}"
        >
          {locale}
        </button>
      {/each}
    </div>
  </header>

  <section class="flex flex-col items-center justify-center gap-6">
    <button
      type="button"
      onclick={() => taps++}
      class="rounded-3xl border border-emerald-400/40 bg-emerald-500/15 px-14 py-10 text-center transition-transform active:scale-95"
    >
      <span class="block text-lg font-medium tracking-wide text-emerald-300 uppercase">
        {i18n.t.touchTest}
      </span>
      <span class="mt-2 block text-7xl font-bold tabular-nums">{taps}</span>
      <span class="mt-1 block text-base text-slate-400">{i18n.t.taps}</span>
    </button>

    {#if taps > 0}
      <button
        type="button"
        onclick={() => (taps = 0)}
        class="rounded-xl border border-slate-700 px-6 py-2.5 text-base text-slate-300 active:scale-95"
      >
        {i18n.t.reset}
      </button>
    {/if}
  </section>

  <footer class="flex items-center justify-between border-t border-slate-800 pt-6 text-sm text-slate-400">
    <div>
      <span>{i18n.t.status.resolution}:</span>
      <strong class="ml-2 text-slate-200">{viewport}</strong>
    </div>
    <div>
      <span>{i18n.t.status.protocol}:</span>
      <strong class="ml-2 text-slate-200">{protocol}</strong>
    </div>
  </footer>

  {#if kiosk.isScreensaverActive}
    <button
      type="button"
      transition:fade={{ duration: 300 }}
      onclick={() => kiosk.wake()}
      class="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 text-center"
    >
      <p class="text-sm font-semibold tracking-widest text-emerald-400 uppercase">
        {i18n.t.screensaver.subtitle}
      </p>
      <p class="mt-4 text-5xl font-bold text-white">{i18n.t.screensaver.title}</p>
    </button>
  {/if}
</main>
