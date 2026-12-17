import { setup, type DM } from "./setup";
import { AuthError, SlackError } from "./slack";
import "./style.css";
import {
  AudioInputSource,
  CreateStartUpPageContainer,
  OsEventTypeList as E,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
} from "@evenrealities/even_hub_sdk";
import { activity, age, awaiting, recent, title, unread } from "./inbox";

import { pages, merge, type Message } from "./reader";
let session: DM | undefined,
  demo = false;
const el = (id: string) => document.getElementById(id) as HTMLButtonElement;

const dialog = document.querySelector("dialog")!;
const field = (id: string) => el(id).querySelector("input")!;
const hold = document.querySelector<HTMLInputElement>("#hold")!;
let sdk: Awaited<ReturnType<typeof waitForEvenAppBridge>> | undefined;
let ready = false,
  channel = "",
  notice = "",
  busy = false,
  stale = false;
const demoNow = Math.floor(Date.now() / 1000);
const at = (minutes: number) => String(demoNow - minutes * 60) + ".000001";
const fixture: Message[] = [
  {
    ts: at(6),
    who: "You",
    text: "Research Even SDK",
    replies: 2,
    latest: at(2),
  },
  {
    ts: at(19),
    who: "You",
    text: "Review architecture",
    replies: 1,
    latest: at(14),
  },
  { ts: at(60), who: "You", text: "Weekend plans" },
  { ts: at(180), who: "Dot", text: "Morning briefing" },
  { ts: at(1440), who: "You", text: "Project roadmap" },
];
const samples: Record<string, Message[]> = {
  [at(6)]: [
    fixture[0],
    { ts: at(4), who: "You", text: "How does audio get to the phone?" },
    {
      ts: at(2),
      who: "Dot",
      suggestions: [
        "Explain PCM audio",
        "Show the upload flow",
        "How do I test this?",
      ],
      text: "The G2 supports microphone capture through the Even Hub SDK. There are three steps.\n\nFirst, start the glasses display and request access to the glasses microphone.\n\nSecond, receive the audio frames on the phone. Stop capture when the wearer finishes speaking.\n\nThird, ask the wearer to review the clip before sharing it with Slack.",
    },
  ],
  [at(19)]: [
    fixture[1],
    {
      ts: at(14),
      who: "Dot",
      suggestions: ["Review permissions", "Check the DM", "Show the data flow"],
      text: "The Even app on your phone talks directly to Slack. The glasses show your selected conversation.",
    },
  ],
};
function view(thread = "") {
  return {
    thread,
    items: [] as Message[],
    id: "",
    page: 0,
    cursor: "",
    fresh: false,
  };
}
let root = view(),
  v = root;
type Mode = "home" | "list" | "waiting" | "read" | "new" | "saved";
let mode: Mode = "home",
  row = 0,
  lastThread = "",
  listMode: "list" | "waiting" = "list";
