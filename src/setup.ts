import { slackAccount, SlackError, AuthError } from "./slack";
import manifest from "../slack-manifest.json";
type Account = Awaited<ReturnType<typeof slackAccount>>;
export type DM = Awaited<ReturnType<Account["connect"]>>;
const key = "dots.slack.personal";
const el = (id: string) => document.getElementById(id)!;
const token = document.querySelector<HTMLInputElement>("#token")!;
const link = document.querySelector<HTMLInputElement>("#dmForm input")!;
const remember = document.querySelector<HTMLInputElement>("#remember")!;
const dialog = document.querySelector("dialog")!;
const address = document.querySelector<HTMLAnchorElement>("#oauth")!.href;
const config = document.querySelector<HTMLTextAreaElement>("#manifest")!;
const workspace = el("workspace");
const lan =
  location.protocol === "http:" &&
  !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const previewOnly =
  lan || new URLSearchParams(location.search).has("demo");
el("userScopes").textContent = manifest.oauth_config.scopes.user.join(" · ");
config.value = JSON.stringify(manifest, null, 2);
function copy(id: string, value: string, fallback: () => void) {
  const button = el(id);
  const label = button.textContent;
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = "Copied";
      setTimeout(() => (button.textContent = label), 1800);
    } catch {
      fallback();
    }
  };
}
copy("copyLink", address, () => {
  el("oauthAddress").textContent = address;
  el("copyLink").textContent = "Select the link to copy";
});
copy("copyManifest", config.value, () => {
  config.hidden = false;
  config.focus();
  config.select();
  el("copyManifest").textContent = "Select and copy the JSON below";
});
export function setup(
  select: (
    dm?: DM,
    demo?: boolean,
    restored?: boolean,
    remembered?: boolean,
  ) => void,
) {
  let account: Account | undefined,
    pending: DM | undefined,
    active: DM | undefined;
  let cursor = "",
    revision = 0;
  const error = el("error");
  function stage(next: "onboard" | "picker" | "verification" | "active") {
    for (const id of ["onboard", "picker", "verification", "active"])
      el(id).hidden = id !== next;
    el("manual").hidden = next !== "onboard" && next !== "picker";
    el("restart").hidden = next !== "picker";
    el("tryDemo").hidden = next !== "onboard";
    workspace.hidden = !previewOnly && next !== "picker";
    dialog.scrollTop = 0;
  }
  function reset() {
    revision++;
    account = pending = undefined;
    cursor = token.value = link.value = error.textContent = "";
    remember.checked = false;
    el("dms").replaceChildren();
    el("identity").textContent = "";
    workspace.textContent = "";
    for (const details of dialog.querySelectorAll("details"))
      details.open = false;
    config.hidden = true;
    stage(active ? "active" : "onboard");
  }
  function open() {
    reset();
    if (previewOnly) {
      el("onboard").hidden = el("manual").hidden = el("tryDemo").hidden = true;
      workspace.textContent =
        "Offline preview. Use the installed plugin to connect Slack.";
    }
    if (!dialog.open) dialog.showModal();
  }
  function forget(message = "") {
    active = undefined;
    el("connected").textContent = "";
    select();
    open();
    try {
      localStorage.removeItem(key);
    } catch {
      message = "Could not access saved settings. Revoke the token in Slack.";
    }
    error.textContent = message;
  }
  function start(dm: DM, restored = false) {
    const save = restored || remember.checked;
    active = dm;
    el("connected").textContent = dm.description;
    reset();
    dialog.close();
    select(dm, false, restored, save);
  }
  async function run(work: () => Promise<() => void>) {
    const current = ++revision;
    const buttons =
      dialog.querySelectorAll<HTMLButtonElement>("button:not(#close)");
    buttons.forEach((b) => (b.disabled = true));
    token.disabled = link.disabled = true;
    error.textContent = "Checking Slack…";
    try {
      const apply = await work();
      if (current === revision) {
        error.textContent = "";
        apply();
      }
    } catch (e) {
      if (current === revision) {
        if (e instanceof AuthError) reset();
        error.textContent =
          e instanceof SlackError
            ? e.message
            : "Cannot reach Slack. Check your connection and try again.";
      }
    } finally {
      buttons.forEach((b) => (b.disabled = false));
      token.disabled = link.disabled = false;
      if (error.textContent && dialog.open)
        error.scrollIntoView({ block: "nearest" });
    }
  }
  const getAccount = () => account || slackAccount(token.value.trim());
  function review(value: string) {
    void run(async () => {
      const connection = await getAccount();
      const dm = await connection.connect(value);
      return () => {
        account = connection;
        pending = dm;
        el("identity").textContent = dm.description;
        stage("verification");
      };
    });
  }
  function find() {
    void run(async () => {
      const connection = await getAccount();
      const page = await connection.dms(cursor);
      return () => {
        account = connection;
        workspace.textContent = connection.workspace;
        for (const entry of page.entries) {
          const button = document.createElement("button");
          const label = document.createElement("small");
          label.textContent = entry.user;
          button.append(entry.name, label);
          button.onclick = () => review(entry.id);
          el("dms").append(button);
        }
        cursor = page.cursor;
        el("nextDms").hidden = !cursor;
        stage("picker");
        if (!el("dms").childElementCount)
          error.textContent = cursor
            ? "Load more names or use your DM link."
            : "No DMs found. Open the assistant’s DM in Slack first.";
      };
    });
  }
  el("access").onsubmit = (e) => {
    e.preventDefault();
    find();
  };
  el("nextDms").onclick = find;
  el("dmForm").onsubmit = (e) => {
    e.preventDefault();
    review(link.value);
  };
  el("paste").onclick = async () => {
    const before = revision;
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text.startsWith("xoxp-")) throw Error();
      if (dialog.open && revision === before) {
        token.value = text;
        find();
      }
    } catch {
      if (!dialog.open || revision !== before) return;
      token.focus();
      error.textContent = "Press and hold the token field and choose Paste.";
      error.scrollIntoView({ block: "nearest" });
    }
  };
  el("confirm").onclick = () => {
    if (!pending) return;
    try {
      if (remember.checked)
        localStorage.setItem(
          key,
          JSON.stringify({
            token: token.value.trim(),
            channel: pending.channel,
            team: pending.team,
            user: pending.user,
            dot: pending.dot,
          }),
        );
      else localStorage.removeItem(key);
    } catch {
      if (remember.checked) {
        remember.checked = false;
        error.textContent =
          "Storage unavailable. Tap Use this DM again for this session only.";
        return;
      }
    }
    start(pending);
  };
  el("changeDM").onclick = () => {
    pending = undefined;
    if (el("dms").childElementCount) stage("picker");
    else reset();
  };
  el("restart").onclick = reset;
  el("disconnect").onclick = () => forget();
  el("close").onclick = () => dialog.close();
  dialog.onclose = reset;
  el("tryDemo").onclick = () => {
    dialog.close();
    select(undefined, true);
  };

  function init() {
    if (previewOnly) {
      select(undefined, true);
      return;
    }
    open();
    let saved;
    try {
      // Expire remembered tokens from the old workspace-specific Beta.
      for (const name of Object.keys(localStorage)) {
        if (/^dots\.slack\.T[A-Z0-9]+$/.test(name))
          localStorage.removeItem(name);
      }
      saved = JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return;
    }
    if (!saved) return;
    void run(async () => {
      try {
        const connection = await slackAccount(saved.token, {
          team: saved.team,
        });
        const dm = await connection.connect(saved.channel);
        if (
          dm.team !== saved.team ||
          dm.user !== saved.user ||
          dm.dot !== saved.dot
        )
          throw new AuthError("Saved DM changed. Please reconnect.");
        return () => start(dm, true);
      } catch (e) {
        if (e instanceof AuthError) {
          select();
          localStorage.removeItem(key);
        }
        throw e;
      }
    });
  }
  return { init, open, forget };
}
