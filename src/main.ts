import "./style.css";
import {
  AudioInputSource,
  CreateStartUpPageContainer,
  OsEventTypeList as E,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
} from "@evenrealities/even_hub_sdk";
import manifest from "../app.json";
import { pages, merge, type Message } from "./reader";
const host = manifest.permissions[1].whitelist![0],
  demo = host === "https://demo.invalid";
const el = (id: string) => document.getElementById(id) as HTMLButtonElement;
const sessionKey = "dotSession:" + host;
const dialog = document.querySelector("dialog")!;
const field = (id: string) => el(id).querySelector("input")!;
let sdk: Awaited<ReturnType<typeof waitForEvenAppBridge>> | undefined;
let ready = false,
  session = "",
  channel = "",
  notice = "",
  busy = false,
  stale = false;
const fixture: Message[] = [
  {
    ts: "1780300800",
    who: "You",
    text: "What changed for the morning walk?",
    replies: 2,
  },
  {
    ts: "1780300860",
    who: "Dot",
    text: "The north entrance opens at nine. Meet by the lake instead.\n\nThe riverside path is open again. Follow the water until you see the red footbridge, then turn left for the garden.\n\nI moved the coffee stop to the terrace. It opens at eight.",
  },
  { ts: "1780300920", who: "You", text: "When should I leave?" },
  {
    ts: "1780300980",
    who: "Dot",
    text: "Leave at 8:15 for a quiet walk along the river. You’ll reach the garden by nine.",
  },
];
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
const current = () => v.items.find((m) => m.ts === v.id);
const stamp = (m: Message) =>
  m.who +
  "   " +
  new Date(Number(m.ts) * 1000).toISOString().slice(5, 16).replace("T", " ") +
  " UTC";
let menu = -1,
  recording = false,
  review = false,
  seconds = 0,
  pcm = new Uint8Array(640000),
  size = 0,
  timer = 0,
  epoch = 0;
