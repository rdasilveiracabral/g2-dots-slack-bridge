# One DM, one phone plugin

The Even app runs the plugin. The G2 sends gestures and microphone frames and receives text. The phone makes HTTPS requests to Slack. There is no server to deploy, pairing code, bot runtime, desktop connection, model key, audio relay or transcription service.

## Connect

[Setup](../src/setup.ts) accepts a personal Slack user token. [The Slack client](../src/slack.ts) checks the user and workspace with auth.test before listing DM metadata. It uses conversations.list with types=im and users.info to show names. A manual Slack DM link skips enumeration. It verifies the chosen conversation and active peer, rejects external or group conversations, and asks the wearer to confirm. Slack member IDs establish identity. Only the user can confirm which member is the intended Dot.

The selected DM is closed over by the history, text and file methods. The UI cannot override the destination on individual sends. The Slack credential itself has broader authority. Saving it is optional. When restoring it, the plugin checks the account, workspace and peer again. The plugin never places credentials in app.json, request URLs, QR codes, the glasses display or log messages.

## Record and caption

Only frames marked as coming from the glasses enter the recording buffer. The [recognizer](../src/captions.ts) runs in a worker on the phone. Each recording uses a fresh recognizer. While the model starts, the app retains the first frames in the existing clip buffer. The glasses display the latest four lines of partial text. Review waits up to 2.5 seconds for the final words. The phone can still send a WAV if speech recognition fails.

The build downloads a checksum-pinned English model. Vosk can cache extracted model files in IndexedDB. Dots keeps captions in memory and clears them on discard or send. It does not post caption text to Slack.

## Send

The [Slack Web API](https://docs.slack.dev/apis/web-api/) accepts form POSTs. The client uses the documented token form field, omits cookies and disallows redirects. The settings link opens the browser. The [Even network permission](https://hub.evenrealities.com/docs/build/networking) covers Slack’s API, settings and file hosts. WebView CORS rules still apply.

The [audio encoder](../src/audio.ts) wraps at most 640,000 bytes of 16 kHz mono signed 16-bit PCM in WAV. Only a confirmed send requests a signed upload URL. The phone checks the exact files.slack.com origin and upload path, then posts raw WAV bytes once without cookies or the Slack token. This one request uses [no-cors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS/Errors) so the WebView can send bytes even if the server hides its response. A Content Security Policy limits connection destinations, including redirects. The simulator also uses local IPC.

An opaque response leaves the upload status unknown. Dots asks Slack to complete the share once for the selected DM and optional thread root. It requires a matching file ID and checks the byte count if returned. A lost receipt prompts the user to check Slack. Audio buffers are cleared after sending or discarding.

## Read

After a send, Dots watches the selected thread for a newer message from the verified peer. A file receipt without a timestamp triggers a history check for the file ID. Dots waits 3, 5, 8 and 12 seconds between checks, then 20 seconds at a time while the conversation is open and waiting. It respects Slack's rate limit and stops on exit or a matching answer.

The answer opens on page one. If you move back to read an older message, the reader keeps your place and offers **Latest message**. Automatic checks pause during menu selection, recording and review. Returning to the list checks for updates.

Reopening a cached thread [includes the most recent timestamp](https://docs.slack.dev/reference/methods/conversations.replies/) so edits to the last answer appear as well. A new or edited answer opens on page one. If a sent message is still awaiting a reply, Dots resumes checking. In a partially loaded thread, moving forward continues the current Slack cursor with the original timestamp range. The UI honors Slack rate limits and never retries writes automatically. Local unread markers do not reflect Slack read receipts.

## Dashboard

The [optional widget](../public/widget/manifest.json) reads one SDK storage key, `dotsRecent`. With permission, [Dots](../src/widget.ts) saves the time and up to three short excerpts from loaded conversation starters, sorted by latest activity. It substitutes generic labels for attachments. Excerpts may contain private text. The plugin overwrites the preview on opt-out or disconnect. A failed write displays a warning on the phone.

Even requires a periodic HTTPS request for [Dashboard widgets](https://hub.evenrealities.com/docs/build/widgets). The manifest specifies a five-minute interval and a GET to [Slack's api.test](https://docs.slack.dev/reference/methods/api.test/). The request contains no token, titles or mapped settings. The display binds directly to the saved preview. Only the open plugin reads conversation history. The glasses may retain old content when offline or after a failed refresh.
