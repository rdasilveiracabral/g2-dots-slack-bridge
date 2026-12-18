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
