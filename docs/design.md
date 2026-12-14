# Design proposal

## User experience

**Glasses menu → record → send → read reply.** The first build is a single-conversation companion, not a general Slack client.

1. Launch from the glasses menu in Beta. The phone settings page handles Slack OAuth and selection of the one approved destination. Start at the newest message; keep the view stable as messages arrive.
2. Use one clear Record action. Prefer hold/release only if the exact hardware events work; tap-to-start/tap-to-stop is the fallback and should be available without an R1. Show a steady recording indicator and elapsed time. Cap prototype recording at 20 seconds. Stop first, then show Send / Discard. No hot mic, automatic upload or background capture.
3. Send the raw clip with user OAuth to the configured Slack conversation. In a test channel use a real assistant mention in the caption only if needed; no transcription or inferred summary. Show distinct states for local recording, upload, Slack share accepted, and assistant reply observed. A timeout without a receipt is not a failed send; check before retrying to avoid duplicates.
4. Single-message reader with sender, abbreviated time and page count. Swipe to page within a long message; add explicit **Previous message** and **Next message** actions. At the end or start of a message give visual feedback rather than skipping a message accidentally. Older/Next are in visible order, not API return order. Phone view uses normal scrolling with the same selected message. Preserve position on refresh; show a quiet “New reply” marker instead of jumping.
5. Keep any optional Dashboard Widget for later. Card: generic “Reply ready” or “Nothing new”; Expanded: generic count and time, or privacy-safe user-opted metadata. No Slack content on the Dashboard by default. Neither view is the recorder. No notifications in v1.

## Data and identity

```text
G2 microphone / controls
   → Bluetooth → Even phone WebView (short WAV buffer, in memory)
   → operator-controlled HTTPS bridge → Slack upload API (user OAuth)
Slack history / replies
   → operator-controlled bridge → Even phone WebView → G2 display
```

“Straight to Slack” means that Slack is the only external audio destination; the self-hosted bridge is transport, not a developer service. Use user consent for every workspace install, no scraping, no app-wide impersonation and no forwarding third-party conversations. Store the Slack credential only in the operator’s secret storage; expose neither it nor a file download URL to the Widget, logs or client. Validate workspace and user at linking time, pin an allowlisted conversation per user server-side, and reject a caller-supplied replacement channel. Begin with a test-only Slack workspace. Request user chat:write and files:write only for the send tests; add the one relevant history scope when implementing the reader. Slack scopes can still authorize more than this app’s own allowlist. Document revoke/disconnect.

Keep raw audio in memory, bounded by size and duration; no captures retained on the bridge by design. No analytics, external STT, or hidden downstream calls. Never follow an upload redirect blindly or forward the user OAuth token to the binary-upload endpoint. Do not fetch attachment contents for the history reader. Sanitize provider text before rendering, and strip rich markup/unsupported content safely. Record operation/error categories for debugging without recording messages, filenames containing personal data, credentials or audio. Slack retention still applies after sharing.

History should paginate before adding background refresh. Use Slack timestamps as stable IDs. Load the root and its thread replies when a reply belongs to a known request thread; do not accidentally treat a new top-level message as the response. A small, in-memory cache is enough. Re-fetch after a successful send and on explicit refresh, with backoff and a clear stale indicator.

## Ordered implementation gates

| Gate | Deliver only after |
|---|---|
| 0. Slack transport | Native control, API text, and raw-file trial run in the intended Slack surface. If raw-file comprehension fails, do not build a full voice sender around that assumption. A read-only history spike can proceed independently. |
| 1. Even hardware spike | On G2, local test records correct mic source and stops on timeout, app exit and disconnect. Text display and pagination work at actual font size. No Slack credential needed for this spike. |
| 2. Minimal Plugin | Pair with one authorized conversation; explicit recording/send; robust Slack-state feedback; history and previous/next. No Widget needed to ship an internal beta. |
| 3. Launch and trust | Verify packaged Beta launch and lock state; document source/build, public dependency versions, manifest permissions, which domains are contacted, and how to reproduce the artifact. Keep public repo separate from user configuration. |
| Optional | Add the glance-only Dashboard Widget if usage shows it saves a check. Consider opt-in notification polling separately. If Android home-screen launch remains necessary, do a native SDK feasibility spike. |

### Scope for the coding agent

Start from the official Even starter and implement each gate using the acceptance plan. Keep provider adapters replaceable and use synthetic fixtures. Don't publish an Even Hub app, connect a personal workspace, use a real token, add transcription, or send outward as a user until the relevant owner setup and test permission are in place. This handoff repo is research and design only.