const presetKey = "dots.replies." + host;
let presets = [
  "What are the next steps?",
  "Give me a short summary.",
  "Tell me more.",
];
let quick: "choose" | "confirm" | null = null;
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
const options = () =>
  quick === "choose"
    ? presets
    : quick === "confirm"
      ? ["Cancel", "Send reply"]
      : review
        ? ["Discard", "Send WAV"]
        : [
            "Previous message",
            "Next message",
            v.thread ? "Back to history" : "Open thread",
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
      " / 20 s\n\nTap to stop and review\nDouble tap to discard"
    );
  if (menu >= 0)
    return (
      (quick === "choose"
        ? "Quick reply   /   Choose a phrase"
        : quick === "confirm"
          ? "Reply in thread   /   " +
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
  const m = current();
  if (!m) return "Dots Bridge\n\n" + (notice || "Connect Slack on your phone");
  const p = pages(m.text);
  v.page = Math.min(v.page, p.length - 1);
  return (
    stamp(m) +
    "   " +
    (v.page + 1) +
    "/" +
    p.length +
    (v.thread ? "   Thread" : "") +
    "\n\n" +
    p[v.page] +
    "\n\n" +
    (stale
      ? "Stale • " + notice
      : notice ||
        (v.fresh
          ? "New messages • Tap for menu"
          : (demo ? "Demo  /  " : "") + "Swipe pages • Tap for menu"))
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
          await sdk!.textContainerUpgrade(
            new TextContainerUpgrade({
              containerID: 1,
              containerName: "dots",
              content,
            }),
          );
      })
      .catch(() => {
        el("status").textContent = "Display update failed";
      });
  const locked = recording || review || busy || !!quick;
  el("quick").disabled = locked || !current();
  el("presets").querySelector("button")!.disabled = locked;
  el("reader").hidden = !demo && !session;
  el("settings").disabled = locked;
  el("disconnect").hidden = !session;
  el("thread").textContent = v.thread ? "History" : "Thread";
  el("more").textContent = v.thread ? "More replies" : "Load older";
  el("more").disabled = locked || !v.cursor;
  for (const id of ["refresh", "thread", "record"])
    el(id).disabled = locked || (!channel && id !== "refresh");
  el("compose").hidden = demo || !!v.thread;
  el("compose").querySelector("button")!.disabled = locked || !channel;
  el("tap").textContent = recording ? "Stop" : menu >= 0 ? "Select" : "Menu";
  el("up").textContent = menu >= 0 ? "↑" : "↑ Page";
  el("down").textContent = menu >= 0 ? "↓" : "↓ Page";
}
function render() {
  draw();
  const list = el("history"),
    top = list.scrollTop;
  list.replaceChildren(
    ...v.items.map((m) => {
      const b = document.createElement("button"),
        label = document.createElement("small");
      b.className = m.who === "You" ? "mine" : "";
      b.setAttribute("aria-current", String(m.ts === v.id));
      label.textContent =
        stamp(m) + (m.replies ? " · " + m.replies + " replies" : "");
      b.append(label, m.text);
      b.onclick = () => {
        if (!busy && !review && !recording && !quick) select(m);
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
async function api(path: string, data: object = {}) {
  const response = await fetch(host + "/" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session,
      "Content-Type":
        data instanceof Uint8Array
          ? "application/octet-stream"
          : "application/json",
    },
    body:
      data instanceof Uint8Array ? data.slice().buffer : JSON.stringify(data),
    signal: AbortSignal.timeout(42000),
    redirect: "error",
  });
  const result = await response.json();
  if (!response.ok) {
    if (result.error === "Reconnect Slack") {
      session = channel = "";
      root = v = view();
      if (!dialog.open) dialog.showModal();
      el("error").textContent = "Session expired. Connect Slack again.";
    }
    throw Error(result.error || "Check connection");
  }
  return result;
}
async function load(more = false, thread = "", receipt = "") {
  if (busy || recording || review || (!demo && !session)) return;
  const target = thread ? view(thread) : v;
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
      : await api("history", {
          thread: target.thread,
          cursor: more ? target.cursor : "",
        });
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
    v = target;
    stale = false;
    notice = receipt || (!current() ? "No messages • Tap for menu" : "");
  } catch (e) {
    stale = true;
    notice = receipt || (e as Error).message.slice(0, 32);
  } finally {
    busy = false;
    render();
  }
}
function sample(thread: string, more: boolean) {
  if (thread)
    return {
      messages: [
        fixture[0],
        { ts: "1780300810", who: "You", text: "Is the café open?" },
        { ts: "1780300820", who: "Dot", text: "Yes, from eight." },
      ],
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
  if (busy || demo || !channel || recording || review || quick) return;
  busy = true;
  notice = "Sending…";
  draw();
  try {
    await api(
      audio ? "audio" : "text",
      audio
        ? pcm.slice(0, size)
        : reply
          ? { text: reply, thread: v.thread || v.id }
          : { text: field("compose").value },
    );
    if (!audio && !reply) field("compose").value = "";
    if (!reply) v = root;
    busy = false;
    await load(false, "", "Slack accepted • Refresh for reply");
  } catch {
    notice = "Check Slack before retrying";
  } finally {
    busy = false;
    pcm.fill(0);
    size = 0;
    draw();
  }
}
function discard() {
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
async function start() {
  if (!ready || !sdk) {
    notice = "Connect G2 first";
    draw();
    return;
  }
  discard();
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
    quick = "choose";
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
  if (action === "Back to history") {
    v = root;
    notice = "";
    render();
    return;
  }
  if (action === "Open thread") {
    if (current()?.replies) void load(false, v.id);
    else {
      notice = "No replies • Try Refresh";
      draw();
    }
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
    if (v.thread && !busy) {
      act("Back to history");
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
    if (quick === "choose") {
      draft = presets[menu];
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
          notice = "Demo • Reply preview only";
          draw();
        } else void send(false, message);
      }
      return;
    }
    if (menu >= 0) {
      act(options()[menu]);
      return;
    }
    menu = 0;
  } else if (type === 1 || type === 2) {
    const delta = type === 1 ? -1 : 1;
    if (menu >= 0) menu = (menu + delta + options().length) % options().length;
    else if (current()) {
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
el("thread").onclick = () => act(options()[2]);
el("record").onclick = () => act("Record");
el("refresh").onclick = () => void load();
el("more").onclick = () => void load(true);
el("compose").onsubmit = (e) => {
  e.preventDefault();
  void send(false);
};
el("settings").onclick = () => {
  menu = -1;
  draw();
  dialog.showModal();
};
el("close").onclick = () => dialog.close();
el("target").textContent = demo
  ? "Offline demo. Build with your bridge address to enable Slack."
  : "Private bridge · " + host;
for (const id of ["login", "pair", "url"]) el(id).hidden = demo;
if (!demo) {
  el("login").setAttribute("href", host + "/login");
  el("url").textContent = "Or open in a browser: " + host + "/login";
}
el("pair").onsubmit = async (e) => {
  e.preventDefault();
  try {
    const data = await api("pair", { code: field("pair").value.trim() });
    field("pair").value = "";
    session = data.id;
    el("error").textContent = "";
    root = v = view();
    channel = "";
    stale = false;
    render();
    if (sdk) {
      if (!(await sdk.setLocalStorage(sessionKey, session)))
        throw Error("Could not save session");
      if (!(await sdk.setLocalStorage("dotWidget", data.widget)))
        throw Error("Could not save widget setting");
    }
    dialog.close();
    await load();
  } catch (e) {
    el("error").textContent = (e as Error).message;
  }
};
el("disconnect").onclick = async () => {
  try {
    await api("disconnect");
  } catch {
    el("error").textContent = "Local sign-out only. Revoke access in Slack.";
  }
  field("compose").value = "";
  session = channel = notice = "";
  root = v = view();
  stale = false;
  discard();
  render();
  await sdk?.setLocalStorage(sessionKey, "");
  await sdk?.setLocalStorage("dotWidget", "");
};
function leave() {
  if (recording || review || timer || quick) discard();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) leave();
});
window.addEventListener("pagehide", leave);
if (demo) void load();
else {
  draw();
  dialog.showModal();
}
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
    if (type >= 5 && type <= 7) leave();
    else if (type <= 3) input(type, true);
  });
  if (!demo && !session) {
    session = (await sdk.getLocalStorage(sessionKey)) || "";
    if (session) {
      dialog.close();
      await load();
    }
  }
  draw();
}
void connect().catch(() => {
  el("status").textContent = "Even bridge unavailable";
});
