import { recent } from "./inbox.ts";
import type { Message } from "./reader.ts";

function shortTitle(m: Message) {
  if (m.files?.length || m.text === "[Voice message]")
    return "Voice message or file";
  const text = m.text
    .replace(/<@[A-Z0-9]+>/g, "")
    .replace(/<https?:[^>]+>|https?:\/\/\S+/gi, "[link]")
    .replace(/xox[a-z]-[\w-]+/gi, "[hidden]")
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim();
  // One line on the 320 px card, including wide characters.
  let line = "",
    width = 0;
  for (const c of text) {
    width += /[ -~]/.test(c) ? (/[MW@%]/.test(c) ? 20 : 14) : 24;
    if (width > 290) return line.trimEnd() + "…";
    line += c;
  }
  return line || "Conversation";
}

export function recentTitles(messages: Message[], now = new Date()) {
  const titles = recent(messages).slice(0, 3).map(shortTitle);
  return [
    "DOTS   /   RECENT",
    ...(titles.length ? titles : ["No conversations"]),
    "Saved " + now.toTimeString().slice(0, 5),
  ].join("\n\n");
}

type WidgetBridge = {
  setLocalStorage(key: string, value: string): Promise<boolean>;
};
const pref = "dots.dashboard.enabled";
const off = "Open Dots to enable";

// Only the three-line preview crosses into Even's widget storage. The
// widget's GET has no parameter mappings and cannot read the Slack token.
export function dashboard(items: () => Message[]) {
  const toggle = document.querySelector<HTMLInputElement>("#dashboard")!;
  const status = document.getElementById("dashboardStatus")!;
  let bridge: WidgetBridge | undefined;
  let last = "",
    pending = "",
    revision = 0;
  let writes = Promise.resolve();
  function sync(clear = false) {
    if (!toggle.checked && !clear) return;
    const value = clear ? off : recentTitles(items());
    if (value === last && !pending) return;
    if (pending === value) return;
    pending = value;
    if (!bridge) return;
    const id = ++revision;
    status.textContent = "Updating Dashboard…";
    writes = writes.then(async () => {
      if (id !== revision) return;
      try {
        if (!(await bridge!.setLocalStorage("dotsRecent", value)))
          throw Error();
        last = value;
        if (id !== revision) return;
        status.textContent = clear
          ? "Preview cleared. The Dashboard may take a refresh to update."
          : "Saved. Add Dots to your Dashboard in the Even app.";
      } catch {
        if (id !== revision) return;
        status.textContent = clear
          ? "Could not clear the preview. Remove the Dots widget from your Dashboard."
          : "Could not save the preview. Reconnect your glasses and try again.";
      } finally {
        if (id === revision) pending = "";
      }
    });
  }
  toggle.onchange = () => {
    try {
      if (toggle.checked) localStorage.setItem(pref, "1");
      else localStorage.removeItem(pref);
    } catch {
      /* The current session can still update the preview. */
    }
    sync(!toggle.checked);
  };
  return {
    connect(sdk: WidgetBridge) {
      bridge = sdk;
      toggle.disabled = false;
      const clear = pending === off;
      pending = "";
      sync(clear);
    },
    reset(restored = false) {
      let wasEnabled = toggle.checked;
      try {
        wasEnabled ||= localStorage.getItem(pref) === "1";
        if (!restored) localStorage.removeItem(pref);
      } catch {
        /* No saved preference. */
      }
      toggle.checked = restored && wasEnabled;
      status.textContent = "";
      if (wasEnabled && !restored) sync(true);
    },
    sync,
  };
}
