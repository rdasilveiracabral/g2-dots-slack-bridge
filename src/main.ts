import { setup, type DM } from "./setup";
import { instruction, todayInstruction } from "../replies.mjs";
import { foregroundPoll } from "./poll";
import { savedPins } from "./pins";
import { latestAnswer, pinFor } from "./today";
import { facePng, type Face } from "./pixel";
import { dashboard } from "./widget";
import bubble from "../icon.png?inline";
import { captions, warmCaptions } from "./captions";
import { UploadError } from "./audio";
import { AuthError, RateLimitError, SlackError } from "./slack";
import "./style.css";
import {
  AudioInputSource,
  CreateStartUpPageContainer,
  ImageRawDataUpdate,
  ImageContainerProperty,
  OsEventTypeList as E,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
} from "@evenrealities/even_hub_sdk";
import {
  activity,
  age,
  awaiting,
  fitLine,
  localTime,
  recent,
  threadSummary,
  title,
  updateActivity,
  unreadCount,
  unreadMark,
} from "./inbox";

import { pages, merge, line, type Message } from "./reader";
let session: DM | undefined,
  demo = false;
const el = (id: string) => document.getElementById(id) as HTMLButtonElement;

const dialog = document.querySelector("dialog")!;
const field = (id: string) => el(id).querySelector("input")!;
const hold = document.querySelector<HTMLInputElement>("#hold")!;
const suggestions = document.querySelector<HTMLInputElement>("#suggestions")!;
const revealLines = document.querySelector<HTMLInputElement>("#reveal")!;
const showCaptions = document.querySelector<HTMLInputElement>("#captions")!;
const pins = savedPins();
for (const option of [showCaptions, revealLines]) {
  const pref = "dots." + option.id;
  try {
    option.checked = localStorage.getItem(pref) !== "off";
  } catch {}
  option.onchange = () => {
    try {
      localStorage.setItem(pref, option.checked ? "on" : "off");
    } catch {}
    if (option === showCaptions && option.checked) warmCaptions();
  };
}
el("suggestionRequest").textContent = instruction;
try {
  suggestions.checked = localStorage.getItem("dots.suggestions") !== "off";
} catch {
  /* Keep the default for this session. */
}
suggestions.onchange = () => {
  promptPreview();
  try {
    localStorage.setItem(
      "dots.suggestions",
      suggestions.checked ? "on" : "off",
    );
  } catch {
    /* Session only. */
  }
};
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
    after: "",
    pendingReply: "",
    fresh: false,
  };
}
let root = view(),
  v = root;
type Mode = "home" | "list" | "waiting" | "read" | "saved";
let mode: Mode = "home",
  row = 0,
  lastThread = "",
  listMode: "list" | "waiting" = "list";
