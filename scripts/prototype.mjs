import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { isIPv4 } from "node:net";

const ip = process.argv[2];
if (
  !isIPv4(ip) ||
  !Object.values(networkInterfaces())
    .flat()
    .some((entry) => entry.address === ip)
)
  throw Error(
    "Pass a local network IP address, e.g. npm run prototype -- 192.168.1.10",
  );
const files = new Map();
for (const name of readdirSync("dist/assets")) {
  if (!/^(index|vosk)-[\w-]+\.(css|js)$/.test(name)) continue;
  const type = name.endsWith(".css") ? "text/css" : "text/javascript";
  files.set("/assets/" + name, [type, readFileSync("dist/assets/" + name)]);
}
files.set("/vosk-en-0.15.tar.gz", [
  "application/octet-stream",
  readFileSync("dist/vosk-en-0.15.tar.gz"),
]);
files.set("/", ["text/html", readFileSync("dist/index.html")]);
const url = "http://" + ip + ":5173/";
createServer((req, res) => {
  const file = files.get(req.url);
  if (!file || req.method !== "GET") return res.writeHead(404).end();
  res.setHeader("Content-Type", file[0] + "; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(file[1]);
}).listen(5173, ip, () => {
  console.log("Offline prototype at " + url + " (Ctrl+C to stop)");
  execFileSync("evenhub", ["qr", "--url", url], { stdio: "inherit" });
});
