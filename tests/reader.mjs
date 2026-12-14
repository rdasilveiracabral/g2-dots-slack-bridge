import { test } from "node:test";
import assert from "node:assert/strict";
import { merge, pages } from "../src/reader.ts";
test("paging preserves long tokens, unicode and paragraphs", () => {
  const token = "M".repeat(300);
  const text = "Trip\n\n東京 🌱\n" + token;
  const p = pages(text);
  assert(p.length > 1);
  assert(p.every((page) => page.split("\n").length <= 6));
  assert.equal(p.join("").replaceAll("\n", ""), text.replaceAll("\n", ""));
  assert.equal(
    pages("<@U1> &amp; <https://example.com|label>")[0],
    "@member & label",
  );
});
test("merge by Slack timestamp preserves order and updates replies", () => {
  const older = { ts: "1.1234" },
    newer = { ts: "1.1235" };
  assert.deepEqual(merge([newer], [{ ...newer, replies: 2 }, older]), [
    older,
    { ...newer, replies: 2 },
  ]);
});
