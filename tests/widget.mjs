import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recentTitles } from "../src/widget.ts";

const json = (name) =>
  JSON.parse(readFileSync("public/widget/" + name + ".json", "utf8"));
const savedAt = new Date(2026, 11, 18, 10, 24);
test("the Dashboard displays only the three most recently active titles", () => {
  const roots = [
    { ts: "1.0", text: "<@U123> Packing list", latest: "6.0" },
    { ts: "2.0", text: "Older private message" },
    { ts: "3.0", text: "Weekend plans" },
    { ts: "4.0", text: "Lunch\nideas" },
  ];
  const snapshot = recentTitles(roots, savedAt);
  assert.equal(snapshot, json("fixture").config.recent);
  assert.equal(roots[0].ts, "1.0");
  assert.match(recentTitles([], savedAt), /No conversations/);
});
test("a preview clips long lines and omits raw links, mentions, tokens and file descriptions", () => {
  const value = recentTitles(
    [
      {
        ts: "1.0",
        text: "<https://example.org/private|hidden> xoxp-synthetic",
      },
      { ts: "2.0", text: "file description", files: ["F1"] },
      { ts: "3.0", text: "<@U123> " + "文".repeat(400) },
    ],
    savedAt,
  );
  assert.doesNotMatch(
    value,
    /example|private|xoxp|synthetic|description|U123|F1/,
  );
  assert.match(value, /…/);
  assert(value.split("\n").length <= 9);
  assert(Buffer.byteLength(value) <= 512);
});
test("widget text comes only from SDK storage and its request has no parameter mappings", () => {
  const m = json("manifest");
  const layout = json("layout");
  assert.deepEqual(m.config, {
    recent: {
      type: "string",
      source: { localStorage: "dotsRecent" },
      required: true,
    },
  });
  assert.deepEqual(m.bindings, { titles: { from: "config.recent" } });
  assert.equal(m.data.endpoint, "https://slack.com/api/api.test");
  assert.deepEqual(m.data.request, { method: "GET", url: m.data.endpoint });
  assert(m.data.interval >= 60);
  assert.equal(m.interval.seconds, m.data.interval);
  for (const [view, width] of [
    ["card", 352],
    ["expanded", 576],
  ]) {
    const config = layout[view];
    assert.equal(config.containerTotalNum, 1);
    const box = config.textObject[0];
    assert.equal(box.containerName, "titles");
    assert(box.xPosition + box.width <= width);
    assert(box.yPosition + box.height <= 288);
    assert(box.height >= 9 * 28);
  }
});
