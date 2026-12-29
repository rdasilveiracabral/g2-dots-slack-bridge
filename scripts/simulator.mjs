import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { preview } from "vite";
import { runSetup } from "./simulator-setup.mjs";
import { installSpeechTest } from "./simulator-voice.mjs";

const bin = createRequire(import.meta.url).resolve(
  `@evenrealities/sim-${process.platform}-${process.arch}/bin/evenhub-simulator${process.platform === "win32" ? ".exe" : ""}`,
);
const directory = "private/simulator";
mkdirSync(directory, { recursive: true });
const port = 19898;
const api = "http://127.0.0.1:" + port + "/api/";
const ping = () =>
  fetch(api + "ping", { signal: AbortSignal.timeout(500) })
    .then((r) => r.ok)
    .catch(() => false);
assert(!(await ping()), "Automation port already in use");
let setupState = "running",
  lastStep = "launch";
const speech = process.argv.includes("--speech");
let voice,
  fileServer,
  fileOrigin = "",
  validUploads = 0;
if (speech) {
  const path = directory + "/test.aiff";
  execFileSync("say", [
    "-v",
    "Samantha",
    "-o",
    path,
    "The quick brown fox jumps over the lazy dog. Please remind me to buy coffee tomorrow morning.",
  ]);
  voice = execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-i",
    path,
    "-ar",
    "16000",
    "-ac",
    "1",
    "-f",
    "s16le",
    "-",
  ]);
  // A second loopback origin deliberately omits CORS headers. Only synthetic
  // test audio may be posted here. Compare all PCM bytes as received by HTTP.
  fileServer = createServer(async (req, res) => {
    if (
      req.method !== "POST" ||
      req.url !== "/voice" ||
      req.headers.authorization ||
      req.headers.cookie
    )
      return res.writeHead(400).end();
    const chunks = [];
    for await (const bytes of req) chunks.push(bytes);
    const wav = Buffer.concat(chunks);
    if (
      wav.toString("ascii", 0, 4) === "RIFF" &&
      wav.subarray(44).equals(voice)
    )
      validUploads++;
    res.end("OK");
  }).listen(0, "127.0.0.1");
  await once(fileServer, "listening");
  fileOrigin = "http://127.0.0.1:" + fileServer.address().port;
}
// A desktop window can be covered while the simulated glasses are in use.
// In this optional mode drive visibility from the test, just like mic input.
// Normal runs use the actual WebView lifecycle and real timers in both modes.
function simulateForeground() {
  let hidden = false;
  Object.defineProperty(document, "hidden", { get: () => hidden });
  document.addEventListener(
    "visibilitychange",
    (event) => {
      if (event.isTrusted) event.stopImmediatePropagation();
    },
    true,
  );
  window.setTestVisibility = (visible) => {
    hidden = !visible;
    document.dispatchEvent(new Event("visibilitychange"));
  };
}
const simulatedForeground = process.argv.includes("--simulate-foreground");
if (simulatedForeground)
  console.log("Simulating foreground and hide/resume in the local test page");
