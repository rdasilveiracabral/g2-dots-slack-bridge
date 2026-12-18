import { activity, recent, unreadMark } from "./inbox.ts";
import type { Message } from "./reader.ts";
import type { DM } from "./setup.ts";
import { AuthError } from "./slack.ts";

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

// Leave space for the unread dot, indentation and ellipsis. Cap each
// line at 74 UTF-8 bytes so even six lines of wide text fit in 512 bytes.
function clip(text: string, width: number) {
  let line = "",
    bytes = 0;
  for (const c of text) {
    if (!/[ -~]/.test(c)) width -= 26;
    else if (/[MW@%mw]/.test(c)) width -= 21;
    else if (/[ il.,!]/.test(c)) width -= 7;
    else if (/[a-z0-9]/.test(c)) width -= 12;
    else width -= 15;
    bytes += c.length > 1 ? 4 : c <= "\x7f" ? 1 : c <= "\u07ff" ? 2 : 3;
    if (width < 0 || bytes > 71) {
      // Avoid a half-word when the cut is just after a space.
      const end = c === " " ? line : line.replace(/ \S{1,5}$/, "");
      return end.trimEnd().replace(/[.,]+$/, "") + "…";
    }
    line += c;
  }
  return line;
}

type Source = {
  items: () => Message[];
  name: () => string;
  seen: ReadonlyMap<string, string>;
  latest: (root: Message) => Message | undefined;
};

export function recentChats(
  source: Source,
  previews: boolean,
  now = new Date(),
) {
  const rows = recent(source.items())
    .slice(0, 3)
    .map((root) => {
      const mark = unreadMark(root, source.seen.get(root.ts));
      const title = clean(root);
      let detail = "";
      if (previews) {
        const last = source.latest(root);
        if (activity(root) === root.ts && !root.replies)
          detail = root.who === "You" ? "Awaiting reply" : "";
        else if (last && last.ts === activity(root) && last.who !== "Other")
          detail = (last.who === "You" ? "You · " : "") + clean(last);
        else detail = "Open to read reply";
      }
      return { mark, title, detail };
    });
  const time = now.toTimeString().slice(0, 5);
  function format(width: number) {
    const name = clip(source.name(), width - 100);
    const title = name + "   /   RECENT";
    const chats = rows.map(
      ({ mark, title, detail }) =>
        mark +
        clip(title, width) +
        (detail ? "\n     " + clip(detail, width - 10) : ""),
    );
    if (!chats.length) return title + "\n\nNo conversations\n\nSaved " + time;
    if (!previews) return [title, ...chats, "Saved " + time].join("\n\n");
    return name + "   /   " + time + "\n" + chats.join("\n\n");
  }
  return { dotsRecent: format(246), dotsExpanded: format(452) };
}

type WidgetBridge = {
  setLocalStorage(key: string, value: string): Promise<boolean>;
};
const pref = "dots.dashboard.enabled";
const off = "Open Dots to enable";
const cleared = { dotsRecent: off, dotsExpanded: off };

// Preview reads never populate the reader, move its cursor or mark a chat read.
export function dashboard(
  source: Source & {
    icon: string;
    session: () => DM | undefined;
    revoked: (error: AuthError) => void;
  },
) {
  const toggle = document.querySelector<HTMLInputElement>("#dashboard")!;
  const details =
    document.querySelector<HTMLInputElement>("#dashboardPreviews")!;
  const option = document.getElementById("previewOption")!;
  const status = document.getElementById("dashboardStatus")!;
  const cache = new Map<string, Message>();
  let bridge: WidgetBridge | undefined;
  let iconSaved = false;
  let last = "",
    pending = "",
    revision = 0,
    generation = 0;
  let writes = Promise.resolve();
  function latest(root: Message) {
    const known = source.latest(root);
    return known?.ts === root.latest ? known : cache.get(root.ts);
  }
  function sync(clear = false) {
    if (!toggle.checked && !clear) return;
    const value = clear
      ? cleared
      : recentChats({ ...source, latest }, details.checked);
    const key = JSON.stringify(value);
    if (key === (pending || last)) return;
    pending = key;
    if (!bridge) return;
    const id = ++revision;
    status.textContent = "Updating Dashboard…";
    writes = writes.then(async () => {
      if (id !== revision) return;
      // A failure on one layout must not prevent clearing the other.
      let ok = true;
      for (const [name, text] of Object.entries(value)) {
        if (id !== revision) return;
        if (!(await bridge!.setLocalStorage(name, text).catch(() => false)))
          ok = false;
      }
      if (!clear && !iconSaved && id === revision)
        iconSaved = await bridge!
          .setLocalStorage("dotsIcon", source.icon)
          .catch(() => false);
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
  async function refresh() {
    const dm = source.session();
    if (!dm || !toggle.checked || !details.checked) return;
    const id = ++generation;
    const roots = recent(source.items()).slice(0, 3);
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
        if (id !== generation) return;
        const reply = page.messages.find(
          (m: Message) => m.ts === ts && m.who !== "Other",
        );
        if (reply) cache.set(root.ts, reply);
      } catch (error) {
        if (id !== generation) return;
        if (error instanceof AuthError) return source.revoked(error);
        break;
      }
    }
    sync();
  }
  toggle.onchange = details.onchange = () => {
    generation++;
    cache.clear();
    option.hidden = !toggle.checked;
    if (!toggle.checked) details.checked = false;
    try {
      if (toggle.checked)
        localStorage.setItem(pref, details.checked ? "2" : "1");
      else localStorage.removeItem(pref);
    } catch {
      /* The current session can still update the preview. */
    }
    sync(!toggle.checked);
    if (details.checked) void refresh();
  };
  return {
    connect(sdk: WidgetBridge) {
      bridge = sdk;
      toggle.disabled = false;
      const clear = pending === JSON.stringify(cleared);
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
      details.checked = restored && saved === "2";
      option.hidden = !toggle.checked;
      status.textContent = "";
      if (saved && !restored) sync(true);
    },
    sync,
    refresh,
  };
}
