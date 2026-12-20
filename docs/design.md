# One DM, one phone plugin

The Even app runs the plugin. The G2 sends gestures and microphone frames and receives text. The phone makes HTTPS requests to Slack. There is no server to deploy, pairing code, bot runtime, desktop connection, model key, audio relay or transcription service.

## Connect

[Setup](../src/setup.ts) accepts a personal Slack user token. [The Slack client](../src/slack.ts) checks the user and workspace with auth.test before listing DM metadata. It uses conversations.list with types=im and users.info to show names. A manual Slack DM link skips enumeration. It verifies the chosen conversation and active peer, rejects external or group conversations, and asks the wearer to confirm. Slack member IDs establish identity. The wearer confirms the intended assistant. Messages must match that member ID. If a post lacks a user field, a bot ID must match the bot ID in the confirmed member’s profile. Display names cannot establish identity.

The selected DM is closed over by the history, text and file methods. The UI cannot override the destination on individual sends. The Slack credential itself has broader authority. Saving it is optional. When restoring it, the plugin checks the account, workspace and peer again. The plugin never places credentials in app.json, request URLs, QR codes, the glasses display or log messages.

Dots reads the [Slack profile](https://docs.slack.dev/reference/objects/user-object/) already returned by `users.info`. A readable display name takes priority. For a handle in the [Dot naming pattern](https://learn.chatgpt.com/docs/dots), Dots uses the portion after the owner prefix. This is a best-effort display label. The full identity stays visible at confirmation and the label never determines where to send a message.

## Navigate by touch

The [glasses interface](../src/main.ts) uses the same gestures throughout. Swipe to move, tap to select and double tap to go back. The touchpad can start a chat directly from Home. In the reader, swipes cross page and message boundaries. Swiping past the last page opens a single list with **Record** and suggested or saved replies. It leaves the microphone off. A tap on any page opens the message menu.

The bottom rows stay in place while captions grow or pages change. Both voice and text reviews show the destination and start on a safe choice. A swipe changes the selection. Only tapping the selected send action shares the message. The app treats a suggestion that happens to say “Record” as draft text.

## Record and caption

Only frames marked as coming from the glasses enter the recording buffer. The [recognizer](../src/captions.ts) runs in a worker on the phone. Each recording uses a fresh recognizer. While the model starts, the app retains the first frames in the existing clip buffer. The glasses display the latest four lines of partial text. Review waits up to 2.5 seconds for the final words. The phone can still send a WAV if speech recognition fails.

The build downloads a checksum-pinned English model. Vosk can cache extracted model files in IndexedDB. Dots keeps captions in memory and clears them on discard or send. It does not post caption text to Slack. Voice chats fall back to their original send time until a thread summary is available.

## Send

The [Slack Web API](https://docs.slack.dev/apis/web-api/) accepts form POSTs. The client uses the documented token form field, omits cookies and disallows redirects. The settings link opens the browser. The [Even network permission](https://hub.evenrealities.com/docs/build/networking) covers Slack’s API, settings and file hosts. WebView CORS rules still apply.

The [audio encoder](../src/audio.ts) wraps at most 640,000 bytes of 16 kHz mono signed 16-bit PCM in WAV. Only a confirmed send requests a signed upload URL. The phone checks the exact files.slack.com origin and upload path, then posts raw WAV bytes once without cookies or the Slack token. This one request uses [no-cors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS/Errors) so the WebView can send bytes even if the server hides its response. A Content Security Policy limits connection destinations, including redirects. The simulator also uses local IPC.

An opaque response leaves the upload status unknown. Dots asks Slack to complete the share once for the selected DM and optional thread root. It requires a matching file ID and checks the byte count if returned. A lost receipt prompts the user to check Slack. Audio buffers are cleared after sending or discarding.

## Read

After a send, Dots watches the selected thread for a newer message from the verified peer. A file receipt without a timestamp triggers a history check for the file ID. Dots waits 3, 5, 8 and 12 seconds between checks, then 20 seconds at a time while the conversation is open and waiting. It respects Slack's rate limit and stops on exit or a matching answer.

The answer opens on page one. If you move back to read an older message, the reader keeps your place and offers **Latest message**. Automatic checks pause during menu selection, recording and review. Returning to the list checks for updates.

Reopening a cached thread [includes the most recent timestamp](https://docs.slack.dev/reference/methods/conversations.replies/) so edits to the last answer appear as well. A new or edited answer opens on page one. If a sent message is still awaiting a reply, Dots resumes checking. In a partially loaded thread, moving forward continues the current Slack cursor with the original timestamp range. The UI honors Slack rate limits and never retries writes automatically. Local unread markers do not reflect Slack read receipts.

## Summaries and suggested replies

The [Slack client](../src/slack.ts) adds one visible request to the same text post or WAV comment. Setup shows the exact request and lets the user disable it. Both types of message ask for a thread-wide summary of up to 46 characters and three short, user-voiced replies. The requested format looks like this.

```text
G2 Summary: Packing list for a rainy weekend in Zurich
G2 Replies: Which shoes? | Do I need a scarf? | Check the forecast
```

The [parser](../replies.mjs) reads a marked footer from the verified assistant. It handles Slack [text escaping](https://docs.slack.dev/messaging/formatting-message-text/) and [rich-text blocks](https://docs.slack.dev/reference/block-kit/blocks/rich-text-block/), plus the previous tagged JSON format. It validates summaries and replies separately, removes duplicates and rejects commands, links, control characters and broadcast mentions. Each safe draft can be up to 48 characters to tolerate replies that exceed the 24-character request. Review shows the full draft and requires confirmation.

Some assistants edit the initial reply. If suggestions are enabled but missing, Dots can recheck the exact timestamp twice while the answer is visible. It keeps the reader’s position and leaves an open menu unchanged. Dots never posts a second message to get a summary. The [Instinct example](../README.md#could-i-use-instinct) uses a simulated Slack bot with the same identity and thread checks as any other peer.

## Dashboard

The [widget](../public/widget/manifest.json) stores the card and expanded bodies in `dotsRecent` and `dotsExpanded`, with separate headings in `dotsHeading` and `dotsWideHeading`. The bundled icon occupies its own column beside the heading. The full-width body has 332 pixels on the card and 556 when expanded. Both are formatted from the original text. The [inbox](../src/inbox.ts) reserves room for the selection arrow, unread marker and age before fitting its own label.

The Dashboard is off by default. Title-only mode keeps the opening titles. The preview option also permits summaries and excerpts. Disabling it overwrites both views with titles only. Disconnecting or disabling the widget clears both headings and both conversation previews. Dots retries a failed local clear once and warns if it still fails. Remove the widget in the Even app to hide any stale text immediately.

For missing summaries, the open plugin can fetch the [exact latest message](https://docs.slack.dev/reference/methods/conversations.replies/) for the visible inbox rows or for the three Dashboard previews. The cache is scoped to the current connection and never changes reader pagination or unread state. Only a verified answer matching the current activity timestamp supplies a summary. The widget uses the same activity order and read markers as the selectable rows on Dots Home. The [public widget API](https://hub.evenrealities.com/docs/build/widgets) only supports display. Row selection runs inside the plugin.

Even requires a periodic HTTPS request for [Dashboard widgets](https://hub.evenrealities.com/docs/build/widgets). The manifest specifies a five-minute interval and a GET to [Slack's api.test](https://docs.slack.dev/reference/methods/api.test/). The request contains no token, titles or mapped settings. The display binds directly to the saved preview. Only the open plugin reads conversation history. The glasses may retain old content when offline or after a failed refresh.
