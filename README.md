# Dots for Even G2

By [Ricardo Silveira Cabral](https://github.com/rdasilveiracabral) · [Source on GitHub](https://github.com/rdasilveiracabral/g2-dots-slack-bridge) · [MIT license](LICENSE)

The G2 captures audio and displays replies. The plugin in the Even Realities phone app talks directly to your Dot’s Slack DM. Once installed, it needs only the paired phone, glasses and internet access. You can use a browser for the one-time Slack setup.

## Why Dots is open source

A Slack user token can read other DMs and send messages as you. Before handing that access to an assistant, you should be able to check where your conversations and recordings go. You can review the [permissions](app.json), follow the [data flow](docs/design.md) or [build your own copy](#build-your-own-private-beta).

- [Setup](src/setup.ts) keeps the token in memory by default. **Remember on this phone** saves it in local storage without extra encryption.
- [The Slack client](src/slack.ts) lists DM names and reads history only for the conversation you confirm. Requests go directly from the phone to Slack. No developer server receives your messages or token.
- [Live captions](src/captions.ts) run on the phone. Only **Send WAV** [uploads the recording](src/audio.ts) to Slack. The file transfer carries neither the transcript nor the Slack user token.

## Connect on your phone

If you already received a Beta invitation, accept it in your email. In the Even Realities app, open **Me → Beta tester → Dots → Install**. The [Beta guide](https://hub.evenrealities.com/docs/test/beta-testing) covers activation and installation.

1. Tap **Dots → Setup → Open Slack apps**. Sign in to the workspace where your Dot answers. If Slack offers a download, **Copy link** into Safari or Chrome, choose **Request Desktop Website** or **Desktop site** and sign in. Reopen [Your Apps](https://api.slack.com/apps) in the same browser.
2. Choose a Slack app you manage or create one in your workspace. Some workspaces require admin approval.
   - **New app** — In Dots, expand **First time? Create a Slack app** and tap **Copy app configuration**. In Slack, choose **Create New App → From a manifest**, select the workspace and paste the [JSON](slack-manifest.json) in place of the example. Review the scopes and choose **Create**. Open **OAuth & Permissions → Install to Workspace** and approve access.
   - **Existing app** — Open **OAuth & Permissions → User Token Scopes**. Check for `im:read`, `im:history`, `users:read`, `chat:write` and `files:write`. Install or reinstall after adding missing scopes. Preserve the app’s existing configuration.
3. Copy the **User OAuth Token** beginning with `xoxp-` in **OAuth & Permissions**. In Dots tap **Paste**. If clipboard access is blocked, paste into the masked field and tap **Find my DMs**.
4. Select your Dot or use a Slack DM link. Check the workspace, your sending account and the Dot member ID. Tap **Use this DM**. History loads only after confirmation.

Version 0.4.2 clears saved access from workspace-specific Betas. Reconnect once if you used **Remember on this phone** in one of those builds.

| Get the token | Pick a DM | Confirm |
| --- | --- | --- |
| ![Token setup](docs/screenshots/setup.png) | ![DM picker](docs/screenshots/picker.png) | ![Check the recipient](docs/screenshots/verify.png) |

The screenshots use a simulated workspace. Keep the token private. **Disconnect and forget** clears local access. Revoke the grant in Slack to invalidate the token. Reconnect if Slack expires it.

Dots uses the selected Slack profile to name the glasses home screen and Dashboard widget. If the profile shows a [Dot handle](https://learn.chatgpt.com/docs/dots) such as `@traveler-ada`, Dots can show **Ada**. Setup still shows the full Slack identity and member ID so you can check the recipient.

## Use the glasses

- Swipe to turn pages. **Tap** opens the menu. Swipe **down** past the final page to choose **Record** or **Quick reply**. Double tap returns to the same page. Recording starts only when you select it or use the optional hold gesture.
- **Record** and **New conversation → Record voice** show live English captions. Tap to stop within 20 seconds. Review the clip, then choose **Send WAV** or **Discard**. Double tap cancels.
- **Quick reply** shows three suggestions from the answer you’re reading when your Dot provides them. Review the text and select **Send reply** to post in the same thread. **Saved prompts** stays available for your own phrases.
- **Wait for a reply** in the open conversation. Dots checks the thread and opens the answer on page one automatically. If you move back to read an older message, Dots keeps your place. Choose **Latest message** when you're ready.
- **Continue conversation** resumes the last thread and checks for a pending answer. **Next message** or swiping past a message loads the next batch automatically. Opening **Conversations** checks for new top-level posts.
- **Try a demo without Slack** uses sample conversations. No audio or messages leave the demo.

| Finish an answer | Live captions | Review a clip |
| --- | --- | --- |
| ![Last page](docs/screenshots/page.png) | ![Recording](docs/screenshots/record.png) | ![Review](docs/screenshots/review.png) |

**Voice is experimental.** The package includes [Vosk’s small English model](https://alphacephei.com/vosk/models) for local captions. Recognition may be inaccurate or unavailable on some phones. Slack receives a [WAV attachment](https://docs.slack.dev/reference/methods/files.getUploadURLExternal/) when you confirm. A [Slack receipt](https://docs.slack.dev/reference/methods/files.completeUploadExternal/) confirms the file share. Test whether your Dot understands the audio by asking it to repeat a phrase spoken only in the clip. Check Slack before retrying an uncertain send.

## Get suggestions for the current conversation

**Ask Dot for suggested replies** starts on. Dots appends a [visible request](replies.mjs) for three short follow-ups to each new Slack text or WAV comment. Your Dot generates suggestions using the conversation it already has. There’s no separate message or extra AI service. Open **Setup → What gets added in Slack?** to see the wording. Turn off **Ask Dot for suggested replies** to send without it.

Older answers and Dots that omit the requested format use **Saved prompts**. Every suggested reply requires your confirmation.

| Answer opened automatically | Suggestions for the same answer |
| --- | --- |
| ![First page of a new answer](docs/screenshots/auto-reply.png) | ![Suggested questions about the train](docs/screenshots/suggestions.png) |

## Show recent chats on your Dashboard

1. Connect your Dot, then open **Dots → Setup** on the phone. Turn on **Show recent chats on G2 Dashboard (Beta)**.
2. For one line of the latest message under each title, enable **Include latest message previews**. Wait for **Saved**.
3. In the Even Realities app, open [Dashboard](https://support.evenrealities.com/hc/en-us/articles/14269247458319-Dashboard), tap the widgets card, then choose **Add widget → Dots**.

Both settings start off. Dots saves the three most recently active chats it has loaded. The expanded view fits a longer excerpt. **●** is the same unread dot as in Conversations. Opening the latest answer clears it. Previewing a chat leaves its read state alone. These markers track the current Dots session independently of Slack.

The displayed time tells you when Dots prepared the snapshot. Open Dots to update it or read a conversation. Only the open plugin reads Slack history.

Turning the setting off or disconnecting replaces the saved preview. The glasses may still show the old text until the next successful refresh. Remove the widget from Dashboard to hide it immediately.

| Preview before opening | After opening Packing list | Expanded view |
| --- | --- | --- |
| ![Recent chats with two unread dots](docs/screenshots/dashboard.png) | ![Only Weekend plans remains unread](docs/screenshots/dashboard-read.png) | ![Longer preview with the Dots icon](docs/screenshots/dashboard-expanded.png) |

These captures use simulated Slack messages in the Even simulator. Check native Dashboard placement and refresh on a paired phone and G2.

## Build your own private Beta

For the packaged app use the Even Realities app 2.5.0+ and compatible firmware. The computer is only for building and uploading the package.

1. Set `package_id` in [app.json](app.json) to a name under your [Even Hub](https://evenhub.evenrealities.com/) namespace. Check it with `npx evenhub login` and `npx evenhub self-check` after installing dependencies.
2. Use Node 22.16+ with npm. The same package works across workspaces. Leave Slack identifiers, tokens and secrets out of the build. Each user connects on their phone.

   ```sh
   npm ci
   npm run pack
   ```

   The first build fetches the [English model archive](scripts/model.mjs) and verifies its SHA-256. It adds about 39 MiB to the package. Later builds reuse the local archive. The [speech libraries and model have their own licenses](public/speech-licenses.txt).

3. Upload `out.ehpk` in the developer portal, assign it to **Beta**, add your Even account to the testing group, accept the invitation, then install it from Even Hub on your phone. [Even’s testing guide](https://hub.evenrealities.com/docs/test) explains why Beta is needed for the glasses menu. Increment the version for later uploads.

### Even Hub listing

Use [About](docs/evenhub.txt) for the app’s purpose, privacy and source link. For **Version Changes**, write a short note in `docs/releases/<version>.txt` covering only what changed since the previous build. Pass that text to [`evenhub upload --changelog`](https://hub.evenrealities.com/docs/cli/builds). The [0.7.0 notes](docs/releases/0.7.0.txt) are an example.

## Test

- `npm test` checks Slack requests against fixtures, DM validation, WAV encoding, paging and replies.
- `npm run test:phone` runs installed Chrome with simulated SDK input and intercepted Slack calls.
- `npm run test:sim` drives setup and touchpad gestures inside the official Even simulator with two simulated workspaces. It verifies automatic replies with no further input, reopening a pending thread and reading page two. It also reads back the saved preview, draws both widget layouts through the SDK and checks that disconnect clears the preview. It needs a graphical session and Tesseract.
- `npm run test:voice` adds live captions and WAV delivery to that simulator run. On macOS it uses the Samantha voice with `say` and FFmpeg to produce synthetic PCM. It reads the displayed words during capture and review, then compares the audio bytes at a local receiver that omits CORS headers. The Slack receipt is simulated.
- `npm run test:links` opens real Slack and GitHub pages in signed-out Chrome profiles. It checks the mobile redirects, the desktop-site login form and a credential-free Slack API request. This requires internet access. No account is created and no sign-in is submitted.

Captures go to the ignored `private/` directory. Live authorization, device behavior and Dot replies require the [device checks](docs/acceptance.md).

For manual testing run `npm run dev` and `npm run simulate` separately. Use sample data only with simulator debugging enabled. For a temporary offline device preview, `npm run prototype -- YOUR_LAN_IP` serves the compiled demo and prints the Even QR. Scan in **Developer hub → Prototype**. Plain HTTP LAN previews disable token entry.

See the [device checks](docs/acceptance.md), [design](docs/design.md) and [assistant comparisons](docs/research.md). Based on Even’s starter under its [MIT license](docs/starter-license.txt).
