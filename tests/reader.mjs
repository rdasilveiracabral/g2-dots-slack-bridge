import { test } from "node:test";
import assert from "node:assert/strict";
import { merge, pages } from "../src/reader.ts";
test("paragraph gaps cannot produce a blank page on the glasses", () => {
  const answer = pages("First" + "\n".repeat(18) + "Second");
  assert.deepEqual(
    answer.map((s) => s.trim()),
    ["First", "Second"],
  );
  assert.deepEqual(pages("\n\n"), ["[No text]"]);
});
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
import { recent, title, unread, awaiting, age } from "../src/inbox.ts";
test("thread activity drives sorting, visited markers and waiting status", () => {
  const first = {
    text: "<@U123> Research Even SDK",
    ts: "1.0",
    replies: 1,
    latest: "9.0",
    who: "You",
  };
  const second = { ts: "2.0", who: "You" };
  assert.equal(recent([second, first])[0], first);
  assert.equal(title(first), "Research Even SDK");
  assert.equal(unread(first, "8.0"), true);
  assert.equal(unread(first, "9.0"), false);
  assert.equal(awaiting(first), false);
  assert.equal(awaiting(first, { ts: "9.0", who: "You" }), true);
  assert.equal(awaiting(first, { ts: "9.0", who: "Dot" }), false);
  assert.equal(awaiting(second), true);
  assert.equal(age("9", 129000), "2m");
});
import { upload, wave } from "../src/audio.ts";
test("phone encodes mono WAV and only posts to the exact Slack origin without credentials", async () => {
  const wav = wave(new Uint8Array(32000));
  assert.equal(wav.byteLength, 32044);
  assert.equal(new DataView(wav).getUint32(24, true), 16000);
  assert.throws(() => wave(new Uint8Array(640002)));
  let calls = 0;
  const request = async (url, opts) => {
    calls++;
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.mode, "no-cors");
    assert.equal(opts.headers, undefined);
    assert.equal(opts.body, wav);
    return Response.json({});
  };
  await upload("https://files.slack.com/upload/v1/fixture", wav, request);
  await assert.rejects(
    upload("https://files.slack.com.fake.example/upload", wav, request),
  );
  await assert.rejects(
    upload(
      "https://files.slack.com/upload/v1/fixture",
      wav,
      async () => new Response("", { status: 403 }),
    ),
  );
  assert.equal(calls, 1);
});
