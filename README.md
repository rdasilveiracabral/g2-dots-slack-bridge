# Dots for Even G2

By [Ricardo Silveira Cabral](https://github.com/rdasilveiracabral) · [Source on GitHub](https://github.com/rdasilveiracabral/g2-dots-slack-bridge) · [MIT license](LICENSE)

The G2 captures audio and displays replies. The plugin in the Even Realities phone app talks directly to your Dot’s Slack DM. Once installed, it needs only the paired phone, glasses and internet access. You can use a browser for the one-time Slack setup.

## Why Dots is open source

A Slack user token can read other DMs and send messages as you. Before handing that access to an assistant, you should be able to check where your conversations and recordings go. You can review the [permissions](app.json), follow the [data flow](docs/design.md) or [build your own copy](#build-your-own-private-beta).

- [Setup](src/setup.ts) keeps the token in memory by default. **Remember on this phone** saves it in local storage without extra encryption.
- [The Slack client](src/slack.ts) lists DM names and reads history only for the conversation you confirm. Requests go directly from the phone to Slack. No developer server receives your messages or token.
- [Voice capture](src/main.ts) waits for you to choose **Send WAV**. The [upload code](src/audio.ts) sends the recording to Slack without attaching your user token to the file upload.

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

## Use the glasses

- **New conversation → Record voice** starts a clip. Tap to stop within 20 seconds. Review the duration, then choose **Send WAV** or **Discard**. Double tap cancels. You can opt into hold and release on the phone while a conversation is open.
- **Continue conversation** resumes the last thread. Swipe to turn pages within a message. Tap for thread actions or **Quick reply**. Saved prompts are editable on the phone. Text sends exactly the chosen message.
- New text and voice messages use the selected DM. Replies in a thread use its root. The reader briefly checks for new Dot replies when it knows the sent timestamp. **Latest message** opens the new reply. Use **Refresh** for later answers or separate top-level posts.
- **Try a demo without Slack** uses sample conversations. No audio or messages leave the demo.

| Read an answer | Reply silently | Review a clip |
| --- | --- | --- |
| ![Page two](docs/screenshots/page.png) | ![Suggestions](docs/screenshots/replies.png) | ![Review](docs/screenshots/review.png) |

**Voice is experimental.** The phone uploads a regular WAV attachment through [Slack’s file API](https://docs.slack.dev/reference/methods/files.getUploadURLExternal/) and [shares it in the DM](https://docs.slack.dev/reference/methods/files.completeUploadExternal/). There is no transcription in this project. A Slack receipt confirms a file share. Test whether your Dot understands the audio by asking it to repeat an unpredictable phrase spoken only in the clip. Check Slack before retrying an uncertain send.

## Build your own private Beta

For the packaged app use the Even Realities app 2.5.0+ and compatible firmware. The computer is only for building and uploading the package.

1. Set `package_id` in [app.json](app.json) to a name under your [Even Hub](https://evenhub.evenrealities.com/) namespace. Check it with `npx evenhub login` and `npx evenhub self-check` after installing dependencies.
2. Use Node 22.16+ with npm. The same package works across workspaces. Leave Slack identifiers, tokens and secrets out of the build. Each user connects on their phone.

   ```sh
   npm ci
   npm run pack
   ```

3. Upload `out.ehpk` in the developer portal, assign it to **Beta**, add your Even account to the testing group, accept the invitation, then install it from Even Hub on your phone. [Even’s testing guide](https://hub.evenrealities.com/docs/test) explains why Beta is needed for the glasses menu. Increment the version for later uploads.

## Test

- `npm test` checks Slack requests against fixtures, DM validation, WAV encoding, paging and replies.
- `npm run test:phone` runs installed Chrome with simulated SDK input and intercepted Slack calls.
- `npm run test:sim` drives the setup controls inside the official Even simulator with two simulated workspaces, then checks the glasses screens. It needs a graphical session and Tesseract.
- `npm run test:links` opens real Slack and GitHub pages in signed-out Chrome profiles. It checks the mobile redirects, the desktop-site login form and a credential-free Slack API request. This requires internet access. No account is created and no sign-in is submitted.

Captures go to the ignored `private/` directory. Live authorization, device behavior and Dot replies require the [device checks](docs/acceptance.md).

For manual testing run `npm run dev` and `npm run simulate` separately. Use sample data only with simulator debugging enabled. For a temporary offline device preview, `npm run prototype -- YOUR_LAN_IP` serves the compiled demo and prints the Even QR. Scan in **Developer hub → Prototype**. Plain HTTP LAN previews disable token entry.

See the [device checks](docs/acceptance.md), [design](docs/design.md) and [assistant comparisons](docs/research.md). Based on Even’s starter under its [MIT license](docs/starter-license.txt).
