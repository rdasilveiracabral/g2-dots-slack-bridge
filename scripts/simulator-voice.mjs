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
  window.testSpeech = async ({ click, lens, wait, checkpoint, check }) => {
    check(emit && bridge, "audio test bridge");
    const samples = new Uint8Array(
      await (await nativeFetch("/__speech")).arrayBuffer(),
    );
    click("#down");
    click("#tap");
    await wait(() => lens().includes("RECORDING"), "start synthetic audio");
    let live = false;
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
      if (!live && /brown|fox|quick|lazy|dog/i.test(lens())) {
        live = true;
        await checkpoint("live-words");
      }
    }
    await wait(
      () => live || /brown|fox|quick|lazy|dog/i.test(lens()),
      "waiting for live speech",
    );
    await checkpoint("live-end");
    check(live && lens().includes("RECORDING"), "no live transcript");
    click("#tap");
    await wait(() => lens().includes("Clip ready"), "review captions");
    await checkpoint("caption-review");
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
            opts.body.get("thread_ts") === "10.000001" &&
            opts.body.get("channel_id") === "D123",
          "WAV target",
        );
        check(
          !opts.body.get("initial_comment").includes("coffee") &&
            opts.body.get("initial_comment").includes("&lt;quick_replies&gt;"),
          "caption leaked or missing suggestion request",
        );
        shared = true;
        // Real Slack receipts can omit the timestamp. First look up the WAV
        // by file ID, then wait on the exact thread with no further input.
        window.testVoiceReplies = (body) => {
          const sent = "19.000001";
          const root = "10.000001";
          const file = {
            user: "U1",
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
                user: "U2",
                thread_ts: root,
                ts: "20.000001",
                text: 'Coffee reminder set for tomorrow.\n<quick_replies>["Move it to 9 am","Repeat on weekdays","Which coffee?"]</quick_replies>',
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
            },
          ],
        });
      }
      throw Error("Unexpected upload request");
    };
    await checkpoint("down");
    await checkpoint("tap");
    await wait(() => shared && lens().includes("Sent"), "share synthetic WAV");
    delete window.testUpload;
    check(!/coffee|tomorrow|morning/i.test(lens()), "caption retained");
    await wait(
      () => lens().includes("Coffee reminder set for tomorrow."),
      "auto-open voice answer",
    );
    check(lens().includes("Page 1 / 1"), "voice reply page");
    await checkpoint("auto-voice");
    click("#quick");
    check(
      lens().includes("Move it to 9 am") && !lens().includes("Which platform?"),
      "WAV suggestions",
    );
    await checkpoint("options-coffee");
    await checkpoint("back");
    delete window.testVoiceReplies;
  };
}
