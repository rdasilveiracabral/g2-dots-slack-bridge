# Dots for Even G2 privacy notice

Updated 27 December 2026 for version 0.10.1

Dots is an [open-source plugin](README.md) by Ricardo Silveira Cabral. It runs in the Even Realities phone app. Dots has no developer-operated server, advertising or analytics. The developer does not receive your Slack token, chats or recordings through Dots.

## Connecting to Slack

The demo uses sample conversations. For live messaging, the [network permission](app.json) lets the phone communicate with Slack. Setup links to `api.slack.com` for Slack app configuration. Dots uses `slack.com` to verify your account and workspace, list direct messages, look up names and communicate in the DM you confirm. Voice uploads also use `files.slack.com`.

Your [Slack user token](slack-manifest.json) can read other DMs and post messages and files as you. [Dots reads message history](src/slack.ts) only in the selected DM. Check the workspace, sending account and recipient before you connect.

While active, Dots periodically checks that DM and its threads for updates. When you send text or audio, Slack and your chosen recipient receive it. By default, Dots includes a visible request for a concise answer, a summary and suggested replies. Today mode also asks for a timed action when useful. You can turn these requests off in **Setup**. Slack, your workspace and the recipient may process and retain what you send under their own policies.

## Microphone and captions

Dots uses the G2 microphone when you start a recording. The phone holds up to 20 seconds of audio in memory and [generates English captions locally](src/captions.ts). You can discard the recording before sending. Confirming sends the WAV audio to Slack. Dots does not upload the local captions or keep a recording archive.

## What stays on the phone

- **Connection.** By default your token stays in memory for the session. **Remember on this phone** saves it with the workspace, account, DM and recipient IDs in local plugin storage without additional encryption.
- **Preferences.** Dots stores display and reply preferences locally. Older versions may have stored custom prompts. This version no longer reads or writes those prompts. These can outlast a session. If you remember the connection, Dots also saves up to three pins as Slack timestamps, pin types and optional expiry times. Use **Clear pins** in Setup to remove them.
- **Dashboard.** If enabled, the widget saves your assistant’s name, unread status and up to three chat titles. Summaries and excerpts require a separate choice. Today mode saves action text, details and message time instead. The widget asks Slack’s `api.test` endpoint for a connectivity check every five minutes, without sending the token or conversation text.

## Removing data and access

Use **Setup → Disconnect and forget** to remove the saved connection. Remove the widget to hide previews immediately, since the last snapshot can remain visible offline. Clear the plugin’s local storage to remove remaining preferences. Revoke the app’s grant in Slack to invalidate the token. Disconnecting does not delete Slack messages or files. Manage those in Slack, subject to workspace rules.

For questions, use the [project issue tracker](https://github.com/rdasilveiracabral/g2-dots-slack-bridge/issues). Issues are public. Keep tokens, private identifiers, conversations and audio out of reports.
