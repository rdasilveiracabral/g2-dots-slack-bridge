import { writeFileSync } from "node:fs";
const origin = process.argv[2] || "https://demo.invalid";
if (new URL(origin).origin !== origin || !origin.startsWith("https://"))
  throw Error("Use an HTTPS origin without a trailing slash");
function write(path, obj) {
  writeFileSync(path, JSON.stringify(obj, null, 2) + "\n");
}
write("app.json", {
  package_id: process.argv[3] || "dev.rcabral.g2dots",
  edition: "202601",
  name: "Dots Bridge",
  version: "0.3.0",
  min_app_version: "2.5.0",
  min_sdk_version: "0.0.16",
  entrypoint: "index.html",
  permissions: [
    {
      name: "g2-microphone",
      desc: "Record a short clip for review before sharing with your Dot.",
    },
    {
      name: "network",
      desc: "Connect to the bridge and upload confirmed clips directly to Slack.",
      whitelist:
        origin === "https://demo.invalid"
          ? [origin]
          : [origin, "https://files.slack.com"],
    },
  ],
  supported_languages: ["en"],
});
const endpoint = origin + "/widget";
write("public/widget/manifest.json", {
  layout: "layout.json",
  config: {
    key: {
      type: "string",
      source: { localStorage: "dotWidget" },
      required: true,
    },
  },
  interval: { seconds: 300 },
  data: {
    interval: 300,
    endpoint,
    request: {
      method: "GET",
      url: endpoint,
      query: { key: { from: "config.key" } },
    },
    responseMap: { summary: "$.summary" },
  },
  defaultData: {
    config: {},
    response: { summary: "Dots  /  Open plugin to sync" },
  },
  bindings: { summary: { from: "data.summary" } },
});
