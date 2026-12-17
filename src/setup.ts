import { slackAccount, SlackError, AuthError } from "./slack";
type Account = Awaited<ReturnType<typeof slackAccount>>;
export type DM = Awaited<ReturnType<Account["connect"]>>;
const workspace = {
  team: import.meta.env.VITE_SLACK_TEAM,
  host: import.meta.env.VITE_SLACK_HOST,
};
const key = "dots.slack." + (workspace.team || "personal");
const el = (id: string) => document.getElementById(id)!;
const token = document.querySelector<HTMLInputElement>("#token")!;
const link = document.querySelector<HTMLInputElement>("#dmForm input")!;
const remember = document.querySelector<HTMLInputElement>("#remember")!;
const dialog = document.querySelector("dialog")!;
const app = import.meta.env.VITE_SLACK_APP;
const address =
  "https://api.slack.com/apps" +
  (/^A[A-Z0-9]+$/.test(app) ? "/" + app + "/oauth" : "");
const lan =
  location.protocol === "http:" &&
  !["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
export const previewOnly =
  lan || new URLSearchParams(location.search).has("demo");
el("workspace").textContent = workspace.host || "Slack";
el("oauth").setAttribute("href", address);
el("oauthAddress").textContent = address;
el("copyLink").onclick = async () => {
  try {
    await navigator.clipboard.writeText(address);
    el("copyLink").textContent = "Copied · Open in your browser";
  } catch {
    el("oauthAddress").hidden = false;
  }
};
export function setup(select: (dm?: DM, demo?: boolean) => void) {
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
    dialog.scrollTop = 0;
  }
  function reset() {
    revision++;
    account = pending = undefined;
    cursor = token.value = link.value = error.textContent = "";
    remember.checked = false;
    el("dms").replaceChildren();
    el("identity").textContent = "";
    el("manual").removeAttribute("open");
    stage(active ? "active" : "onboard");
  }
  function open() {
    reset();
    if (previewOnly) {
      el("onboard").hidden = el("manual").hidden = el("tryDemo").hidden = true;
      el("workspace").textContent =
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
  function start(dm: DM) {
    active = dm;
    el("connected").textContent = dm.description;
    reset();
    dialog.close();
    select(dm);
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
    }
  }
  const getAccount = () =>
    account || slackAccount(token.value.trim(), workspace);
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
            : "No DMs found. Open your Dot DM in Slack first.";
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
      saved = JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return;
    }
    if (!saved) return;
    void run(async () => {
      try {
        const connection = await slackAccount(saved.token, workspace);
        const dm = await connection.connect(saved.channel);
        if (
          dm.team !== saved.team ||
          dm.user !== saved.user ||
          dm.dot !== saved.dot
        )
          throw new AuthError("Saved DM changed. Please reconnect.");
        return () => start(dm);
      } catch (e) {
        if (e instanceof AuthError) localStorage.removeItem(key);
        throw e;
      }
    });
  }
  return { init, open, forget };
}
