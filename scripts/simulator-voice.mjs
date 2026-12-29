// Bound only to the loopback simulator preview. Use synthetic audio in place of
// a physical mic. The Even display, app, recognition worker and model are real.
export function installSpeechTest(fileOrigin) {
  const nativeFetch = window.fetch.bind(window);
  let bridge, emit;
  function attach(instance) {
    bridge = instance;
    const subscribe = bridge.onEvenHubEvent.bind(bridge);
    bridge.onEvenHubEvent = (callback) => {
      emit = callback;
      return subscribe(callback);
    };
    bridge.audioControl = async () => true;
  }
  if (window.EvenAppBridge) attach(window.EvenAppBridge);
  else
    Object.defineProperty(window, "EvenAppBridge", {
      configurable: true,
      get: () => bridge,
      set: attach,
    });
  window.testSpeech = async ({
    stamp,
    lens,
    wait,
    checkpoint,
    check,
    newChat = false,
  }) => {
    check(emit && bridge, "audio test bridge");
    const samples = new Uint8Array(
      await (await nativeFetch("/__speech")).arrayBuffer(),
    );
    if (newChat) await checkpoint("live-home");
    await checkpoint("down");
    check(
      lens().includes(newChat ? "New voice message" : "Record"),
      "visible voice action",
    );
    await checkpoint("tap");
    await wait(() => lens().includes("RECORDING"), "start synthetic audio");
    const destination = newChat
      ? "New chat · Instinct"
      : "Reply · Packing list";
    check(lens().includes(destination), "recording destination");
    if (newChat) {
      emit({
        audioEvent: { source: "glasses", audioPcm: samples.slice(0, 6400) },
      });
      await checkpoint("down");
      await wait(
        () => lens().includes("Record again"),
        "review the first take",
      );
      await checkpoint("up");
      await checkpoint("tap");
      await wait(() => lens().includes("RECORDING"), "start over on G2");
      check(lens().includes(destination), "retake destination");
    }
    let live = false,
      level = false;
    const started = performance.now();
    for (let offset = 0; offset < samples.length; offset += 3200) {
      emit({
        audioEvent: {
          source: "glasses",
          audioPcm: samples.slice(offset, offset + 3200),
        },
      });
      const delay = started + (offset + 3200) / 32 - performance.now();
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      if (/20 s +\|/.test(lens())) level = true;
      if (!live && /brown|fox|quick|lazy|dog/i.test(lens())) {
        live = true;
        if (!newChat) await checkpoint("live-words");
      }
    }
    await wait(
      () => live || /brown|fox|quick|lazy|dog/i.test(lens()),
      "waiting for live speech",
    );
    await checkpoint(newChat ? "live-new" : "live-end");
    check(live && lens().includes("RECORDING"), "no live transcript");
    check(level, "recording meter never registered speech");
    check(
      lens().split("\n")[9] === "Double tap to discard",
      "stable recording controls",
    );
    await checkpoint(newChat ? "tap" : "down");
    await wait(() => lens().includes("Clip ready"), "review captions");
    check(
      lens().includes(destination) && lens().includes(">   Discard"),
      "safe review default",
    );
    await checkpoint(newChat ? "caption-new" : "caption-review");
    check(/coffee|tomorrow|morning/i.test(lens()), "missing final words");
    let transferred = false,
      shared = false;
    window.testUpload = async (url, opts) => {
      if (url === "https://slack.com/api/files.getUploadURLExternal")
        return Response.json({
          ok: true,
          file_id: "FVOICETEST",
          upload_url: "https://files.slack.com/upload/v1/fixture",
        });
      if (url === "https://files.slack.com/upload/v1/fixture") {
        const response = await nativeFetch(fileOrigin + "/voice", opts);
        transferred = response.type === "opaque";
        return response;
      }
      if (url === "https://slack.com/api/files.completeUploadExternal") {
        check(
          transferred &&
            opts.body.get("thread_ts") === (newChat ? null : stamp(10)) &&
            opts.body.get("channel_id") === (newChat ? "D456" : "D123"),
          "WAV target",
        );
        check(
          !opts.body.get("initial_comment").includes("coffee") &&
            opts.body
              .get("initial_comment")
              .includes("specific details from this thread") &&
            opts.body.get("initial_comment").includes("G2 Summary:") &&
            opts.body.get("initial_comment").includes("G2 Replies:"),
          "caption leaked or missing suggestion request",
        );
        shared = true;
        // Real Slack receipts can omit the timestamp. First look up the WAV
        // by file ID, then wait on the exact thread with no further input.
        window.testVoiceReplies = (body) => {
          const sent = newChat ? stamp(21) : stamp(19);
          const root = newChat ? sent : stamp(10);
          check(body.get("ts") === root, "watch the exact WAV thread");
          const file = {
            user: newChat ? "U3" : "U1",
            ts: sent,
            thread_ts: root,
            files: [{ id: "FVOICETEST" }],
          };
          if (!body.has("oldest"))
            return Response.json({ ok: true, messages: [file] });
          check(body.get("oldest") === sent, "wrong voice timestamp");
          return Response.json({
            ok: true,
            messages: [
              file,
              {
                user: newChat ? "U4" : "U2",
                thread_ts: root,
                ts: newChat ? stamp(22) : stamp(20),
                text: "Coffee reminder set for tomorrow.\nG2 Summary: [Coffee shopping reminder for tomorrow morning]\nG2 Replies: [Move it to 9 am] | [Repeat on weekdays] | [Which coffee?]",
              },
            ],
          });
        };
        return Response.json({
          ok: true,
          files: [
            {
              id: "FVOICETEST",
              size: samples.length + 44,
              ...(newChat
                ? { shares: { private: { D456: [{ ts: stamp(21) }] } } }
                : {}),
            },
          ],
        });
      }
      throw Error("Unexpected upload request");
    };
    await checkpoint("down");
    check(
      lens().includes(">   Send voice") && !shared,
      "swiping must not send audio",
    );
    await checkpoint("tap");
    await wait(() => shared && lens().includes("Sent"), "share synthetic WAV");
    delete window.testUpload;
    check(!/coffee|tomorrow|morning/i.test(lens()), "caption retained");
    await wait(
      () => lens().includes("Coffee reminder set for tomorrow."),
      "auto-open voice answer",
    );
    check(lens().includes("Page 1 / 1"), "voice reply page");
    await checkpoint(newChat ? "auto-new" : "auto-voice");
    await checkpoint("down");
    check(
      lens().includes("Move it to 9 am") &&
        !lens().includes("[Move") &&
        !lens().includes("Which platform?"),
      "WAV suggestions",
    );
    await checkpoint(newChat ? "options-new" : "options-coffee");
    if (newChat) {
      await checkpoint("down");
      await checkpoint("tap");
      check(
        lens().includes("Move it to 9 am") && lens().includes(">   Cancel"),
        "follow-up preview",
      );
      await checkpoint("live-followup");
    }
    await checkpoint("back");
    delete window.testVoiceReplies;
  };
}
