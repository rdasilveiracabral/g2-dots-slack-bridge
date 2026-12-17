// Runs only inside the simulator WebView served by scripts/simulator.mjs.
// The SDK and UI are the production bundle. Stub Slack and clipboard access.
export async function runSetup() {
  const nativeFetch = window.fetch.bind(window);
  const report = (name) => nativeFetch("/__setup/" + name, { method: "POST" });
  const check = (ok, label) => {
    if (!ok) throw Error(label);
  };
  const $ = (selector) => document.querySelector(selector);
  const visible = (selector) => !!$(selector)?.getClientRects().length;
  const wait = async (condition, label) => {
    for (let n = 0; n < 100; n++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw Error(label);
  };
  const click = (selector) => {
    const el = $(selector);
    check(visible(selector) && !el.disabled, "cannot click " + selector);
    el.scrollIntoView({ block: "nearest" });
    el.click();
  };
  const checkpoint = async (name) => {
    const res = await report(name);
    check(res.ok, name);
  };
  let clipboard = "",
    reads = 0,
    firstPage = true;
  const requests = [];
  try {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          clipboard = value;
        },
        readText: async () => clipboard,
      },
    });
    window.fetch = async (url, opts) => {
      const method = String(url).split("/").at(-1);
      check(
        url === "https://slack.com/api/" + method,
        "unexpected destination",
      );
      requests.push(method);
      const t = opts.body.get("token");
      if (t === "xoxp-expired")
        return Response.json({ ok: false, error: "invalid_auth" });
      check(["xoxp-fir", "xoxp-oak"].includes(t), "unexpected token");
      const first = t === "xoxp-fir";
      const team = first ? "Fir" : "Oak",
        team_id = first ? "T123" : "T456";
      const dm = {
        id: first ? "D123" : "D456",
        is_im: true,
        user: first ? "U2" : "U4",
      };
      if (method === "conversations.list" && firstPage) {
        firstPage = false;
        return Response.json({
          ok: true,
          channels: [],
          response_metadata: { next_cursor: "page2" },
        });
      }
      const replies = {
        "auth.test": {
          team,
          team_id,
          user_id: first ? "U1" : "U3",
          user: "Tester",
          url: "https://" + team.toLowerCase() + ".slack.com/",
        },
        "conversations.list": { channels: [dm] },
        "conversations.info": { channel: dm },
        "users.info": {
          user: { id: dm.user, team_id, name: team + " Dot", deleted: false },
        },
        "conversations.history": { messages: [] },
      };
      check(Object.hasOwn(replies, method), "unexpected API call");
      if (method === "conversations.history") {
        check(opts.body.get("channel") === dm.id, "wrong conversation");
        reads++;
      }
      return Response.json({ ok: true, ...replies[method] });
    };
    await wait(() => visible("#token"), "expected onboarding");
    check(
      !visible("#workspace") && !$("#token").value && !requests.length,
      "personalized setup",
    );
    await checkpoint("start");
    // Inspect navigation here. test:links follows both destinations in a fresh browser.
    for (const [id, target] of [
      ["#oauth", "https://api.slack.com/apps"],
      ["#source", "https://github.com/rdasilveiracabral/g2-dots-slack-bridge"],
    ]) {
      let url;
      $(id).addEventListener(
        "click",
        (e) => {
          e.preventDefault();
          url = e.currentTarget.href;
        },
        { once: true },
      );
      click(id);
      check(url === target, "incorrect external link");
    }
    click("#copyLink");
    check(clipboard === "https://api.slack.com/apps", "bad copied URL");
    click("#newApp summary");
    click("#copyManifest");
    const scopes = JSON.parse(clipboard).oauth_config.scopes.user;
    check(
      scopes.slice().sort().join(",") ===
        "chat:write,files:write,im:history,im:read,users:read",
      "bad scopes",
    );
    await checkpoint("new-app");
    click("#newApp summary");
    click("#scopes summary");
    check(
      scopes.every((s) => $("#userScopes").innerText.includes(s)),
      "missing scope",
    );
    click("#scopes summary");
    click("#about summary");
    $("#about").scrollIntoView({ block: "end" });
    check(
      visible("#about p") && $("#about").querySelectorAll("h2").length === 2,
      "about",
    );
    await checkpoint("about");
    click("#about summary");
    click("#paste");
    await wait(
      () => $("#error").textContent.includes("Press and hold"),
      "clipboard fallback",
    );
    clipboard = "xoxp-expired";
    click("#paste");
    await wait(
      () => $("#error").textContent.includes("Reconnect"),
      "expired token",
    );
    clipboard = "xoxp-fir";
    click("#paste");
    await wait(() => visible("#nextDms"), "empty page with cursor");
    click("#nextDms");
    await wait(() => visible("#dms button"), "DM picker");
    check($("#workspace").textContent === "Fir (T123)", "first team");
    await checkpoint("picker");
    click("#restart");
    check(!$("#token").value && !visible("#workspace"), "restart");
    click("#paste");
    await wait(() => visible("#dms button"), "retry");
    click("#dms button");
    await wait(() => visible("#identity"), "review");
    click("#changeDM");
    click("#dms button");
    await wait(() => visible("#identity"), "reselect");
    check(
      $("#identity").textContent.includes("Fir Dot (U2)") && reads === 0,
      "first DM",
    );
    await checkpoint("confirm");
    click("#confirm");
    await wait(() => reads === 1 && !$("#settings").disabled, "first history");
    check(!localStorage.getItem("dots.slack.personal"), "default saved token");
    click("#settings");
    click("#disconnect");
    $("#token").value = "xoxp-oak";
    click("#manual summary");
    $("#dmForm input").value = "https://app.slack.com/client/T123/D123";
    click("#dmForm button");
    await wait(
      () => $("#error").textContent.includes("different workspace"),
      "cross-team link",
    );
    check(reads === 1, "cross-team read");
    $("#dmForm input").value = "https://app.slack.com/client/T456/D456";
    click("#dmForm button");
    await wait(() => visible("#identity"), "manual review");
    check(
      $("#identity").textContent.includes("Oak Dot (U4)") && reads === 1,
      "second DM",
    );
    click("#remember");
    await checkpoint("second-workspace");
    click("#confirm");
    await wait(() => reads === 2 && !$("#settings").disabled, "second history");
    check(
      JSON.parse(localStorage.getItem("dots.slack.personal")).team === "T456",
      "remember",
    );
    click("#settings");
    click("#disconnect");
    check(!localStorage.getItem("dots.slack.personal"), "forget");
    click("#tryDemo");
    await wait(
      () => $("#lens").textContent.includes("Continue conversation"),
      "demo",
    );
    await report("done");
  } catch (error) {
    console.error("Setup failed", error.message);
    await report("failed");
  }
}
