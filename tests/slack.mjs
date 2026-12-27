import { test } from "node:test";
import assert from "node:assert/strict";
import { slackAccount, parseDM, AuthError, dotName } from "../src/slack.ts";
import { displayMessage, escapeSlack, instruction } from "../replies.mjs";

const expected = { team: "T1", host: "example.slack.com" };
const token = "xoxp-synthetic";
const channel = { id: "D1", user: "U2", is_im: true };
const user = { id: "U2", team_id: "T1", deleted: false, name: "Maple" };
test("Dot headers prefer the profile and fall back to a readable handle suffix", async () => {
  assert.equal(
    dotName({
      ...user,
      profile: { display_name: "Marie-Claire" },
      name: "traveler-dot",
    }),
    "Marie-Claire",
  );
  assert.equal(
    dotName({ ...user, profile: { display_name: "@traveler-ada" } }),
    "Ada",
  );
  assert.equal(
    dotName({ ...user, name: "storm-rider-luna" }, "storm-rider"),
    "Luna",
  );
  assert.equal(dotName({ ...user, name: "@traveler-dot" }), "Dot");
  assert.equal(dotName({ ...user, name: "\n\u202eJun\nLee" }), "Jun Lee");
  assert.equal(dotName({ id: "U2", name: "xoxp-secret" }), "Dot");
  assert.equal(dotName({ id: "U2" }), "Dot");
  assert.equal(
    dotName({ ...user, real_name: "Dot", name: "traveler-ada" }),
    "Ada",
  );
  const { dm, responses } = fixture();
  responses["users.info"] = { user: { ...user, name: "traveler-ada" } };
  const selected = await dm();
  assert.equal(selected.dotName, "Ada");
  assert.equal(selected.dot, user.id);
  assert.match(selected.description, /traveler-ada/);
});
const identity = {
  team_id: "T1",
  url: "https://example.slack.com/",
  team: "Example",
  user_id: "U1",
};
const root = "10.000001";
function fixture() {
  const calls = [];
  const responses = {
    "auth.test": identity,
    "conversations.info": { channel },
    "conversations.list": {
      channels: [
        channel,
        { ...channel, user: "U1" },
        { ...channel, is_ext_shared: true },
      ],
      response_metadata: { next_cursor: "next" },
    },
    "users.info": { user },
    "conversations.history": {
      messages: [
        {
          ts: root,
          user: "U1",
          text: "Hi",
          files: [{ id: "F1", url_private: "private-url" }],
        },
      ],
      response_metadata: { next_cursor: "more" },
    },
    "conversations.replies": {
      messages: [
        { ts: root, user: "U1", text: "Hi" },
        { ts: "11.2", thread_ts: "9.0", user: "U2", text: "different thread" },
        { ts: "11.3", thread_ts: root, user: "U3", text: "Other" },
        {
          ts: "11.4",
          thread_ts: root,
          user: "U2",
          text: 'Here\n<quick_replies>["A","B","C"]</quick_replies>',
        },
      ],
    },
    "chat.postMessage": { ts: "11.000001", channel: "D1" },
    "files.getUploadURLExternal": {
      upload_url: "https://files.slack.com/upload/v1/test",
      file_id: "F1",
    },
    "files.completeUploadExternal": {
      files: [{ id: "F1", shares: { private: { D1: [{ ts: "12.0" }] } } }],
    },
  };
  const request = async (url, options) => {
    const method = url.split("/").at(-1);
    const { body } = options;
    assert.equal(options.credentials, "omit");
    if (body instanceof ArrayBuffer) assert.equal(options.mode, "no-cors");
    else assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.method, "POST");
    assert.equal(options.headers, undefined);
    if (body instanceof ArrayBuffer) {
      assert.equal(url, responses["files.getUploadURLExternal"].upload_url);
      calls.push({
        method,
        body: Buffer.from(body.slice(0)),
        raw: new Uint8Array(body),
      });
      if (responses.upload === "opaque")
        return { type: "opaque", status: 0, ok: false };
      return new Response("", { status: responses.upload || 200 });
    }
    assert.equal(url, "https://slack.com/api/" + method);
    assert.equal(body.get("token"), token);
    calls.push({ method, body });
    assert.ok(Object.hasOwn(responses, method));
    const result = responses[method];
    return result instanceof Response
      ? result
      : Response.json({ ok: true, ...result });
  };
  const account = () => slackAccount(token, expected, request);
  const dm = async () => (await account()).connect("D1");
  return { account, dm, calls, responses };
}

