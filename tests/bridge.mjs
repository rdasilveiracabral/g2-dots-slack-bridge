import { escapeSlack, instruction, prompted } from "../replies.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { bridge } from "../server.mjs";
const env = {
  ORIGIN: "https://bridge.example",
  ALLOWED_ORIGINS: "https://phone.example",
  CLIENT_ID: "123",
  CLIENT_SECRET: "test",
  USER_ID: "U1",
  TEAM: "T1",
  CHANNEL: "D1",
  HISTORY_SCOPE: "im:history",
  DOT_ID: "U2",
};
async function setup(t, overrides = {}) {
  const calls = [],
    outputs = {};
  const server = bridge({ ...env, ...overrides }, async (url, opts) => {
    const name = url.split("/").pop();
    calls.push({ name, ...opts });
    const result =
      outputs[name] ||
      {
        "oauth.v2.access": {
          team: { id: "T1" },
          authed_user: { id: "U1", access_token: "fake-secret-token" },
        },
        "auth.test": { team_id: "T1", user_id: "U1", team: "Example" },
        "conversations.info": {
          channel: { id: "D1", is_im: true, user: "U2" },
        },
        "users.info": {
          user: {
            id: "U2",
            team_id: "T1",
            deleted: false,
            profile: { display_name: "Maple" },
          },
        },
        "files.getUploadURLExternal": {
          upload_url: "https://files.slack.com/upload",
          file_id: "F1",
        },
        "files.completeUploadExternal": { files: [{ id: "F1" }] },
        "conversations.history": {
          messages: [
            {
              ts: "1.2",
              user: "U2",
              text: "hi",
              files: [{ url_private: "secret" }],
            },
          ],
          response_metadata: { next_cursor: "next" },
        },
      }[name];
    return result instanceof Response
      ? result
      : Response.json({ ok: true, ...result });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  let id = "";
  const call = (path, data, headers = {}) =>
    fetch("http://127.0.0.1:" + server.address().port + "/" + path, {
      redirect: "manual",
      method: data ? "POST" : "GET",
      body: data instanceof Buffer ? data : JSON.stringify(data),
      headers: { Authorization: "Bearer " + id, ...headers },
    });
  const state = new URL(
    (await call("login")).headers.get("location"),
  ).searchParams.get("state");
  const cb = "callback?state=" + state + "&code=abc";
  async function link() {
    const html = await (await call(cb)).text();
    assert(!html.includes("fake-secret-token"));
    const code = html.match(/value="(\w+)"/)[1];
    const preview = await (await call("preview", { code })).json();
    assert.deepEqual(Object.keys(preview), ["destination"]);
    const confirm = preview.destination;
    assert.equal(
      (await call("pair", { code, confirm: { ...confirm, dotId: "UWRONG" } }))
        .status,
      400,
    );
    const pair = await (await call("pair", { code, confirm })).json();
    id = pair.id;
    assert(id);
    assert.equal((await call("pair", { code })).status, 401);
    assert.equal((await call(cb)).status, 400);
    return pair;
  }
  return { link, call, outputs, calls, cb, state };
}
test("deny unknown session and wrong Slack user", async (t) => {
  const { call, outputs, cb } = await setup(t);
  assert.equal((await call("history", {})).status, 401);
  outputs["auth.test"] = { team_id: "T1", user_id: "U3" };
  assert.equal((await call(cb)).status, 400);
});
test("single-use OAuth, pinned history, replies, text and disconnect", async (t) => {
  const { call, calls, link, outputs } = await setup(t);
  const pair = await link();
  const result = await (
    await call("history", { channel: "COTHER", cursor: "abc" })
  ).json();
  assert.equal(calls.at(-1).body.get("channel"), "D1");
  assert.equal(calls.at(-1).body.get("cursor"), "abc");
  assert.equal(result.cursor, "next");
  assert.equal(result.messages[0].who, "Dot");
  assert(!JSON.stringify(result).includes("secret"));
  outputs["conversations.replies"] = { messages: [] };
  await call("history", { thread: "1.2" });
  assert.equal(calls.at(-1).name, "conversations.replies");
  await call("text", { channel: "COTHER", text: "<hello>" });
  assert.equal(
    calls.at(-1).body.get("text"),
    "&lt;hello&gt;\n\n" + escapeSlack(instruction),
  );
  assert.equal(calls.at(-1).body.get("channel"), "D1");
  assert.equal((await call("widget?key=" + pair.widget)).status, 200);
  await call("disconnect", {});
  assert.equal((await call("history", {})).status, 401);
  assert.equal((await call("widget?key=" + pair.widget)).status, 403);
});
test("only the phone uploads audio and tickets are single-use", async (t) => {
  const { call, calls, outputs, link } = await setup(t);
  await link();
  assert.equal((await call("audio", Buffer.alloc(10))).status, 410);
  assert.equal((await call("upload-ticket", { length: 640046 })).status, 400);
  const { url, ticket } = await (
    await call("upload-ticket", { length: 32044 })
  ).json();
  assert.equal(url, "https://files.slack.com/upload");
  assert(!calls.some((c) => c.name === "upload"));
  assert.equal((await call("share", { ticket: "invalid" })).status, 400);
  assert.equal((await call("share", { ticket })).status, 200);
  assert.equal((await call("share", { ticket })).status, 400);
  outputs["files.getUploadURLExternal"] = {
    upload_url: "https://elsewhere.example/upload",
    file_id: "F1",
  };
  assert.equal((await call("upload-ticket", { length: 144 })).status, 400);
});
test("respect provider cooldown", async (t) => {
  const { call, calls, outputs, link } = await setup(t);
  await link();
  outputs["conversations.history"] = new Response("", {
    status: 429,
    headers: { "Retry-After": "60" },
  });
  for (let i = 0; i < 2; i++)
    assert.equal((await call("history", {})).status, 429);
  assert.equal(
    calls.filter((c) => c.name === "conversations.history").length,
    1,
  );
});
test("silent replies stay inside the selected thread and configured conversation", async (t) => {
  const { call, calls, link } = await setup(t);
  await link();
  const result = await call("text", {
    channel: "COTHER",
    thread: "1780300800.000012",
    text: "What are the next steps?",
  });
  assert.equal(result.status, 200);
  assert.equal(calls.at(-1).body.get("thread_ts"), "1780300800.000012");
  assert.equal(calls.at(-1).body.get("channel"), "D1");
  const count = calls.length;
  assert.equal(
    (await call("text", { thread: "invalid", text: "Hi" })).status,
    400,
  );
  assert.equal(calls.length, count);
});
test("DM discovery binds the actual Slack peer, workspace and sender", async (t) => {
  const { call, calls, link } = await setup(t, { DOT_ID: "auto" });
  await link();
  const { destination } = await (await call("history", {})).json();
  assert.deepEqual(destination, {
    teamName: "Example",
    teamId: "T1",
    userId: "U1",
    dotId: "U2",
    dotName: "Maple",
    channelId: "D1",
    channelName: "Direct message",
  });
  assert.equal(
    calls.find((x) => x.name === "users.info").body.get("user"),
    "U2",
  );
  const login = await call("login");
  assert.equal(
    new URL(login.headers.get("location")).searchParams.get("user_scope"),
    "im:history,im:read,users:read,chat:write,files:write",
  );
});
for (const [name, method, output] of [
  ["wrong workspace", "auth.test", { team_id: "T2", user_id: "U1" }],
  [
    "wrong DM peer",
    "conversations.info",
    { channel: { id: "D1", user: "U3", is_im: true } },
  ],
  [
    "wrong conversation",
    "conversations.info",
    { channel: { id: "D2", user: "U2", is_im: true } },
  ],
  [
    "external workspace",
    "users.info",
    { user: { id: "U2", team_id: "T2", deleted: false } },
  ],
  [
    "inactive Dot",
    "users.info",
    { user: { id: "U2", team_id: "T1", deleted: true } },
  ],
  [
    "wrong member",
    "users.info",
    { user: { id: "U3", team_id: "T1", deleted: false } },
  ],
])
  test("refuse pairing for " + name, async (t) => {
    const { call, outputs, cb } = await setup(t);
    outputs[method] = output;
    const res = await call(cb);
    assert.equal(res.status, 400);
    assert(!(await res.text()).includes("value="));
  });
test("channel checks both memberships across multiple pages", async (t) => {
  const { call, calls, outputs, link } = await setup(t, {
    CHANNEL: "C1",
    HISTORY_SCOPE: "channels:history",
  });
  outputs["conversations.info"] = {
    channel: { id: "C1", name: "test", is_channel: true, is_private: false },
  };
  let i = 0;
  Object.defineProperty(outputs, "conversations.members", {
    get: () =>
      ++i === 1
        ? { members: ["U1"], response_metadata: { next_cursor: "next" } }
        : { members: ["U2"] },
  });
  await link();
  assert.equal(i, 2);
  await call("text", { text: "hello" });
  assert.equal(
    calls.at(-1).body.get("text"),
    "<@U2> hello\n\n" + escapeSlack(instruction),
  );
});
test("reject channel without the Dot", async (t) => {
  const { call, outputs, cb } = await setup(t, {
    CHANNEL: "C1",
    HISTORY_SCOPE: "channels:history",
  });
  outputs["conversations.info"] = {
    channel: { id: "C1", name: "test", is_channel: true, is_private: false },
  };
  outputs["conversations.members"] = { members: ["U1"] };
  assert.equal((await call(cb)).status, 400);
});
test("voice replies use the parent timestamp and reject malformed targets before upload", async (t) => {
  const { call, calls, link } = await setup(t);
  await link();
  const count = calls.length;
  assert.equal(
    (await call("upload-ticket", { length: 124, thread: "bad" })).status,
    400,
  );
  assert.equal(calls.length, count);
  const { ticket } = await (
    await call("upload-ticket", { length: 124, thread: "100.0001" })
  ).json();
  assert.equal(
    (await call("share", { ticket, thread: "999.9", channel: "COTHER" }))
      .status,
    200,
  );
  assert.equal(calls.at(-1).body.get("thread_ts"), "100.0001");
  assert.equal(calls.at(-1).body.get("channel_id"), "D1");
});
test("pairing requires all four verified IDs and preview never authorizes reads", async (t) => {
  const { call, cb } = await setup(t);
  const code = (await (await call(cb)).text()).match(/value="(\w+)"/)[1];
  const { destination } = await (await call("preview", { code })).json();
  assert.equal((await call("history", {})).status, 401);
  for (const field of ["dotId", "teamId", "userId", "channelId"]) {
    const response = await call("pair", {
      code,
      confirm: { ...destination, [field]: "OTHER" },
    });
    assert.equal(response.status, 400);
  }
  assert.equal((await call("pair", { code })).status, 400);
  assert.equal(
    (await call("pair", { code, confirm: destination })).status,
    200,
  );
  assert.equal((await call("preview", { code })).status, 401);
});
test("a channel cannot infer a Dot from its member list", () => {
  assert.throws(
    () =>
      bridge({
        ...env,
        DOT_ID: "auto",
        CHANNEL: "C1",
        HISTORY_SCOPE: "channels:history",
      }),
    /configuration/,
  );
});
test("only verified Dot messages get suggestions, keyed to each history and thread item", async (t) => {
  const { call, link, outputs, calls } = await setup(t);
  await link();
  const block =
    '<quick_replies>["Compare options","Show the risks","How do I test?"]</quick_replies>';
  const raw = {
    messages: [
      { ts: "1.0", user: "U1", text: prompted("Check the plan") },
      { ts: "1.1", user: "U2", text: "First answer\n" + escapeSlack(block) },
      { ts: "1.2", user: "U3", text: "Someone else\n" + block },
      {
        ts: "1.3",
        user: "U2",
        text:
          "Second answer\n" + block.replace("Compare options", "More details"),
      },
      { ts: "1.4", user: "U2", text: "Plain answer" },
    ],
  };
  outputs["conversations.replies"] = outputs["conversations.history"] = raw;
  for (const data of [{}, { thread: "1.0" }]) {
    const { messages } = await (await call("history", data)).json();
    assert.equal(messages[0].text, "Check the plan");
    assert.equal(messages[1].text, "First answer");
    assert.equal(messages[1].suggestions[0], "Compare options");
    assert.equal(messages[2].suggestions, undefined);
    assert.equal(messages[3].suggestions[0], "More details");
    assert.equal(messages[4].suggestions, undefined);
  }
  assert.equal(calls.filter((x) => x.name === "chat.postMessage").length, 0);
  await call("text", { text: "More details", thread: "1.0" });
  assert.equal(calls.at(-1).body.get("text"), prompted("More details"));
  assert.equal(calls.at(-1).body.get("thread_ts"), "1.0");
});
for (const mode of ["per-message", "persistent"])
  test(mode + " instructions for text and voice", async (t) => {
    const { call, link, calls } = await setup(t, { QUICK_REPLY_MODE: mode });
    await link();
    const suffix =
      mode === "persistent" ? "" : "\n\n" + escapeSlack(instruction);
    await call("text", { text: "Tell me more" });
    assert.equal(calls.at(-1).body.get("text"), "Tell me more" + suffix);
    const { ticket } = await (
      await call("upload-ticket", { length: 100 })
    ).json();
    await call("share", { ticket });
    assert.equal(
      calls.at(-1).body.get("initial_comment"),
      "Voice clip" + suffix,
    );
  });
