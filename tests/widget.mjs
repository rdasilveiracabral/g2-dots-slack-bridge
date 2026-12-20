import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dashboard, recentChats } from "../src/widget.ts";
import { unreadMark } from "../src/inbox.ts";

const json = (name) =>
  JSON.parse(readFileSync("public/widget/" + name + ".json", "utf8"));
const savedAt = new Date(2026, 11, 18, 10, 24);
function bodies(snapshot) {
  return [snapshot.dotsRecent, snapshot.dotsExpanded];
}
test("a delayed preview cannot restore message text after opt-out or disconnect", async (t) => {
  const elements = {
    dashboard: {},
    dashboardPreviews: {},
    previewOption: {},
    dashboardStatus: {},
  };
  globalThis.document = {
    querySelector: (selector) => elements[selector.slice(1)],
    getElementById: (id) => elements[id],
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => "1", setItem() {}, removeItem() {} },
  });
  t.after(() => {
    delete globalThis.document;
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  const saved = new Map();
  let clears = 0;
  const pending = [];
  const dm = { history: () => new Promise((resolve) => pending.push(resolve)) };
  const widget = dashboard({
    ...source(),
    latest: () => undefined,
    session: () => dm,
    revoked: assert.fail,
  });
  widget.connect({
    setLocalStorage: async (key, value) => {
      if (
        key === "dotsRecent" &&
        value === "Open Dots to enable" &&
        ++clears === 1
      )
        return false;
      saved.set(key, value);
      return true;
    },
  });
  widget.reset(true);
  assert.equal(elements.dashboard.checked, true);
  assert.equal(elements.dashboardPreviews.checked, false);
  for (const disconnect of [false, true]) {
    elements.dashboardPreviews.checked = true;
    elements.dashboardPreviews.onchange();
    assert.equal(pending.length, 1);
    if (disconnect) widget.reset();
    else {
      elements.dashboardPreviews.checked = false;
      elements.dashboardPreviews.onchange();
    }
    pending.shift()({
      messages: [{ ts: "6.0", text: "sensitive text", who: "Dot" }],
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(pending.length, 0);
    assert.equal(saved.get("dotsIcon"), json("fixture").config.badge);
    for (const content of [
      saved.get("dotsRecent"),
      saved.get("dotsExpanded"),
    ]) {
      assert.doesNotMatch(content, /sensitive text/);
      if (disconnect) assert.equal(content, "Open Dots to enable");
      else assert.match(content, /Packing list/);
    }
  }
  assert.equal(clears, 2);
  assert.equal(saved.get("dotsHeading"), "Dots");
  assert.equal(saved.get("dotsWideHeading"), "Dots");
  assert.match(elements.dashboardStatus.textContent, /^Preview cleared/);
});
function source() {
  const items = [
    {
      ts: "1.0",
      who: "You",
      text: "<@U123> Packing list",
      latest: "6.0",
      replies: 1,
    },
    { ts: "2.0", who: "Dot", text: "Older private message" },
    { ts: "3.0", who: "You", text: "Weekend plans", latest: "3.5", replies: 1 },
    { ts: "4.0", who: "You", text: "Lunch\nideas" },
  ];
  const answers = new Map([
    [
      "1.0",
      {
        ts: "6.0",
        who: "Dot",
        text: "Take a jacket. Rain after 5. Pack waterproof shoes.",
        summary: "Packing list for a rainy weekend in Zurich",
      },
    ],
    ["3.0", { ts: "3.5", who: "Dot", text: "Hike on Sunday?" }],
  ]);
  return {
    items: () => items,
    name: () => "Ada",
    icon: json("fixture").config.badge,
    seen: new Map(),
    latest: (m) => answers.get(m.ts),
  };
}
test("the Dashboard shows three conversations and uses the inbox read bubbles without marking them read", () => {
  const s = source();
  const { dotsRecent, dotsExpanded, dotsHeading, dotsWideHeading } =
    recentChats(s, true, savedAt);
  assert.deepEqual(
    {
      recent: dotsRecent,
      expanded: dotsExpanded,
      heading: dotsHeading,
      wideHeading: dotsWideHeading,
      badge: s.icon,
    },
    json("fixture").config,
  );
  assert.equal(s.seen.size, 0);
  assert.equal(s.items()[0].ts, "1.0");
  for (const text of [dotsRecent, dotsExpanded]) {
    assert.match(
      text,
      /● Packing list.*Take a jacket.*Lunch ideas.*Awaiting reply.*● Weekend plans.*Hike on Sunday/s,
    );
    assert.doesNotMatch(text, /Older private|● Lunch/);
  }
  assert(dotsExpanded.includes("Packing list for a rainy weekend in Zurich"));
  assert(dotsExpanded.includes("waterproof shoes."));
  assert(!dotsRecent.includes("Zurich"));
  assert(!dotsRecent.includes("waterproof shoes."));
  const m = s.items()[0];
  for (const ts of ["6.0", "5.0"]) {
    s.seen.set(m.ts, ts);
    for (const snapshot of bodies(recentChats(s, true, savedAt)))
      assert(snapshot.startsWith(unreadMark(m, ts) + "Packing list"));
  }
  assert.match(
    recentChats({ ...s, items: () => [] }, true, savedAt).dotsRecent,
    /No conversations/,
  );
});
test("title mode never reads replies, and stale or unknown replies are omitted", () => {
  const s = source();
  const titles = recentChats(
    { ...s, latest: () => assert.fail() },
    false,
    savedAt,
  );
  assert.match(titles.dotsRecent, /● Packing list/);
  assert.doesNotMatch(titles.dotsExpanded, /jacket|Sunday|Zurich/);
  for (const last of [
    { ts: "5.0", who: "Dot" },
    { ts: "6.0", who: "Other" },
  ]) {
    const out = recentChats(
      {
        ...s,
        latest: () => ({ ...last, text: "stale", summary: "stale title" }),
      },
      true,
      savedAt,
    );
    assert.doesNotMatch(out.dotsExpanded, /stale/);
    assert.match(out.dotsRecent, /Open to read reply/);
  }
});
test("both layouts bound long text and omit links, mentions, tokens and file descriptions", () => {
  const s = source();
  const roots = s.items();
  roots[0].text = "&lt;https://example.org/private|hidden&gt; xoxp-synthetic";
  s.latest(roots[0]).text = "<@U123> https://example.org/more xoxp-private";
  roots[2].files = ["F1"];
  Object.assign(s.latest(roots[2]), {
    files: ["F2"],
    text: "file description",
  });
  for (const value of bodies(recentChats(s, true, savedAt))) {
    assert.doesNotMatch(
      value,
      /example|private|xoxp|synthetic|description|U123|F1|F2|Weekend/,
    );
    assert.match(value, /Voice message/);
  }
  for (const c of ["文", "🌱", "M", "i"]) {
    roots.forEach((m, i) =>
      Object.assign(m, {
        text: c.repeat(400),
        files: [],
        latest: String(i + 6) + ".0",
        replies: 1,
      }),
    );
    const long = {
      ...s,
      latest: (m) => ({ ts: m.latest, who: "Dot", text: c.repeat(400) }),
    };
    for (const value of bodies(recentChats(long, true, savedAt))) {
      assert.match(value, /…/);
      assert.equal(value.split("\n").length, 8);
      assert(Buffer.byteLength(value) <= 512);
    }
  }
});
test("both widget views bind local data and the connectivity check has no business parameters", () => {
  const m = json("manifest");
  const layout = json("layout");
  assert.deepEqual(m.data.request, {
    method: "GET",
    url: "https://slack.com/api/api.test",
  });
  assert.equal(m.data.endpoint, m.data.request.url);
  assert(m.data.interval >= 60);
  assert.equal(m.interval.seconds, m.data.interval);
  for (const [view, width, storage] of [
    ["card", 352, "dotsRecent"],
    ["expanded", 576, "dotsExpanded"],
  ]) {
    const config = layout[view];
    assert.equal(config.containerTotalNum, 3);
    const box = config.textObject[0];
    const [prefix, field] = m.bindings[box.containerName].from.split(".");
    assert.equal(prefix, "config");
    assert.deepEqual(m.config[field], {
      type: "string",
      source: { localStorage: storage },
      required: true,
    });
    assert(box.xPosition + box.width <= width);
    assert(box.yPosition + box.height <= 288);
    assert(box.height >= 8 * 28);
    assert.equal(box.width, width - 20);
    const header = config.textObject[1];
    assert.equal(
      m.config[header.containerName].source.localStorage,
      view === "card" ? "dotsHeading" : "dotsWideHeading",
    );
    assert(header.yPosition + header.height <= box.yPosition);
    const image = config.imageObject[0];
    assert(image.xPosition >= header.xPosition + header.width);
    assert(image.yPosition + image.height <= box.yPosition);
    assert(
      image.xPosition + image.width <= width &&
        image.yPosition + image.height <= 288,
    );
    assert.equal(m.bindings[image.containerName].from, "config.badge");
    assert.equal(m.config.badge.source.localStorage, "dotsIcon");
    assert.deepEqual(
      readFileSync("public/widget/" + m.icon),
      readFileSync("icon.png"),
    );
    assert.equal(
      m.defaultData.config.badge,
      readFileSync("icon.png").toString("base64"),
    );
  }
});
