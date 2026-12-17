export function wave(pcm: Uint8Array) {
  if (!pcm.length || pcm.length > 640000 || pcm.length % 2)
    throw Error("Invalid recording");
  const buffer = new ArrayBuffer(44 + pcm.length);
  const bytes = new Uint8Array(buffer),
    header = new DataView(buffer);
  const tag = (offset: number, name: string) =>
    bytes.set(new TextEncoder().encode(name), offset);
  tag(0, "RIFF");
  header.setUint32(4, 36 + pcm.length, true);
  tag(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, 16000, true);
  header.setUint32(28, 32000, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  tag(36, "data");
  header.setUint32(40, pcm.length, true);
  bytes.set(pcm, 44);
  return buffer;
}
export class UploadError extends Error {}
export async function upload(url: string, wav: ArrayBuffer, request = fetch) {
  if (!URL.canParse(url)) throw new UploadError("Invalid Slack upload link");
  const dest = new URL(url);
  if (
    dest.origin !== "https://files.slack.com" ||
    !dest.pathname.startsWith("/upload/") ||
    dest.username ||
    dest.password
  )
    throw new UploadError("Invalid Slack upload host");
  // The signed byte endpoint need not expose its response to the WebView.
  // Send once, without credentials. CSP limits redirects to approved origins.
  // Only files.completeUploadExternal can confirm the file was shared.
  const response = await request(dest.href, {
    method: "POST",
    body: wav,
    mode: "no-cors",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(20000),
  }).catch((e) => {
    throw new UploadError(
      e?.name === "TimeoutError"
        ? "WAV upload timed out"
        : "Cannot reach Slack files",
    );
  });
  if (response.type !== "opaque" && !response.ok)
    throw new UploadError("WAV upload failed • HTTP " + response.status);
}