const threads = new Map<string, ReturnType<typeof view>>();
const seen = new Map<string, string>();
const drafts = new Map<string, string>();
function resetInbox() {
  stopWatching();

  hold.checked = false;
  root = v = view();
  mode = "home";
  row = 0;
  lastThread = "";
  menu = -1;
  threads.clear();
  seen.clear();
  drafts.clear();
  field("compose").value = "";
}
function waiting(m: Message) {
  return awaiting(m, threads.get(m.ts)?.items.at(-1));
}
function entries() {
  return recent(root.items).filter((m) => mode !== "waiting" || waiting(m));
}
function rows() {
  if (mode === "home")
    return [
      "Continue conversation",
      "New conversation",
      "Conversations     " + root.items.length + (root.cursor ? "+" : ""),
      "Awaiting reply     " + root.items.filter(waiting).length,
      "Saved prompts",
      "Refresh",
    ];
  if (mode === "new") return ["Record voice", "Saved prompts", "Type on phone"];
  if (mode === "saved") return presets;
  return [
    ...entries().map(
      (m) =>
        (unread(m, seen.get(m.ts)) ? "● " : "   ") +
        title(m) +
        "   " +
        age(activity(m)),
    ),
    ...(root.cursor ? ["Load older"] : []),
  ];
}
function panel() {
  const choices = rows();
  row = Math.min(row, Math.max(0, choices.length - 1));
  const count = root.items.filter((m) => unread(m, seen.get(m.ts))).length;
  const total = choices.length - (root.cursor ? 1 : 0);
  const head =
    mode === "home"
      ? "DOTS            " + count + " NEW"
      : mode === "new"
        ? "NEW CONVERSATION"
        : mode === "saved"
          ? "SAVED PROMPTS"
          : (mode === "waiting" ? "AWAITING REPLY" : "CONVERSATIONS") +
            "    " +
            (row === total && root.cursor
              ? "Load older"
              : (total ? row + 1 : 0) +
                " / " +
                total +
                (root.cursor ? "+" : ""));
  const start = Math.floor(row / 6) * 6;
  const body = choices
    .slice(start, start + 6)
    .map((item, i) => (i + start === row ? ">  " : "    ") + item)
    .join("\n");
  return (
    head +
    "\n\n" +
    (body || "No conversations here") +
    "\n\n" +
    (stale ? "Stale • " + notice : notice || (demo ? "● Demo" : "● Connected"))
  );
}
function go(next: Mode, index = 0) {
  if (busy || recording || review || quick) return;
  stopWatching();
  if (mode === "read" || mode === "new")
    drafts.set(v.thread, field("compose").value);
  if (next !== "read") v = root;
  mode = next;
  menu = -1;
  row = index;
  if (!stale) notice = "";
  field("compose").value = drafts.get(v.thread) || "";
  render();
}
function openThread(m: Message) {
  if (!m) return;
  listMode = mode === "waiting" ? "waiting" : "list";
  const cached = threads.get(m.ts);
  if (!m.replies || (cached && cached.items.at(-1)?.ts === activity(m))) {
    const t = cached || view(m.ts);
    if (!t.items.length) {
      t.items = [m];
      t.id = m.ts;
    }
    threads.set(m.ts, t);
    v = t;
    lastThread = m.ts;
    go("read");
  } else void load(false, m.ts);
}
function choose() {
  if (mode === "home") {
    if (row === 0) {
      const m =
        root.items.find((m) => m.ts === lastThread) || recent(root.items)[0];
      if (m) openThread(m);
      else go("new");
    } else if (row === 5) void load();
    else go((["home", "new", "list", "waiting", "saved"] as Mode[])[row]);
  } else if (mode === "new") {
    if (row === 0) act("Record");
    else if (row === 1) go("saved");
    else {
      notice = "Type a message on your phone";
      field("compose").focus();
      draw();
    }
  } else if (mode === "saved") {
    draft = presets[row];
    quick = "confirm";
    menu = 0;
    draw();
  } else {
    const m = entries()[row];
    if (m) openThread(m);
    else if (root.cursor) void load(true);
    else go("home");
  }
}
const current = () => v.items.find((m) => m.ts === v.id);
const stamp = (m: Message) =>
  m.who +
  "   " +
  new Date(Number(m.ts) * 1000).toISOString().slice(5, 16).replace("T", " ") +
  " UTC";
let menu = -1,
  holding = false,
  recording = false,
  review = false,
  seconds = 0,
  pcm = new Uint8Array(640000),
  size = 0,
  timer = 0,
  epoch = 0;
const presetKey = "dots.replies";
let presets = [
  "What are the next steps?",
  "Give me a short summary.",
  "Tell me more.",
];
let quick: "choose" | "saved" | "confirm" | null = null;
let draft = "";
const inputs = Array.from(
  document.querySelectorAll<HTMLInputElement>("#presets input"),
);
function showPresets() {
  inputs.forEach((input, i) => (input.value = presets[i]));
}
showPresets();
el("presets").onsubmit = async (e) => {
  e.preventDefault();
  const values = inputs.map((input) => input.value.trim());
  if (values.some((value) => !value || value.length > 24)) return;
  try {
    localStorage.setItem(presetKey, JSON.stringify(values));
    presets = values;
    el("saved").textContent = "Saved on this phone";
  } catch {
    el("saved").textContent = "Could not save replies";
  }
};
try {
  const saved = JSON.parse(localStorage.getItem(presetKey) || "null");
  if (
    Array.isArray(saved) &&
    saved.length === 3 &&
    saved.every((s) => typeof s === "string" && s.trim() && s.length <= 24)
  ) {
    presets = saved;
    showPresets();
  }
} catch {
  /* Storage may be unavailable in a private WebView. */
}
function suggested() {
  const message = current();
  return message?.who === "Dot" ? message.suggestions : undefined;
}
const options = () =>
  quick === "saved"
    ? presets
    : quick === "choose"
      ? [...(suggested() || []), "Saved prompts"]
      : quick === "confirm"
        ? ["Cancel", "Send reply"]
        : review
          ? ["Discard", "Send WAV"]
          : [
              ...(v.fresh ? ["Latest message"] : []),
              "Previous message",
              "Next message",
              "Conversations",
              "Refresh",
              v.thread ? "Load replies" : "Load older",
              "Record",
              "Quick reply",
            ];
