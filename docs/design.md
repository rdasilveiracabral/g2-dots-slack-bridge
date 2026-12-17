# One DM, one phone plugin

The Even app runs the plugin. The G2 sends gestures and microphone frames and receives text. The phone makes HTTPS requests to Slack. There is no server to deploy, pairing code, bot runtime, desktop connection, model key, audio relay or transcription service.

## Connect

[Setup](../src/setup.ts) accepts a personal Slack user token. [The Slack client](../src/slack.ts) checks the user and workspace with auth.test before listing DM metadata. It uses conversations.list with types=im and users.info to show names. A manual Slack DM link skips enumeration. It verifies the chosen conversation and active peer, rejects external or group conversations, and asks the wearer to confirm. Slack member IDs establish identity. Only the user can confirm which member is the intended Dot.

The selected DM is closed over by the history, text and file methods. The UI cannot override the destination on individual sends. The Slack credential itself has broader authority. Saving it is optional. When restoring it, the plugin checks the account, workspace and peer again. The plugin never places credentials in app.json, request URLs, QR codes, the glasses display or log messages.

## Send

The [Slack Web API](https://docs.slack.dev/apis/web-api/) accepts form POSTs. The client uses the documented token form field, omits cookies and disallows redirects. The settings link opens the browser. The [Even network permission](https://hub.evenrealities.com/docs/build/networking) covers Slack’s API, settings and file hosts. WebView CORS rules still apply.

The [audio encoder](../src/audio.ts) wraps at most 640,000 bytes of 16 kHz mono signed 16-bit PCM in WAV. Only a confirmed send requests a signed upload URL from Slack. The phone checks the exact files.slack.com origin, posts the WAV without the OAuth token, then completes the share once for the selected DM and optional thread root. The caption asks the recipient to respond. Audio buffers are cleared after sending or discarding.

## Read

The reader merges Slack timestamps and keeps page position stable. After a send it watches the selected thread for a newer message from the verified peer. A file receipt without a timestamp triggers a history check for the file ID. Without a match the user can refresh manually. Automatic checks are bounded and stop on exit. The UI honors Slack rate limits and never retries writes automatically. Local unread markers do not reflect Slack read receipts.
