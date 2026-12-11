const INTERACTION_EVENTS: (keyof WindowEventMap)[] = [
  "pointerdown",
  "pointerup",
  "touchstart",
  "keydown",
];

/**
 * Reactive idle / screensaver controller for unattended museum kiosks.
 * Automatically resets whenever a visitor touches or interacts with the screen.
 */
export function createKioskController(timeoutMs = 5 * 60 * 1000) {
  let isScreensaverActive = $state(false);
  let lastInteractionAt = $state(Date.now());
  let timerId: ReturnType<typeof setTimeout> | undefined;

  function schedule() {
    if (timerId !== undefined) clearTimeout(timerId);
    timerId = setTimeout(() => {
      isScreensaverActive = true;
    }, timeoutMs);
  }

  function wake() {
    isScreensaverActive = false;
    lastInteractionAt = Date.now();
    schedule();
  }

  function start() {
    for (const eventName of INTERACTION_EVENTS) {
      window.addEventListener(eventName, wake, { passive: true });
    }
    schedule();

    return () => {
      if (timerId !== undefined) clearTimeout(timerId);
      for (const eventName of INTERACTION_EVENTS) {
        window.removeEventListener(eventName, wake);
      }
    };
  }

  return {
    get isScreensaverActive() {
      return isScreensaverActive;
    },
    get lastInteractionAt() {
      return lastInteractionAt;
    },
    wake,
    start,
  };
}
