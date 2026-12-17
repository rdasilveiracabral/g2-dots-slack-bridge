// Build-time only. The installed plugin reads the model from its own bundle.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const path = "public/vosk-en-0.15.tar.gz";
const url =
  "https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz";
const sha256 =
  "f0b24bb92a48ca575b6a96500d6b543f0f079c573dfe85bbe16001fc0404e1d8";
const cached = existsSync(path);
let bytes;
if (cached) bytes = readFileSync(path);
else {
  console.log("Downloading the offline English model (39 MiB)");
  const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw Error("Model download failed, HTTP " + res.status);
  bytes = Buffer.from(await res.arrayBuffer());
}
if (createHash("sha256").update(bytes).digest("hex") !== sha256)
  throw Error("Unexpected model contents. Check " + path);
if (!cached) writeFileSync(path, bytes);
