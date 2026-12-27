import type { KaldiRecognizer, Model } from "vosk-browser";

let engine: Promise<Model> | undefined;
function load() {
  return (engine ??= import("vosk-browser").then(({ createModel }) =>
    createModel(new URL("./vosk-en-0.15.tar.gz", document.baseURI).href, -1),
  ));
}

export function warmCaptions() {
  void load().catch(() => {
    engine = undefined;
  });
}

// One recognizer per clip. While the worker starts, the existing WAV buffer
// holds the first frames. Feed each completed sample once, including that prefix.
export function captions(pcm: Uint8Array) {
  let recognizer: KaldiRecognizer | undefined;
  let sent = 0,
    available = 0,
    pending = 0,
    closed = false;
  let text = "",
    partial = "",
    failed = false;
  let finish: (() => void) | undefined;

  // The recognizer needs some context on either side of the speech. Only
  // the worker sees these frames. The Slack WAV is always the original PCM.
  function accept(data: Float32Array) {
    pending++;
    recognizer!.acceptWaveformFloat(data, 16000);
  }
  function feed(flush = false) {
    if (!recognizer || sent >= available || closed || failed) return;
    try {
      // Batch small G2 frames into 100 ms blocks. Don't keep posting a
      // separate worker message for every Bluetooth packet.
      while (available - sent >= 3200 || (flush && available > sent)) {
        if (!sent) accept(new Float32Array(3200));
        const count = Math.min(3200, available - sent);
        const samples = new Int16Array(
          pcm.buffer,
          pcm.byteOffset + sent,
          count / 2,
        );
        let peak = 0;
        for (const n of samples) peak = Math.max(peak, Math.abs(n));
        const gain = Math.max(1, Math.min(6, 256 / Math.max(1, peak)));
        accept(Float32Array.from(samples, (n) => (n * gain) / 32768));
        sent += count;
      }
    } catch {
      failed = true;
    }
  }
  const ready = load()
    .then((model) => {
      if (closed) return;
      const r = (recognizer = new model.KaldiRecognizer(16000));
      r.on("partialresult", (m) => {
        if (closed || m.event !== "partialresult") return;
        partial = m.result.partial;
        pending--;
      });
      r.on("result", (m) => {
        if (closed || m.event !== "result") return;
        text = (text + " " + m.result.text).trim();
        partial = "";
        if (--pending === 0) finish?.();
      });
      r.on("error", () => {
        failed = true;
        finish?.();
      });
      feed();
    })
    .catch(() => {
      failed = true;
    });
  function close() {
    if (closed) return;
    closed = true;
    finish?.();
    recognizer?.remove();
    recognizer = undefined;
  }
  return {
    push(bytes: number) {
      available = bytes - (bytes % 2);
      feed();
    },
    get text() {
      return (text + " " + partial).trim();
    },
    get status() {
      return failed
        ? "Captions unavailable"
        : recognizer
          ? "Listening…"
          : "Loading English captions…";
    },
    async end() {
      let timer = 0;
      try {
        await Promise.race([
          ready.then(
            () =>
              new Promise<void>((resolve) => {
                if (closed || !recognizer || failed) return resolve();
                feed(true);
                if (failed || !sent) return resolve();
                accept(new Float32Array(4800));
                finish = resolve;
                pending++;
                recognizer.retrieveFinalResult();
              }),
          ),
          new Promise<void>((resolve) => {
            timer = window.setTimeout(resolve, 2500);
          }),
        ]);
      } catch {
        failed = true;
      } finally {
        clearTimeout(timer);
        close();
      }
    },
    close,
  };
}