test("reopening a voice chat recognizes the WAV without hiding ordinary DM text", async () => {
  const { dm, responses } = fixture();
  const comment = "Please respond to the attached voice message.";
  responses["conversations.history"].messages = [
    {
      ts: root,
      user: "U1",
      files: [{ id: "F1" }],
      text: comment + "\n\n" + instruction,
    },
    { ts: "11.2", user: "U1", text: comment },
    { ts: "11.3", user: "U2", files: [{ id: "F2" }], text: comment },
  ];
  const { messages } = await (await dm()).history();
  assert.deepEqual(
    messages.map((m) => m.text),
    ["[Voice message]", comment, comment],
  );
  assert.deepEqual(messages[0].files, ["F1"]);
});
test("only Slack DM links or conversation IDs are accepted", () => {
  assert.equal(
    parseDM("https://example.slack.com/archives/D1/p123").channel,
    "D1",
  );
  assert.equal(
    parseDM("https://app.slack.com/client/T1/D1/thread/abc").team,
    "T1",
  );
  for (const input of [
    "C1",
    "https://example.slack.com",
    "https://app.slack.com.bad.test/client/T1/D1",
    "https://app.slack.com/client/T1/C1",
    "https://a.slack.com.evil.com/archives/D1",
  ])
    assert.throws(() => parseDM(input));
});
test("discovery lists peers and no messages, accepts manual link and rejects different workspace", async () => {
  const { account, calls } = fixture();
  const a = await account();
  const page = await a.dms();
  assert.deepEqual(page.entries, [{ id: "D1", name: "Maple", user: "U2" }]);
  assert.equal(page.cursor, "next");
  assert.equal(calls[1].body.get("types"), "im");
  await assert.rejects(a.connect("https://app.slack.com/client/T2/D1"));
  await assert.rejects(a.connect("https://wrong.slack.com/archives/D1/p123"));
  const dm = await a.connect("https://app.slack.com/client/T1/D1");
  assert.match(dm.description, /Maple/);
  assert(!calls.some((c) => c.method === "conversations.history"));
  assert(!JSON.stringify(dm).includes(token));
});
test("refuse bot tokens before any network call", async () => {
  await assert.rejects(
    slackAccount("xoxb-synthetic", expected, () => assert.fail()),
    AuthError,
  );
});
for (const [label, method, value] of [
  ["wrong team", "auth.test", { ...identity, team_id: "T2" }],
  [
    "wrong Slack host",
    "auth.test",
    { ...identity, url: "https://other.slack.com/" },
  ],
  ["bot identity", "auth.test", { ...identity, bot_id: "B1" }],
  [
    "archived DM",
    "conversations.info",
    { channel: { ...channel, is_archived: true } },
  ],
  [
    "external DM",
    "conversations.info",
    { channel: { ...channel, is_ext_shared: true } },
  ],
  [
    "wrong conversation",
    "conversations.info",
    { channel: { ...channel, id: "D2" } },
  ],
  ["self", "conversations.info", { channel: { ...channel, user: "U1" } }],
  ["inactive peer", "users.info", { user: { ...user, deleted: true } }],
  ["wrong peer", "users.info", { user: { ...user, id: "U4" } }],
  ["foreign peer", "users.info", { user: { ...user, team_id: "T2" } }],
])
  test("reject " + label, async () => {
    const { dm, responses } = fixture();
    responses[method] = value;
    await assert.rejects(dm());
  });