function screen() {
  if (recording)
    return (
      "● RECORDING   " +
      seconds +
      " / 20 s\n\n" +
      (holding ? "Release" : "Tap") +
      " to stop and review\nDouble tap to discard"
    );
  if (menu >= 0)
    return (
      (quick === "saved"
        ? "Saved prompts   /   Reply"
        : quick === "choose"
          ? "Quick reply   /   Suggested by Dot"
          : quick === "confirm"
            ? (v.thread
                ? "Reply in thread   /   "
                : "New conversation   /   ") +
              (demo ? "Demo" : channel) +
              "\n\n" +
              draft +
              "\n"
            : review
              ? "Clip ready  /  " + (size / 32000).toFixed(1) + " s"
              : "Dots   /   Choose action") +
      "\n" +
      options()
        .map((o, i) => (menu === i ? ">   " : "     ") + o)
        .join("\n")
    );
  if (!channel) return "Dots\n\n" + (notice || "Connect Slack on your phone");
  if (mode !== "read") return panel();
  const m = current();
  if (!m) return "No messages";
  const p = pages(m.text);
  v.page = Math.min(v.page, p.length - 1);
  const rootMessage = root.items.find((x) => x.ts === v.thread) || v.items[0];
  return (
    title(rootMessage) +
    "    " +
    (v.items.indexOf(m) + 1) +
    " / " +
    v.items.length +
    (v.cursor ? "+" : "") +
    "\n" +
    stamp(m) +
    "\n\n" +
    p[v.page] +
    "\n" +
    (stale
      ? "Stale • " + notice
      : notice ||
        (v.fresh ? "New messages • " : "") +
          "Page " +
          (v.page + 1) +
          " / " +
          p.length)
  );
}
let writes = Promise.resolve();
function draw() {
  const content = screen();
  el("lens").textContent = content;
  el("status").textContent =
    (demo ? "Demo · no Slack traffic" : channel || "Slack setup") +
    "  /  " +
    (ready ? "G2 display active" : "Phone preview") +
    "  " +
    notice;
  if (ready)
    writes = writes
      .then(async () => {
        if (content === screen())
          if (
            !(await sdk!.textContainerUpgrade(
              new TextContainerUpgrade({
                containerID: 1,
                containerName: "dots",
                content,
              }),
            ))
          )
            throw Error("Display update failed");
      })
      .catch(() => {
        el("status").textContent = "Display update failed";
      });
  const locked = recording || review || busy || !!quick;
  el("quick").disabled = locked || !current();
  el("quick").textContent = suggested()
    ? "Quick reply · Dot suggestions"
    : "Quick reply · Saved prompts";
  el("presets").querySelector("button")!.disabled = locked;
  el("reader").hidden = !demo && !session;
  el("settings").disabled = locked;

  el("thread").textContent = mode === "home" ? "Conversations" : "Home";
  el("quick").hidden = mode !== "read";
  el("latest").hidden = mode !== "read" || !v.fresh;
  el("latest").disabled = locked;
  el("latest").textContent =
    v.items.at(-1)?.who === "Dot" ? "Read latest reply" : "Latest message";
  el("holdOption").hidden = !ready || (mode !== "read" && mode !== "new");
  hold.disabled = locked;
  el("record").hidden = mode !== "read" && mode !== "new";
  el("compose").hidden = mode !== "read" && mode !== "new";
  field("compose").placeholder =
    mode === "read" ? "Reply in this thread" : "New conversation";
  el("history").hidden =
    mode !== "read" && mode !== "list" && mode !== "waiting";
  el("more").textContent = v.thread ? "More replies" : "Load older";
  el("more").disabled = locked || !v.cursor;
  for (const id of ["refresh", "thread", "record"])
    el(id).disabled = locked || (!channel && id !== "refresh");

  el("compose").querySelector("button")!.disabled = locked || !channel;
  el("tap").textContent = recording
    ? "Stop"
    : menu >= 0 || mode !== "read"
      ? "Select"
      : "Menu";
  el("up").textContent = menu >= 0 || mode !== "read" ? "↑" : "↑ Page";
  el("down").textContent = menu >= 0 || mode !== "read" ? "↓" : "↓ Page";
}
function render() {
  if (mode === "read" && v.id && v.id === v.items.at(-1)?.ts)
    seen.set(v.thread, v.id);
  draw();
  const list = el("history"),
    top = list.scrollTop;
  list.replaceChildren(
    ...(mode === "read" ? v.items : entries()).map((m, i) => {
      const b = document.createElement("button"),
        label = document.createElement("small");
      b.className = m.who === "You" ? "mine" : "";
      b.setAttribute(
        "aria-current",
        String(mode === "read" ? m.ts === v.id : i === row),
      );
      label.textContent =
        stamp(m) + (m.replies ? " · " + m.replies + " replies" : "");
      b.append(label, m.text);
      b.onclick = () => {
        if (!busy && !review && !recording && !quick)
          mode === "read" ? select(m) : openThread(m);
      };
      return b;
    }),
  );
  list.scrollTop = top;
  list
    .querySelector("[aria-current=true]")
    ?.scrollIntoView({ block: "nearest" });
}
function select(m: Message) {
  v.id = m.ts;
  v.page = 0;
  menu = -1;
  if (m === v.items.at(-1)) v.fresh = false;
  if (!stale) notice = "";
  render();
}
function handleError(e: unknown) {
  if (e instanceof AuthError) {
    settings.forget(e.message);
    return;
  }
  stale = true;
  notice = e instanceof SlackError ? e.message : "Check your connection";
}
async function load(more = false, thread = "", receipt = "") {
  if (busy || recording || review || quick || (!demo && !session)) return;
  const target = thread ? threads.get(thread) || view(thread) : v;
  if (more && !target.cursor) {
    notice = "End of history";
    draw();
    return;
  }
  busy = true;
  notice = "Loading…";
  draw();
  try {
    const data = demo
      ? sample(target.thread, more)
      : await session!.history(target.thread, more ? target.cursor : "");
    channel = data.channel;
    const last = target.items.at(-1);
    target.items = merge(target.items, data.messages);
    // Slack returns oldest-first replies but newest-first history. After
    // refreshing a long thread, allow re-traversal to catch later replies.
    if (!last || more || target.thread) target.cursor = data.cursor;
    if (!target.id) target.id = target.items.at(-1)?.ts || "";
    else if (last && last.ts !== target.items.at(-1)?.ts) target.fresh = true;
    if (more && data.messages.length) {
      const incoming = merge([], data.messages);
      target.id = (target.thread ? incoming[0] : incoming.at(-1)!).ts;
    }
    if (more) target.page = 0;
    if (target.thread) {
      threads.set(target.thread, target);
      lastThread = target.thread;
      if (thread) {
        mode = "read";
        field("compose").value = drafts.get(thread) || "";
      }
      const parent = root.items.find((m) => m.ts === target.thread);
      if (parent && !target.cursor && target.items.length) {
        parent.latest = target.items.at(-1)!.ts;
        parent.replies = target.items.length - 1;
      }
    }
    v = target;
    stale = false;
    notice = receipt || (!current() ? "No messages" : "");
  } catch (e) {
    handleError(e);
    if (receipt && session) notice = "Sent • Refresh failed";
  } finally {
    busy = false;
    render();
  }
}
// Watch only the just-posted Slack thread. A new top-level DM or a reply
// to another question cannot satisfy this check. Never advance the reader.
let watchTimer = 0,
  generation = 0;
