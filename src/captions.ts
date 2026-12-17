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

  function feed() {
    if (!recognizer || sent >= available || closed || failed) return;
    const samples = new Int16Array(
      pcm.buffer,
      pcm.byteOffset + sent,
      (available - sent) / 2,
    );
    sent = available;
    try {
      pending++;
      recognizer.acceptWaveformFloat(
        Float32Array.from(samples, (s) => s / 32768),
        16000,
      );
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
