import { readFileSync, readdirSync } from "node:fs";
import { loadEnv } from "vite";

// Fail closed if local Slack identifiers or credentials ever reach a release.
const local = loadEnv("production", process.cwd(), "VITE_SLACK_");
const values = Object.values(local).filter((v) => v.length >= 6);
for (const name of readdirSync("dist", {
  recursive: true,
  withFileTypes: true,
})) {
  if (!name.isFile()) continue;
  const data = readFileSync(name.parentPath + "/" + name.name, "utf8");
  if (
    values.some((v) => data.includes(v)) ||
    /api\.slack\.com\/apps\/A[A-Z0-9]+|xox[bp]-[\w-]{12,}|VITE_SLACK_/.test(
      data,
    )
  )
    throw Error("Unexpected Slack configuration in the build. Do not upload.");
}
console.log("PASS no local Slack configuration or token in dist");
