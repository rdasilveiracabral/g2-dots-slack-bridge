// Real signed-out pages only. Never enter credentials here.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, devices } from "playwright-core";
import { preview } from "vite";

const server = await preview({
  preview: { host: "127.0.0.1", port: 15175, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  mkdirSync("private/links", { recursive: true });
  for (const device of ["iPhone 13", "Pixel 7", "Desktop Safari"]) {
    const desktop = device === "Desktop Safari";
    const ctx = await browser.newContext({
      ...devices[device],
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    ctx.setDefaultTimeout(12000);
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:15175/");
    const open = async (id, url, expectedText) => {
      const [popup] = await Promise.all([
        page.waitForEvent("popup"),
        page.tap("#" + id),
      ]);
      await popup.waitForLoadState("domcontentloaded");
      assert.equal(popup.url(), url);
      assert.equal(await popup.evaluate(() => window.opener), null);
      assert.equal(await popup.evaluate(() => document.referrer), "");
      await popup.getByText(expectedText).first().waitFor();
      assert.doesNotMatch(await popup.title(), /404|not found/i);
      await popup.screenshot({
        path: "private/links/" + device + "-" + id + ".png",
      });
      return popup;
    };
    const slack = await open(
      "oauth",
      "https://api.slack.com/apps",
      /sign in to your Slack account/i,
    );
    slack.on("response", (r) => {
      if (r.request().isNavigationRequest())
        console.log(device, r.status(), new URL(r.url()).pathname);
    });
    await slack
      .locator("button")
      .filter({ hasText: /reject|decline/i })
      .first()
      .click({ timeout: 1200 })
      .catch(() => {});
    await slack
      .getByText("sign in to your Slack account", { exact: true })
      .click();
    await slack.waitForURL(/^https:\/\/slack\.com\/(signin|.*downloads\/)/, {
      waitUntil: "domcontentloaded",
    });
    if (!desktop && slack.url().includes("/downloads/")) {
      assert.match(await page.innerText("#browserHelp"), /Desktop site/);
      console.log(device, "→ Slack offers download, desktop-site help visible");
    } else {
      assert.equal(new URL(slack.url()).pathname, "/signin");
      await slack.locator('input[type="email"]').first().waitFor();
      console.log("PASS", device, "→ Your Apps → Slack email sign-in");
    }
    await slack.screenshot({ path: "private/links/" + device + "-signin.png" });
    await slack.close();
    if (desktop) {
      const github = await open(
        "source",
        "https://github.com/rdasilveiracabral/g2-dots-slack-bridge",
        /^Public$/,
      );
      await github.close();
      console.log("PASS public GitHub repository");
      const result = await page.evaluate(async () => {
        const response = await fetch("https://slack.com/api/auth.test", {
          method: "POST",
          body: new URLSearchParams(),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        return response.json();
      });
      assert.equal(result.error, "not_authed");
      console.log("PASS browser can read Slack auth.test while signed out");
    }
    await ctx.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