const threads = new Map<string, ReturnType<typeof view>>();
const seen = new Map<string, string>();
const widget = dashboard({
  items: () => root.items,
  pins: () => pins.get(),
  seen,
  name: () => session?.dotName || "DOTS",
  icon: bubble.split(",")[1],
  latest: (m) => threads.get(m.ts)?.items.at(-1),
  changed: () => {
    promptPreview();
    if (mode === "list" || mode === "home") render();
  },
  session: () => session,
  revoked: (error) => settings.forget(error.message),
});
function promptPreview() {
  el("suggestionRequest").textContent = !suggestions.checked
    ? "Off. Nothing will be added to your message."
    : widget.contextual()
      ? todayInstruction
      : instruction;
}
function pinAction() {
  const m = root.items.find((x) => x.ts === v.thread);
  if (!m) return;
  const answer = latestAnswer(m, widget.latest(m));
  const existing =
    widget.focus().find((f) => f.root === m && f.pinned)?.pin ??
    pins.get().find((p) => p.ts === v.thread);
  const pin = existing ?? pinFor(m, answer);
  const name = pin.kind === "briefing" ? "daily briefing" : pin.kind;
  return {
    pin,
    label: (existing ? "Unpin " : "Pin ") + name,
    remove: !!existing,
  };
}
el("clearPins").onclick = () => {
  pins.clear();
  render();
};
const drafts = new Map<string, string>();
function resetInbox() {
  stopReveal();
  polling.stop();
  scanCursor = "";
  stopWatching();
  busy = false;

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
  return awaiting(m, widget.latest(m));
}
function entries(
  pinned = widget
    .focus()
    .filter((f) => f.pinned)
    .map((f) => f.root),
) {
  return [
    ...pinned,
    ...recent(root.items).filter((m) => !pinned.includes(m)),
  ].filter((m) => mode !== "waiting" || waiting(m));
}
function chatLabel(m: Message) {
  return threadSummary(m, widget.latest(m)) || title(m);
}
function chatRow(m: Message, pinned: boolean) {
  const time = age(activity(m));
  const star = pinned ? "* " : "";
  return (
    unreadMark(m, seen.get(m.ts)) +
    star +
    fitLine(chatLabel(m), 496 - time.length * 11 - star.length * 10) +
    "   " +
    time
  );
}
function refreshSummaries() {
  const start = Math.floor(row / 6) * 6;
  void widget.refresh(
    mode === "list" && suggestions.checked
      ? entries().slice(start, start + 6)
      : [],
  );
}
function homeItems() {
  const resume =
    root.items.find((m) => m.ts === lastThread) || recent(root.items)[0];
  const pending = root.items.filter(waiting).length;
  const items = [];
  const focus = widget.focus();
  if (widget.enabled() || focus.length) {
    const top = focus.map((f) => f.root);
    for (const chat of [
      ...top,
      ...recent(root.items).filter((m) => !top.includes(m)),
    ].slice(0, 3))
      items.push({
        id: chat.ts,
        label: chatRow(
          chat,
          focus.some((f) => f.root === chat && f.pinned),
        ),
        choose: () => openThread(chat),
      });
  } else if (resume)
    items.push({
      id: resume.ts,
      label: fitLine("Continue · " + chatLabel(resume), 514),
      choose: () => openThread(resume),
    });
  items.push({
    id: "voice",
    label: "New voice message",
    choose: () => act("Record"),
  });
  if (root.items.length || root.cursor || stale)
    items.push({
      id: "list",
      label:
        "Conversations     " + root.items.length + (root.cursor ? "+" : ""),
      choose: () => go("list"),
    });
  if (pending)
    items.push({
      id: "waiting",
      label: "Awaiting reply     " + pending,
      choose: () => go("waiting"),
    });
  items.push({
    id: "saved",
    label: "Saved prompts",
    choose: () => go("saved"),
  });
  return items;
}
function rows() {
  if (mode === "home") return homeItems().map((item) => item.label);
  if (mode === "saved") return presets;
  const pinned = widget
    .focus()
    .filter((f) => f.pinned)
    .map((f) => f.root);
  return [
    ...entries(pinned).map((m) => chatRow(m, pinned.includes(m))),
    ...(root.cursor ? ["Load older"] : []),
  ];
}
// The G2 text area fits ten rows. Keep controls in the same place as the
// live transcript grows, the selection moves or the wearer turns a page.
function withFooter(body: string, controls: string) {
  const lines = body.split("\n").length + controls.split("\n").length;
  return body + "\n".repeat(1 + Math.max(0, 10 - lines)) + controls;
}
function panel() {
  const choices = rows();
  row = Math.min(row, Math.max(0, choices.length - 1));
  const count = unreadCount(root.items, seen);
  const total = choices.length - (root.cursor ? 1 : 0);
  const head =
    mode === "home"
      ? line(session?.dotName || "DOTS", 270) + "        " + count + " NEW"
      : mode === "saved"
        ? "SAVED PROMPTS"
        : (mode === "waiting" ? "AWAITING REPLY" : "CONVERSATIONS") +
          "    " +
          (row === total && root.cursor
            ? "Load older"
            : (total ? row + 1 : 0) + " / " + total + (root.cursor ? "+" : ""));
  const start = mode === "home" ? 0 : Math.floor(row / 6) * 6;
  const body = choices
    .slice(start, start + (mode === "home" ? 7 : 6))
    .map(
      (item, i) =>
        (i + start === row ? ">  " : "    ") +
        (mode === "saved" ? line(item, 470) : item),
    )
    .join("\n");
  return withFooter(
    head + "\n\n" + (body || "Nothing here yet"),
    stale
      ? "Stale • " + notice
      : notice === "No messages" && mode === "home"
        ? "No messages • Tap to record"
        : notice ||
          (demo ? "Demo • " : "") +
            (mode === "home"
              ? "Swipe to move • Tap to select"
              : "Tap to select • Double tap back"),
  );
}
function go(next: Mode, index = 0) {
  if (busy || recording || review || quick) return;
  stopReveal();
  const checkInbox = next === "list" || next === "waiting";
  stopWatching();
  if (mode === "read" || mode === "home")
    drafts.set(mode === "read" ? v.thread : "", field("compose").value);
  if (next !== "read") v = root;
  mode = next;
  menu = -1;
  row = index;
  if (!stale) notice = "";
  field("compose").value = drafts.get(v.thread) || "";
  render();
  if (checkInbox && session) void load();
}
// Hold a selection by its Slack timestamp (or control ID), never its
// position. A newly active chat should not steal a swipe or a pending tap.
function selectedKey() {
  if (mode === "home") return homeItems()[row]?.id;
  if (mode === "waiting" || mode === "list")
    return entries()[row]?.ts || "older";
}
function keepSelection(key?: string) {
  if (!key) return;
  const index =
    mode === "home"
      ? homeItems().findIndex((i) => i.id === key)
      : key === "older"
        ? entries().length
        : entries().findIndex((m) => m.ts === key);
  if (index >= 0) row = index;
}
function openThread(m: Message) {
  if (!m) return;
  if (mode === "home") drafts.set("", field("compose").value);
  listMode = mode === "waiting" ? "waiting" : "list";
  const cached = threads.get(m.ts);
  if (cached?.cursor || (cached && demo)) {
    // Continue a paginated read with the same cursor when we reach the edge.
    v = cached;
    lastThread = m.ts;
    go("read");
  } else void load(false, m.ts);
}
function choose() {
  if (mode === "home") {
    homeItems()[row]?.choose();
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
function stamp(m: Message) {
  const author = m.who === "Dot" ? session?.dotName || "Dot" : m.who;
  return line(author, 225) + "   " + localTime(m.ts);
}
let menu = -1,
  holding = false,
  recording = false,
  review = false,
  seconds = 0,
  pcm = new Uint8Array(640000),
  size = 0,
  timer = 0,
  epoch = 0;
let transcript: ReturnType<typeof captions> | undefined;
function captionLines() {
  if (!showCaptions.checked) return "Audio only";
  if (!transcript?.text) return recording ? transcript?.status : "No captions";
  return pages(transcript.text).join("\n").split("\n").slice(-4).join("\n");
}
function meter() {
  const samples = new Int16Array(pcm.buffer, 0, Math.floor(size / 2));
  let energy = 0;
  const n = Math.min(samples.length, 2400);
  for (let i = samples.length - n; i < samples.length; i++)
    energy += samples[i] ** 2;
  const rms = Math.sqrt(energy / (n || 1));
  const bars = Math.min(7, Math.max(0, Math.round(Math.log2(rms / 32 + 1))));
  return "|".repeat(bars) + ".".repeat(7 - bars);
}

let revealTimer = 0,
  exposed = 0;
function stopReveal() {
  clearTimeout(revealTimer);
  exposed = 0;
}
function revealed(m: Message, page: string) {
  return exposed && v.page === 0 && m.who === "Dot"
    ? page.split("\n").slice(0, exposed).join("\n")
    : page;
}
function selectIncoming(m: Message) {
  select(m);
  const n = pages(m.text)[0].split("\n").length;
  if (
    n < 2 ||
    !revealLines.checked ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  exposed = 1;
  draw();
  function more() {
    if (
      !exposed ||
      current() !== m ||
      menu >= 0 ||
      recording ||
      busy ||
      document.hidden
    ) {
      stopReveal();
      return;
    }
    if (++exposed >= n) stopReveal();
    else revealTimer = window.setTimeout(more, 160);
    draw();
  }
  revealTimer = window.setTimeout(more, 160);
}
const presetKey = "dots.replies";
let presets = [
  "What are the next steps?",
  "Give me a short summary.",
  "Tell me more.",
];
let quick: "method" | "choose" | "saved" | "confirm" | null = null;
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
  return (demo || suggestions.checked) && message?.who === "Dot"
    ? message.suggestions
    : undefined;
}
function hasNext() {
  return !!v.cursor || v.id !== v.items.at(-1)?.ts;
}
function options() {
  if (quick === "saved") return presets;
  if (quick === "confirm") return ["Cancel", "Send reply"];
  if (quick === "method" || quick === "choose") {
    const choices = suggested();
    const replies = choices ? [...choices, "Saved prompts"] : presets;
    return quick === "method" ? ["Record", ...replies] : replies;
  }
  if (review) return ["Discard", "Send voice", "Record again"];
  const actions = ["Record", "Quick reply"];
  if (v.fresh) actions.unshift("Latest message");
  if (v.id !== v.items[0]?.ts) actions.push("Previous message");
  if (hasNext() && !(v.fresh && v.id === v.items.at(-2)?.ts))
    actions.push("Next message");
  const pin = pinAction();
  if (pin) actions.push(pin.label);
  return [...actions, "Conversations"];
}
function destination() {
  const parent = root.items.find((m) => m.ts === v.thread) || v.items[0];
  const name = demo ? "Demo" : session?.dotName || "Dot";
  return line(
    v.thread && parent ? "Reply · " + title(parent) : "New chat · " + name,
  );
}
function menuScreen() {
  const choices = options()
    .map((o, i) => (menu === i ? ">   " : "     ") + line(o, 460))
    .join("\n");
  if (review)
    return withFooter(
      "Clip ready  /  " +
        (size / 32000).toFixed(1) +
        " s" +
        (transcript?.text ? "   •   Approx. captions" : "") +
        "\n" +
        destination() +
        "\n" +
        captionLines(),
      choices,
    );
  if (quick === "confirm")
    return withFooter(
      destination() + "\n\n" + pages(draft)[0] + "\n\n" + choices,
      "Double tap to cancel",
    );
  const header =
    quick === "saved"
      ? "Saved prompts"
      : quick
        ? suggested()
          ? "Quick reply · " + fitLine(session?.dotName || "Dot", 340)
          : "Quick reply · Saved prompts"
        : "Message options";
  return withFooter(
    header + "\n\n" + choices,
    "Tap to choose • Double tap back",
  );
}
function screen() {
  if (recording)
    return withFooter(
      "● RECORDING   " +
        seconds +
        " / 20 s   " +
        meter() +
        "\n" +
        destination() +
        "\n" +
        captionLines(),
      (holding ? "Release" : "Tap or swipe down") +
        " to review\nDouble tap to discard",
    );
  if (menu >= 0) return menuScreen();
  if (!channel) return "Dots\n\n" + (notice || "Connect Slack on your phone");
  if (mode !== "read") return panel();
  const m = current();
  if (!m) return "No messages";
  const p = pages(m.text);
  v.page = Math.min(v.page, p.length - 1);
  const rootMessage = root.items.find((x) => x.ts === v.thread) || v.items[0];
  return withFooter(
    line(title(rootMessage), 320) +
      "    " +
      (v.items.indexOf(m) + 1) +
      " / " +
      v.items.length +
      (v.cursor ? "+" : "") +
      "\n" +
      stamp(m) +
      "\n\n" +
      revealed(m, p[v.page]),
    stale
      ? "Stale • " + notice
      : notice ||
          (v.fresh ? "New messages • " : "") +
            "Page " +
            (v.page + 1) +
            " / " +
            p.length +
            (v.page < p.length - 1
              ? " • ↓ Next page"
              : hasNext()
                ? " • ↓ Next message"
                : " • Tap for menu • ↓ Reply"),
  );
}
let writes = Promise.resolve();
let lastFace: Face | undefined,
  lastPaint = "";
function expression(): Face {
  if (recording) return "voice";
  if (stale || /failed|unavailable|cannot|check slack/i.test(notice))
    return "error";
  if (v.pendingReply || busy) return "waiting";
  if (mode === "read" && current()?.card?.kind === "change") return "change";
  return v.fresh ||
    (mode === "read" ? current()?.who === "Dot" : unreadCount(root.items, seen))
    ? "ready"
    : "calm";
}
let displayRevision = 0,
  lastWrite = 0;
function showOnGlasses(content: string) {
  const revision = ++displayRevision;
  // UI transitions may draw several times in a single tick. Only send the
  // newest frame, and allow the glasses to finish painting the previous one.
  writes = writes
    .then(async () => {
      if (revision !== displayRevision) return;
      if (lastPaint === content && lastFace === expression()) return;
      const delay = 110 - (performance.now() - lastWrite);
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      if (revision !== displayRevision) return;
      lastWrite = performance.now();
      const ok = await sdk!.textContainerUpgrade(
        new TextContainerUpgrade({
          containerID: 1,
          containerName: "dots",
          content,
        }),
      );
      if (!ok) throw Error("Display update failed");
      lastPaint = content;
      const face = expression();
      if (face !== lastFace && revision === displayRevision) {
        lastFace = face;
        try {
          await sdk!.updateImageRawData(
            new ImageRawDataUpdate({
              containerID: 2,
              containerName: "face",
              imageData: Array.from(atob(facePng(face)), (c) =>
                c.charCodeAt(0),
              ),
            }),
          );
        } catch {
          /* Text controls stay usable on hosts without image updates. */
        }
      }
    })
    .catch(() => {
      if (revision === displayRevision)
        el("status").textContent = "Display update failed";
    });
}
function draw() {
  el("clearPins").hidden = !pins.get().length;
  const content = screen();
  el("lens").textContent = content;
  el("status").textContent =
    (demo ? "Demo · no Slack traffic" : channel || "Slack setup") +
    "  /  " +
    (ready ? "G2 display active" : "Phone preview") +
    "  " +
    notice;
  if (ready) showOnGlasses(content);
  const locked = recording || review || busy || !!quick;
  el("quick").disabled = locked || !current();
  el("quick").textContent = suggested()
    ? "Quick reply · Suggestions"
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
  el("holdOption").hidden = !ready || (mode !== "read" && mode !== "home");
  hold.disabled = locked;
  el("record").hidden = mode !== "read" && mode !== "home";
  el("compose").hidden = mode !== "read" && mode !== "home";
  field("compose").placeholder =
    mode === "read" ? "Reply in this thread" : "New conversation";
  el("history").hidden =
    mode !== "read" && mode !== "list" && mode !== "waiting";
  el("more").hidden = !root.cursor || (mode !== "list" && mode !== "waiting");
  el("more").disabled = locked;
  for (const id of ["thread", "record"]) el(id).disabled = locked || !channel;

  el("compose").querySelector("button")!.disabled = locked || !channel;
  el("tap").textContent = recording
    ? "Stop"
    : menu >= 0 || mode !== "read"
      ? "Select"
      : "Menu";
  el("up").textContent = menu >= 0 || mode !== "read" ? "↑" : "↑ Page";
  el("down").textContent =
    recording && !holding
      ? "↓ Review"
      : menu >= 0 || mode !== "read"
        ? "↓"
        : "↓ Page";
  const message = current();
  if (
    mode === "read" &&
    !recording &&
    menu < 0 &&
    message &&
    v.page === pages(message.text).length - 1
  )
    el("down").textContent = hasNext() ? "↓ Next" : "↓ Reply";
}
function render() {
  if (mode === "read" && v.id && v.id === v.items.at(-1)?.ts)
    seen.set(v.thread, v.id);
  if (
    session &&
    !busy &&
    !stale &&
    (root.items.length || notice === "No messages")
  )
    widget.sync();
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
      b.append(label, mode === "read" ? m.text : chatLabel(m));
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
function select(m: Message, page = 0) {
  stopReveal();
  v.id = m.ts;
  v.page = page;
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
  const account = session;
  if (more && !target.cursor) {
    notice = "End of history";
    draw();
    return;
  }
  busy = true;
  stopReveal();
  notice = "Loading…";
  draw();
  try {
    const last = target.items.at(-1);
    const after = more ? target.after : thread && last ? last.ts : "";
    const data = demo
      ? sample(target.thread, more)
      : await session!.history(target.thread, more ? target.cursor : "", after);
    if (session !== account) return;
    channel = data.channel;
    if (!target.thread)
      for (const m of data.messages)
        updateActivity(m, threads.get(m.ts)?.items);
    target.items = merge(target.items, data.messages);
    // Slack cursors must keep the original oldest timestamp across pages.
    target.after = after;
    if (!last || more || target.thread) target.cursor = data.cursor;
    const newest = target.items.at(-1);
    if (
      thread &&
      last &&
      newest &&
      (target.fresh ||
        last.ts !== newest.ts ||
        (newest.who === "Dot" && last.text !== newest.text))
    ) {
      // Returning after sending a reply should open the new answer on page one.
      target.id = newest.ts;
      target.page = 0;
      target.fresh = false;
    }
    if (!target.id) target.id = target.items.at(-1)?.ts || "";
    if (more && target.thread && last) {
      const next = target.items.find((m) => Number(m.ts) > Number(last.ts));
      if (next) {
        target.id = next.ts;
        target.page = 0;
        target.fresh = false;
      }
    }
    if (target.thread) {
      threads.set(target.thread, target);
      lastThread = target.thread;
      if (thread) {
        mode = "read";
        field("compose").value = drafts.get(thread) || "";
      }
      const parent = root.items.find((m) => m.ts === target.thread);
      if (parent) updateActivity(parent, target.items);
    }
    v = target;
    stale = false;
    notice = receipt || (!current() ? "No messages" : "");
    if (thread && session) {
      // An unfinished conversation can also be opened after an app restart.
      if (!target.cursor && newest?.who === "You" && target.id === newest.ts) {
        target.pendingReply = newest.ts;
        notice = "Sent • Checking for reply";
        watchReply(newest.ts);
      } else target.pendingReply = "";
    }
  } catch (e) {
    if (session !== account) return;
    handleError(e);
    if (receipt && session) notice = "Sent • Reopen to check";
  } finally {
    if (session === account) {
      busy = false;
      render();
      if (!target.thread && !stale) refreshSummaries();
    }
  }
}
// Foreground only. A single root read picks up new DMs and latest_reply
// changes. Rotate a second page through older loaded threads. The separate
// fast watcher owns a just-sent message until the first answer arrives.
let scanCursor = "";
const polling = foregroundPoll(
  () =>
    !!session &&
    !document.hidden &&
    !dialog.open &&
    !busy &&
    !recording &&
    !review &&
    !quick &&
    menu < 0,
  async (valid) => {
    const dm = session!;
    const target = v;
    const currentSession = () => valid() && session === dm;
    try {
      // Expire a card even if Slack is temporarily unreachable.
      widget.sync();
      const page = await dm.history();
      if (!currentSession()) return;
      const key = selectedKey();
      const absorb = (messages: Message[]) => {
        for (const m of messages) {
          const old = root.items.find((r) => r.ts === m.ts);
          if (old && Number(activity(old)) > Number(activity(m))) {
            m.latest = old.latest;
            m.replies = old.replies;
          }
          updateActivity(m, threads.get(m.ts)?.items);
        }
        root.items = merge(root.items, messages);
      };
      const first = root.items.length === 0;
      absorb(page.messages);
      if (first) root.cursor = page.cursor;
      const missing = root.items.filter(
        (r) => !page.messages.some((m) => m.ts === r.ts),
      );
      if (root.items.length && notice === "No messages") notice = "";
      if (stale && mode !== "read") {
        stale = false;
        notice = "";
      }
      keepSelection(key);
      render();
      if (missing.length && page.cursor) {
        const older = await dm.history("", scanCursor || page.cursor);
        if (!currentSession()) return;
        scanCursor = older.cursor;
        const selected = selectedKey();
        absorb(
          older.messages.filter((m) => missing.some((r) => r.ts === m.ts)),
        );
        keepSelection(selected);
        render();
      } else scanCursor = "";
      // A pin can be several pages back after a cold start.
      for (const pin of pins.get()) {
        if (!currentSession()) return;
        if (page.messages.some((m) => m.ts === pin.ts)) continue;
        const data = await dm.history(pin.ts);
        if (!currentSession()) return;
        const selected = selectedKey();
        absorb(data.messages.filter((m) => m.ts === pin.ts));
        keepSelection(selected);
      }
      if (!currentSession()) return;
      if (
        target === v &&
        mode === "read" &&
        !target.pendingReply &&
        !target.cursor &&
        target.items.length
      ) {
        const last = target.items.at(-1)!;
        const data = await dm.history(target.thread, "", last.ts);
        if (
          !currentSession() ||
          target !== v ||
          target.pendingReply ||
          target.cursor ||
          target.items.at(-1) !== last
        )
          return;
        const follow =
          target.id === last.ts && target.page === pages(last.text).length - 1;
        target.items = merge(target.items, data.messages);
        if (data.cursor) {
          target.after = last.ts;
          target.cursor = data.cursor;
        }
        const newest = target.items.at(-1)!;
        const parent = root.items.find((r) => r.ts === target.thread);
        if (parent) updateActivity(parent, target.items);
        if (stale) {
          stale = false;
          notice = "";
        }
        if (last.ts !== newest.ts) {
          if (follow && newest.who === "Dot") selectIncoming(newest);
          else target.fresh = true;
        }
      }
      if (!currentSession()) return;
      render();
      refreshSummaries();
    } catch (error) {
      if (!currentSession()) return;
      if (error instanceof AuthError) return settings.forget(error.message);
      scanCursor = "";
      throw error;
    }
  },
);
// Watch only the just-posted Slack thread. A new top-level DM or a reply
// to another question cannot satisfy this check.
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
  const waitingAt = { id: target.id, page: target.page };
  const delays = [3000, 5000, 8000, 12000];
  const active = () =>
    id === generation &&
    target === v &&
    mode === "read" &&
    !document.hidden &&
    !dialog.open;
  const paused = () => busy || recording || review || quick || menu >= 0;
  const answerIn = (items: Message[]) =>
    items.find((m) => m.who === "Dot" && Number(m.ts) > Number(after));
  // Slack may publish the answer first, then edit in the final lines.
  // Recheck only that message, while visible. Never change a menu in use.
  function followEdit(answer: Message, attempt = 0) {
    if (!suggestions.checked || answer.suggestions || attempt >= 2) return;
    watchTimer = window.setTimeout(
      async () => {
        if (!active() || target.id !== answer.ts) return;
        if (paused()) return followEdit(answer, attempt + 1);
        try {
          const data = await session!.history(
            target.thread,
            "",
            answer.ts,
            true,
          );
          if (!active() || target.id !== answer.ts) return;
          const edited = data.messages.find(
            (m: Message) => m.ts === answer.ts && m.who === "Dot",
          );
          if (paused() || !edited) return followEdit(answer, attempt + 1);
          target.items = merge(target.items, [edited]);
          render();
          followEdit(edited, attempt + 1);
        } catch (error) {
          if (active() && error instanceof AuthError)
            settings.forget(error.message);
        }
      },
      attempt ? 6500 : 2500,
    );
  }
  function reveal(answer: Message) {
    target.pendingReply = "";
    target.fresh = target.id !== target.items.at(-1)?.ts;
    // The wearer may have gone back to read an earlier answer during the wait.
    if (
      target.id === after ||
      (target.id === waitingAt.id && target.page === waitingAt.page)
    ) {
      selectIncoming(answer);
      followEdit(answer);
    } else {
      notice = "Dot replied • Tap for menu";
      render();
    }
  }
  function schedule(delay = delays.shift() ?? 20000) {
    watchTimer = window.setTimeout(async () => {
      if (!active()) return;
      if (paused()) return schedule(1500);
      try {
        const data = await session!.history(target.thread, "", after);
        if (!active()) return;
        if (paused()) return schedule(1500);
        const replies: Message[] = data.messages;
        const answer = answerIn(replies);
        if (!answer) return schedule();
        target.items = merge(target.items, replies);
        if (!target.cursor) {
          target.cursor = data.cursor;
          target.after = after;
        }
        const parent = root.items.find((m) => m.ts === target.thread);
        if (parent) updateActivity(parent, target.items);
        reveal(answer);
      } catch (e) {
        if (!active()) return;
        if (e instanceof RateLimitError) {
          notice = "Slack • " + e.message;
          draw();
          return schedule(e.retryMs);
        }
        handleError(e);
        draw();
      }
    }, delay);
  }
  const cached = answerIn(target.items);
  if (cached) reveal(cached);
  else schedule();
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
  let stage: "ticket" | "upload" | "share" = audio ? "ticket" : "share";
  const thread = v.thread,
    text = reply || field("compose").value;
  try {
    let sent = "";
    if (audio) {
      const file = await session!.voice(
        pcm.subarray(0, size),
        thread,
        (step) => {
          stage = step;
          notice = stage === "share" ? "Sharing in Slack…" : "Uploading WAV…";
          draw();
        },
        suggestions.checked,
        widget.contextual(),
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
        await load(false, "", "WAV sent • Reopen for reply");
        sent =
          v.items.find((m) => m.who === "You" && m.files?.includes(file.id))
            ?.ts || "";
        if (!sent || !session) return;
        busy = true;
      }
    } else {
      sent = await session!.text(
        text,
        thread,
        suggestions.checked,
        widget.contextual(),
      );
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
      if (audio) drafts.set("", field("compose").value);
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
    seen.set(v.thread, sent);
    v.pendingReply = sent;
    notice = document.hidden
      ? "Sent • Reopen later"
      : "Sent • Checking for reply";
    render();
    watchReply(sent);
  } catch (e) {
    if (e instanceof AuthError) settings.forget(e.message);
    else
      notice =
        e instanceof SlackError || e instanceof UploadError
          ? e.message
          : stage === "share"
            ? "Check Slack before retrying"
            : stage === "ticket"
              ? "Cannot start Slack upload"
              : "WAV transfer failed";
  } finally {
    busy = false;
    pcm.fill(0);
    size = 0;
    draw();
  }
}
let noticeTimer = 0;
function briefly(message: string) {
  clearTimeout(noticeTimer);
  notice = message;
  noticeTimer = window.setTimeout(() => {
    if (notice !== message) return;
    notice = v.pendingReply ? "Sent • Checking for reply" : "";
    draw();
  }, 2200);
}
function discardClip() {
  briefly("Discarded • Nothing sent");
  discard();
}
function discard() {
  transcript?.close();
  transcript = undefined;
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
  const [ok] = await Promise.all([closeMic(), transcript?.end()]);
  busy = false;
  if (id !== epoch || (!ok && !demo) || !size) {
    notice = !ok ? "Check microphone on phone" : "No clip";
    discard();
    return;
  }
  review = true;
  timer = 0;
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
  if (showCaptions.checked) transcript = captions(pcm);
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
  }, 200);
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
  stopReveal();
  if (action.startsWith("Pin ") || action.startsWith("Unpin ")) {
    const choice = pinAction();
    menu = -1;
    if (choice?.label === action) {
      pins.change(choice.pin, choice.remove);
      briefly(choice.remove ? "Unpinned" : "Pinned on Home");
    }
    render();
    return;
  }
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
    discardClip();
    return;
  }
  if (action === "Send voice") {
    transcript = undefined;
    review = false;
    if (demo) {
      notice = "Demo • Clip discarded";
      discard();
    } else void send(true);
    return;
  }
  if (action === "Record" || action === "Record again") {
    void start();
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
    if (action === "Next message" && v.cursor) {
      void load(true);
      return;
    }
  }
  draw();
}
function input(type: number, physical = false) {
  stopReveal();
  if (type === 3) {
    if (recording || review) {
      discardClip();
      return;
    }
    if (quick) {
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
    if (!type || (type === 2 && !holding)) void stop();
    return;
  }
  if (type === 0) {
    if (quick === "method" && menu === 0) {
      quick = null;
      act("Record");
      return;
    }
    if (quick === "method" || quick === "choose" || quick === "saved") {
      // Only fixed positions are actions. A suggestion named "Record" is text.
      const offset = quick === "method" ? 1 : 0;
      if (quick !== "saved" && menu - offset === suggested()?.length) {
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
      const previous = row;
      row = n ? (row + delta + n) % n : 0;
      if (!stale) notice = "";
      render();
      if (mode === "list" && Math.floor(previous / 6) !== Math.floor(row / 6))
        refreshSummaries();
      return;
    } else if (current()) {
      const next = v.page + delta;
      if (next < 0) {
        const previous = v.items[v.items.findIndex((m) => m.ts === v.id) - 1];
        if (previous) {
          select(previous, pages(previous.text).length - 1);
          return;
        }
        if (!stale) briefly("First page • Tap for menu");
      } else if (next >= pages(current()!.text).length) {
        if (hasNext()) {
          act("Next message");
          return;
        }
        quick = "method";
        menu = 0;
      } else {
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
el("more").onclick = () => void load(true);
el("compose").onsubmit = (e) => {
  e.preventDefault();
  void send(false);
};
const settings = setup(
  (dm, offline = false, restored = false, remembered = false) => {
    pins.reset(restored, remembered);
    widget.reset(restored);
    promptPreview();
    resetInbox();
    session = dm;
    if (dm && showCaptions.checked) warmCaptions();
    demo = offline;
    channel = dm?.channel || (demo ? "Demo" : "");
    notice = "";
    stale = false;
    render();
    if (channel) void load();
    if (dm) polling.start(restored ? 1000 : undefined);
  },
);
el("settings").onclick = () => {
  stopReveal();
  polling.stop();
  menu = -1;
  stopWatching();
  if (notice === "Sent • Checking for reply") notice = "Sent • Reopen later";
  draw();
  settings.open();
};
function leave() {
  widget.pause();
  lastPaint = "";
  lastFace = undefined;
  polling.stop();
  stopReveal();
  stopWatching();
  if (v.pendingReply && !stale) notice = "Sent • Reopen later";
  if (recording || review || timer || quick) discard();
  else if (v.pendingReply) draw();
}
function resumeWaiting(immediate = true) {
  if (session && !document.hidden && !dialog.open)
    polling.start(immediate ? 0 : undefined);
  if (
    document.hidden ||
    dialog.open ||
    mode !== "read" ||
    !v.pendingReply ||
    stale
  )
    return;
  notice = "Sent • Checking for reply";
  draw();
  watchReply(v.pendingReply);
}
dialog.addEventListener("close", () => {
  draw();
  resumeWaiting(false);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) leave();
  else resumeWaiting();
});
window.addEventListener("pagehide", leave);
draw();
settings.init();
async function connect() {
  sdk = await waitForEvenAppBridge();
  widget.connect(sdk);
  ready =
    (await sdk.createStartUpPageContainer(
      new CreateStartUpPageContainer({
        containerTotalNum: 2,
        imageObject: [
          new ImageContainerProperty({
            containerID: 2,
            containerName: "face",
            xPosition: 548,
            yPosition: 5,
            width: 24,
            height: 24,
          }),
        ],
        textObject: [
          new TextContainerProperty({
            containerID: 1,
            containerName: "dots",
            xPosition: 0,
            yPosition: 0,
            width: 548,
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
        transcript?.push(size);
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
      (mode === "read" || mode === "home") &&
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
    if (type === E.FOREGROUND_ENTER_EVENT) resumeWaiting();
    else if (type >= 5 && type <= 7) leave();
    else if (type <= 3) input(type, true);
  });
  draw();
}
void connect().catch(() => {
  el("status").textContent = "Even bridge unavailable";
});
