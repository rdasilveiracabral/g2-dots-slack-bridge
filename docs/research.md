# Platform research

Reviewed 14 December 2026. “Documented” refers to current first-party documentation; “observed” refers only to the project observations listed here. Nothing in this handoff claims a successful live test of our own app.

## How Even Hub apps are built

| Layer | What runs there | Implication |
|---|---|---|
| Plugin | Bundled HTML/CSS/JS (or TypeScript compiled to JS) in the Even Realities phone app’s WebView. The SDK bridge exposes the G2 display, events, and microphone over the phone connection. | Build the interactive conversation here. No native mobile app is needed to start. Use the official starter, an app manifest, and a pinned toolchain. |
| Widget | Declarative manifest and layout bundled with the Plugin in one .ehpk. The phone fetches and binds data and sends the rendered information to the glasses. | One optional Widget, two layouts: Card (352 × 288) and Expanded (576 × 288). Shared config/data. No custom tap actions; do not promise a recording launcher. |
| Notifications | Optional capability for an app with a Widget. The phone polls a separate notification endpoint. Permission and Dashboard placement are independent. | Not instant Slack push. Do not build this in the first release. Later, use generic notices and test permission denial, delivery, retries and deduplication. Recipient ID is routing, not authentication. |
| Native Android/iOS | Separate Even device SDK, Bluetooth integration and per-device licensing workflow. | Revisit only if a real phone home-screen widget or native lifecycle integration is required. It is not the same as the Even Dashboard Widget. |

