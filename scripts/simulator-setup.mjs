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
  const idle = () => !$("#settings").disabled;
  const lens = () => $("#lens").textContent;
  const root = { user: "U1", text: "Packing list", ts: "10.000001" };
  const firstReply = {
    user: "U2",
    ts: "11.000001",
    thread_ts: root.ts,
    text: 'Take a jacket.\n&lt;quick_replies&gt;["What else?","Where?","Why?"]&lt;/quick_replies&gt;',
  };
  const sent = "12.000001",
    answer = "13.000001",
    laterSent = "15.000001",
    laterAnswer = "16.000001";
  let posted = 0,
    laterChecks = 0,
    returned = false;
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
      if (String(url).startsWith("ipc://localhost/"))
        return nativeFetch(url, opts);
      if (
        window.testUpload &&
        (String(url).startsWith("https://slack.com/api/files.") ||
          String(url).startsWith("https://files.slack.com/"))
      )
        return window.testUpload(url, opts);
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
        "conversations.history": {
          messages: first
            ? [
                {
                  ...root,
                  reply_count:
                    posted === 2 ? (laterChecks >= 2 ? 6 : 5) : posted ? 3 : 1,
                  latest_reply:
                    posted === 2
                      ? laterChecks >= 2
                        ? laterAnswer
                        : laterSent
                      : posted
                        ? answer
                        : firstReply.ts,
                },
              ]
            : [],
        },
      };
      if (method === "chat.postMessage") {
        check(
          opts.body.get("thread_ts") === root.ts &&
            opts.body.get("text").startsWith("What else?"),
          "wrong quick reply",
        );
        posted++;
        return Response.json({
          ok: true,
          channel: dm.id,
          ts: posted === 1 ? sent : laterSent,
        });
      }
      if (method === "conversations.replies") {
        check(opts.body.get("ts") === root.ts, "wrong thread");
        if (!posted)
          return Response.json({ ok: true, messages: [root, firstReply] });
        if (posted === 2) {
          ++laterChecks;
          check(
            opts.body.get("oldest") ===
              (laterChecks < 3 ? laterSent : laterAnswer) &&
              opts.body.get("inclusive") === "true",
            "recheck latest reply",
          );
          const text =
            laterChecks === 2
              ? "Checking tickets"
              : "Tickets confirmed.\nBring ID.\nPlatform three.\nTrain at noon.\nMeet outside.\nTravel light.\nBoard at the front.";
          return Response.json({
            ok: true,
            messages:
              laterChecks === 1
                ? []
                : [{ ...firstReply, ts: laterAnswer, text }],
          });
        }
        check(
          returned && opts.body.get("oldest") === sent,
          "bad reopen timestamp",
        );
        if (opts.body.get("cursor") === "remaining")
          return Response.json({
            ok: true,
            messages: [
              {
                ...firstReply,
                ts: "14.000001",
                text: firstReply.text.replace(
                  "Take a jacket.",
                  "Final reminder",
                ),
              },
            ],
          });
        return Response.json({
          ok: true,
          messages: [
            {
              ...firstReply,
              ts: answer,
              text: "Bring your passport.\nCheck the date.\nPack lightly.\nTake water.\nLeave early.\nWear layers.\nRemember the charger.",
            },
          ],
          response_metadata: { next_cursor: "remaining" },
        });
      }
      check(Object.hasOwn(replies, method), "unexpected API call");
      if (method === "conversations.history") {
        check(opts.body.get("channel") === dm.id, "wrong conversation");
        reads++;
        if (posted && first) returned = true;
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
    await checkpoint("tap");
    await wait(() => idle() && lens().includes("Take a jacket"), "open thread");
    await checkpoint("down");
    check(
      lens().includes("Record") && lens().includes("Quick reply"),
      "reply shortcut",
    );
    await checkpoint("down");
    await checkpoint("tap");
    check(lens().includes("What else?"), "quick replies");
    await checkpoint("tap");
    check(lens().includes("Cancel") && !posted, "unconfirmed reply");
    await checkpoint("down");
    await checkpoint("tap");
    await wait(() => idle() && posted === 1, "send quick reply");
    await checkpoint("back");
    await wait(
      () => idle() && returned && lens().includes("Packing list"),
      "back to updated list",
    );
    check(lens().includes("● Packing list"), "updated status");
    await checkpoint("updated-list");
    await checkpoint("tap");
    await wait(
      () => idle() && lens().includes("Bring your passport"),
      "reopen at new answer",
    );
    await checkpoint("return-answer");
    await checkpoint("down");
    check(
      lens().includes("Remember the charger."),
      "missing page two after return",
    );
    await checkpoint("return-page-two");
    await checkpoint("tap");
    check(
      !/Refresh|Load replies/.test(lens()) && lens().includes("Next message"),
      "reader menu",
    );
    await checkpoint("down");
    await checkpoint("tap");
    await wait(
      () => idle() && lens().includes("Final reminder"),
      "continue cursor",
    );
    check(posted === 1, "duplicate post");
    // Reopen before a second reply arrives. Watch for the delayed answer,
    // then catch a subsequent edit that keeps the same Slack timestamp.
    for (const action of ["down", "down", "tap", "tap", "down", "tap"])
      await checkpoint(action);
    await wait(() => idle() && posted === 2, "second quick reply");
    await checkpoint("back");
    await wait(() => idle() && reads === 3, "return before answer");
    await checkpoint("tap");
    await wait(() => idle() && lens().includes("What else?"), "pending reply");
    await wait(() => lens().includes("Dot replied"), "delayed answer");
    await checkpoint("down");
    check(lens().includes("Checking tickets"), "missing delayed answer");
    await checkpoint("return-delayed");
    await checkpoint("back");
    await wait(() => idle() && reads === 4, "back after partial answer");
    await checkpoint("tap");
    await wait(
      () => idle() && lens().includes("Tickets confirmed"),
      "edited answer",
    );
    await checkpoint("down");
    check(lens().includes("Board at the front."), "edited page two");
    await checkpoint("return-edited");
    check(posted === 2, "duplicate second post");
    if (window.testSpeech)
      await window.testSpeech({ click, lens, wait, checkpoint, check });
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
    check(reads === 4, "cross-team read");
    $("#dmForm input").value = "https://app.slack.com/client/T456/D456";
    click("#dmForm button");
    await wait(() => visible("#identity"), "manual review");
    check(
      $("#identity").textContent.includes("Oak Dot (U4)") && reads === 4,
      "second DM",
    );
    click("#remember");
    await checkpoint("second-workspace");
    click("#confirm");
    await wait(() => reads === 5 && !$("#settings").disabled, "second history");
    check(
      JSON.parse(localStorage.getItem("dots.slack.personal")).team === "T456",
      "remember",
    );
    click("#settings");
    click("#disconnect");
    check(!localStorage.getItem("dots.slack.personal"), "forget");
    await checkpoint("disconnected");
    click("#tryDemo");
    await wait(
      () => $("#lens").textContent.includes("Continue conversation"),
      "demo",
    );
    window.fetch = nativeFetch;
    await checkpoint("demo");
    await report("done");
  } catch (error) {
    console.error("Setup failed", error.message);
    await report("failed");
  }
}
