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

<main class="bg-canvas text-ink relative flex h-screen w-screen flex-col justify-between p-12">
  <header class="flex items-center justify-between">
    <div>
      <p class="text-accent text-xs font-semibold tracking-widest uppercase">
        __PROJECT_NAME__
      </p>
      <h1 class="mt-2 text-5xl font-bold tracking-tight">{i18n.t.title}</h1>
      <p class="text-ink-muted mt-3 text-xl">{i18n.t.subtitle}</p>
    </div>

    <div class="flex gap-3">
      {#each locales as locale}
        <button
          type="button"
          onclick={() => i18n.setLocale(locale)}
          class="rounded-xl border px-6 py-3 text-lg font-semibold uppercase transition-colors {i18n.locale ===
          locale
            ? 'border-accent bg-accent/20 text-accent'
            : 'border-border bg-surface text-ink-muted hover:border-ink-muted'}"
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
      class="border-accent/40 bg-accent-strong/15 rounded-3xl border px-14 py-10 text-center transition-transform active:scale-95"
    >
      <span class="text-accent block text-lg font-medium tracking-wide uppercase">
        {i18n.t.touchTest}
      </span>
      <span class="mt-2 block text-7xl font-bold tabular-nums">{taps}</span>
      <span class="text-ink-muted mt-1 block text-base">{i18n.t.taps}</span>
    </button>

    {#if taps > 0}
      <button
        type="button"
        onclick={() => (taps = 0)}
        class="border-border text-ink-muted rounded-xl border px-6 py-2.5 text-base active:scale-95"
      >
        {i18n.t.reset}
      </button>
    {/if}
  </section>

  <footer
    class="border-border-subtle text-ink-muted flex items-center justify-between border-t pt-6 text-sm"
  >
    <div>
      <span>{i18n.t.status.resolution}:</span>
      <strong class="text-ink ml-2">{viewport}</strong>
    </div>
    <div>
      <span>{i18n.t.status.protocol}:</span>
      <strong class="text-ink ml-2">{protocol}</strong>
    </div>
  </footer>

  {#if kiosk.isScreensaverActive}
    <button
      type="button"
      transition:fade={{ duration: 300 }}
      onclick={() => kiosk.wake()}
      class="bg-canvas/95 absolute inset-0 z-50 flex flex-col items-center justify-center text-center"
    >
      <p class="text-accent text-sm font-semibold tracking-widest uppercase">
        {i18n.t.screensaver.subtitle}
      </p>
      <p class="text-ink mt-4 text-5xl font-bold">{i18n.t.screensaver.title}</p>
    </button>
  {/if}
</main>
