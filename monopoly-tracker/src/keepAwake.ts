import { useEffect } from "react";

/**
 * Asks the browser to keep the screen on, and returns a function that stops.
 *
 * The browser has the last word. It lets go whenever the page is hidden, and it can say no, on a low
 * battery for one. Then the screen sleeps as usual and the game carries on. We ask again when the page
 * is back in view, and on the next tap or key, because Safari may only agree right after one.
 */
export function keepAwake(): () => void {
  // Missing in older browsers, and on plain http, which is what phones get from `npm run dev:phones`.
  if (!navigator.wakeLock) return () => {};

  let lock: WakeLockSentinel | null = null;
  let asking = false;
  let askAgain = false;
  let stopped = false;

  const ask = async () => {
    if (stopped || document.visibilityState !== "visible" || (lock && !lock.released)) return;
    if (asking) {
      askAgain = true;
      return;
    }
    asking = true;
    askAgain = false;
    try {
      lock = await navigator.wakeLock.request("screen");
      if (stopped) letGo();
    } catch {
      // Refused. The next tap tries again.
    }
    asking = false;
    if (askAgain) void ask();
  };
  const letGo = () => {
    lock?.release().catch(() => {});
    lock = null;
  };
  const onEvent = () => void ask();

  const events = ["visibilitychange", "pointerup", "keydown"];
  events.forEach((name) => document.addEventListener(name, onEvent, true));
  onEvent();
  return () => {
    stopped = true;
    events.forEach((name) => document.removeEventListener(name, onEvent, true));
    letGo();
  };
}

/** Keeps this device's screen on while `on` is true and the page is in view. */
export function useKeepAwake(on: boolean) {
  useEffect(() => (on ? keepAwake() : undefined), [on]);
}
