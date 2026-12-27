import { RateLimitError } from "./slack.ts";

// One poll at a time. Cancellation also fences an outstanding network response,
// including rapid hide/resume and replacing a workspace while Slack is slow.
export function foregroundPoll(
  canRead: () => boolean,
  read: (valid: () => boolean) => Promise<void>,
  interval = 20000,
) {
  let timer: ReturnType<typeof setTimeout> | undefined,
    revision = 0;
  function stop() {
    clearTimeout(timer);
    revision++;
  }
  function start(delay = interval) {
    stop();
    const id = revision;
    let failures = 0;
    const valid = () => revision === id && canRead();
    async function tick() {
      if (id !== revision) return;
      let next = interval;
      if (!canRead()) next = 2000;
      else
        try {
          await read(valid);
          failures = 0;
        } catch (e) {
          next =
            e instanceof RateLimitError
              ? e.retryMs
              : Math.min(120000, interval * 2 ** ++failures);
        }
      if (id === revision) timer = setTimeout(tick, next);
    }
    timer = setTimeout(tick, delay);
  }
  return { start, stop };
}