Sources: [Even Quickstart](https://hub.evenrealities.com/docs/get-started/quickstart), [official SDK](https://www.npmjs.com/package/@evenrealities/even_hub_sdk), [Widgets](https://hub.evenrealities.com/docs/build/widgets), [Notifications](https://hub.evenrealities.com/docs/build/notifications), [Native SDK](https://hub.evenrealities.com/docs/enterprise/native), [device licenses](https://hub.evenrealities.com/docs/enterprise/licenses).

### Development and launch

1. **Simulator:** UI and event/state tests; no proof of mic capture, Widget behavior, or notifications.
2. **Prototype QR on hardware:** use the official CLI and phone app; verify fast interaction, actual PCM capture and real gestures. Widget preview is a separate QR mode. QR preview does not deliver notifications.
3. **Packaged Private .ehpk:** launch from the phone; verify packaged origin/allowlist, authentication, and device behavior without the dev server.
4. **Beta .ehpk:** Even’s test matrix lists Beta as the mode that puts the app on the glasses menu. This is the candidate for quick glasses access; verify actual taps and phone-lock behavior before claiming it. Store publication and publishing the source repo are separate decisions.

See [Even test matrix](https://hub.evenrealities.com/docs/test), [CLI project commands](https://hub.evenrealities.com/docs/cli/project) and [packaging](https://hub.evenrealities.com/docs/cli/builds). For an optional Widget, current docs call for Even Realities App 2.5.0+ and min SDK 0.0.16+; recheck the actual phone and firmware at test time.

### Built-in baseline: Even AI Custom Agent

Even AI 2.5.0 supports a compatible third-party agent with the existing wake phrase, on-glasses reply scrolling and history for conversations made through Even AI. This is useful as a text-only usability baseline, not as a substitute for this bridge: Even AI forwards recognized text, not the recording, and does not retrieve Slack history. The Custom Agent endpoint receives the current turn without history or a conversation ID; session continuity belongs to the host or adapter. A direct Dot connection is not verified.

Sources: [Even AI features](https://support.evenrealities.com/hc/en-us/articles/14274515708559-Even-AI) and [Custom Agent setup guide](https://support.evenrealities.com/hc/en-us/articles/18505639031055-Custom-Agent-Setup-Guide).

### Public catalogue is a separate decision

[Even Hub’s developer terms, §3.3](https://support.evenrealities.com/hc/en-us/articles/15606676690703-Even-Hub-Developer-Platform-Terms-of-Service) list instant messaging services among the categories not supported for public publication. Even has not classified this project: a personal assistant interface using Slack as transport is not necessarily treated as a messaging client. Keep the installed Beta path for self-testing and confirm classification with Even before planning a public catalogue submission. Publishing source on GitHub is separate. Section 4.1 of the same terms also calls for a public app-specific privacy policy for publication.

### Capture, navigation, and networking

- The official SDK exposes glasses and phone microphone sources. Establish the glasses startup page before activating the G2 mic. Receive 16 kHz mono signed 16-bit PCM events; verify source on actual hardware so the phone mic does not silently substitute. Explicitly stop on release or tap, timeout, cancellation, app exit/background and disconnect. Long press/release and swipe availability are hardware and OS questions, not guaranteed mappings.
- Interactive pages use a 576 × 288 canvas. Use short pages sized to the real font and boundaries, preserve paragraphs, and keep page-to-page scrolling separate from switching messages. R1 is optional.
- Packaged Plugin network calls must satisfy Even’s manifest allowlist and browser CORS. A successful QR test does not prove packaged networking. Prefer one operator-controlled bridge with a fixed HTTPS origin and explicit allowed request origins. Never expose the Slack token to the WebView or ship it in a package.
- Widget and notification requests follow Even’s native phone fetch paths; do not assume their authentication, lifecycle or timing match Plugin calls.

Sources: [Even build guide and lifecycle links](https://hub.evenrealities.com/docs/build), [SDK package](https://www.npmjs.com/package/@evenrealities/even_hub_sdk), [Even networking guide](https://hub.evenrealities.com/docs/guides/networking), [official examples and skills](https://github.com/even-realities/everything-evenhub).

## Slack: what is verified and what is not

| Claim | Evidence |
|---|---|
| The assistant can understand a native Slack voice message in this setup. | **Observed for one native clip:** the assistant received a transcript through the existing Slack integration. This does not establish direct audio ingestion. |
| Bot-to-bot tagging is a reliable substitute for acting as the user. | **Not established:** two bots could read each other’s thread replies, but neither automatically replied to the other's test tag in that thread. No event logs or top-level trial; this is not a Slack-wide rule. |
| Authorized user can post through Slack Web API. | **Documented:** user OAuth token and user scope, regular app install, not a Slack session cookie or token scraping. Channel routing uses a real mention for a channel test. Slack says DMs are not dispatched as app_mention; separately test the exact target surface. Correct author on Slack is not proof the assistant was invoked. |
| Public Slack API can upload a WAV. | **Documented:** get an external upload URL, POST bytes, complete sharing into the intended conversation with a caption if helpful. User token plus files:write is supported. |
| A file upload is Slack’s native voice clip, or reaches the assistant as consumable audio/transcript. | **Unverified.** The documented upload path creates a file share. Do not substitute an internal Slack endpoint or add transcription. If an attachment cannot be consumed, stop and report that the raw-audio route has not met the requirement. |
| Slack can provide history and thread replies. | **Documented:** conversations.history is paginated, conversations.replies is separate. Request only the relevant history scope. Observe Slack rate limits for the app’s distribution class; respect Retry-After. |

Sources: [Slack installing with OAuth](https://docs.slack.dev/authentication/installing-with-oauth/), [chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage/), [app_mention](https://docs.slack.dev/reference/events/app_mention/), [Slack Events API](https://docs.slack.dev/apis/events-api/), [file upload ticket](https://docs.slack.dev/reference/methods/files.getUploadURLExternal/), [finish sharing](https://docs.slack.dev/reference/methods/files.completeUploadExternal/), [conversation history](https://docs.slack.dev/reference/methods/conversations.history/), [thread replies](https://docs.slack.dev/reference/methods/conversations.replies/), [native clip accessibility](https://slack.com/help/articles/4455747966739-Accessibility-in-Slack).

## Remaining questions

- Is a user-authored post from the API routed into this assistant in the intended DM or channel?
- Does a user-authored WAV share produce consumable audio or a platform-generated transcript in the assistant’s incoming event? Is a share without a caption treated differently from one with a real mention in a channel?
- Can the packaged Beta launch from G2 while the phone is locked on the intended handset, and which G2/R1 gestures are actually delivered?
- Is the user's “main screen” the G2 menu/Dashboard or the Android home screen? Default to the G2 Beta menu for the core workflow; an Android widget would be a separate scope.
- What is in the vendor’s distributed .ehpk? Await the publisher's response. The vendor app is not a technical dependency and this research does not make privacy claims about it.
