import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as pause } from "node:timers/promises";
import { preview } from "vite";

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
const server = await preview({
  preview: { host: "127.0.0.1", port: 15173, strictPort: true },
});
const sim = spawn(
  bin,
  ["http://127.0.0.1:15173/?demo", "--automation-port", String(port)],
  { stdio: "ignore" },
);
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
  async function step(name, actions, expected) {
    for (const action of actions) {
      const response = await fetch(api + "input", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      assert(response.ok);
      await pause(220);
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
    assert.match(text, expected);
    console.log("PASS", name);
  }
  await step("home", [], /Continue conversation/i);
  await step("thread", ["click"], /Even SDK/i);
  await capture("webview", "phone");
  await step("next-page", ["down"], /Page\s*2/i);
  await step("boundary", ["up", "up"], /First page/i);
  await step("menu", ["click"], /Previous message/i);
  await step("suggestions", ["up", "click"], /Explain PCM/i);
  await step("review", ["down", "click"], /Cancel/i);
  await step("cancelled", ["click"], /Even SDK/i);
  await step("conversations", ["double_click"], /Weekend plans/i);
  await step("second-thread", ["down", "click"], /Even app/i);
  await step(
    "home-return",
    ["double_click", "double_click"],
    /Continue conversation/i,
  );
  await step("saved", ["up", "up", "click"], /short summary/i);
  await step("new-review", ["click"], /Send reply/i);
  await step("discard", ["double_click"], /short summary/i);
  const logs = await (await fetch(api + "console")).text();
  assert(
    !/\[uncaught\]|\[unhandledrejection\]|\[fetch\]/i.test(logs),
    "Check simulator console",
  );
  console.log("Simulator screenshots saved in " + directory);
} finally {
  sim.kill();
  await server.close();
}
