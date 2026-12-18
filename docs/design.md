# One DM, one phone plugin

The Even app runs the plugin. The G2 sends gestures and microphone frames and receives text. The phone makes HTTPS requests to Slack. There is no server to deploy, pairing code, bot runtime, desktop connection, model key, audio relay or transcription service.

## Connect

[Setup](../src/setup.ts) accepts a personal Slack user token. [The Slack client](../src/slack.ts) checks the user and workspace with auth.test before listing DM metadata. It uses conversations.list with types=im and users.info to show names. A manual Slack DM link skips enumeration. It verifies the chosen conversation and active peer, rejects external or group conversations, and asks the wearer to confirm. Slack member IDs establish identity. Only the user can confirm which member is the intended Dot.

The selected DM is closed over by the history, text and file methods. The UI cannot override the destination on individual sends. The Slack credential itself has broader authority. Saving it is optional. When restoring it, the plugin checks the account, workspace and peer again. The plugin never places credentials in app.json, request URLs, QR codes, the glasses display or log messages.

Dots reads the [Slack profile](https://docs.slack.dev/reference/objects/user-object/) already returned by `users.info`. A readable display name takes priority. For a handle in the [Dot naming pattern](https://learn.chatgpt.com/docs/dots), Dots uses the portion after the owner prefix. This is a best-effort display label. The full identity stays visible at confirmation and the label never determines where to send a message.

## Navigate by touch

The [glasses interface](../src/main.ts) uses the same gestures throughout. Swipe to move, tap to select and double tap to go back. The touchpad can start a chat directly from Home. In the reader, swipes cross page and message boundaries. Swiping past the last page opens a single list with **Record** and suggested or saved replies. It leaves the microphone off. A tap on any page opens the message menu.

The bottom rows stay in place while captions grow or pages change. Both voice and text reviews show the destination and start on a safe choice. A swipe changes the selection. Only tapping the selected send action shares the message. The app treats a suggestion that happens to say “Record” as draft text.

## Record and caption

Only frames marked as coming from the glasses enter the recording buffer. The [recognizer](../src/captions.ts) runs in a worker on the phone. Each recording uses a fresh recognizer. While the model starts, the app retains the first frames in the existing clip buffer. The glasses display the latest four lines of partial text. Review waits up to 2.5 seconds for the final words. The phone can still send a WAV if speech recognition fails.

The build downloads a checksum-pinned English model. Vosk can cache extracted model files in IndexedDB. Dots keeps captions in memory and clears them on discard or send. It does not post caption text to Slack. The conversation list identifies voice chats by the original send time, even after a later reply.

## Send

The [Slack Web API](https://docs.slack.dev/apis/web-api/) accepts form POSTs. The client uses the documented token form field, omits cookies and disallows redirects. The settings link opens the browser. The [Even network permission](https://hub.evenrealities.com/docs/build/networking) covers Slack’s API, settings and file hosts. WebView CORS rules still apply.

The [audio encoder](../src/audio.ts) wraps at most 640,000 bytes of 16 kHz mono signed 16-bit PCM in WAV. Only a confirmed send requests a signed upload URL. The phone checks the exact files.slack.com origin and upload path, then posts raw WAV bytes once without cookies or the Slack token. This one request uses [no-cors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS/Errors) so the WebView can send bytes even if the server hides its response. A Content Security Policy limits connection destinations, including redirects. The simulator also uses local IPC.

An opaque response leaves the upload status unknown. Dots asks Slack to complete the share once for the selected DM and optional thread root. It requires a matching file ID and checks the byte count if returned. A lost receipt prompts the user to check Slack. Audio buffers are cleared after sending or discarding.

## Read

After a send, Dots watches the selected thread for a newer message from the verified peer. A file receipt without a timestamp triggers a history check for the file ID. Dots waits 3, 5, 8 and 12 seconds between checks, then 20 seconds at a time while the conversation is open and waiting. It respects Slack's rate limit and stops on exit or a matching answer.

The answer opens on page one. If you move back to read an older message, the reader keeps your place and offers **Latest message**. Automatic checks pause during menu selection, recording and review. Returning to the list checks for updates.

Reopening a cached thread [includes the most recent timestamp](https://docs.slack.dev/reference/methods/conversations.replies/) so edits to the last answer appear as well. A new or edited answer opens on page one. If a sent message is still awaiting a reply, Dots resumes checking. In a partially loaded thread, moving forward continues the current Slack cursor with the original timestamp range. The UI honors Slack rate limits and never retries writes automatically. Local unread markers do not reflect Slack read receipts.

## Suggested replies

With suggestions on, the [Slack client](../src/slack.ts) appends a visible instruction in the same text post or WAV comment. The phone shows the exact wording in Setup. The [reader](../replies.mjs) removes that suffix from the sender's display and interprets a trailing suggestion block only from the verified Dot. Three distinct strings of up to 24 characters each become choices on that answer. The user selects a draft and confirms before sending. Disabling suggestions skips the request and goes directly to saved prompts.

## Dashboard

The [optional widget](../public/widget/manifest.json) reads two text keys, `dotsRecent` and `dotsExpanded`, and the bundled speech-bubble image in `dotsIcon`. With permission, [Dots](../src/widget.ts) saves the Dot name, three recent titles, local unread markers and the snapshot time. A separate setting enables excerpts of the latest messages. Existing title-only setups stay title-only. The card and expanded layouts clip text to different lengths. Attachments use generic labels. Excerpts may contain private text. Disabling previews overwrites both layouts with titles only. Disconnecting or turning the widget off replaces them with a setup message. A failed write displays a warning.

When excerpts are enabled, the plugin uses messages already loaded in the reader. For a missing reply on one of the three most recent chats, it can request that exact [Slack thread timestamp](https://docs.slack.dev/reference/methods/conversations.replies/) in the confirmed DM. The preview cache stays separate from the reader. These reads leave pagination and the shared unread state unchanged. If the reply is unavailable, Dots shows a prompt to open the chat.

Even requires a periodic HTTPS request for [Dashboard widgets](https://hub.evenrealities.com/docs/build/widgets). The manifest specifies a five-minute interval and a GET to [Slack's api.test](https://docs.slack.dev/reference/methods/api.test/). The request contains no token, titles or mapped settings. The display binds directly to the saved preview. Only the open plugin reads conversation history. The glasses may retain old content when offline or after a failed refresh.
