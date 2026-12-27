import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displayMessage,
  outgoing,
  instruction,
  todayInstruction,
} from "../replies.mjs";
import {
  latestAnswer,
  priorities,
  todaySnapshot,
  pinFor,
} from "../src/today.ts";
import { savedPins } from "../src/pins.ts";
import { foregroundPoll } from "../src/poll.ts";
import { RateLimitError } from "../src/slack.ts";

const start = "2026-12-25T11:30:00+01:00";
const end = "2026-12-25T13:30:00+01:00";
const now = Date.parse("2026-12-25T11:00:00Z");
const headline = "Gate changed to A08";
const detail = "Boarding 12:35 CET. Route from Zurich, previously B17.";
const line =
  "G2 Card: flight | " +
  start +
  " | " +
  end +
  " | " +
  headline +
  " | " +
  detail;
const raw =
  "Go now.\n*G2 Card:* flight | " +
  start +
  " | " +
  end +
  " | " +
  headline +
  " | " +
  detail +
  "\nG2 Summary: Flight to Amsterdam\nG2 Replies: Where? | Gate | Train";
const recognized = displayMessage(raw, "Dot");
const message = (minutes, kind) => ({
  ...recognized,
  ts: String(now / 1000 + minutes * 60) + ".000001",
  who: "Dot",
  card: { ...recognized.card, kind },
});
const flight = message(-15, "flight");
const briefing = message(-60, "briefing");
const change = message(-2, "change");
const priority = (items, pins = [], time = now, on = true) =>
  priorities(items, () => undefined, pins, on, time);
