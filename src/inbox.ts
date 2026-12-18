import type { Message } from "./reader";
export function activity(m: Message) {
  return m.latest || m.ts;
}
export function recent(items: Message[]) {
  return [...items].sort((a, b) => Number(activity(b)) - Number(activity(a)));
}
export function title(m: Message) {
  const text = m.text
    .replace(/^<@[A-Z0-9]+>\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(text || "Conversation")
    .slice(0, 23)
    .join("");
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
export function unreadMark(m: Message, seen?: string) {
  return unread(m, seen) ? "● " : "   ";
}
