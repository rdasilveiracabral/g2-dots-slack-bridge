import type { Pin } from "./today.ts";
const key = "dots.pins";
export function savedPins() {
  let pins: Pin[] = [];
  let persist = false;
  function save() {
    try {
      if (persist && pins.length)
        localStorage.setItem(key, JSON.stringify(pins));
      else localStorage.removeItem(key);
    } catch {
      /* Session only. */
    }
  }
  function get(now = Date.now()) {
    const current = pins.filter((p) => !p.until || p.until > now);
    if (current.length !== pins.length) {
      pins = current;
      save();
    }
    return pins;
  }
  function clear() {
    pins = [];
    save();
  }
  return {
    reset(restored: boolean, remembered: boolean) {
      persist = remembered;
      pins = [];
      if (!restored) return clear();
      try {
        const list = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(list))
          pins = list
            .filter(
              (p) =>
                p &&
                /^\d+\.\d+$/.test(p.ts) &&
                ["thread", "flight", "briefing"].includes(p.kind) &&
                (p.kind !== "flight" || Number.isFinite(p.until)),
            )
            .slice(0, 3);
      } catch {
        clear();
      }
    },
    change(pin: Pin, remove: boolean) {
      get();
      pins = pins.filter(
        (p) =>
          p.ts !== pin.ts &&
          !(pin.kind === "briefing" && p.kind === "briefing"),
      );
      if (!remove) pins.unshift(pin);
      pins = pins.slice(0, 3);
      save();
    },
    get,
    clear,
  };
}
