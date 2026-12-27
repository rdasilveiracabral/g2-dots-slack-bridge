import { execFileSync } from "node:child_process";
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
const dir = "private/caption-check";
mkdirSync(dir, { recursive: true });
let exact = 0,
  total = 0;
const phrases = [
  [
    "Samantha",
    "please remind me to bring my passport and check the train times",
  ],
  [
    "Daniel",
    "what time does my flight leave from the airport tomorrow morning",
  ],
  ["Aman", "move my morning meeting to nine thirty and tell me when to leave"],
  ["Samantha", "is the gate still open and which platform should i use"],
  ["Daniel", "summarize the last three messages and give me a short answer"],
  ["Karen", "how long will it take to get to the station by car"],
];
const server = await createServer({
  server: {
    hmr: false,
    watch: null,
    host: "127.0.0.1",
    port: 15205,
    strictPort: true,
  },
  logLevel: "error",
  envFile: false,
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  await p.goto("http://127.0.0.1:15205/");
  await p.evaluate(async () => {
    window.transcribe = (await import("/src/captions.ts")).captions;
    const c = window.transcribe(new Uint8Array(0));
    for (let i = 0; i < 120 && c.status.startsWith("Loading"); i++)
      await new Promise((r) => setTimeout(r, 100));
    c.close();
  });
  for (const [i, [voice, expected]] of phrases.entries()) {
    const name = dir + "/phrase" + i + ".aiff";
    execFileSync("say", ["-v", voice, "-o", name, expected]);
    for (const kind of ["clean", "quiet", "rumble"]) {
      const filter =
        kind === "quiet"
          ? "volume=0.006"
          : kind === "rumble"
            ? "aeval=val(0)*0.10+0.04*sin(2*PI*65*t)+0.02*sin(2*PI*95*t)"
            : "anull";
      const samples = execFileSync("ffmpeg", [
        "-loglevel",
        "error",
        "-i",
        name,
        "-ar",
        "16000",
        "-ac",
        "1",
        "-af",
        filter,
        "-f",
        "s16le",
        "-",
      ]);
      const text = await p.evaluate(async (b) => {
        const pcm = Uint8Array.from(atob(b), (x) => x.charCodeAt(0)),
          c = window.transcribe(pcm);
        for (let j = 0; j < pcm.length; j += 640)
          c.push(Math.min(pcm.length, j + 640));
        await c.end();
        return c.text;
      }, samples.toString("base64"));
      assert(text.length > 0, voice + " " + kind + " produced no caption");
      total++;
      if (text === expected) exact++;
      else console.log(JSON.stringify({ voice, kind, expected, text }));
    }
  }
  console.log(
    exact +
      "/" +
      total +
      " synthetic clips matched exactly. Results can vary with installed system voices.",
  );
} finally {
  await browser.close();
  await server.close();
}