function stopWatching() {
  clearTimeout(watchTimer);
  generation++;
}
function watchReply(after: string) {
  stopWatching();
  const id = generation,
    target = v;
  if (!session || stale || !target.thread || document.hidden) return;
  const delays = [3000, 5000, 10000, 15000, 25000];
  const active = () =>
    id === generation &&
    target === v &&
    mode === "read" &&
    !document.hidden &&
    !dialog.open;
  const paused = () => busy || recording || review || quick || menu >= 0;
  function schedule() {
    const delay = delays.shift();
    if (!delay) {
      if (paused() && notice !== "Sent • Checking for reply") return;
      notice = "No reply yet • Refresh later";
      draw();
      return;
    }
    watchTimer = window.setTimeout(async () => {
      if (!active()) return;
      if (paused()) return schedule();
      try {
        const data = await session!.history(target.thread, "", after);
        if (!active()) return;
        if (paused()) return schedule();
        const replies: Message[] = data.messages;
        const answer = replies.find(
          (m) => m.who === "Dot" && Number(m.ts) > Number(after),
        );
        if (!answer) return schedule();
        target.items = merge(target.items, replies);
        const parent = root.items.find((m) => m.ts === target.thread);
        if (parent) {
          parent.latest = target.items.at(-1)!.ts;
          parent.replies = Math.max(
            parent.replies || 0,
            target.items.length - 1,
          );
        }
        target.fresh = target.id !== target.items.at(-1)?.ts;
        notice = target.fresh ? "Dot replied • Tap for menu" : "Dot replied";
        render();
      } catch (e) {
        if (!active()) return;
        handleError(e);
        draw();
      }
    }, delay);
  }
  if (
    !target.items.some((m) => m.who === "Dot" && Number(m.ts) > Number(after))
  )
    schedule();
  else {
    notice = "Dot replied";
    draw();
  }
}
function sample(thread: string, more: boolean) {
  if (thread)
    return {
      messages: samples[thread] || root.items.filter((m) => m.ts === thread),
      cursor: "",
      channel: "Demo",
    };
  return {
    messages: more
      ? [{ ts: "1780299800", who: "Dot", text: "[Attachment]" }]
      : fixture,
    cursor: more ? "" : "older",
    channel: "Demo",
  };
}
async function send(audio: boolean, reply = "") {
  if (busy || !channel || recording || review || quick) return;
  if (demo) {
    notice = "Demo • Preview only";
    draw();
    return;
  }
  busy = true;
  stopWatching();
  notice = "Sending…";
  draw();
  let sharing = !audio;
  const thread = v.thread,
    text = reply || field("compose").value;
  try {
    let sent = "";
    if (audio) {
      const file = await session!.voice(
        pcm.subarray(0, size),
        thread,
        (stage) => {
          sharing = stage === "share";
          notice = sharing ? "Sharing in Slack…" : "Uploading WAV…";
          draw();
        },
      );
      sent = file.ts;
      // Some Slack file receipts omit the share timestamp. Match the exact
      // file ID in the selected DM before watching a particular thread.
      if (!sent) {
        busy = false;
        if (!thread) {
          drafts.set("", field("compose").value);
          mode = "list";
          row = 0;
        }
        await load(false, "", "WAV sent • Refresh for reply");
        sent =
          v.items.find((m) => m.who === "You" && m.files?.includes(file.id))
            ?.ts || "";
        if (!sent || !session) return;
        busy = true;
      }
    } else {
      sent = await session!.text(text, thread);
      if (!reply) {
        field("compose").value = "";
        drafts.delete(thread);
      }
    }
    const message: Message = {
      ts: sent,
      who: "You",
      text: audio ? "[Voice message]" : text,
    };
    if (!thread) {
      if (audio && mode === "new") drafts.set("", field("compose").value);
      listMode = "list";
      if (!root.items.some((m) => m.ts === sent))
        root.items = merge(root.items, [message]);
      lastThread = sent;
      v = view(sent);
      threads.set(sent, v);
      mode = "read";
      field("compose").value = "";
    }
    const known = v.items.some((m) => m.ts === sent);
    if (!known) v.items = merge(v.items, [message]);
    if (!v.id) v.id = sent;
    v.fresh = v.id !== v.items.at(-1)?.ts;
    const parent = root.items.find((m) => m.ts === thread);
    if (parent && !known) {
      parent.latest = sent;
      parent.replies = (parent.replies || 0) + 1;
    }
    busy = false;
    stale = false;
    notice = document.hidden
      ? "Sent • Refresh later"
      : "Sent • Checking for reply";
    render();
    watchReply(sent);
  } catch (e) {
    if (e instanceof AuthError) settings.forget(e.message);
    else
      notice =
        e instanceof SlackError
          ? e.message
          : sharing
            ? "Check Slack before retrying"
            : "Upload failed • Not shared";
  } finally {
    busy = false;
    pcm.fill(0);
    size = 0;
    draw();
  }
}
function discard() {
  holding = false;
  quick = null;
  draft = "";
  epoch++;
  clearInterval(timer);
  timer = 0;
  if (recording) void closeMic();
  recording = review = false;
  size = 0;
  seconds = 0;
  pcm.fill(0);
  menu = -1;
  draw();
}
async function closeMic() {
  if (!sdk) return false;
  for (let i = 0; i < 2; i++) {
    if (
      await sdk.audioControl(false, AudioInputSource.Glasses).catch(() => false)
    )
      return true;
  }
  notice = "Check microphone on phone";
  draw();
  return false;
}
async function stop() {
  if (!recording) return;
  holding = false;
  const id = epoch;
  recording = false;
  busy = true;
  clearInterval(timer);
  notice = "Stopping…";
  draw();
  const ok = await closeMic();
  busy = false;
  if (id !== epoch || (!ok && !demo) || !size) {
    notice = !ok ? "Check microphone on phone" : "No clip";
    discard();
    return;
  }
  review = true;
  menu = 0;
  notice = ok ? "" : "Demo • Stop unconfirmed";
  draw();
}
async function start(held = false) {
  if (!ready || !sdk) {
    notice = "Connect G2 first";
    draw();
    return;
  }
  discard();
  holding = held;
  recording = true;
  notice = "";
  draw();
  const id = epoch,
    started = Date.now();
  timer = window.setInterval(() => {
    seconds = Math.floor((Date.now() - started) / 1000);
    if (seconds >= 20) void stop();
    else draw();
  }, 500);
  const ok = await sdk
    .audioControl(true, AudioInputSource.Glasses)
    .catch(() => false);
  if (id !== epoch || !recording) {
    if (!recording) void closeMic();
    return;
  }
  if (!ok) {
    notice = "G2 mic unavailable";
    discard();
  }
}
function act(action: string) {
  if (busy || recording || quick) return;
  if (action === "Quick reply") {
    if (!current()) {
      menu = -1;
      notice = "Select a message first";
      draw();
      return;
    }
    quick = suggested()?.length ? "choose" : "saved";
    menu = 0;
    draw();
    return;
  }
  menu = -1;
  if (action === "Discard") {
    discard();
    return;
  }
  if (action === "Send WAV") {
    review = false;
    if (demo) {
      notice = "Demo • Clip discarded";
      discard();
    } else void send(true);
    return;
  }
  if (action === "Record") {
    void start();
    return;
  }
  if (action === "Refresh") {
    void load();
    return;
  }
  if (action.startsWith("Load")) {
    void load(true);
    return;
  }
  if (action === "Conversations") {
    go("list");
    return;
  }
  if (action === "Latest message" && v.items.length) {
    select(v.items.at(-1)!);
    return;
  }
  if (action.endsWith("message")) {
    const m =
      v.items[
        v.items.findIndex((x) => x.ts === v.id) +
          (action.startsWith("Previous") ? -1 : 1)
      ];
    if (m) {
      select(m);
      return;
    }
    notice = action.startsWith("Previous")
      ? "First message • Try Load older"
      : "Newest loaded message";
  }
  draw();
}
function input(type: number, physical = false) {
  if (type === 3) {
    if (recording || review || quick) {
      discard();
      return;
    }
    if (menu >= 0) {
      menu = -1;
      draw();
      return;
    }
    if (busy) return;
    if (mode === "read") {
      const id = v.thread;
      go(listMode);
      row = Math.max(
        0,
        entries().findIndex((m) => m.ts === id),
      );
      render();
      return;
    }
    if (mode !== "home") {
      go("home");
      return;
    }
    if (physical) void sdk?.shutDownPageContainer(1);
    return;
  }
  if (dialog.open || busy || (!demo && (!session || !channel))) return;
  if (recording) {
    if (!type) void stop();
    return;
  }
  if (type === 0) {
    if (quick === "choose" || quick === "saved") {
      if (quick === "choose" && menu === suggested()?.length) {
        quick = "saved";
        menu = 0;
        draw();
        return;
      }
      draft = options()[menu];
      quick = "confirm";
      menu = 0;
      draw();
      return;
    }
    if (quick === "confirm") {
      const message = draft,
        confirmed = menu === 1;
      discard();
      if (confirmed) {
        if (demo) {
          notice = "Demo • Preview only";
          draw();
        } else void send(false, message);
      }
      return;
    }
    if (menu >= 0) {
      act(options()[menu]);
      return;
    }
    if (mode !== "read") {
      choose();
      return;
    }
    menu = 0;
  } else if (type === 1 || type === 2) {
    const delta = type === 1 ? -1 : 1;
    if (menu >= 0) menu = (menu + delta + options().length) % options().length;
    else if (mode !== "read") {
      const n = rows().length;
      row = n ? (row + delta + n) % n : 0;
      if (!stale) notice = "";
      render();
      return;
    } else if (current()) {
      const next = v.page + delta;
      if (next < 0 || next >= pages(current()!.text).length)
        notice =
          next < 0 ? "First page • Tap for menu" : "Last page • Tap for menu";
      else {
        v.page = next;
        if (!stale) notice = "";
      }
    }
  }
  draw();
}
["tap", "up", "down", "back"].forEach(
  (id, i) => (el(id).onclick = () => input(i)),
);
el("quick").onclick = () => act("Quick reply");
el("latest").onclick = () => act("Latest message");
el("thread").onclick = () => go(mode === "home" ? "list" : "home");
el("record").onclick = () => act("Record");
el("refresh").onclick = () => void load();
el("more").onclick = () => void load(true);
el("compose").onsubmit = (e) => {
  e.preventDefault();
  void send(false);
};
const settings = setup((dm, offline = false) => {
  resetInbox();
  session = dm;
  demo = offline;
  channel = dm?.channel || (demo ? "Demo" : "");
  notice = "";
  stale = false;
  render();
  if (channel) void load();
});
el("settings").onclick = () => {
  menu = -1;
  stopWatching();
  if (notice === "Sent • Checking for reply") notice = "Sent • Refresh later";
  draw();
  settings.open();
};
function leave() {
  stopWatching();
  if (notice === "Sent • Checking for reply") notice = "Sent • Refresh later";
  if (recording || review || timer || quick) discard();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) leave();
});
window.addEventListener("pagehide", leave);
draw();
settings.init();
async function connect() {
  sdk = await waitForEvenAppBridge();
  ready =
    (await sdk.createStartUpPageContainer(
      new CreateStartUpPageContainer({
        containerTotalNum: 1,
        textObject: [
          new TextContainerProperty({
            containerID: 1,
            containerName: "dots",
            xPosition: 0,
            yPosition: 0,
            width: 576,
            height: 288,
            paddingLength: 4,
            borderWidth: 0,
            borderColor: 5,
            isEventCapture: 1,
            content: screen(),
          }),
        ],
      }),
    )) === 0;
  sdk.onDeviceStatusChanged((s) => {
    if (
      ["disconnected", "connectionFailed"].includes(s.connectType) ||
      s.isWearing === false
    )
      leave();
  });
  sdk.onEvenHubEvent((e) => {
    if (e.audioEvent) {
      if (recording && e.audioEvent.source === AudioInputSource.Glasses) {
        const bytes = e.audioEvent.audioPcm.subarray(0, pcm.length - size);
        pcm.set(bytes, size);
        size += bytes.length;
        if (size === pcm.length) void stop();
      }
      return;
    }
    const event = e.sysEvent || e.textEvent;
    if (!event) return;
    const type = event.eventType ?? E.CLICK_EVENT;
    if (
      type === E.LONG_PRESS_EVENT &&
      hold.checked &&
      ready &&
      channel &&
      (mode === "read" || mode === "new") &&
      menu < 0 &&
      !recording &&
      !busy &&
      !review &&
      !quick &&
      !document.hidden &&
      !dialog.open
    ) {
      void start(true);
      return;
    }
    if (type === E.LONG_PRESS_RELEASE_EVENT && holding) {
      void stop();
      return;
    }
    if (type >= 5 && type <= 7) leave();
    else if (type <= 3) input(type, true);
  });
  draw();
}
void connect().catch(() => {
  el("status").textContent = "Even bridge unavailable";
});
