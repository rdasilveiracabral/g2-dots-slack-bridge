import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
const key = () => randomBytes(32).toString("hex");
const fail = (error, status = 400) => {
  throw Object.assign(new Error(), { error, status });
};
export function bridge(env, request = fetch) {
  const {
    ORIGIN,
    CLIENT_ID,
    CLIENT_SECRET,
    TEAM,
    USER_ID,
    CHANNEL,
    DOT_ID,
    HISTORY_SCOPE,
    ALLOWED_ORIGINS,
  } = env;
  if (
    !CLIENT_ID ||
    !CLIENT_SECRET ||
    !ALLOWED_ORIGINS ||
    !/^https:\/\/[\w.-]+$/.test(ORIGIN) ||
    !/^T[A-Z0-9]+$/.test(TEAM) ||
    ![USER_ID, DOT_ID].every((x) => /^[UW][A-Z0-9]+$/.test(x)) ||
    !/^[DCG][A-Z0-9]+$/.test(CHANNEL) ||
    !(
      CHANNEL.startsWith("D")
        ? ["im:history"]
        : ["groups:history", "channels:history"]
    ).includes(HISTORY_SCOPE)
  )
    throw Error("Check bridge configuration");
  const redirect_uri = ORIGIN + "/callback",
    states = new Set(),
    pairs = new Map(),
    limits = new Map();
  let session;
  function expire(collection, id) {
    setTimeout(() => collection.delete(id), 300000).unref();
  }
  async function post(url, body, token) {
    return request(url, {
      method: "POST",
      body,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: token ? { Authorization: "Bearer " + token } : {},
    });
  }
  async function slack(method, params, token) {
    const next = limits.get(method);
    if (next > Date.now())
      fail("Wait " + Math.ceil((next - Date.now()) / 1000) + "s", 429);
    const res = await post(
      "https://slack.com/api/" + method,
      new URLSearchParams(params),
      token,
    );
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after")) || 60;
      limits.set(method, Date.now() + seconds * 1000);
      fail("Wait " + seconds + "s", 429);
    }
    if (!res.ok) fail("Slack unavailable", 502);
    const data = await res.json();
    if (!data.ok)
      fail(
        ["invalid_auth", "token_revoked", "token_expired"].includes(data.error)
          ? "Reconnect Slack"
          : "Slack rejected request. Check permissions and destination.",
        403,
      );
    return data;
  }
  async function read(s, { thread, cursor }) {
    if (thread && !/^\d+\.\d+$/.test(thread)) fail("Invalid thread");
    const result = await slack(
      thread ? "conversations.replies" : "conversations.history",
      {
        channel: CHANNEL,
        limit: "15",
        cursor: cursor || "",
        ...(thread ? { ts: thread } : {}),
      },
      s.token,
    );
    const messages = result.messages.map((m) => ({
      ts: m.ts,
      who: m.user === USER_ID ? "You" : m.user === DOT_ID ? "Dot" : "Other",
      text: m.text?.trim() || (m.files?.length ? "[Attachment]" : "[No text]"),
      replies: m.reply_count || 0,
    }));
    return {
      channel: CHANNEL,
      messages,
      cursor: result.response_metadata?.next_cursor || "",
    };
  }
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Type", "application/json");
    const send = (data) => res.end(JSON.stringify(data));
    try {
      const { pathname: path, searchParams: q } = new URL(req.url, ORIGIN);
      const origin = req.headers.origin;
      if (origin && ALLOWED_ORIGINS.split(",").includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader(
          "Access-Control-Allow-Headers",
          "authorization,content-type",
        );
        res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      }
      if (req.method === "OPTIONS") return res.end();
      if (path === "/login") {
        if (states.size >= 200) fail("Try later", 429);
        const state = key();
        states.add(state);
        expire(states, state);
        res.writeHead(302, {
          Location:
            "https://slack.com/oauth/v2/authorize?" +
            new URLSearchParams({
              client_id: CLIENT_ID,
              team: TEAM,
              user_scope: HISTORY_SCOPE + ",chat:write,files:write",
              redirect_uri,
              state,
            }),
        });
        return res.end();
      }
      if (path === "/callback") {
        if (!states.delete(q.get("state")) || !q.get("code"))
          fail(
            "Authorization cancelled or expired. Return to Dots and try again.",
          );
        const auth = await slack("oauth.v2.access", {
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          redirect_uri,
          code: q.get("code"),
        });
        const token = auth.authed_user?.access_token;
        if (!token || auth.team?.id !== TEAM || auth.authed_user.id !== USER_ID)
          fail("Wrong Slack workspace or member");
        const identity = await slack("auth.test", {}, token);
        if (identity.team_id !== TEAM || identity.user_id !== USER_ID)
          fail("Identity mismatch");
        const code = randomBytes(6).toString("hex");
        pairs.set(code, token);
        expire(pairs, code);
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.end(
          '<meta name="viewport" content="width=device-width"><h2>Return to Dots Bridge</h2>Copy this private pairing code into the Even app within five minutes.<p><input readonly value="' +
            code +
            '" onclick="this.select()" style="font-size:24px"></p>Only use it on your own phone.',
        );
      }
      if (path === "/widget") {
        if (!session || q.get("key") !== session.widget) fail("Reconnect", 403);
        const { messages } = await read(session, {});
        return send({
          summary:
            "Dots  /  " +
            (messages[0]?.who === "Dot"
              ? "Latest from Dot"
              : "Latest from another sender") +
            "\nChecked " +
            new Date().toISOString().slice(11, 16) +
            " UTC",
        });
      }
      if (req.method !== "POST") fail("Unknown route", 404);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 640000) fail("Too large", 413);
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      const body =
        path === "/audio" ? {} : JSON.parse(bytes.toString() || "{}");
      if (path === "/pair") {
        const token = pairs.get(body.code);
        if (!token) fail("Invalid or expired pairing code", 401);
        pairs.delete(body.code);
        session = { token, id: key(), widget: key(), busy: false };
        return send({ id: session.id, widget: session.widget });
      }
      const s = session;
      if (!s || req.headers.authorization !== "Bearer " + s.id)
        fail("Reconnect Slack", 401);
      if (path === "/disconnect") {
        session = undefined;
        pairs.clear();
        states.clear();
        return send({});
      }
      if (path === "/history") return send(await read(s, body));
      if (s.busy) fail("Send in progress");
      s.busy = true;
      try {
        const mention = CHANNEL.startsWith("D") ? "" : "<@" + DOT_ID + "> ";
        if (path === "/text") {
          if (
            (body.thread !== undefined &&
              (typeof body.thread !== "string" ||
                !/^\d+\.\d+$/.test(body.thread))) ||
            typeof body.text !== "string" ||
            !body.text.trim() ||
            body.text.length > 2000
          )
            fail("Invalid message");
          const { ts } = await slack(
            "chat.postMessage",
            {
              channel: CHANNEL,
              ...(body.thread ? { thread_ts: body.thread } : {}),
              text:
                mention +
                body.text
                  .replaceAll("&", "&amp;")
                  .replaceAll("<", "&lt;")
                  .replaceAll(">", "&gt;"),
              unfurl_links: false,
              unfurl_media: false,
            },
            s.token,
          );
          return send({ ts });
        }
        if (path !== "/audio" || !size || size % 2) fail("Invalid clip");
        const wav = Buffer.alloc(44 + size);
        wav.write("RIFF");
        wav.writeUInt32LE(size + 36, 4);
        wav.write("WAVEfmt ", 8);
        wav.writeUInt32LE(16, 16);
        wav.writeUInt16LE(1, 20);
        wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(16000, 24);
        wav.writeUInt32LE(32000, 28);
        wav.writeUInt16LE(2, 32);
        wav.writeUInt16LE(16, 34);
        wav.write("data", 36);
        wav.writeUInt32LE(size, 40);
        bytes.copy(wav, 44);
        const ticket = await slack(
          "files.getUploadURLExternal",
          { filename: "clip.wav", length: String(wav.length) },
          s.token,
        );
        if (
          new URL(ticket.upload_url).origin !== "https://files.slack.com" ||
          !(await post(ticket.upload_url, wav)).ok
        )
          fail("Upload failed");
        if (session !== s) fail("Disconnected");
        const result = await slack(
          "files.completeUploadExternal",
          {
            files: JSON.stringify([
              { id: ticket.file_id, title: "Voice clip" },
            ]),
            channel_id: CHANNEL,
            initial_comment: mention + "Voice clip",
          },
          s.token,
        );
        return send({ file: result.files[0].id });
      } finally {
        s.busy = false;
      }
    } catch (e) {
      res.statusCode = e.status || 502;
      send({ error: e.error || "Bridge unavailable" });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  bridge(process.env).listen(Number(process.env.PORT || 8787), "127.0.0.1");