// Only this loopback preview adds the click driver. Never include it in dist.
const testPage = readFileSync("dist/index.html", "utf8")
  .replace(
    /connect-src [^"]+/,
    "connect-src 'self' ipc://localhost " + fileOrigin,
  )
  .replace(
    "</head>",
    () =>
      `<script>${simulatedForeground ? "(" + simulateForeground.toString() + ")();" : ""}${speech ? "(" + installSpeechTest.toString() + ")(" + JSON.stringify(fileOrigin) + ");" : ""}addEventListener("load", ${runSetup.toString()})</script></head>`,
  );
const server = await preview({
  // A failed run can leave the synthetic Remember setting in the WebView.
  // Give each run its own local origin before the app initializes.
  preview: { host: "127.0.0.1", port: 0, strictPort: true },
  plugins: [
    {
      name: "simulator-setup",
      configurePreviewServer({ middlewares }) {
        middlewares.use(async (req, res, next) => {
          if (req.url?.startsWith("/__visibility/")) {
            console.log(
              "Simulator WebView",
              req.url.slice("/__visibility/".length),
              "after",
              lastStep,
            );
            return res.writeHead(204).end();
          }
          if (req.url === "/__speech" && voice)
            return res.writeHead(200).end(voice);
          if (req.url === "/") {
            res
              .writeHead(200, {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
              })
              .end(testPage);
            return;
          }
          const step = /^\/__setup\/([a-z-]+)$/.exec(req.url)?.[1];
          if (!step || req.method !== "POST") return next();
          lastStep = step;
          try {
            const action = {
              tap: "click",
              down: "down",
              up: "up",
              back: "double_click",
            }[step];
            if (action) {
              await input(action);
              res.writeHead(204).end();
              return;
            }
            if (step === "await-inbox") {
              console.log("Waiting for the foreground inbox timer");
              res.writeHead(204).end();
              return;
            }
            if (step !== "done") {
              await pause(260);
              await capture("webview", "setup-" + step);
              if (
                /^(today-|draft-review|named-home|widget-(card|expanded|read|caught-up)|options-|auto-|return-|updated-|live-|caption-|demo|disconnected|failed)/.test(
                  step,
                )
              ) {
                const file = await capture("glasses", "g2-" + step);
                const text = execFileSync(
                  "tesseract",
                  [file, "stdout", "--psm", "6"],
                  {
                    encoding: "utf8",
                    stdio: ["ignore", "pipe", "ignore"],
                  },
                );
                console.log(step, text.replace(/\s+/g, " ").slice(0, 200));
                if (step.startsWith("options-") || step.startsWith("updated-"))
                  assert.doesNotMatch(text, /saved prompts/i);
                if (step === "options-gate")
                  assert.match(text, /boarding.*directions/is);
                if (step === "options-hike")
                  assert.match(text, /find a trail/i);
                if (step === "updated-return-home")
                  assert.match(text, /packing.*new voice message/is);
                if (["today-card", "today-expanded"].includes(step))
                  assert.match(text, /Gate changed.*Review slides/is);
                if (step === "today-changed")
                  assert.match(text, /Board now.*ticket/is);
                if (step === "today-pinned")
                  assert.match(text, /Zurich flight/i);
                if (step === "return-answer") assert.match(text, /passport/i);
                if (step === "return-page-two") assert.match(text, /charger/i);
                if (step === "return-delayed") assert.match(text, /tickets/i);
                if (step === "return-edited") assert.match(text, /front/i);
                if (step.startsWith("widget-caught-up")) {
                  assert.match(text, /ALL\s*READ/i);
                } else if (step.startsWith("widget-")) {
                  assert.match(text, /NEW/i);
                  assert.match(
                    text,
                    /packing.*jacket.*lunch.*weekend.*sunday/is,
                  );
                  assert.doesNotMatch(text, /private older/i);
                  if (step === "widget-expanded")
                    assert.match(
                      text,
                      /Zurich.*waterproof.*shoes.*mountains.*sunset/is,
                    );
                  else assert.doesNotMatch(text, /Zurich|mountains|sunset/i);
                }
                if (step === "updated-home")
                  assert.match(text, /packing.*Zurich.*lunch.*weekend/is);
                if (step === "updated-summary")
                  assert.match(text, /coffee shopping.*New voice message/is);
                if (step === "options-packing") assert.match(text, /shoes/i);
                // WebView asserts the exact string. Tesseract can read m as rn.
                if (step === "options-train")
                  assert.match(text, /platfor(?:m|rn).*coach.*delays/is);
                if (step === "options-coffee" || step === "options-new")
                  assert.match(text, /move it/i);
                if (step === "options-table")
                  assert.match(text, /get directions.*check table size/is);
                if (step === "auto-waiting")
                  assert.match(text, /Checking for reply/i);
                if (step === "auto-quick") {
                  assert.match(text, /Train leaves at noon/i);
                  assert.match(text, /Page\s*1\s*\/\s*2/i);
                }
                if (step === "auto-second") assert.match(text, /Zurich/i);
                if (step === "auto-start")
                  assert.match(text, /table is ready/i);
                if (step === "auto-voice" || step === "auto-new")
                  assert.match(text, /Coffee reminder set/i);
                if (step === "draft-review")
                  assert.match(text, /packing list.*shoes.*send reply/is);
                if (step === "live-words")
                  assert.match(text, /quick|brown|fox|lazy|dog/i);
                if (step.startsWith("caption-")) {
                  assert.match(text, /coffee|tomorrow|morning/i);
                  assert.match(text, /discard.*send voice.*record again/is);
                }
              }
            }
            if (step === "done" || step === "failed") setupState = step;
            res.writeHead(204).end();
          } catch (e) {
            next(e);
          }
        });
      },
    },
  ],
});
const sim = spawn(
  bin,
  [
    `http://127.0.0.1:${server.httpServer.address().port}/`,
    "--automation-port",
    String(port),
  ],
  { stdio: "ignore" },
);
async function input(action) {
  const response = await fetch(api + "input", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action }),
  });
  assert(response.ok);
  await pause(220);
}
async function capture(display, name) {
  const response = await fetch(api + "screenshot/" + display);
  assert(response.ok);
  const png = Buffer.from(await response.arrayBuffer());
  const path = directory + "/" + name + ".png";
  writeFileSync(path, png);
  if (display === "glasses") {
    assert.equal(png.readUInt32BE(16), 576);
    assert.equal(png.readUInt32BE(20), 288);
  }
  return path;
}
try {
  for (let i = 0; i < 80 && !(await ping()); i++) {
    assert.equal(
      sim.exitCode,
      null,
      "Simulator exited early. Check for a graphical session.",
    );
    await pause(250);
  }
  assert(await ping(), "Simulator did not start");
  // Allow the two speech runs and native screenshots to progress on slower
  // hosts. Fail a stalled step separately from the overall test timeout.
  let previous = lastStep;
  let progress = Date.now();
  const deadline = progress + (speech ? 420000 : 300000);
  while (setupState === "running" && Date.now() < deadline) {
    if (lastStep !== previous) {
      progress = Date.now();
      previous = lastStep;
    }
    if (Date.now() - progress > 90000) break;
    await pause(160);
  }
  if (setupState !== "done") {
    await capture("webview", "setup-failed");
    await capture("glasses", "g2-failed");
    const logs = await (await fetch(api + "console")).json();
    throw Error(
      logs.entries?.find((e) => e.message.includes("Setup failed"))?.message ||
        "Setup timed out after " +
          lastStep +
          ". Inspect private/simulator/setup-failed.png",
    );
  }
  if (speech) {
    assert.equal(validUploads, 2);
    console.log(
      "PASS glasses-only voice reply and new chat, retake, captions and two byte-identical WAVs",
    );
  }
  console.log(
    "PASS WebView setup, Slack links, clipboard, permissions, expiry, two workspaces, DM validation, forget and demo",
  );
  async function step(name, actions, expected) {
    for (const action of actions) {
      await input(action);
    }
    let text = "";
    for (let i = 0; i < 6; i++) {
      await pause(350);
      const path = await capture("glasses", name);
      text = execFileSync("tesseract", [path, "stdout", "--psm", "6"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      if (expected.test(text)) break;
    }
    if (!expected.test(text)) await capture("webview", "display-error");
    assert.match(text, expected);
    console.log("PASS", name);
  }
  await step("home", [], /Continue.*Even SDK/is);
  await step("thread", ["click"], /Even SDK/i);
  await step("back-to-home", ["double_click"], /Continue.*New voice message/is);
  await step("reopen-first", ["click"], /Even SDK.*Page/is);
  await capture("webview", "phone");
  await step("next-page", ["down"], /Page\s*2/i);
  await step("last-page", ["down"], /Tap for menu/i);
  await step("reply", ["down"], /Quick reply/i);
  await step("back-to-page", ["double_click"], /Page\s*3/i);
  await step("reply-again", ["down"], /Record/i);
  await step("reply-suggestions", ["down"], /Explain PCM/i);
  await step("previous", ["double_click", "up", "up", "up"], /How does audio/i);
  await step("boundary", ["up", "up"], /First page/i);
  await step("forward", ["down", "down"], /Even Hub SDK/i);
  await step("menu", ["click"], /Previous message/i);
  await step("suggestions", ["down", "click"], /Explain PCM/i);
  await step("review", ["down", "click"], /Cancel/i);
  await step("cancelled", ["click"], /Even SDK/i);
  await step("direct-back", ["double_click"], /Continue.*New voice message/is);
  await step("conversations", ["down", "down", "click"], /Weekend plans/i);
  await step("second-thread", ["down", "click"], /Even app/i);
  await step(
    "architecture-choices",
    ["down"],
    /Review permissions.*Check the DM/is,
  );
  await step(
    "list-return",
    ["double_click", "double_click"],
    /CONVERSATIONS.*2\s*\/\s*5/is,
  );
  await step("home-return", ["double_click"], /Continue/i);
  await step("waiting", ["up", "click"], /AWAITING REPLY.*Weekend plans/is);
  await step("waiting-thread", ["click"], /Weekend plans.*Page/is);
  await step(
    "waiting-return",
    ["double_click"],
    /AWAITING REPLY.*Weekend plans/is,
  );
  const logs = await (await fetch(api + "console")).text();
  // An opaque response always has status 0. The simulator logs it as a
  // fetch failure even though we verified every byte at the receiver.
  const failures = JSON.parse(logs).entries.filter((e) => {
    if (
      speech &&
      validUploads === 2 &&
      e.message.trim().replace(/\s+/g, " ") ===
        "[fetch] 0 " + fileOrigin + "/voice"
    )
      return false;
    return /\[uncaught\]|\[unhandledrejection\]|\[fetch\]/i.test(e.message);
  });
  assert.deepEqual(
    failures.map((e) => e.message.slice(0, 300)),
    [],
    "Check simulator console",
  );
  console.log("Simulator screenshots saved in " + directory);
} finally {
  sim.kill();
  fileServer?.close();
  await server.close();
}
