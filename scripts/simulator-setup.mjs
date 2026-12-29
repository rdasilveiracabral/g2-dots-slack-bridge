// Runs only inside the simulator WebView served by scripts/simulator.mjs.
// The SDK and UI are the production bundle. Stub Slack and clipboard access.
export async function runSetup() {
  const nativeFetch = window.fetch.bind(window);
  const report = (name) => nativeFetch("/__setup/" + name, { method: "POST" });
  document.addEventListener("visibilitychange", () => {
    void nativeFetch(
      "/__visibility/" + (document.hidden ? "hidden" : "visible"),
    );
  });
  const check = (ok, label) => {
    if (!ok) throw Error(label);
  };
  const $ = (selector) => document.querySelector(selector);
  const visible = (selector) => !!$(selector)?.getClientRects().length;
  const wait = async (condition, label) => {
    for (let n = 0; n < 220; n++) {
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
  const base = Math.floor(Date.now() / 1000) - 22 * 60;
  const stamp = (n, suffix = "000001") => String(base + 60 * n) + "." + suffix;
  const root = { user: "U1", text: "Packing list", ts: stamp(10) };
  const firstReply = {
    user: "U2",
    ts: stamp(11),
    thread_ts: root.ts,
    text: "Take a jacket. Rain after 5. Pack waterproof shoes.\n*G2 Summary:* Packing list for a rainy weekend in Zurich\n*G2 Replies:* Which shoes? | Do I need a scarf? | Check the forecast",
  };
  const sent = stamp(12),
    answer = stamp(13),
    laterSent = stamp(15),
    laterAnswer = stamp(16),
    thirdSent = stamp(17);
  let posted = 0,
    laterChecks = 0,
    thirdChecks = 0,
    returned = false;
  let liveInbox;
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
      if (
        liveInbox &&
        (method === "conversations.history" ||
          method === "conversations.replies")
      ) {
        check(
          first && opts.body.get("channel") === "D123",
          "wrong poll account",
        );
        return liveInbox(method, opts.body);
      }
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
          user: {
            id: dm.user,
            team_id,
            name: first ? "traveler-ada" : "instinct",
            profile: first ? {} : { display_name: "Instinct", bot_id: "B4" },
            deleted: false,
          },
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
                { user: "U1", ts: stamp(9), text: "Lunch ideas" },
                {
                  user: "U1",
                  ts: stamp(8),
                  text: "Weekend plans",
                  latest_reply: stamp(8, "500001"),
                  reply_count: 1,
                },
                { user: "U1", ts: stamp(7), text: "Private older chat" },
              ]
            : [{ ...root, user: "U3", text: "Reserve a table" }],
        },
      };
      if (method === "chat.postMessage") {
        const selected = [
          "Which shoes?",
          "Which tickets?",
          "When is the train?",
        ][posted];
        check(
          opts.body.get("thread_ts") === root.ts &&
            opts.body.get("text").startsWith(selected + "\n\n") &&
            opts.body
              .get("text")
              .includes("specific details from this thread") &&
            opts.body.get("text").includes("G2 Summary:") &&
            opts.body.get("text").includes("G2 Replies:"),
          "wrong quick reply",
        );
        posted++;
        return Response.json({
          ok: true,
          channel: dm.id,
          ts: posted === 1 ? sent : posted === 2 ? laterSent : thirdSent,
        });
      }
      if (method === "conversations.replies") {
        if (opts.body.has("latest")) {
          const latest = opts.body.get("latest");
          check(
            first &&
              $("#dashboardPreviews").checked &&
              opts.body.get("oldest") === latest &&
              opts.body.get("inclusive") === "true" &&
              opts.body.get("limit") === "1",
            "unexpected widget request",
          );
          const weekend = opts.body.get("ts") === stamp(8);
          check(
            weekend
              ? latest === stamp(8, "500001")
              : opts.body.get("ts") === root.ts,
            "preview thread",
          );
          return Response.json({
            ok: true,
            messages: [
              weekend
                ? {
                    ...firstReply,
                    thread_ts: stamp(8),
                    ts: latest,
                    text: "Hike on Sunday? The trail is open until sunset.\nG2 Summary: Weekend plans for a hike in the mountains\nG2 Replies: Find a trail | How long? | What to bring?",
                  }
                : {
                    ...firstReply,
                    ts: latest,
                    text:
                      latest === answer
                        ? "Bring your passport."
                        : firstReply.text,
                  },
            ],
          });
        }
        if (window.testVoiceReplies) return window.testVoiceReplies(opts.body);
        if (first && opts.body.get("ts") === stamp(9)) {
          return Response.json({
            ok: true,
            messages: [{ user: "U1", text: "Lunch ideas", ts: stamp(9) }],
          });
        }
        if (first && opts.body.get("ts") === stamp(8)) {
          return Response.json({
            ok: true,
            messages: [
              { user: "U1", text: "Weekend plans", ts: stamp(8) },
              {
                ...firstReply,
                ts: stamp(8, "500001"),
                thread_ts: stamp(8),
                text: "Hike on Sunday? The trail is open until sunset.\nG2 Summary: Weekend plans for a hike in the mountains\nG2 Replies: Find a trail | How long? | What to bring?",
              },
            ],
          });
        }
        check(opts.body.get("ts") === root.ts, "wrong thread");
        if (!first)
          return Response.json({
            ok: true,
            messages: opts.body.has("oldest")
              ? [
                  {
                    ...firstReply,
                    user: undefined,
                    bot_id: "B4",
                    text: "Your table is ready.",
                    blocks: [
                      {
                        type: "rich_text",
                        elements: [
                          {
                            type: "rich_text_section",
                            elements: [
                              {
                                type: "text",
                                text: "Your table is ready.\nG2 Summary: Dinner reservation at the lake\nG2 Replies: Show the menu | Get directions | Check table size",
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ]
              : [{ ...root, user: "U3", text: "Reserve a table" }],
          });
        if (posted === 3) {
          check(opts.body.get("oldest") === thirdSent, "wrong third timestamp");
          thirdChecks++;
          return Response.json({
            ok: true,
            messages:
              thirdChecks === 1
                ? [
                    {
                      ...firstReply,
                      ts: stamp(17, "000002"),
                      thread_ts: stamp(9),
                      text: "Wrong thread",
                    },
                    {
                      ...firstReply,
                      ts: stamp(17, "000003"),
                      user: "U3",
                      text: "Wrong person",
                    },
                  ]
                : [
                    {
                      ...firstReply,
                      ts: stamp(18),
                      text: "Train leaves at noon.\nCheck the board.\nTake the express.\nYour seat is 12A.\nBring water.\nEnjoy the ride.\nSee you in Zurich.\n&amp;lt;quick_replies&amp;gt;[“Which platform?”,“Find the coach”,“Check for delays”]&amp;lt;/quick_replies&amp;gt;",
                    },
                  ],
          });
        }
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
              : 'Tickets confirmed.\nBring ID.\nPlatform three.\nTrain at noon.\nMeet outside.\nTravel light.\nBoard at the front.\n<quick_replies>["When is the train?","Check the fare","Which carriage?"]</quick_replies>';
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
                ts: stamp(14),
                text: "Final reminder\nSuggested replies:\n• Which tickets?\n• When do we leave?\n• Check my bag",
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
        if (!idle()) reads++;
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
      $("#identity").textContent.includes("traveler-ada (U2)") && reads === 0,
      "first DM",
    );
    await checkpoint("confirm");
    click("#confirm");
    await wait(() => reads === 1 && !$("#settings").disabled, "first history");
    check(lens().startsWith("Ada "), "derive the name from the DM handle");
    await checkpoint("named-home");
    check(!localStorage.getItem("dots.slack.personal"), "default saved token");
    click("#settings");
    check(!$("#dashboard").checked, "Dashboard should be private by default");
    click("#dashboard");
    await wait(
      () => $("#dashboardStatus").textContent.startsWith("Saved."),
      "save widget preview",
    );
    const widgetText = () => window.EvenAppBridge.getLocalStorage("dotsRecent");
    const snapshot = await widgetText();
    check(
      snapshot.includes(
        "● Packing list\n\n   Lunch ideas\n\n● Weekend plans",
      ) &&
        !/Private older chat|xoxp|D123|U1|U2|jacket|Sunday/.test(snapshot) &&
        !requests.includes("conversations.replies") &&
        !$("#dashboardPreviews").checked,
      "unexpected Dashboard data",
    );
    click("#dashboardPreviews");
    const expandedText = () =>
      window.EvenAppBridge.getLocalStorage("dotsExpanded");
    async function waitWidget(predicate, label) {
      for (let n = 0; n < 100; n++) {
        if (predicate(await widgetText()) && predicate(await expandedText()))
          return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw Error(label);
    }
    await waitWidget(
      (t) =>
        t.includes("● Packing list") &&
        t.includes("Take a jacket") &&
        t.includes("● Weekend plans") &&
        t.includes("Hike on Sunday?") &&
        !/Private older chat|quick_replies/.test(t),
      "optional replies without read side effects",
    );
    check(
      (await expandedText()).includes(
        "Packing list for a rainy weekend in Zurich",
      ) &&
        (await expandedText()).includes("waterproof shoes.") &&
        !(await widgetText()).includes("in Zurich") &&
        !(await widgetText()).includes("waterproof shoes."),
      "expanded view must use the full original summary and answer",
    );
    await checkpoint("widget-enabled");
    // Even's desktop simulator only hosts the plugin. Preview the exact
    // Dashboard text bounds with a real SDK read, then restore the reader.
    const manifest = await (await nativeFetch("/widget/manifest.json")).json();
    const layout = await (await nativeFetch("/widget/layout.json")).json();
    const rebuild = (box, imageObject = [], headers = []) =>
      window.EvenAppBridge.rebuildPageContainer({
        containerTotalNum: 1 + headers.length + imageObject.length,
        textObject: [{ ...box, isEventCapture: 1 }, ...headers],
        imageObject,
      });
    async function showWidget(name, step, status) {
      await wait(
        () => $("#dashboardStatus").textContent.startsWith("Saved."),
        "save the updated widget heading",
      );
      const [box, heading] = await Promise.all(
        layout[name].textObject.map(async (box) => {
          const field = manifest.bindings[box.containerName].from.split(".")[1];
          const key = manifest.config[field].source.localStorage;
          return {
            ...box,
            content: await window.EvenAppBridge.getLocalStorage(key),
          };
        }),
      );
      const hint = name === "expanded" ? "     Open Dots to choose a chat" : "";
      check(
        status === "TODAY"
          ? heading.content.startsWith("Ada  //  TODAY")
          : heading.content === "Ada  //  " + status + hint,
        "widget heading should show " + status,
      );
      const images = layout[name].imageObject;
      check(await rebuild(box, images, [heading]), "widget layout");
      const { containerID, containerName } = images[0];
      const iconField = manifest.bindings[containerName].from.split(".")[1];
      const base64 = await window.EvenAppBridge.getLocalStorage(
        manifest.config[iconField].source.localStorage,
      );
      check(
        status === "TODAY"
          ? base64.startsWith("iVBOR") &&
              base64 !== manifest.defaultData.config.badge
          : base64 === manifest.defaultData.config.badge,
        "saved widget icon",
      );
      const result = await window.EvenAppBridge.updateImageRawData({
        containerID,
        containerName,
        imageData: Array.from(atob(base64), (c) => c.charCodeAt(0)),
      });
      check(
        result === "success" || result === 0,
        "widget icon " + String(result),
      );
      await checkpoint((status === "TODAY" ? "today-" : "widget-") + step);
    }
    async function restoreReader() {
      check(
        await rebuild(
          {
            containerID: 1,
            containerName: "dots",
            xPosition: 0,
            yPosition: 0,
            width: 548,
            height: 288,
            paddingLength: 4,
            content: lens(),
          },
          [
            {
              containerID: 2,
              containerName: "face",
              xPosition: 548,
              yPosition: 5,
              width: 24,
              height: 24,
            },
          ],
        ),
        "restore reader",
      );
    }
    await showWidget("card", "card", "02 NEW");
    await showWidget("expanded", "expanded", "02 NEW");
    await restoreReader();
    click("#close");
    await wait(
      () => lens().includes("Packing list for a rainy weekend in Zurich"),
      "show summary on Home",
    );
    check(
      lens().includes("Weekend plans for a hike") &&
        !lens().includes("Private older"),
      "same three recent chats on Home",
    );
    await checkpoint("updated-home");
    check(
      !/saved prompts/i.test(lens()) && !$("#presets"),
      "no shared prompts",
    );
    check(
      /Weekend plans[^\n]*\n\n +New voice message/.test(lens()),
      "gap before actions",
    );
    await checkpoint("down");
    check(/>.*Lunch ideas/.test(lens()), "select the second chat by swipe");
    await checkpoint("tap");
    await wait(
      () =>
        idle() &&
        lens().includes("Lunch ideas") &&
        lens().includes("Checking for reply"),
      "open second chat",
    );
    await checkpoint("down");
    check(
      lens().includes("Record") && !/shoes|Saved prompts|trail/i.test(lens()),
      "unanswered thread offers only voice",
    );
    await checkpoint("back");
    await checkpoint("back");
    await wait(
      () =>
        idle() &&
        lens().includes("New voice message") &&
        />.*Lunch ideas/.test(lens()),
      "return to selected second chat on Home",
    );
    await checkpoint("up");
    await checkpoint("tap");
    await wait(() => idle() && lens().includes("Take a jacket"), "open thread");
    check(
      !/G2 Replies|G2 Summary|Which shoes/.test(lens()),
      "no metadata in the answer",
    );
    await waitWidget(
      (t) =>
        t.includes("   Packing list") &&
        !t.includes("● Packing list") &&
        t.includes("● Weekend plans"),
      "only opened thread is read",
    );
    await showWidget("card", "read", "01 NEW");
    await restoreReader();
    await checkpoint("down");
    check(
      lens().includes("Record") && lens().includes("Quick reply"),
      "reply shortcut",
    );
    check(
      lens().includes("Which shoes?") && lens().includes("Check the forecast"),
      "quick replies",
    );
    await checkpoint("options-packing");
    await checkpoint("down");
    await checkpoint("tap");
    check(lens().includes("Cancel") && !posted, "unconfirmed reply");
    check(
      lens().includes("Packing list") && !lens().includes("D123"),
      "human-readable destination",
    );
    await checkpoint("draft-review");
    await checkpoint("down");
    await wait(
      () => lens().includes(">   Send reply"),
      "select Send reply on glasses",
    );
    await checkpoint("tap");
    await wait(() => idle() && posted === 1, "send quick reply");
    await checkpoint("back");
    await wait(
      () =>
        idle() &&
        returned &&
        />.*Packing list/.test(lens()) &&
        lens().includes("New voice message"),
      "back to the selected first chat on Home",
    );
    check(lens().includes("● Packing list"), "updated status");
    await waitWidget(
      (t) => t.includes("● Packing list") && t.includes("Bring your passport"),
      "new bubble after unseen reply",
    );
    await checkpoint("updated-return-home");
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
    await checkpoint("back");
    await checkpoint("down");
    await wait(
      () => idle() && lens().includes("Final reminder"),
      "continue cursor",
    );
    await checkpoint("up");
    check(
      lens().includes("Remember the charger."),
      "swipe up returns to previous last page",
    );
    await checkpoint("down");
    check(lens().includes("Final reminder"), "return to next message");
    check(posted === 1, "duplicate post");
    // Reopen before a second reply arrives. Watch for the delayed answer,
    // then catch a subsequent edit that keeps the same Slack timestamp.
    for (const action of ["down", "down", "tap", "down", "tap"])
      await checkpoint(action);
    await wait(() => idle() && posted === 2, "second quick reply");
    await checkpoint("back");
    await wait(() => idle() && reads === 4, "return before answer");
    await checkpoint("tap");
    await wait(
      () => idle() && lens().includes("Which tickets?"),
      "pending reply",
    );
    await checkpoint("return-pending");
    await wait(
      () => lens().includes("Checking tickets"),
      "auto-open delayed answer",
    );
    await checkpoint("return-delayed");
    await checkpoint("back");
    await wait(() => idle() && reads === 5, "back after partial answer");
    await checkpoint("tap");
    await wait(
      () => idle() && lens().includes("Tickets confirmed"),
      "edited answer",
    );
    await checkpoint("down");
    check(lens().includes("Board at the front."), "edited page two");
    await checkpoint("return-edited");
    check(posted === 2, "duplicate second post");
    // Start on page two. After Send, issue no input until the simulated
    // glasses themselves have displayed the first page of the new reply.
    for (const action of ["down", "down", "tap", "down", "tap"])
      await checkpoint(action);
    await wait(() => idle() && posted === 3, "third quick reply");
    await checkpoint("auto-waiting");
    await wait(() => thirdChecks === 1, "first check");
    check(lens().includes("Checking for reply"), "unrelated answer opened");
    await wait(
      () => lens().includes("Train leaves at noon."),
      "auto-open quick reply",
    );
    check(
      lens().includes("Page 1 / 2") && !visible("#latest"),
      "auto-open page",
    );
    await checkpoint("auto-quick");
    await checkpoint("down");
    check(lens().includes("See you in Zurich."), "page two after auto-open");
    await checkpoint("auto-second");
    await waitWidget(
      (t) => !t.includes("● Packing list") && t.includes("Train leaves at"),
      "auto-open clears unread bubble",
    );
    await checkpoint("down");
    await wait(
      () => lens().includes("Quick reply"),
      "swipe past the train reply",
    );
    check(
      lens().includes("Which platform?") && !lens().includes("Which shoes?"),
      "train-specific suggestions",
    );
    await checkpoint("options-train");
    await checkpoint("back");
    check(posted === 3, "duplicate third post");
    if (window.testSpeech)
      await window.testSpeech({ stamp, lens, wait, checkpoint, check });
    await checkpoint("back");
    await wait(
      () =>
        idle() &&
        lens().includes("New voice message") &&
        !lens().includes("CONVERSATIONS"),
      "leave the train thread",
    );
    await checkpoint("down");
    await checkpoint("down");
    await checkpoint("tap");
    await wait(
      () =>
        idle() && lens().includes("until sunset") && !lens().includes("NEW"),
      "open third chat",
    );
    await checkpoint("updated-third");
    await checkpoint("down");
    check(
      lens().includes("Find a trail") &&
        !/coffee|train|saved prompts/i.test(lens()),
      "hike-specific choices after switching chats",
    );
    await checkpoint("options-hike");
    await checkpoint("back");
    await showWidget("card", "caught-up", "ALL READ");
    await showWidget("expanded", "caught-up-wide", "ALL READ");
    await restoreReader();
    // Exercise the real foreground timer, then the resume path. Timestamped
    // test messages stay inside this simulator's synthetic DM.
    click("#settings");
    click("#dashboardToday");
    check(
      $("#suggestionRequest").textContent.includes("G2 Card:"),
      "Today prompt",
    );
    click("#close");
    await checkpoint("back");
    await wait(
      () =>
        idle() &&
        lens().includes("New voice message") &&
        />.*Weekend plans/.test(lens()),
      "leave chat for Today",
    );
    await checkpoint("down");
    check(/>.*New voice message/.test(lens()), "swipe over the visual gap");
    const atTime = (offset) =>
      new Date(Date.now() + offset * 60000)
        .toISOString()
        .replace(/\.\d+Z/, "Z");
    const card = (type, title, more) =>
      "\nG2 Card: " +
      type +
      " | " +
      atTime(-5) +
      " | " +
      atTime(120) +
      " | " +
      title +
      " | " +
      more;
    const flight = {
      ts: stamp(22),
      user: "U2",
      text:
        "Gate changed to A08." +
        card(
          "flight",
          "Gate changed to A08",
          "Board 12:35 CET. Flight from Zurich, previously B17.",
        ) +
        "\nG2 Summary: Zurich flight",
    };
    const morning = {
      ts: stamp(21),
      user: "U2",
      text:
        "Review slides" +
        card("briefing", "Review slides", "Team meeting at 09:30"),
    };
    let change;
    let polls = 0;
    liveInbox = (method, body) => {
      if (method === "conversations.history") {
        if (idle()) polls++;
        return Response.json({
          ok: true,
          messages: [
            change
              ? { ...flight, reply_count: 1, latest_reply: change.ts }
              : flight,
            morning,
          ],
        });
      }
      return Response.json({
        ok: true,
        messages: change ? [flight, change] : [flight],
      });
    };
    // No tap or manual reload for the first incoming DM.
    await checkpoint("await-inbox");
    for (let n = 0; n < 540 && !polls; n++)
      await new Promise((r) => setTimeout(r, 50));
    check(
      polls > 0 && lens().includes("Zurich flight"),
      "automatic poll from Home",
    );
    await waitWidget(
      (t) =>
        t.includes("Gate changed to A08") &&
        t.includes("Review slides") &&
        !t.includes("G2 Card"),
      "context ranking",
    );
    check(
      (await expandedText()).includes("previously B17") &&
        !(await widgetText()).includes("B17"),
      "responsive detail",
    );
    await showWidget("card", "card", "TODAY");
    await showWidget("expanded", "expanded", "TODAY");
    await restoreReader();
    for (let n = 0; n < 7 && !/>.*Zurich flight/.test(lens()); n++)
      await checkpoint("up");
    await checkpoint("tap");
    await wait(
      () => lens().includes("Gate changed to A08.") && idle(),
      "open Today chat",
    );
    check(!lens().includes("G2 Card"), "hidden metadata");
    await checkpoint("down");
    check(
      lens().includes("How far to gate A08?") &&
        !/shoes|trail|coffee|saved prompts/i.test(lens()),
      "gate-specific drafts for an update without hints",
    );
    await checkpoint("options-gate");
    await checkpoint("down");
    await checkpoint("tap");
    check(
      lens().includes("How far to gate A08?") && lens().includes(">   Cancel"),
      "gate draft needs confirmation",
    );
    await checkpoint("back");
    await checkpoint("tap");
    check(lens().includes("Pin flight"), "pin action");
    for (const action of ["down", "down", "tap"]) await checkpoint(action);
    check(lens().includes("Pinned on Home"), "pin confirmed");
    await checkpoint("back");
    await wait(
      () =>
        idle() &&
        />.*\* Zurich flight/.test(lens()) &&
        lens().includes("New voice message"),
      "return to pinned chat on Home",
    );
    check(/>.*\* Zurich flight/.test(lens()), "pin on Home");
    await checkpoint("today-pinned");
    await checkpoint("tap");
    await wait(() => idle() && lens().includes("Gate changed"), "open pin");
    change = {
      user: "U2",
      ts: stamp(23),
      thread_ts: flight.ts,
      text:
        "Board now.\nUse the front entrance.\nBring your ticket." +
        card("change", "Board now", "Use the front entrance.") +
        "\nG2 Summary: Boarding at A08\nG2 Replies: Directions | Gate | Next",
    };
    if (window.setTestVisibility) {
      window.setTestVisibility(false);
      const before = polls;
      await new Promise((resolve) => setTimeout(resolve, 500));
      check(
        polls === before && !lens().includes("Board now."),
        "pause while hidden",
      );
      window.setTestVisibility(true);
    } else document.dispatchEvent(new Event("visibilitychange"));
    await wait(
      () => lens().includes("Board now."),
      "resume poll on an idle thread",
    );
    check(
      !lens().includes("Bring your ticket"),
      "line reveal starts with conclusion",
    );
    await wait(() => lens().includes("Bring your ticket"), "finish reveal");
    await waitWidget(
      (t) => t.includes("Board now") && !t.includes("Gate changed"),
      "superseded flight",
    );
    await checkpoint("today-changed");
    await checkpoint("tap");
    check(lens().includes("Unpin flight"), "unpin available after change");
    await checkpoint("back");
    check(posted === 3 && polls >= 2, "polling must never send");
    liveInbox = undefined;
    click("#settings");
    click("#clearPins");
    check(!localStorage.getItem("dots.pins"), "clear pins");
    const beforeDisconnect = reads;
    click("#disconnect");
    await wait(
      () => !$("#dashboardStatus").textContent.startsWith("Updating"),
      "Dashboard clear still waiting on the SDK",
    );
    check(
      $("#dashboardStatus").textContent.startsWith("Preview cleared"),
      "clear preview " + $("#dashboardStatus").textContent,
    );
    check(
      (await widgetText()) === "Open Dots to enable" &&
        (await expandedText()) === "Open Dots to enable" &&
        (await window.EvenAppBridge.getLocalStorage("dotsHeading")) ===
          "Dots" &&
        (await window.EvenAppBridge.getLocalStorage("dotsWideHeading")) ===
          "Dots",
      "preview retained after disconnect",
    );
    $("#token").value = "xoxp-oak";
    click("#manual summary");
    $("#dmForm input").value = "https://app.slack.com/client/T123/D123";
    click("#dmForm button");
    await wait(
      () => $("#error").textContent.includes("different workspace"),
      "cross-team link",
    );
    check(reads === beforeDisconnect, "cross-team read");
    $("#dmForm input").value = "https://app.slack.com/client/T456/D456";
    click("#dmForm button");
    await wait(() => visible("#identity"), "manual review");
    check(
      $("#identity").textContent.includes("Instinct (U4)") &&
        reads === beforeDisconnect,
      "second DM",
    );
    click("#remember");
    await checkpoint("second-workspace");
    click("#confirm");
    await wait(
      () => reads === beforeDisconnect + 1 && !$("#settings").disabled,
      "second history",
    );
    check(
      lens().startsWith("Instinct ") && !lens().includes("Ada"),
      "use the new profile on account change",
    );
    check(
      !$("#dashboard").checked && !$("#dashboardPreviews").checked,
      "preview enabled for another user",
    );
    check(
      JSON.parse(localStorage.getItem("dots.slack.personal")).team === "T456",
      "remember",
    );
    await checkpoint("tap");
    await wait(
      () => lens().includes("Your table is ready."),
      "auto-open in a conversation already awaiting a reply",
    );
    await checkpoint("auto-start");
    await checkpoint("down");
    check(
      lens().includes("Show the menu") && !lens().includes("Which platform?"),
      "restaurant-specific suggestions",
    );
    await checkpoint("options-table");
    await checkpoint("back");
    if (window.testSpeech) {
      await checkpoint("back");
      await wait(
        () => idle() && lens().includes("Continue"),
        "return to Home from Continue",
      );
      check(
        lens().includes("New voice message") &&
          lens().includes("Dinner reservation at the lake"),
        "voice and new summary on Home",
      );
      check(
        !lens().includes("Awaiting reply"),
        "answered chat still marked as waiting",
      );
      await window.testSpeech({
        stamp,
        lens,
        wait,
        checkpoint,
        check,
        newChat: true,
      });
      await checkpoint("back");
      await wait(
        () => idle() && lens().includes("New voice message"),
        "return to Home after voice",
      );
      check(lens().includes("Coffee shopping reminder"), "voice topic on Home");
      await checkpoint("updated-summary");
    }
    click("#settings");
    click("#disconnect");
    check(!localStorage.getItem("dots.slack.personal"), "forget");
    await checkpoint("disconnected");
    click("#tryDemo");
    await wait(() => $("#lens").textContent.includes("Continue"), "demo");
    window.fetch = nativeFetch;
    await checkpoint("demo");
    await report("done");
  } catch (error) {
    console.error("Setup failed", error.message);
    await report("failed");
  }
}
