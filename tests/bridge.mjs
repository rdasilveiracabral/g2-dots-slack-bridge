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
async function setup(t) {
  const calls = [],
    outputs = {};
  const server = bridge(env, async (url, opts) => {
    const name = url.split("/").pop();
    calls.push({ name, ...opts });
    const result =
      outputs[name] ||
      {
        "oauth.v2.access": {
          team: { id: "T1" },
          authed_user: { id: "U1", access_token: "fake-secret-token" },
        },
        "auth.test": { team_id: "T1", user_id: "U1" },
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
  const call = (path, data) =>
    fetch("http://127.0.0.1:" + server.address().port + "/" + path, {
      redirect: "manual",
      method: data ? "POST" : "GET",
      body: data instanceof Buffer ? data : JSON.stringify(data),
      headers: { Authorization: "Bearer " + id },
    });
  const state = new URL(
    (await call("login")).headers.get("location"),
  ).searchParams.get("state");
  const cb = "callback?state=" + state + "&code=abc";
  async function link() {
    const html = await (await call(cb)).text();
    assert(!html.includes("fake-secret-token"));
    const code = html.match(/value="(\w+)"/)[1];
    const pair = await (await call("pair", { code })).json();
    id = pair.id;
    assert(id);
    assert.equal((await call("pair", { code })).status, 401);
    assert.equal((await call(cb)).status, 400);
    return pair;
  }
  return { link, call, outputs, calls, cb };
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
  assert.equal(calls.at(-1).body.get("text"), "&lt;hello&gt;");
  assert.equal(calls.at(-1).body.get("channel"), "D1");
  assert.equal((await call("widget?key=" + pair.widget)).status, 200);
  await call("disconnect", {});
  assert.equal((await call("history", {})).status, 401);
  assert.equal((await call("widget?key=" + pair.widget)).status, 403);
});
test("WAV header, size and upload isolation", async (t) => {
  const { call, calls, link, outputs } = await setup(t);
  await link();
  assert.equal((await call("audio", Buffer.alloc(640002))).status, 413);
  assert.equal((await call("audio", Buffer.alloc(32000))).status, 200);
  const up = calls.at(-2);
  assert.equal(up.name, "upload");
  assert.equal(up.headers.Authorization, undefined);
  assert.equal(up.redirect, "error");
  assert.equal(up.body.length, 32044);
  assert.equal(up.body.readUInt32LE(24), 16000);
  assert.equal(calls.at(-1).body.get("channel_id"), "D1");
  outputs["files.getUploadURLExternal"] = {
    upload_url: "https://elsewhere.example/upload",
  };
  assert.equal((await call("audio", Buffer.alloc(100))).status, 400);
  assert.equal(calls.at(-1).name, "files.getUploadURLExternal");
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
