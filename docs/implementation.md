# Architecture review · 14 December 2026

The [original proposal](design.md) holds up for a private, single-user test. The unreliable step is getting the receiving agent to act on an uploaded file. Test that independently of the glasses.

## What Even and other assistants do

* Even's [original G1 demo](https://github.com/even-realities/EvenDemoApp) uses Flutter and native Bluetooth. The phone activates capture, receives LC3 audio and handles the assistant interaction, then sends text to the display in pages. This is a public demo, not evidence of how Even runs its production models.
* For G2, the [Even Hub templates](https://github.com/even-realities/evenhub-templates) and [SDK](https://www.npmjs.com/package/@evenrealities/even_hub_sdk) put the app in a phone WebView. The host provides decoded audio events, input, display updates and app storage. This project starts from the minimal template, with a separate single-user Node service. No direct Bluetooth code or vendor AI endpoint is required.
* [Deimos](https://github.com/dxiv/even-deimos) connects the phone to model providers. [Hermes](https://github.com/huntsyea/hermes-evenhub-bridge) connects to an agent through a server over WebSocket. Here Slack already holds durable messages and routes requests to the Dot. Short HTTPS calls on explicit refresh and after a send avoid maintaining an idle socket. The trade-off is manual refresh for new replies.
* [OpenAI's workspace guide](https://help.openai.com/en/articles/20001554-managing-dots-in-chatgpt-workspaces) describes Slack identities and admin controls. This plugin needs no OpenAI key. It cannot enable Dots or grant permission to connect a Dot to Slack.

## Data boundaries

The phone sends only the selected clip after confirmation. The phone wraps up to 640,000 bytes of mono 16 kHz signed 16-bit little-endian PCM in a WAV. In an open conversation the bridge supplies the Slack parent timestamp when sharing the file. The bridge obtains a short-lived URL from [getUploadURLExternal](https://docs.slack.dev/reference/methods/files.getUploadURLExternal/). The phone posts bytes directly to files.slack.com without credentials or redirects. After a successful upload the bridge uses a single-use ticket bound to that session, file and parent to call [completeUploadExternal](https://docs.slack.dev/reference/methods/files.completeUploadExternal/). No transcription or attachment downloads. Slack retention and any processing by the connected Dot still apply. A lost receipt has an unknown outcome. Check Slack before sending again.

The phone holds a revocable bridge session and separate widget key in Even SDK storage. Slack credentials live in server memory. An active phone session can read and send in the selected conversation. Use a dedicated private destination. The server checks the approved workspace and sender against OAuth and auth.test. It resolves the DM peer or checks both memberships in the selected channel, then verifies the active Dot member ID and workspace with users.info. The phone displays the resulting identities for confirmation. Only the owner can establish that the peer is the intended OpenAI Dot. History includes other participants in that conversation. [History](https://docs.slack.dev/reference/methods/conversations.history/) and [thread replies](https://docs.slack.dev/reference/methods/conversations.replies/) use 15-item pages and respect Retry-After. Loaded messages merge by timestamp. Restart the plugin for a clean snapshot after Slack deletions or large gaps.

[Widgets](https://hub.evenrealities.com/docs/build/widgets) support two passive layouts. The five-minute snapshot reports whether the newest top-level post is from the Dot, with UTC check time. This is neither an unread count nor proof of a reply to a particular request. The native host can cache the last value. The widget key in the query grants only this status. Suppress request logs. [Notifications](https://hub.evenrealities.com/docs/build/notifications) need separate polling and consent and are omitted.

## Validation limits

See the [acceptance matrix](acceptance.md). The app includes an experimental send path so the owner can run the transport gate. Do not rely on voice until a real user-authorized upload wakes the correct Dot and it repeats an unpredictable spoken phrase without hints. Check actual mic source, exit and lock behavior, gestures, packaged WebView origin, widget refresh and menu launch on hardware. Simulator debug consoles may include PCM from the SDK. Use synthetic data only.

## Silent replies

OcuClaw's [Silent input](https://ocuclaw.com/silentinput) lets people compose with gestures and review a whole reply. Its [LiveUI](https://ocuclaw.com/liveui) also supports reusable tasks. For the Slack reader the useful combination is a small set of reusable phrases, chosen locally with the same tap and swipe controls as the reader. No R1-specific hold, predictive model, extra service or Slack scope is required.

The three editable phrases live in WebView local storage for the bridge origin. Avoid sensitive presets. Quick reply opens a review screen with Cancel selected. Confirmation sends text through [chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage/) with the selected parent timestamp as thread_ts, even when viewing a child reply. The bridge still supplies the destination. The demo only previews sends.

## Contextual suggestions

[The bridge parser](../replies.mjs) processes history and replies after verifying the sender ID. Only a trailing quick_replies block from the paired Dot can supply choices. It accepts plain or Slack-escaped tags, parses JSON as data, and requires three distinct single-line phrases of up to 24 Unicode code points each. Invalid choices fall back to local saved prompts. No actions or links are executed. A confirmed choice follows the same text send path and root timestamp as typed input. The persistent mode relies on instructions the owner has configured separately on the Dot.
