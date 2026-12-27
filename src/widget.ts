import {
  activity,
  fitLine,
  recent,
  threadSummary,
  unreadCount,
  unreadMark,
} from "./inbox.ts";
import type { Message } from "./reader.ts";
import type { DM } from "./setup.ts";
import { AuthError } from "./slack.ts";
import { priorities, todaySnapshot, type Pin } from "./today.ts";
import { facePng } from "./pixel.ts";

function clean(m: Message) {
  if (m.files?.length || m.text === "[Voice message]")
    return "Voice message or file";
  return (
    m.text
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&")
      .replace(/<@[A-Z0-9]+(?:\|[^>]*)?>/g, "")
      .replace(/<(?:https?|mailto):[^>]+>|https?:\/\/\S+/gi, "[link]")
      .replace(/xox[a-z]-[\w-]+/gi, "[hidden]")
      .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
      .trim() || "Conversation"
  );
}

type Source = {
  items: () => Message[];
  name: () => string;
  seen: ReadonlyMap<string, string>;
  latest: (root: Message) => Message | undefined;
};

export function recentChats(source: Source, previews: boolean) {
  const items = source.items();
  const rows = recent(items)
    .slice(0, 3)
    .map((root) => {
      const mark = unreadMark(root, source.seen.get(root.ts));
      let title = clean(root);
      let detail = "";
      if (previews) {
        const last = source.latest(root);
        const summary = threadSummary(root, last);
        if (summary) title = summary;
        if (activity(root) === root.ts && !root.replies)
          detail =
            root.who === "You" ? "Awaiting reply" : summary ? clean(root) : "";
        else if (last && last.ts === activity(root) && last.who !== "Other")
          detail = (last.who === "You" ? "You · " : "") + clean(last);
        else detail = "Open to read reply";
      }
      return { mark, title, detail };
    });
  // Match Home, including unread conversations beyond the three previews.
  const count = unreadCount(items, source.seen);
  const status = count
    ? (count > 99 ? "99+" : String(count).padStart(2, "0")) + " NEW"
    : "ALL READ";
  const name = source.name();
  function heading(width: number) {
    return items.length
      ? fitLine(name, width - 136) + "  //  " + status
      : fitLine(name, width);
  }
  function format(width: number) {
    if (!rows.length) return "No conversations";
    const chats = rows.map(
      ({ mark, title, detail }) =>
        mark +
        fitLine(title, width - 32) +
        (detail ? "\n     " + fitLine(detail, width - 32) : ""),
    );
    return (previews ? "" : "\n") + chats.join("\n\n");
  }
  return {
    dotsRecent: format(332),
    dotsExpanded: format(556),
    dotsHeading: heading(300),
    dotsWideHeading: items.length
      ? heading(264) + "     Open Dots to choose a chat"
      : heading(524),
  };
}

type WidgetBridge = {
  setLocalStorage(key: string, value: string): Promise<boolean>;
};
const pref = "dots.dashboard.enabled";
const off = "Open Dots to enable";
const cleared = {
  dotsRecent: off,
  dotsExpanded: off,
  dotsHeading: "Dots",
  dotsWideHeading: "Dots",
};