test("selected DM, paginated history, attachments and edits to the last reply", async () => {
  const { dm, calls } = fixture();
  const d = await dm();
  const first = await d.history("", "abc");
  assert.equal(calls.at(-1).body.get("cursor"), "abc");
  assert.equal(first.cursor, "more");
  assert.deepEqual(first.messages[0].files, ["F1"]);
  assert(!JSON.stringify(first).includes("private-url"));
  const next = await d.history(root, "", "11.2");
  assert.equal(calls.at(-1).body.get("oldest"), "11.2");
  assert.deepEqual(
    next.messages.map((m) => m.who),
    ["Other", "Dot"],
  );
  assert.equal(next.messages[1].suggestions[0], "A");
  assert.equal(calls.at(-1).body.get("channel"), "D1");
  const latest = await d.history(root, "", "11.4");
  assert.equal(calls.at(-1).body.get("inclusive"), "true");
  assert.deepEqual(
    latest.messages.map((m) => m.ts),
    ["11.4"],
  );
});
test("preview fetch requests the exact last message of the selected thread", async () => {
  const { dm, calls } = fixture();
  const d = await dm();
  const result = await d.history(root, "", "11.4", true);
  const { body } = calls.at(-1);
  assert.equal(body.get("oldest"), "11.4");
  assert.equal(body.get("latest"), "11.4");
  assert.equal(body.get("inclusive"), "true");
  assert.equal(body.get("limit"), "1");
  assert.equal(body.get("ts"), root);
  assert.equal(body.get("channel"), "D1");
  assert.deepEqual(
    result.messages.map((m) => m.text),
    ["Here"],
  );
});
test("request contextual suggestions once in the same text or WAV share, and hide the request in Dots", async () => {
  const { dm, calls } = fixture();
  const d = await dm();
  const question = "Where next <@U1>?";
  await d.text(question, root, true);
  const sent = calls.at(-1).body.get("text");
  assert.equal(sent, escapeSlack(question + "\n\n" + instruction));
  assert.deepEqual(displayMessage(sent, "You"), {
    text: escapeSlack(question),
  });
  await d.voice(new Uint8Array(8), root, () => {}, true);
  const caption = calls.at(-1).body.get("initial_comment");
  assert.equal(
    caption,
    escapeSlack(
      "Please respond to the attached voice message.\n\n" + instruction,
    ),
  );
  assert.equal(calls.filter((c) => c.method === "chat.postMessage").length, 1);
  assert.equal(
    calls.filter((c) => c.method === "files.completeUploadExternal").length,
    1,
  );
});
test("Today adds one card request to text and WAV, and respects the prompt opt-out", async () => {
  const { dm, calls } = fixture();
  const d = await dm();
  for (const enabled of [true, false]) {
    await d.text("Briefing", root, enabled, true);
    const sent = calls.at(-1).body.get("text");
    await d.voice(new Uint8Array(8), root, () => {}, enabled, true);
    const caption = calls.at(-1).body.get("initial_comment");
    for (const text of [sent, caption]) {
      assert.equal(text.match(/G2 Card:/g)?.length || 0, Number(enabled));
      assert.doesNotMatch(
        displayMessage(text, "You").text,
        /G2 Card|G2 Replies/,
      );
    }
  }
  assert.equal(calls.filter((c) => c.method === "chat.postMessage").length, 2);
  assert.equal(
    calls.filter((c) => c.method === "files.completeUploadExternal").length,
    2,
  );
});
test("text has a Slack receipt and only the intended escaped message", async () => {
  const { dm, calls, responses } = fixture();
  const d = await dm();
  await assert.rejects(d.text(" ", ""));
  await assert.rejects(d.text("Hi", "invalid"));
  assert.equal(await d.text("Hi <@here>", root), "11.000001");
  assert.equal(calls.at(-1).body.get("thread_ts"), root);
  assert.equal(calls.at(-1).body.get("text"), "Hi &lt;@here&gt;");
  responses["chat.postMessage"] = {};
  await assert.rejects(d.text("Hi", ""), /receipt/);
});
test("20s PCM is sent once as a valid WAV with the correct byte count, file ID, DM and parent", async () => {
  const { dm, calls } = fixture();
  const d = await dm();
  const pcm = new Uint8Array(640000).fill(42);
  const receipt = await d.voice(pcm, root, () => {});
  assert.deepEqual(receipt, { id: "F1", ts: "12.0" });
  const [ticket, bytes, share] = calls.slice(-3);
  assert.equal(ticket.body.get("length"), "640044");
  assert.equal(ticket.body.get("filename"), "voice.wav");
  assert.equal(bytes.body.toString("ascii", 0, 4), "RIFF");
  assert.equal(bytes.body.readUInt32LE(24), 16000);
  assert.equal(bytes.body.readUInt32LE(40), pcm.length);
  assert.deepEqual(bytes.body.subarray(44), Buffer.from(pcm));
  assert(bytes.raw.every((x) => x === 0));
  assert.equal(share.body.get("channel_id"), "D1");
  assert.equal(share.body.get("thread_ts"), root);
  assert.equal(
    share.body.get("initial_comment"),
    "Please respond to the attached voice message.",
  );
  assert.equal(JSON.parse(share.body.get("files"))[0].id, "F1");
});
test("no completion after upload failure or an unexpected host", async () => {
  const { dm, calls, responses } = fixture();
  const d = await dm();
  responses.upload = 403;
  await assert.rejects(
    d.voice(new Uint8Array(100), "", () => {}),
    /HTTP 403/,
  );
  responses["files.getUploadURLExternal"].upload_url =
    "https://files.slack.com.bad.test/upload";
  await assert.rejects(d.voice(new Uint8Array(100), "", () => {}));
  assert.equal(
    calls.filter((c) => c.method === "files.completeUploadExternal").length,
    0,
  );
});
test("lost share receipt never triggers a second write", async () => {
  const { dm, calls, responses } = fixture();
  const d = await dm();
  responses["files.completeUploadExternal"] = { files: [{ id: "F2" }] };
  await assert.rejects(
    d.voice(new Uint8Array(100), "", () => {}),
    /receipt/,
  );
  assert.equal(
    calls.filter((c) => c.method === "files.completeUploadExternal").length,
    1,
  );
  assert(!calls.at(-1).body.has("thread_ts"));
});
test("revocation and rate limits are explicit and cooldown suppresses requests", async () => {
  const { dm, calls, responses } = fixture();
  const d = await dm();
  responses["conversations.history"] = new Response("", {
    status: 429,
    headers: { "retry-after": "60" },
  });
  for (let i = 0; i < 2; i++) await assert.rejects(d.history(), /Wait/);
  assert.equal(
    calls.filter((c) => c.method === "conversations.history").length,
    1,
  );
  responses["conversations.replies"] = { ok: false, error: "token_revoked" };
  await assert.rejects(d.history(root), AuthError);
});

