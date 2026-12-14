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
  const dm = CHANNEL?.startsWith("D");
  const auto = dm && DOT_ID === "auto";
  if (
    !CLIENT_ID ||
    !CLIENT_SECRET ||
    !ALLOWED_ORIGINS ||
    !/^https:\/\/[\w.-]+$/.test(ORIGIN) ||
    !/^T[A-Z0-9]+$/.test(TEAM) ||
    !/^[UW][A-Z0-9]+$/.test(USER_ID) ||
    (!auto && !/^[UW][A-Z0-9]+$/.test(DOT_ID)) ||
    USER_ID === DOT_ID ||
    !/^[DCG][A-Z0-9]+$/.test(CHANNEL) ||
    !(
      CHANNEL.startsWith("D")
        ? ["im:history"]
        : ["groups:history", "channels:history"]
    ).includes(HISTORY_SCOPE)
  )
    throw Error("Check bridge configuration");
  const readScope = HISTORY_SCOPE.replace(":history", ":read");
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
  // Slack display names are mutable and may be duplicated. Bind the session
  // to the workspace and member IDs returned by the authorized Slack API.
  async function verifyDestination(token, identity) {
    const { channel: c } = await slack(
      "conversations.info",
      { channel: CHANNEL },
      token,
    );
    if (
      !c ||
      c.id !== CHANNEL ||
      c.is_archived ||
      c.is_mpim ||
      c.is_ext_shared ||
      (c.context_team_id && c.context_team_id !== TEAM)
    )
      fail(
        "Check the destination. Use an active conversation in your Slack workspace.",
      );
    let dotId = DOT_ID;
    if (dm) {
      if (
        !c.is_im ||
        !/^[UW][A-Z0-9]+$/.test(c.user) ||
        c.user === USER_ID ||
        (!auto && c.user !== DOT_ID)
      )
        fail(
          "This DM does not match the expected Dot member. Check CHANNEL and DOT_ID.",
        );
      dotId = c.user;
    } else {
      if (
        c.is_im ||
        !(c.is_channel || c.is_group) ||
        c.is_private !== (HISTORY_SCOPE === "groups:history")
      )
        fail("Check channel type and history scope.");
      const missing = new Set([USER_ID, dotId]);
      const seen = new Set();
      let cursor = "";
      do {
        if (seen.has(cursor))
          fail("Unable to verify Slack membership. Try again.");
        seen.add(cursor);
        const page = await slack(
          "conversations.members",
          { channel: CHANNEL, limit: "200", cursor },
          token,
        );
        for (const id of page.members) missing.delete(id);
        cursor = page.response_metadata?.next_cursor || "";
      } while (missing.size && cursor);
      if (missing.size)
        fail("Both you and the configured Dot must belong to this channel.");
    }
    const { user } = await slack("users.info", { user: dotId }, token);
    if (
      !user ||
      user.id !== dotId ||
      user.deleted !== false ||
      user.team_id !== TEAM
    )
      fail(
        "Could not verify an active Dot member in this workspace. Check DOT_ID and TEAM.",
      );
    return {
      teamId: TEAM,
      teamName: identity.team || TEAM,
      userId: USER_ID,
      dotId,
      dotName:
        user.profile?.display_name || user.real_name || user.name || dotId,
      channelId: CHANNEL,
      channelName: dm ? "Direct message" : "#" + c.name,
    };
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
    const messages = result.messages
      .filter((m) => thread || !m.thread_ts || m.thread_ts === m.ts)
      .map((m) => ({
        ts: m.ts,
        who:
          m.user === USER_ID
            ? "You"
            : m.user === s.destination.dotId
              ? "Dot"
              : "Other",
        text:
          m.text?.trim() || (m.files?.length ? "[Attachment]" : "[No text]"),
        replies: m.reply_count || 0,
        latest: m.latest_reply,
      }));
    return {
      channel: CHANNEL,
      destination: s.destination,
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
          "authorization,content-type,x-thread-ts",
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
              user_scope: [
                HISTORY_SCOPE,
                readScope,
                "users:read",
                "chat:write",
                "files:write",
              ].join(","),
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
        const destination = await verifyDestination(token, identity);
        const code = randomBytes(6).toString("hex");
        pairs.set(code, { token, destination });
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
      if (path === "/preview" || path === "/pair") {
        const pending = pairs.get(body.code);
        if (!pending) fail("Invalid or expired pairing code", 401);
        const { token, destination } = pending;
        if (path === "/preview") return send({ destination });
        if (
          ["teamId", "dotId", "userId", "channelId"].some(
            (k) => body.confirm?.[k] !== destination[k],
          )
        )
          fail("Review the workspace and Dot before pairing.");

        pairs.delete(body.code);
        session = { token, destination, id: key(), widget: key(), busy: false };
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
        const mention = CHANNEL.startsWith("D")
          ? ""
          : "<@" + s.destination.dotId + "> ";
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
        const parent = req.headers["x-thread-ts"];
        if (parent !== undefined && !/^\d+\.\d+$/.test(parent))
          fail("Invalid thread");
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
            ...(parent ? { thread_ts: parent } : {}),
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
