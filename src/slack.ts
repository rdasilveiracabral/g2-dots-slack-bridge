import { displayMessage, outgoing } from "../replies.mjs";
import { wave, upload } from "./audio.ts";
import type { Message } from "./reader.ts";

const voiceComment = "Please respond to the attached voice message.";

export type Workspace = { team?: string; host?: string };
type Peer = {
  id: string;
  profile?: { display_name?: string; real_name?: string; bot_id?: string };
  real_name?: string;
  name?: string;
};
// The handle is only a label. Slack member IDs still identify the DM.
export function dotName(peer: Peer, owner = "") {
  for (const field of [
    peer.profile?.display_name,
    peer.profile?.real_name,
    peer.real_name,
    peer.name,
  ]) {
    if (!field) continue;
    const name = field
      .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
      .trim()
      .replace(/^@/, "");
    if (
      !name ||
      name === peer.id ||
      /[<>:@/]|^xox[a-z]-|^(?:chatgpt )?dot$/i.test(name)
    )
      continue;
    const prefix = owner.trim().toLowerCase() + "-";
    const suffix =
      owner && name.toLowerCase().startsWith(prefix)
        ? name.slice(prefix.length)
        : /^[a-z0-9_.]+-(\p{L}[\p{L}\p{N}_.-]*)$/u.exec(name)?.[1];
    const label = suffix || name;
    return Array.from(label.replace(/^\p{Ll}/u, (c) => c.toUpperCase()))
      .slice(0, 32)
      .join("");
  }
  return "Dot";
}
export class SlackError extends Error {}
export class AuthError extends SlackError {}
export class RateLimitError extends SlackError {
  readonly retryMs: number;
  constructor(ms: number) {
    super("Wait " + Math.ceil(ms / 1000) + "s");
    this.retryMs = ms;
  }
}
export function parseDM(value: string) {
  const link = value.trim();
  if (/^D[A-Z0-9]+$/.test(link)) return { channel: link };
  const desktop =
    /^https:\/\/app\.slack\.com\/client\/(T[A-Z0-9]+)\/(D[A-Z0-9]+)(?:[/?#]|$)/.exec(
      link,
    );
  if (desktop) return { team: desktop[1], channel: desktop[2] };
  const permalink =
    /^https:\/\/([a-z0-9-]+\.slack\.com)\/archives\/(D[A-Z0-9]+)(?:[/?#]|$)/.exec(
      link,
    );
  if (permalink) return { host: permalink[1], channel: permalink[2] };
  throw new SlackError(
    "Paste a Slack DM link or a conversation ID starting with D.",
  );
}
type Post = {
  ts: string;
  user?: string;
  bot_id?: string;
  blocks?: unknown[];
  text?: string;
  thread_ts?: string;
  latest_reply?: string;
  reply_count?: number;
  files?: { id: string }[];
};
const timestamp = (v: unknown): v is string =>
  typeof v === "string" && /^\d+\.\d+$/.test(v);
export async function slackAccount(
  token: string,
  expected: Workspace = {},
  request = fetch,
) {
  if (!/^xoxp-[\w-]+$/.test(token))
    throw new AuthError("Use your Slack user token (xoxp-).");
  const limits = new Map<string, number>();
  // Slack accepts POST form authentication. Authorization headers require a
  // browser preflight that Slack doesn't allow. Never put the token in a URL.
  async function call(method: string, fields: Record<string, string> = {}) {
    const remaining = (limits.get(method) || 0) - Date.now();
    if (remaining > 0) throw new RateLimitError(remaining);
    const response = await request("https://slack.com/api/" + method, {
      method: "POST",
      body: new URLSearchParams({ ...fields, token }),
      redirect: "error",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after")) || 60;
      limits.set(method, Date.now() + seconds * 1000);
      throw new RateLimitError(seconds * 1000);
    }
    if (!response.ok) throw Error("Slack unavailable");
    const data = await response.json();
    if (!data.ok) {
      if (
        [
          "token_expired",
          "invalid_auth",
          "not_authed",
          "token_revoked",
          "account_inactive",
        ].includes(data.error)
      )
        throw new AuthError("Reconnect with a valid user token.");
      if (data.error === "missing_scope")
        throw new SlackError(
          "Missing Slack permission: " + (data.needed || method),
        );
      if (method === "users.info" && data.error === "user_not_found") return {};
      if (data.error === "channel_not_found")
        throw new SlackError("Check your assistant’s DM link.");
      if (method.startsWith("files.")) {
        const reason = {
          file_uploads_disabled: "Workspace blocks uploads",
          file_upload_size_restricted: "Workspace file limit",
          storage_limit_reached: "Slack storage full",
          file_not_found: "Slack did not receive WAV",
          file_upload_failed: "Slack rejected WAV bytes",
          access_denied: "Slack denied file access",
          not_allowed_token_type: "Check Slack user token",
        };
        const stage =
          method === "files.getUploadURLExternal" ? "WAV setup" : "WAV share";
        const code =
          typeof data.error === "string" && /^[a-z_]{1,35}$/.test(data.error)
            ? data.error
            : "rejected";
        throw new SlackError(
          Object.hasOwn(reason, code)
            ? reason[code as keyof typeof reason]
            : stage + " • " + code,
        );
      }
      throw new SlackError("Slack rejected " + method);
    }
    return data;
  }
  const identity = await call("auth.test");
  const { team_id: team, user_id: user } = identity;
  if (
    identity.bot_id ||
    !/^T[A-Z0-9]+$/.test(team) ||
    !/^[UW][A-Z0-9]+$/.test(user) ||
    (expected.team && expected.team !== team) ||
    (expected.host && identity.url !== "https://" + expected.host + "/")
  )
    throw new AuthError(
      "Wrong Slack workspace or account. Reconnect with your user token.",
    );
  const displayName = (peer: Peer) =>
    peer.profile?.display_name || peer.real_name || peer.name || peer.id;
  return {
    workspace: identity.team + " (" + team + ")",
    async dms(cursor = "") {
      const page = await call("conversations.list", {
        types: "im",
        limit: "10",
        cursor,
        exclude_archived: "true",
      });
      const entries = await Promise.all(
        page.channels
          .filter(
            (c: { is_im: boolean; user: string; is_ext_shared: boolean }) =>
              c.is_im && !c.is_ext_shared && c.user && c.user !== user,
          )
          .map(async (c: { id: string; user: string }) => {
            const { user: peer } = await call("users.info", { user: c.user });
            if (peer?.team_id === team && peer.id === c.user && !peer.deleted)
              return { id: c.id, name: displayName(peer), user: c.user };
          }),
      );
      return {
        entries: entries.filter((e) => !!e),
        cursor: page.response_metadata?.next_cursor || "",
      };
    },
    async connect(dm: string) {
      const { channel, team: dmTeam, host } = parseDM(dm);
      if (
        (dmTeam && team !== dmTeam) ||
        (host && identity.url !== "https://" + host + "/")
      )
        throw new SlackError("This DM is in a different workspace.");
      const { channel: info } = await call("conversations.info", { channel });
      const dot = info?.user;
      if (
        !info?.is_im ||
        info.id !== channel ||
        info.is_archived ||
        info.is_mpim ||
        info.is_ext_shared ||
        (info.context_team_id && info.context_team_id !== team) ||
        !/^[UW][A-Z0-9]+$/.test(dot) ||
        dot === user
      )
        throw new SlackError("Choose a direct message with your assistant.");
      const { user: peer } = await call("users.info", { user: dot });
      if (peer?.id !== dot || peer.deleted !== false || peer.team_id !== team)
        throw new SlackError("Check the assistant in this workspace.");
      const name = displayName(peer);
      return {
        channel,
        team,
        user,
        dot,
        dotName: dotName(peer, identity.user),
        description: [
          identity.team + " (" + team + ")",
          "Sending as " + (identity.user || user) + " (" + user + ")",
          "Assistant · " + name + " (" + dot + ")",
          "DM · " + channel,
        ].join("\n"),
        async history(thread = "", cursor = "", after = "", exact = false) {
          if (
            (thread && !timestamp(thread)) ||
            (after && (!thread || !timestamp(after)))
          )
            throw new SlackError("Invalid thread");
          const data = await call(
            thread ? "conversations.replies" : "conversations.history",
            {
              channel,
              limit: exact ? "1" : "15",
              cursor,
              ...(thread ? { ts: thread } : {}),
              // Dots can finish an answer by editing it in place. Re-read the
              // boundary message and let the reader merge by Slack timestamp.
              ...(after ? { oldest: after, inclusive: "true" } : {}),
              ...(exact && after ? { latest: after } : {}),
            },
          );
          const messages: Message[] = data.messages
            .filter((m: Post) => {
              if (!timestamp(m.ts)) return false;
              if (exact && m.ts !== after) return false;
              if (!thread) return !m.thread_ts || m.thread_ts === m.ts;
              return (
                (m.ts === thread || m.thread_ts === thread) &&
                (!after || Number(m.ts) >= Number(after))
              );
            })
            .map((m: Post) => {
              // Some Slack app messages only carry a bot ID. Match it only
              // against the profile the wearer confirmed in this DM.
              const assistant =
                m.user === dot ||
                (!m.user && !!m.bot_id && m.bot_id === peer.profile?.bot_id);
              const who = m.user === user ? "You" : assistant ? "Dot" : "Other";
              const content = displayMessage(m.text || "", who, m.blocks);
              if (!content.text)
                content.text = m.files?.length ? "[Attachment]" : "[No text]";
              if (
                who === "You" &&
                m.files?.length &&
                content.text === voiceComment
              )
                content.text = "[Voice message]";
              return {
                ts: m.ts,
                who,
                ...content,
                replies: m.reply_count || 0,
                latest: m.latest_reply,
                files: m.files?.map((f) => f.id),
              };
            });
          return {
            channel,
            messages,
            cursor: data.response_metadata?.next_cursor || "",
          };
        },
        async text(
          text: string,
          thread: string,
          suggest = false,
          today = false,
        ) {
          if (
            !text.trim() ||
            text.length > 2000 ||
            (thread && !timestamp(thread))
          )
            throw new SlackError("Invalid message");
          const result = await call("chat.postMessage", {
            channel,
            text: outgoing(text, suggest, today),
            unfurl_links: "false",
            unfurl_media: "false",
            ...(thread ? { thread_ts: thread } : {}),
          });
          if (!timestamp(result.ts) || result.channel !== channel)
            throw Error("Missing Slack receipt");
          return result.ts;
        },
        async voice(
          pcm: Uint8Array,
          thread: string,
          progress: (stage: "upload" | "share") => void,
          suggest = false,
          today = false,
        ) {
          if (thread && !timestamp(thread))
            throw new SlackError("Invalid thread");
          const wav = wave(pcm);
          try {
            const { file_id: id, upload_url: url } = await call(
              "files.getUploadURLExternal",
              { filename: "voice.wav", length: String(wav.byteLength) },
            );
            if (!/^F[A-Z0-9]+$/.test(id))
              throw new SlackError("Invalid Slack upload");
            progress("upload");
            await upload(url, wav, request);
            progress("share");
            const result = await call("files.completeUploadExternal", {
              channel_id: channel,
              files: JSON.stringify([{ id, title: "Voice message" }]),
              initial_comment: outgoing(voiceComment, suggest, today),
              ...(thread ? { thread_ts: thread } : {}),
            });
            const file = result.files?.find(
              (file: { id: string }) => file.id === id,
            );
            if (
              !file ||
              (file.size !== undefined && file.size !== wav.byteLength)
            )
              throw Error("Missing Slack receipt");
            const ts = file.shares?.private?.[channel]?.[0]?.ts;
            return { id, ts: timestamp(ts) ? ts : "" };
          } finally {
            new Uint8Array(wav).fill(0);
          }
        },
      };
    },
  };
}