// Preview reads never populate the reader, move its cursor or mark a chat read.
export function dashboard(
  source: Source & {
    icon: string;
    session: () => DM | undefined;
    revoked: (error: AuthError) => void;
    changed?: () => void;
    pins?: () => Pin[];
  },
) {
  const toggle = document.querySelector<HTMLInputElement>("#dashboard")!;
  const details =
    document.querySelector<HTMLInputElement>("#dashboardPreviews")!;
  const option = document.getElementById("previewOption")!;
  const today = document.querySelector<HTMLInputElement>("#dashboardToday")!;
  const contextual = () => toggle.checked && details.checked && today.checked;
  const status = document.getElementById("dashboardStatus")!;
  const cache = new Map<string, Message>();
  const written = new Map<string, string>();
  let bridge: WidgetBridge | undefined;
  let iconSaved = "";
  let last = "",
    pending = "",
    revision = 0,
    generation = 0;
  let writes = Promise.resolve();
  function latest(root: Message) {
    const known = source.latest(root);
    return known?.ts === root.latest ? known : cache.get(root.ts);
  }
  function focus(now = Date.now()) {
    return priorities(
      source.items(),
      latest,
      source.pins?.() ?? [],
      contextual(),
      now,
    );
  }
  function sync(clear = false) {
    if (!toggle.checked && !clear) return;
    const active = !clear && contextual() ? focus() : undefined;
    const value = clear
      ? cleared
      : active
        ? todaySnapshot(
            source.name(),
            source.items(),
            source.seen,
            active,
            clean,
          )
        : recentChats({ ...source, latest }, details.checked);
    const icon = active
      ? facePng(
          active[0]?.answer?.card?.kind === "change"
            ? "change"
            : active.length
              ? "ready"
              : "calm",
        )
      : source.icon;
    const key = JSON.stringify(value) + icon;
    if (key === (pending || last)) return;
    pending = key;
    if (!bridge) return;
    const id = ++revision;
    status.textContent = "Updating Dashboard…";
    writes = writes.then(async () => {
      if (id !== revision) return;
      // A failure on one layout must not prevent clearing the other.
      // Skip unchanged fields and retry only failed local clears. Never
      // repeat a Slack request or let an older snapshot replace a newer one.
      let ok = false;
      for (let pass = 0; !ok && pass < (clear ? 2 : 1); pass++) {
        ok = true;
        for (const [name, text] of Object.entries(value)) {
          if (id !== revision) return;
          if (written.get(name) === text) continue;
          if (await bridge!.setLocalStorage(name, text).catch(() => false))
            written.set(name, text);
          else {
            written.delete(name);
            ok = false;
          }
        }
      }
      if (iconSaved !== icon && id === revision)
        iconSaved = (await bridge!
          .setLocalStorage("dotsIcon", icon)
          .catch(() => false))
          ? icon
          : "";
      last = ok ? key : "";
      if (id !== revision) return;
      pending = "";
      status.textContent = !ok
        ? "Could not update both layouts. Remove Dots from Dashboard to hide old text."
        : clear
          ? "Preview cleared. The Dashboard may take a refresh to update."
          : iconSaved
            ? "Saved. Add Dots to your Dashboard in the Even app."
            : "Saved. Icon unavailable.";
    });
  }
  async function refresh(visible: Message[] = []) {
    const dm = source.session();
    if (!dm) return;
    const roots =
      toggle.checked && details.checked
        ? recent(source.items()).slice(0, contextual() ? 15 : 3)
        : [];
    for (const item of source.items())
      if (
        source.pins?.().some((p) => p.ts === item.ts) &&
        !roots.includes(item)
      )
        roots.push(item);
    for (const item of visible)
      if (!roots.some((m) => m.ts === item.ts)) roots.push(item);
    if (!roots.length) return;
    const id = ++generation;
    for (const ts of cache.keys())
      if (!roots.some((m) => m.ts === ts)) cache.delete(ts);
    for (const root of roots) {
      if (
        !root.latest ||
        root.latest === root.ts ||
        latest(root)?.ts === root.latest
      )
        continue;
      const ts = root.latest;
      try {
        const page = await dm.history(root.ts, "", ts, true);
        if (id !== generation || dm !== source.session()) return;
        const reply = page.messages.find(
          (m: Message) => m.ts === ts && m.who !== "Other",
        );
        if (reply) {
          cache.set(root.ts, reply);
          source.changed?.();
        }
      } catch (error) {
        if (id !== generation) return;
        if (error instanceof AuthError) return source.revoked(error);
        break;
      }
    }
    sync();
  }
  toggle.onchange =
    details.onchange =
    today.onchange =
      (e) => {
        generation++;
        cache.clear();
        option.hidden = !toggle.checked;
        if (e?.target === today && today.checked) details.checked = true;
        if (!toggle.checked) details.checked = false;
        if (!details.checked) today.checked = false;
        try {
          if (toggle.checked)
            localStorage.setItem(
              pref,
              contextual() ? "3" : details.checked ? "2" : "1",
            );
          else localStorage.removeItem(pref);
        } catch {
          /* The current session can still update the preview. */
        }
        sync(!toggle.checked);
        source.changed?.();
        if (details.checked) void refresh();
      };
  return {
    connect(sdk: WidgetBridge) {
      bridge = sdk;
      toggle.disabled = false;
      const clear = pending === JSON.stringify(cleared) + source.icon;
      pending = "";
      sync(clear);
    },
    reset(restored = false) {
      generation++;
      cache.clear();
      let saved = toggle.checked ? "1" : "";
      try {
        saved = localStorage.getItem(pref) || saved;
        if (!restored) localStorage.removeItem(pref);
      } catch {
        /* No saved preference. */
      }
      toggle.checked = restored && !!saved;
      details.checked = restored && (saved === "2" || saved === "3");
      today.checked = restored && saved === "3";
      option.hidden = !toggle.checked;
      status.textContent = "";
      if (saved && !restored) sync(true);
    },
    enabled: () => toggle.checked,
    pause: () => {
      generation++;
    },
    contextual,
    focus,
    latest,
    sync,
    refresh,
  };
}