test("opaque upload needs a matching Slack receipt and never retries", async () => {
  const { dm, calls, responses } = fixture();
  const d = await dm();
  responses.upload = "opaque";
  responses["files.completeUploadExternal"] = {
    ok: false,
    error: "file_not_found",
  };
  await assert.rejects(
    d.voice(new Uint8Array(100), root, () => {}),
    /did not receive WAV/,
  );
  assert.equal(
    calls.filter((c) => c.method === "files.completeUploadExternal").length,
    1,
  );
  assert.equal(calls.filter((c) => c.raw).length, 1);
  responses["files.completeUploadExternal"] = {
    files: [{ id: "F1", size: 1 }],
  };
  await assert.rejects(
    d.voice(new Uint8Array(100), root, () => {}),
    /receipt/,
  );
});

test("missing files permission stops before audio leaves the phone", async () => {
  const { dm, calls, responses } = fixture();
  const d = await dm();
  responses["files.getUploadURLExternal"] = {
    ok: false,
    error: "missing_scope",
    needed: "files:write",
  };
  await assert.rejects(
    d.voice(new Uint8Array(100), root, () => {}),
    /files:write/,
  );
  assert.equal(calls.at(-1).method, "files.getUploadURLExternal");
  assert.equal(
    calls.some((c) => c.raw),
    false,
  );
});
test("a confirmed Instinct-like Slack bot can return rich text, without granting other bots access to the reply menu", async () => {
  const { dm, responses } = fixture();
  responses["users.info"] = {
    user: {
      ...user,
      name: "instinct",
      profile: { display_name: "Instinct", bot_id: "B2" },
    },
  };
  const selected = await dm();
  assert.equal(selected.dotName, "Instinct");
  const post = {
    ts: "11.0",
    thread_ts: root,
    bot_id: "B2",
    text: "Fallback",
    blocks: [
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "text", text: "Table booked." },
              { type: "text", text: "\nG2 Summary: Dinner plan" },
            ],
          },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "G2 Replies: Directions | Cancel | Change time",
        },
      },
    ],
  };
  responses["conversations.replies"].messages = [
    post,
    { ...post, ts: "12.0", bot_id: "B3" },
    { ...post, ts: "13.0", user: "U3" },
  ];
  const { messages } = await selected.history(root);
  assert.equal(messages[0].summary, "Dinner plan");
  assert.equal(messages[0].text, "Table booked.");
  assert.deepEqual(messages[0].suggestions, [
    "Directions",
    "Cancel",
    "Change time",
  ]);
  for (const m of messages.slice(1)) {
    assert.equal(m.who, "Other");
    assert.equal(m.suggestions, undefined);
    assert.equal(m.summary, undefined);
  }
});
