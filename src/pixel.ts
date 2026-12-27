// Static 24 × 24 pixel companion. Only transmit when the expression changes.
export type Face = "calm" | "waiting" | "voice" | "ready" | "error" | "change";
const eyes: Record<Face, string[]> = {
  calm: ["0000000", "0100010", "0000000", "0011100"],
  waiting: ["0000010", "0100000", "0000000", "0011100"],
  ready: ["0100010", "1010101", "0000000", "0100010", "0011100"],
  voice: ["0100010", "0100010", "0000000", "0011100", "0010100", "0011100"],
  error: ["1010101", "0100010", "1010101", "0000000", "0011100", "0100010"],
  change: ["0100010", "0100010", "0000000", "0100010", "0000000", "0011100"],
};
const faces = new Map<Face, string>();
export function facePng(face: Face) {
  const old = faces.get(face);
  if (old) return old;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#eeeeee";
  ctx.fillRect(4, 2, 16, 18);
  ctx.fillRect(2, 4, 20, 14);
  ctx.fillRect(0, 8, 24, 6);
  ctx.fillRect(6, 20, 6, 2);
  ctx.fillRect(6, 22, 2, 2);
  for (const [y, row] of eyes[face].entries()) {
    for (let x = 0; x < row.length; x++)
      if (row[x] === "1") ctx.clearRect(5 + 2 * x, 5 + 2 * y, 2, 2);
  }
  const data = canvas.toDataURL("image/png").split(",")[1];
  faces.set(face, data);
  return data;
}