test("only confirmed assistant data becomes a timed action, preserving reply drafts", () => {
  assert.equal(recognized.text, "Go now.");
  assert.deepEqual(
    displayMessage(raw.replace(start, new Date(start).toISOString()), "Dot"),
    recognized,
  );
  assert.deepEqual(recognized.card, {
    kind: "flight",
    headline,
    detail,
    start: Date.parse(start),
    end: Date.parse(end),
  });
  assert.deepEqual(recognized.suggestions, ["Where?", "Gate", "Train"]);
  assert.equal(recognized.summary, "Flight to Amsterdam");
  for (const who of ["Other", "You"])
    assert.deepEqual(displayMessage(raw, who), { text: raw });
  const blocks = [{ type: "section", text: { type: "mrkdwn", text: raw } }];
  assert.deepEqual(displayMessage("fallback", "Dot", blocks), recognized);
  assert.equal(
    latestAnswer({ ...flight, latest: change.ts, replies: 1 }, flight),
    undefined,
  );
  assert.equal(
    latestAnswer(
      { ...flight, latest: change.ts, replies: 1 },
      { ...change, who: "Other" },
    ),
    undefined,
  );
});
test("reject malformed, unzoned, too long, or unsafe cards without hiding the answer", () => {
  for (const invalid of [
    line.replace(start, "2026-12-25T11:30"),
    line.replace(start, end),
    line.replace(end, "2026-12-28T00:00Z"),
    line.replace(start, "2026-02-30T10:15Z"),
    line.replace("flight", "exec"),
    line + " | extra",
    ...[
      "/invite",
      "<@U1>",
      "xoxp-fake",
      "@here",
      "https://example.org",
      "\u202eabc",
      "a".repeat(120),
    ].map((a) => line.replace(headline, a)),
  ])
    assert.deepEqual(displayMessage("Read me.\n" + invalid, "Dot"), {
      text: "Read me.",
    });
});
test("outbound prompts opt in and old prompts still disappear from the reader", () => {
  for (const [ask, today, suffix] of [
    [false, true, ""],
    [true, false, instruction],
    [true, true, todayInstruction],
  ]) {
    const text = outgoing("Test", ask, today);
    assert.equal(text, suffix ? "Test\n\n" + suffix : "Test");
    assert.equal(displayMessage(text, "You").text, "Test");
  }
  assert.equal(
    displayMessage(
      "Old text\n\n" + instruction.split("\n").slice(1).join("\n"),
      "You",
    ).text,
    "Old text",
  );
});
test("changes preempt a flight, an approaching task moves up, a newer briefing supersedes yesterday", () => {
  const old = message(-120, "briefing");
  const pin = pinFor(old, old);
  const urgent = message(-30, "task");
  urgent.card.end = now + 1000;
  const items = [old, flight, briefing, change, urgent];
  const ranked = priority(items, [pin]);
  assert.deepEqual(
    ranked.map((f) => f.root),
    [change, urgent, flight, briefing],
  );
  assert.equal(ranked.at(-1).pinned, true);
  assert.deepEqual(
    priority(items, [pin], now, false).map((f) => f.root),
    [briefing],
  );
  assert.deepEqual(priority(items, [], Date.parse(start) - 1), []);
  assert.deepEqual(priority(items, [], Date.parse(end)), []);
  assert.equal(priority([urgent], [], urgent.card.end).length, 0);
  const newer = message(-10, "briefing");
  newer.card.end = now - 1;
  assert.deepEqual(priority([newer, briefing], [pin]), []);
});
test("a flight expires, unrelated chat activity cannot displace a manual pin", () => {
  const note = { ts: "2.0", text: "Meeting", who: "You" };
  const flightPin = pinFor(flight, flight);
  assert.equal(flightPin.until, flight.card.end);
  const pins = [pinFor(note), flightPin];
  const items = [
    note,
    flight,
    { ts: "1893253561.0", who: "You", text: "Lunch" },
  ];
  assert.deepEqual(
    priority(items, pins).map((f) => f.root),
    [flight, note],
  );
  assert.deepEqual(
    priority(items, pins, flight.card.end).map((f) => f.root),
    [note],
  );
});
test("Today fits the two independent widths, timestamps the source and never marks it read", () => {
  const items = [flight, briefing];
  const seen = new Map();
  const value = todaySnapshot(
    "Ada",
    items,
    seen,
    priority(items),
    (m) => m.text,
    now,
  );
  assert.equal(value.dotsHeading, "Ada  //  TODAY");
  assert.match(value.dotsRecent, /Gate changed.*Updated .*Dec.*Next/s);
  assert.doesNotMatch(value.dotsRecent, /B17/);
  assert.match(value.dotsExpanded, /previously B17/);
  for (const text of [value.dotsRecent, value.dotsExpanded]) {
    assert.ok(Buffer.byteLength(text) <= 512);
    assert.ok(text.split("\n").length <= 8);
    assert.doesNotMatch(text, /xoxp|G2 Card/);
  }
  assert.equal(seen.size, 0);
  assert.doesNotMatch(
    todaySnapshot("Ada", items, seen, [], (m) => m.text, now).dotsExpanded,
    /Gate changed/,
  );
});
test("pins contain only a reference and expiry, never cross accounts and respect memory-only mode", (t) => {
  const store = new Map();
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      setItem: (k, v) => store.set(k, v),
      getItem: (k) => store.get(k),
      removeItem: (k) => store.delete(k),
    },
  });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, "localStorage", old);
    else delete globalThis.localStorage;
  });
  const pins = savedPins();
  pins.reset(false, false);
  pins.change(pinFor(briefing, briefing), false);
  assert.equal(store.size, 0);
  pins.reset(false, true);
  assert.deepEqual(pins.get(), []);
  const pin = { ...pinFor(flight, flight), until: Date.now() + 3600000 };
  pins.change(pin, false);
  assert.doesNotMatch(store.get("dots.pins"), /Gate|Zurich|Boarding/);
  pins.reset(true, true);
  assert.deepEqual(pins.get(), [pin]);
  assert.deepEqual(pins.get(pin.until), []);
  pins.change(pin, false);
  pins.reset(false, true);
  assert.deepEqual(pins.get(), []);
  assert.equal(store.size, 0);
});
test("foreground polls pause, never overlap, respect rate limits, and ignore late workspace responses", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let allowed = false,
    calls = 0,
    commits = 0,
    finish;
  const p = foregroundPoll(
    () => allowed,
    async (valid) => {
      calls++;
      if (calls === 1) throw new RateLimitError(45000);
      await new Promise((r) => {
        finish = r;
      });
      if (valid()) commits++;
    },
  );
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await Promise.resolve();
    await Promise.resolve();
  };
  p.start(0);
  await tick(0);
  assert.equal(calls, 0);
  allowed = true;
  await tick(2000);
  assert.equal(calls, 1);
  await tick(44999);
  assert.equal(calls, 1);
  await tick(1);
  assert.equal(calls, 2);
  await tick(60000);
  assert.equal(calls, 2);
  p.stop();
  finish();
  await tick(0);
  assert.equal(commits, 0);
  p.start(0);
  await tick(0);
  finish();
  await tick(0);
  assert.equal(commits, 1);
  p.stop();
  await tick(100000);
  assert.equal(calls, 3);
});
