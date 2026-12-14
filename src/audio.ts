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
export async function upload(url: string, wav: ArrayBuffer, request = fetch) {
  const dest = new URL(url);
  if (
    dest.origin !== "https://files.slack.com" ||
    dest.username ||
    dest.password
  )
    throw Error("Invalid Slack upload host");
  const response = await request(url, {
    method: "POST",
    body: wav,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error("Direct upload failed");
}
