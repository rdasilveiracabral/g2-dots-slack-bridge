import { activity, fitLine, recent, unreadCount } from "./inbox.ts";
import type { Message } from "./reader.ts";

export type Pin = {
  ts: string;
  kind: "briefing" | "thread" | "flight";
  until?: number;
};
export type Focus = {
  root: Message;
  answer?: Message;
  pinned: boolean;
  pin?: Pin;
};
export function latestAnswer(root: Message, last?: Message) {
  const m = root.replies || root.latest ? last : root;
  return m?.who === "Dot" && m.ts === activity(root) ? m : undefined;
}

// Only a verified assistant message can supply a card. A newer briefing
// replaces the previous day's even when the new one has already expired.
export function priorities(
  items: Message[],
  latest: (m: Message) => Message | undefined,
  pins: Pin[],
  today: boolean,
  now = Date.now(),
) {
  let briefing = false;
  const active: (Focus & { score: number; deadline: number })[] = [];
  for (const root of recent(items)) {
    const answer = latestAnswer(root, latest(root));
    const card = answer?.card;
    const started = !!card && card.start <= now;
    const rolling = started && card.kind === "briefing";
    const replaced = rolling && briefing;
    if (rolling) briefing = true;
    const valid = started && !replaced && card.end > now;
    const pin = pins.find((p) =>
      p.kind === "briefing" ? rolling && !replaced : p.ts === root.ts,
    );
    const pinned =
      !!pin &&
      (pin.kind === "thread" ||
        (pin.kind === "briefing"
          ? valid
          : card
            ? valid
            : (pin.until ?? 0) > now));
    if (!pinned && !(today && valid)) continue;
    const score =
      !today || !valid
        ? 1
        : card.kind === "change"
          ? 6
          : card.end - now <= 3600000
            ? 5
            : card.kind === "flight"
              ? 4
              : pinned
                ? 3
                : card.kind === "task"
                  ? 2
                  : 1;
    active.push({
      root,
      answer,
      pinned,
      pin,
      score,
      deadline: card?.end ?? Infinity,
    });
  }
  return active.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.pinned) - Number(a.pinned) ||
      a.deadline - b.deadline,
  );
}

export function pinFor(root: Message, answer?: Message): Pin {
  const c = answer?.card;
  if (c?.kind === "briefing") return { ts: root.ts, kind: "briefing" };
  if (c?.kind === "flight")
    return { ts: root.ts, kind: "flight", until: c.end };
  return { ts: root.ts, kind: "thread" };
}

function stamp(ts: string) {
  const d = new Date(Number(ts) * 1000);
  return d.toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  });
}
export function todaySnapshot(
  name: string,
  items: Message[],
  seen: ReadonlyMap<string, string>,
  focus: Focus[],
  clean: (m: Message) => string,
  now = Date.now(),
) {
  const count = unreadCount(items, seen);
  const head = fitLine(name, 140) + "  //  TODAY";
  function lines(width: number) {
    const primary = focus[0];
    if (!primary)
      return (
        "No active cards\n\n" +
        (count ? count + " unread · Open Dots" : "Nothing due right now") +
        "\n\nPin a chat from its menu"
      );
    const describe = (f: Focus) => {
      const { root, answer } = f;
      const c = answer?.card;
      if (c && c.start <= now && c.end > now) return [c.headline, c.detail];
      return [
        answer?.summary || clean(root),
        answer && !c && root !== answer ? clean(answer) : "Pinned conversation",
      ];
    };
    const [action, detail] = describe(primary);
    const fit = (s: string) => fitLine(s, width - 8);
    // Unlike a countdown, an explicit date remains honest on a cached widget.
    const prefix = "Updated ";
    const info = stamp(primary.answer?.ts ?? primary.root.ts);
    const first = [fit(action), fit(detail)];
    if (width > 400 && detail.length > 0 && first[1].endsWith("…")) {
      const rest = detail.slice(first[1].length - 1).trimStart();
      first.push(fit(rest));
    }
    first.push("", fit(prefix + info));
    if (focus[1]) first.push("", fit("Next · " + describe(focus[1])[0]));
    return first.join("\n");
  }
  return {
    dotsRecent: lines(332),
    dotsExpanded: lines(556),
    dotsHeading: head,
    dotsWideHeading: head + "     " + (count ? count + " NEW" : "ALL READ"),
  };
}
