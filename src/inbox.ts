import type { Message } from "./reader";
export function activity(m: Message) {
  return m.latest || m.ts;
}
// conversations.history can lag behind a thread we just read. Keep the
// newest known activity for the inbox, Dashboard and Awaiting reply list.
export function updateActivity(parent: Message, messages?: Message[]) {
  const last = messages?.at(-1);
  if (!messages || !last || Number(last.ts) <= Number(activity(parent))) return;
  parent.latest = last.ts;
  parent.replies = Math.max(1, parent.replies || 0, messages.length - 1);
}
export function recent(items: Message[]) {
  return [...items].sort((a, b) => Number(activity(b)) - Number(activity(a)));
}
export function threadSummary(root: Message, latest?: Message) {
  const answer = activity(root) === root.ts && !root.replies ? root : latest;
  return answer?.who === "Dot" && answer.ts === activity(root)
    ? answer.summary
    : undefined;
}
export function localTime(ts: string, now = new Date()) {
  const time = new Date(Number(ts) * 1000);
  const day =
    time.toDateString() === now.toDateString()
      ? ""
      : time.toLocaleDateString([], { month: "short", day: "numeric" }) + " ";
  return (
    day + time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );
}
export function title(m: Message) {
  // Each voice post has the same Slack comment. Distinguish takes without
  // keeping the wearer's captions or exposing them in the conversation list.
  if (m.who === "You" && m.text === "[Voice message]")
    return "Voice · " + localTime(m.ts);
  const text = m.text
    .replace(/^<@[A-Z0-9]+>\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  return text || "Conversation";
}
export function age(ts: string, now = Date.now()) {
  const min = Math.max(0, Math.floor((now / 1000 - Number(ts)) / 60));
  return min < 1
    ? "now"
    : min < 60
      ? min + "m"
      : min < 1440
        ? Math.floor(min / 60) + "h"
        : Math.floor(min / 1440) + "d";
}
export function awaiting(m: Message, last?: Message) {
  return m.replies
    ? last?.ts === activity(m) && last.who === "You"
    : m.who === "You";
}
export function unread(m: Message, seen?: string) {
  return seen
    ? Number(activity(m)) > Number(seen)
    : m.who === "Dot" || !!m.replies;
}
export function unreadCount(
  items: Message[],
  seen: ReadonlyMap<string, string>,
) {
  return items.filter((m) => unread(m, seen.get(m.ts))).length;
}
export function unreadMark(m: Message, seen?: string) {
  return unread(m, seen) ? "● " : "   ";
}

// The Dashboard and conversation rows use a proportional 20px font. Fit
// the original text separately for each width, including the ellipsis.
function advance(c: string) {
  if (!/[ -~]/.test(c)) return 24;
  if (/[ ilI!.,:;'|]/.test(c)) return 5;
  if (/[ftjr()]/.test(c)) return 7;
  if (/[mwMW@%]/.test(c)) return 17;
  return /[A-Z]/.test(c) ? 13 : 10.5;
}
export function fitLine(text: string, width: number) {
  let result = "",
    bytes = 0;
  for (const c of text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")) {
    bytes += c.length > 1 ? 4 : c <= "\x7f" ? 1 : c <= "\u07ff" ? 2 : 3;
    // Six lines plus unread marks and indents must fit in 512 UTF-8 bytes.
    if (width < advance(c) || bytes > 76) {
      const chars = Array.from(result);
      while (chars.length && width < 18) width += advance(chars.pop()!);
      const prefix = chars.join("");
      // Back up over a short fragment, but keep whole words at the boundary.
      const end = /\s/u.test(text[prefix.length] || "")
        ? prefix
        : prefix.replace(/ \S{1,5}$/u, "");
      return end.trimEnd().replace(/[.,]+$/, "") + "…";
    }
    width -= advance(c);
    result += c;
  }
  return result;
}
