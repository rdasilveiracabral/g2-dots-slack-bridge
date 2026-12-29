import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { build, preview } from "vite";
import { chromium } from "playwright-core";

import { escapeSlack, instruction } from "../replies.mjs";

const outDir = mkdtempSync(join(tmpdir(), "dots-phone-"));
const base = "http://127.0.0.1:15174";
const repo = "https://github.com/rdasilveiracabral/g2-dots-slack-bridge";
const calls = [];
const question = { user: "U1", ts: "10.000001", text: "New question" };
const token = "xoxp-synthetic";
let revoked = false;
function slack(url, body) {
  const name = url.split("/").at(-1);
  calls.push({ name, body });
  const results = {
    "auth.test": {
      team_id: "T1",
      user_id: "U1",
      team: "Test team",
      url: "https://mock.slack.com/",
    },
    "conversations.list": { channels: [{ id: "D1", is_im: true, user: "U2" }] },
    "conversations.info": { channel: { id: "D1", is_im: true, user: "U2" } },
    "users.info": {
      user: { id: "U2", team_id: "T1", deleted: false, name: "Test Dot" },
    },
    "chat.postMessage": {
      channel: "D1",
      ts: body.has("thread_ts") ? "12.000001" : question.ts,
    },
    "conversations.history": revoked
      ? { ok: false, error: "token_revoked" }
      : { messages: [] },
    "conversations.replies": revoked
      ? { ok: false, error: "token_revoked" }
      : {
          messages:
            body.get("oldest") === "12.000001"
              ? [
                  {
                    user: "U2",
                    ts: "13.000001",
                    thread_ts: question.ts,
                    text: "A second answer",
                  },
                ]
              : body.has("oldest")
                ? [
                    {
                      user: "U2",
                      ts: "11.000001",
                      thread_ts: question.ts,
                      text:
                        body.get("latest") === "11.000001"
                          ? "Synthetic reply\nG2 Summary: Planning a weekend trip\nG2 Replies: What next? | Record | Show more"
                          : "Synthetic reply",
                    },
                  ]
                : [question],
        },
    "files.getUploadURLExternal": {
      upload_url: "https://files.slack.com/upload/v1/synthetic-only",
      file_id: "F1",
    },
    "files.completeUploadExternal": { files: [{ id: "F1" }] },
  };
  assert(Object.hasOwn(results, name));
  return { ok: true, ...results[name] };
}
let browser, server;
try {
  await build({
    logLevel: "error",
    build: { outDir, emptyOutDir: true },
    envFile: false,
    resolve: {
      alias: { "@evenrealities/even_hub_sdk": resolve("scripts/fake-sdk.mjs") },
    },
  });
  server = await preview({
    build: { outDir },
    preview: { host: "127.0.0.1", port: 15174, strictPort: true },
  });
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let uploads = 0;
  let sourceVisits = 0;
  await page.context().route("**/*", async (route) => {
    const req = route.request();
    if (req.url() === repo) {
      assert(req.isNavigationRequest());
      assert.equal(req.method(), "GET");
      assert(!req.headers().referer);
      assert(!req.headers().authorization);
      sourceVisits++;
      return route.fulfill({
        contentType: "text/html",
        body: "Test repository",
      });
    }
    if (req.url() === "https://files.slack.com/upload/v1/synthetic-only") {
      assert(!req.headers().authorization);
      assert.equal(req.method(), "POST");
      assert.equal(req.postDataBuffer().subarray(0, 4).toString(), "RIFF");
      assert.equal(req.postDataBuffer().length, 3244);
      uploads++;
      return route.fulfill({
        status: 200,
        headers: { "Access-Control-Allow-Origin": "https://different.invalid" },
        body: "OK",
      });
    }
    if (req.url().startsWith("https://slack.com/api/")) {
      assert.equal(req.method(), "POST");
      assert(!req.headers().authorization);
      const params = new URLSearchParams(req.postData());
      assert.equal(params.get("token"), token);
      assert(!req.url().includes(token));
      return route.fulfill({
        json: slack(req.url(), params),
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }
    if (base !== new URL(req.url()).origin) {
      errors.push("Unexpected external request");
      return route.abort();
    }
    return route.continue();
  });
  page.setDefaultTimeout(8500);
  const click = (id) => page.click("#" + id);
  const screen = (text) =>
    page
      .waitForFunction(
        (text) => document.getElementById("lens").textContent.includes(text),
        text,
      )
      .catch(async () => {
        assert(
          (await page.textContent("#lens")).includes(text),
          await page.textContent("#lens"),
        );
      });
  const gesture = (eventType) =>
    page.evaluate(
      (eventType) => window.fixture.emit({ sysEvent: { eventType } }),
      eventType,
    );
  const frames = (source = "glasses") =>
    page.evaluate(
      (source) =>
        window.fixture.emit({
          audioEvent: { source, audioPcm: new Uint8Array(3200) },
        }),
      source,
    );
  const count = (name) => calls.filter((x) => x.name === name).length;
  const posts = () => count("chat.postMessage");
  const screenshots = "private/phone";
  mkdirSync(screenshots, { recursive: true });
  await page.addInitScript((t) => {
    const send = window.fetch.bind(window);
    window.fetch = async (url, opts) => {
      const response = await send(url, opts);
      if (String(url).startsWith("https://files.slack.com/"))
        window.uploadResponse = [opts.mode, response.type];
      return response;
    };
    if (!sessionStorage.getItem("testUpgrade")) {
      localStorage.setItem("dots.slack.TOLD", JSON.stringify({ token: t }));
      sessionStorage.setItem("testUpgrade", "1");
    }
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: async () => t },
    });
  }, token);
  await page.goto(base);
  assert(await page.isVisible(".byline"));
  assert.match(await page.textContent(".byline"), /By Ricardo Silveira Cabral/);
  assert.equal(await page.getAttribute("#source", "href"), repo);
  assert.equal(sourceVisits, 0);
  assert.equal(
    await page.getAttribute("#oauth", "href"),
    "https://api.slack.com/apps",
  );
  assert.equal(await page.isVisible("#workspace"), false);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("dots.slack.TOLD")),
    null,
  );
  assert.equal(await page.inputValue("#token"), "");
  assert(
    await page.evaluate(() => {
      const dialog = document.querySelector("dialog").getBoundingClientRect();
      const find = document.getElementById("find").getBoundingClientRect();
      return find.bottom <= dialog.bottom && find.top > dialog.top;
    }),
    "Find my DMs should fit on the first screen",
  );
  await page.screenshot({ path: screenshots + "/setup.png" });
  await click("copyLink");
  assert.equal(
    await page.textContent("#oauthAddress"),
    "https://api.slack.com/apps",
  );
  await page.click("#newApp summary");
  await click("copyManifest");
  await page.waitForSelector("#manifest:visible");
  assert.deepEqual(
    JSON.parse(await page.inputValue("#manifest")),
    JSON.parse(readFileSync("slack-manifest.json", "utf8")),
  );
  await page.click("#newApp summary");
  await page.click("#scopes summary");
  assert.match(await page.textContent("#userScopes"), /files:write/);
  await page.click("#scopes summary");
  await page.click("#about summary");
  await page.locator("#about").scrollIntoViewIfNeeded();
  await page.screenshot({ path: screenshots + "/about.png" });
  await page.click("#about summary");
  console.log(
    "PASS workspace-free setup, old token removal, copy fallbacks, scopes and About",
  );
  await page.fill("#token", "xoxb-synthetic");
  await click("find");
  await page.waitForFunction(() =>
    document.getElementById("error").textContent.includes("user token"),
  );
  assert.equal(calls.length, 0);
  await click("paste");
  await page.waitForSelector("#dms button");
  assert.equal(await page.innerText("#workspace"), "Test team (T1)");
  await page.screenshot({ path: screenshots + "/picker.png" });
  for (const action of ["changeDM", "confirm"]) {
    await page.click("#dms button");
    await page.waitForSelector("#identity:visible");
    assert.match(await page.textContent("#identity"), /Test Dot \(U2\)/);
    assert.equal(count("conversations.history"), 0);
    if (action === "confirm") {
      await page.check("#remember");
      await page.screenshot({ path: screenshots + "/confirm.png" });
    }
    await click(action);
  }
  await screen("No messages");
  assert.equal(count("conversations.history"), 1);
  await click("settings");
  assert.equal(await page.isChecked("#dashboard"), false);
  assert.equal(await page.isVisible("#dashboardPreviews"), false);
  assert.equal(await page.evaluate(() => window.fixture.data.size), 0);
  await page.check("#dashboard");
  await page.waitForFunction(() =>
    window.fixture.data.get("dotsRecent")?.includes("No conversations"),
  );
  await click("close");
  await page.reload();
  await screen("No messages");
  assert.equal(count("conversations.history"), 2);
  await click("settings");
  assert.equal(await page.isChecked("#dashboard"), true);
  assert.equal(await page.isChecked("#dashboardPreviews"), false);
  assert.equal(await page.isChecked("#suggestions"), true);
  assert.equal(await page.textContent("#suggestionRequest"), instruction);
  assert.equal(sourceVisits, 0);
  const [source] = await Promise.all([
    page.context().waitForEvent("page", { timeout: 8500 }),
    click("source"),
  ]);
  await source.waitForLoadState();
  assert.equal(source.url(), repo);
  assert.equal(await source.evaluate(() => window.opener), null);
  assert.equal(sourceVisits, 1);
  await source.close();
  console.log(
    "PASS author and user-initiated GitHub link without referrer or opener",
  );
  await click("disconnect");
  await page.waitForFunction(
    () => window.fixture.data.get("dotsRecent") === "Open Dots to enable",
  );
  console.log("PASS optional Dashboard, restored choice and cleared snapshot");
  assert.equal(
    await page.evaluate(() => JSON.stringify(localStorage).includes("xoxp-")),
    false,
  );
  await page.fill("#token", token);
  await page.click("#manual summary");
  await page.fill("#dmForm input", "https://app.slack.com/client/T1/D1");
  await page.click("#dmForm button");
  await click("confirm");
  await screen("No messages");
  assert.equal(
    await page.evaluate(() => JSON.stringify(localStorage).includes("xoxp-")),
    false,
  );
  console.log(
    "PASS token paste, DM picker, confirmation, restore, forget and memory-only DM link",
  );
  await screen("New voice message");
  assert.doesNotMatch(
    await page.textContent("#lens"),
    /Continue|Type on phone|Awaiting reply/,
  );
  assert.equal(await page.isVisible("#compose"), true);
  await page.fill("#compose input", question.text);
  const micCalls = () => page.evaluate(() => window.fixture.controls);
  assert.deepEqual(await micCalls(), []);
  await gesture(0);
  await screen("RECORDING");
  await screen("New chat · Test Dot");
  await frames();
  await gesture(3);
  await screen("Nothing sent");
  assert.equal(uploads, 0);
  await screen("Swipe to move");
  assert.equal(await page.inputValue("#compose input"), question.text);
  const oneClip = [
    [true, "glasses"],
    [false, "glasses"],
  ];
  assert.deepEqual(await micCalls(), oneClip);
  console.log(
    "PASS first tap starts a new voice chat and discard preserves the phone draft",
  );
  await page.click("#compose button");
  await screen("Checking for reply");
  await gesture(5);
  await screen("Reopen later");
  await gesture(4);
  await screen("Checking for reply");
  await screen("Synthetic reply");
  assert.match((await page.textContent("#lens")).split("\n")[9], /↓ Reply/);
  assert.equal(await page.isVisible("#latest"), false);
  assert.match(
    await page.innerText("#history [aria-current=true]"),
    /Synthetic reply/,
  );
  assert.equal(posts(), 1);
  assert.equal(
    calls.find((c) => c.name === "chat.postMessage").body.get("text"),
    escapeSlack(question.text + "\n\n" + instruction),
  );
  assert.equal(calls.at(-1).body.get("oldest"), question.ts);
  await page.waitForSelector("#quick:visible");
  assert.equal(calls.at(-1).body.get("latest"), "11.000001");
  assert.doesNotMatch(
    await page.innerText("#lens"),
    /G2 Summary|G2 Replies|What next/,
  );
  assert.equal(posts(), 1);
  console.log(
    "PASS a same-timestamp edit adds suggestions without reopening or reposting",
  );
  await page.screenshot({ path: screenshots + "/reply.png" });
  await click("settings");
  assert.equal(await page.isChecked("#dashboard"), false);
  await page.check("#dashboard");
  const snapshot = () =>
    page.evaluate(() => window.fixture.data.get("dotsRecent"));
  assert.match(await snapshot(), /New question/);
  assert.doesNotMatch(
    await snapshot(),
    /xoxp|Synthetic reply|Planning a weekend/,
  );
  const before = count("conversations.replies");
  await page.check("#dashboardPreviews");
  assert.match(await snapshot(), /Planning a weekend trip.*Synthetic reply/s);
  assert.doesNotMatch(await snapshot(), /quick_replies|● New question/);
  assert.equal(count("conversations.replies"), before);
  await page.check("#dashboardToday");
  assert.match(await snapshot(), /No active cards/);
  assert.match(await page.textContent("#suggestionRequest"), /G2 Card/);
  for (const id of ["captions", "reveal"]) {
    await page.uncheck("#" + id);
    assert.equal(
      await page.evaluate((key) => localStorage.getItem("dots." + key), id),
      "off",
    );
    await page.check("#" + id);
  }
  await page.uncheck("#dashboardPreviews");
  assert.equal(await page.isChecked("#dashboardToday"), false);
  assert.doesNotMatch(await page.textContent("#suggestionRequest"), /G2 Card/);
  assert.doesNotMatch(await snapshot(), /Synthetic reply|Planning a weekend/);
  await page.uncheck("#suggestions");
  await click("close");
  assert.equal(await page.locator("#presets").count(), 0);
  assert.equal(await page.isVisible("#quick"), false);
  await click("down");
  await screen("Record");
  assert.doesNotMatch(
    await page.innerText("#lens"),
    /Saved prompts|What next|Show more/,
  );
  await click("back");
  await click("settings");
  await page.check("#suggestions");
  await page.uncheck("#dashboard");
  assert.equal(await snapshot(), "Open Dots to enable");
  await page.check("#dashboard");
  await page.check("#dashboardPreviews");
  await click("close");
  await click("tap");
  assert.doesNotMatch(
    await page.innerText("#lens"),
    /Refresh|Load replies|Next message/,
  );
  await click("back");
  await click("down");
  await screen("Record");
  assert.deepEqual(await micCalls(), oneClip);
  await screen("What next?");
  await gesture(2);
  await gesture(2);
  await gesture(0);
  await screen("Send reply");
  assert.match(await page.textContent("#lens"), /\nRecord\n/);
  assert.deepEqual(await micCalls(), oneClip);
  await gesture(3);
  await gesture(2);
  await screen("What next?");
  await click("down");
  await click("tap");
  await screen("Cancel");
  assert.doesNotMatch(await page.textContent("#lens"), /D1/);
  await click("tap");
  assert.equal(posts(), 1);
  await click("quick");
  await click("tap");
  await click("down");
  await click("tap");
  await page.waitForFunction(
    () => !document.querySelector("#settings").disabled,
  );
  assert.equal(posts(), 2);
  const reply = calls.filter((c) => c.name === "chat.postMessage").at(-1);
  assert.equal(reply.body.get("thread_ts"), question.ts);
  assert.equal(
    reply.body.get("text"),
    escapeSlack("What next?\n\n" + instruction),
  );
  assert.doesNotMatch(await snapshot(), /● New question/);
  await page.locator("#history button").first().click();
  await screen("Dot replied");
  assert.match(await snapshot(), /● New question.*A second answer/s);
  assert.match(
    await page.innerText("#history [aria-current=true]"),
    /New question/,
  );
  assert.doesNotMatch(await page.innerText("#lens"), /A second answer/);
  await click("latest");
  await screen("A second answer");
  assert.doesNotMatch(await snapshot(), /● New question/);
  console.log(
    "PASS opt-in previews, cached text, inbox bubbles and contextual reply controls",
  );
  console.log(
    "PASS automatic replies while waiting and reading position during manual navigation",
  );
  await gesture(9);
  assert.deepEqual(await micCalls(), oneClip);
  await page.check("#hold");
  await gesture(9);
  await frames("phone");
  await frames();
  await gesture(10);
  await screen("Clip ready");
  await click("tap");
  assert.equal(uploads, 0);
  await screen("Nothing sent");
  await click("record");
  await frames();
  await click("down");
  await screen("Clip ready");
  await click("up");
  await click("tap");
  await screen("RECORDING");
  await frames();
  await click("back");
  await screen("Nothing sent");
  assert.equal(uploads, 0);
  console.log("PASS stop by swipe, record again, cancel without sharing");
  await click("record");
  await frames();
  await page.evaluate(() =>
    window.fixture.status({ connectType: "disconnected" }),
  );
  assert(!(await page.textContent("#lens")).includes("RECORDING"));
  await click("record");
  await frames();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  assert(!(await page.textContent("#lens")).includes("RECORDING"));
  await click("record");
  await page.evaluate(() =>
    window.fixture.emit({
      audioEvent: { source: "glasses", audioPcm: new Uint8Array(700000) },
    }),
  );
  await screen("20.0 s");
  await click("back");
  assert.equal(uploads, 0);
  await gesture(9);
  await frames();
  await gesture(10);
  await screen("Clip ready");
  await click("down");
  await click("tap");
  await page.waitForFunction(
    () => !document.querySelector("#settings").disabled,
  );
  assert.equal(uploads, 1);
  assert.equal(count("files.completeUploadExternal"), 1);
  assert.deepEqual(await page.evaluate(() => window.uploadResponse), [
    "no-cors",
    "opaque",
  ]);
  assert.equal(
    calls
      .find((c) => c.name === "files.completeUploadExternal")
      .body.get("thread_ts"),
    question.ts,
  );
  await page.evaluate(() => {
    window.fixture.stopOK = false;
  });
  await click("record");
  await frames();
  await click("tap");
  await screen("Check microphone");
  await page.waitForFunction(
    () => !document.querySelector("#settings").disabled,
  );
  assert.equal(uploads, 1);
  assert.deepEqual(
    await page.evaluate(() => window.fixture.controls.slice(-2)),
    [
      [false, "glasses"],
      [false, "glasses"],
    ],
  );
  console.log(
    "PASS opt-in hold, synthetic PCM source, discard, disconnect, direct WAV and failed stop",
  );
  revoked = true;
  await click("back");
  await page.waitForSelector("dialog[open]");
  assert.equal(await snapshot(), "Open Dots to enable");
  assert.equal(
    await page.evaluate(() => window.fixture.data.get("dotsExpanded")),
    "Open Dots to enable",
  );
  assert.equal(await page.textContent("#history"), "");
  assert.equal(await page.isVisible("#token"), true);
  await click("tryDemo");
  await screen("Continue");
  assert.equal(posts(), 2);
  assert.deepEqual(errors, []);
  console.log("PASS revoked token clears transcript");
} finally {
  await browser?.close();
  await server?.close();

  rmSync(outDir, { recursive: true, force: true });
}
