# Dots for Even G2

Ask your [ChatGPT Dot](https://learn.chatgpt.com/docs/dots) a question by voice, read the answer on your glasses and swipe to follow up. After setup, you can chat using just the G2 microphone and touchpad.

Dots is an open-source plugin by [Ricardo Silveira Cabral](https://github.com/rdasilveiracabral). It runs in the Even Realities phone app and connects directly to your Dot’s Slack DM. You can [inspect the code](src/slack.ts) before giving it access to your messages.

[Set up on your phone](#connect-on-your-phone) · [Glasses controls](#use-the-glasses) · [Privacy](#why-dots-is-open-source) · [Build your own](#build-your-own-private-beta)

| Speak | Read | Reply |
| --- | --- | --- |
| ![Live captions for a spoken coffee reminder](docs/screenshots/record.png) | ![The assistant’s reply opens automatically](docs/screenshots/auto-reply.png) | ![Record or choose a follow-up such as Move it to 9 am](docs/screenshots/suggestions.png) |

[View the full-size walkthrough](docs/screenshots/walkthrough.png) · These G2 simulator captures use synthetic speech and a [simulated Instinct profile](#could-i-use-instinct).

## Connect on your phone

You’ll need paired G2 glasses, the Even Realities app 2.5.0 or later, and internet access. For live conversations, [connect your Dot to Slack](https://learn.chatgpt.com/docs/dots/channels) and make sure it answers in a DM. You can do the Slack setup in a browser. You don’t need a computer, a separate server or the Slack mobile app to use Dots.

**Install Dots.** Open Even Hub in the Even Realities app and search for **Dots** by Ricardo Silveira Cabral. If you have a [Beta invitation](https://hub.evenrealities.com/docs/test/beta-testing), use **Me → Beta tester → Dots**. Use **0.10.1** or later for Today, pins and the updated controls.

**Try it first.** Open **Dots → Setup → Try a demo without Slack**. Choose **Continue** on the glasses, swipe to the end of the answer, then swipe down once more. The demo uses sample chats and sends nothing.

### Get a Slack user token

**Keep this token private.** It can read other DMs and send messages as you. Review [what Dots can access](#why-dots-is-open-source) before connecting. If you already have a user token with the required permissions, [skip to choosing your Dot](#choose-your-dot).

In **Dots → Setup**, tap **Open Slack apps**. Sign in to your Dot’s workspace on [Your Apps](https://api.slack.com/apps). If Slack offers a download, tap **Copy link** in Dots and open it in Safari or Chrome. Choose **Request Desktop Website** or **Desktop site**, sign in and reopen the link.

<details>
<summary><strong>Create a Slack app</strong></summary>

1. In Dots, expand **First time? Create a Slack app** and tap **Copy app configuration**.
2. In Slack, choose **Create New App → From a manifest** and select your workspace.
3. Choose **JSON**, replace the example with the [copied configuration](slack-manifest.json), review the permissions and choose **Create**.
4. Open **OAuth & Permissions → Install to Workspace**. Some workspaces require admin approval.

</details>

<details>
<summary><strong>Use an existing Slack app you manage</strong></summary>

Under **OAuth & Permissions → User Token Scopes**, check for `im:read`, `im:history`, `users:read`, `chat:write` and `files:write`. Add any missing scopes, then reinstall the app in your workspace.

</details>

### Choose your Dot

1. In Slack’s **OAuth & Permissions**, copy the **User OAuth Token** starting with `xoxp-`. Return to Dots and tap **Paste**. If clipboard access is blocked, paste into the masked field and tap **Find my DMs**.
2. Pick your Dot. If it’s missing, tap **Load more names** or **Use a DM link instead** and paste the conversation URL from Slack.
3. Check the workspace, sending account and Dot member ID. Choose **Remember on this phone** if you want to stay signed in, then tap **Use this DM**.

<details>
<summary>See all three phone screens</summary>

| Enter the token | Pick a DM | Verify the recipient |
| --- | --- | --- |
| ![Masked Slack token field](docs/screenshots/setup.png) | ![Example workspace and Dot](docs/screenshots/picker.png) | ![Sending account, recipient and optional local storage](docs/screenshots/verify.png) |

</details>

### Could I use Instinct?

Possibly. Dots can work with any assistant that has its own one-to-one Slack DM in your workspace and replies in the same thread. [Instinct](https://instinct.com/) lists several messaging channels. Its support for threaded Slack DMs is unverified. An assistant that can search your Slack workspace may still lack a DM where you can talk to it.

If you can already chat with Instinct in a Slack DM, select it in Setup and check its member ID. Start with a harmless text question, then reply in that thread. Test WAV support separately. The [simulator tests](scripts/simulator-setup.mjs) use a simulated Instinct profile. The [device checklist](docs/acceptance.md) covers live verification.

## Use the glasses

**Swipe to move, tap to select, double tap to go back.** The microphone starts when you choose to record. Sending always takes a separate confirmation on the glasses.

| To… | On the G2 touchpad |
| --- | --- |
| Start a chat | Select **New voice message** on Home and speak. If your inbox is empty, just tap. |
| Review a recording | Tap or swipe down. Recording stops automatically at 20 seconds. |
| Send or redo it | Check the destination. Swipe down to **Send voice** or up to **Record again**, then tap. Double tap to discard. |
| Resume a chat | Tap a recent chat on Home when the Dashboard widget is enabled. If Home shows **Continue**, tap it to resume your last chat. **Conversations** opens the full list. |
| Read in either direction | Swipe down to advance or up to go back, including across messages. |
| Reply | Swipe down past the latest page. Tap **Record** or swipe to a suggested reply, tap it, then confirm **Send reply**. |
| Reply before finishing | Tap any page to open the menu. Choose **Record** or, when suggestions are available, **Quick reply**. |
| Go back | Double tap to return to the screen you opened the chat from. A chat opened from Home takes you back to Home. |
| Keep a chat handy | Tap in the conversation, swipe to **Pin thread** and tap. The same menu lets you unpin it. |

**No manual refresh.** While Dots is active, it checks the selected Slack DM roughly every 20 seconds, more often while you’re waiting for a reply. New replies open automatically at the end of the thread. When you’re reading an older message, Dots keeps your place and offers **Latest message**. Checks pause while you record, review or choose an action. Reopen Dots after the phone suspends it. There are no native notification pop-ups.

The pixel face changes when you speak, wait or receive an answer. New answers start with the conclusion and reveal more lines briefly. Swipe to navigate immediately or disable **Reveal new answers line by line** in Setup.

The conversation list uses a summary of the whole thread when available. Otherwise you’ll see the opening message or the time you sent a voice clip. A **●** means a reply is unread in this Dots session.

### Voice and quick replies

- **Voice.** Watch the meter to check the mic is picking up your voice. [Vosk](src/captions.ts) estimates English captions locally and can mishear names, numbers and quieter speech. Turn off **Show offline English captions** to record with just the meter. **Send voice** always uploads your original WAV. If delivery is uncertain, check Slack before sending again.
- **Hold to record.** Enable this on the phone. Hold the touchpad to speak and release to review.
- **Suggestions.** Each text or WAV comment includes a [visible request](replies.mjs) for a summary and three follow-ups specific to that conversation. Swipe past the last page to choose one. If an answer has no hints, Dots can use a gate, flight or platform number from that answer to suggest a question. Otherwise you’ll see **Record** on its own. Turn off **Setup → Ask for thread summaries and suggested replies** to hide suggestions and send plain messages.

## Choose what appears on the Dashboard

In **Dots → Setup**, enable **Show Dots on G2 Dashboard**. Wait for **Saved**, then open [Dashboard](https://support.evenrealities.com/hc/en-us/articles/14269247458319-Dashboard) in the Even app and choose **Widgets → Add widget → Dots**.

### Today

Turn on **Today · show what matters next** and leave **Ask for thread summaries and suggested replies** enabled. This also allows widget previews. Ask your assistant something like “Give me my morning briefing and highlight the first thing I need to do.” For a flight, keep updates in one thread and include the airport, date and local times.

When your assistant sends a [timed card](docs/design.md#today), Dots prioritizes a change, an approaching deadline or a flight. Tap the widget for more detail. Open Dots to follow up in the matching chat. **Updated** is the Slack message time on your phone’s clock. It doesn’t tell you when the airline last checked the gate. The widget can stay frozen while Dots is closed. Verify travel details with the carrier.

| Today in the simulator | Tap to expand |
| --- | --- |
| ![A gate change takes priority over reviewing slides](docs/screenshots/today.png) | ![The expanded flight card includes the previous gate](docs/screenshots/today-expanded.png) |

**Pin daily briefing** follows the latest active briefing. **Pin flight** lasts until the card expires. Use **Pin thread** for other chats, including ones without a card. You can keep three pins. A fourth replaces the oldest pin. **Remember on this phone** also remembers pins. Use **Clear pins** in Setup to remove them all.

Today uses the replies your assistant actually sends. It doesn’t connect to a calendar, set up schedules or independently track flights. If no card is active, pin a chat or choose recent chats instead.

### Recent chats

Leave Today off for three recent chat titles. Enable **Include thread summaries and latest messages** for more detail.

| Before reading | After opening Packing list | Expanded view |
| --- | --- | --- |
| ![Two unread conversations](docs/screenshots/dashboard.png) | ![Only Weekend plans remains unread](docs/screenshots/dashboard-read.png) | ![Longer excerpts and the Dots icon](docs/screenshots/dashboard-expanded.png) |

**Tap the card to expand.** [Even Hub widgets](https://hub.evenrealities.com/docs/build/widgets) don’t support a second tap to launch an app or select a row. Open Dots on G2 to choose a chat. Home gives pinned chats priority over recent ones. Swipe to one and tap to read it. Double tap to return to Home.

**Open Dots with one long press.** With Dots installed, go to **Settings → Gesture Customization → Long-press** in the Even Realities app. Select **Glasses → Custom Touchpad** and choose **Left** or **Right**, or select **Ring** for R1. Then select **Custom Long-press → Dots → Done**. Try the [shortcut](https://support.evenrealities.com/hc/en-us/articles/17948162341391-Gesture-Customization) from Dashboard. It works independently of which card you’re viewing. If you also use **Hold to record** in Dots, use the other glasses touchpad to speak.

[See the card, expanded view and selectable Home screen together](docs/screenshots/recent-chats.png). Each view fits the original summary to its own width. Opening the latest message clears its unread dot. Expanding the widget leaves it in place.

**Ada // 02 NEW** means two loaded conversations have unread replies. The count matches Dots Home, including chats beyond the three shown. Once you’ve read them all, the header shows **Ada // ALL READ**. Open Dots to refresh the preview. The simulator examples above show both layouts. Native Dashboard placement and refresh need [testing on paired glasses](docs/acceptance.md).

## Why Dots is open source

Your [Slack user token](https://docs.slack.dev/authentication/tokens/) grants broad access. You should be able to check how the app uses it. The source is public under the [MIT license](LICENSE).

| What you share | How Dots handles it |
| --- | --- |
| [Slack credentials](src/setup.ts) | The token stays in memory by default. **Remember on this phone** saves it locally without additional encryption. **Disconnect and forget** clears local access. Revoke the grant in Slack to invalidate the token. |
| [Conversations](src/slack.ts) | Dots lists DM names and reads history only in the DM you confirm. Requests go directly from your phone to Slack. |
| [Recordings](src/audio.ts) | Only confirmed audio goes to Slack. Captions stay on the phone. |
| [Dashboard](src/widget.ts) | Titles, summaries and message excerpts are off by default. The five-minute connectivity check sends no token or text. Old previews can remain visible offline. Remove the widget to hide them immediately. |

[Privacy notice](PRIVACY.md) · [Slack permissions](slack-manifest.json) · [G2 permissions](app.json) · [Data flow](docs/design.md) · [Code map](docs/implementation.md)

## Build your own private Beta

Use Node.js 22.16+ and npm. From the repository root, run these commands to install dependencies and check your [Even Hub](https://evenhub.evenrealities.com/) namespace.

```sh
npm ci
npx evenhub login
npx evenhub self-check
```

1. Set `package_id` in [app.json](app.json) to an ID under your namespace. Keep Slack credentials out of the build.
2. Run `npm run pack`. The first build [downloads and verifies](scripts/model.mjs) the English model, which adds about 39 MiB. See the [speech licenses](public/speech-licenses.txt).
3. Upload `out.ehpk` in the developer portal, promote it to **Beta**, invite your Even account and [install on your phone](#connect-on-your-phone).

For updates, increment the version in `app.json`. Keep [About](docs/evenhub.txt) separate from [Version Changes](docs/releases/0.10.1.txt). Pass the new release notes to [`evenhub upload --changelog`](https://hub.evenrealities.com/docs/cli/builds).

## Test

Run `npm run dev` and `npm run simulate` in separate terminals for an interactive demo. Use sample data while debugging. For a temporary phone preview, run `npm run prototype -- YOUR_LAN_IP` and scan the QR code in **Developer hub → Prototype**. Token entry is disabled over plain HTTP on the local network.

| Command | Coverage |
| --- | --- |
| `npm test` | Slack fixtures, WAV encoding, pagination, suggestions and widget privacy |
| `npm run test:phone` | Setup, account changes and recording safeguards in Chrome |
| `npm run test:sim` | Touchpad navigation, automatic replies and widget layouts in the Even simulator. Requires a graphical session and Tesseract |
| `npm run test:voice` | Adds a new voice chat, a threaded reply, retakes and byte-for-byte WAV checks. Uses macOS `say`, Samantha and FFmpeg |
| `npm run test:captions` | Compares 18 synthetic clips across four macOS voices, normal and low volume, and low-frequency rumble in Chrome |
| `npm run test:links` | Signed-out Slack and GitHub navigation in Chrome. Requires internet access |

The simulator normally follows the desktop window’s visibility. If switching apps pauses the test, run `npm run test:voice -- --simulate-foreground`. This lets the test page drive a hide and resume cycle while you use other windows. The app package always follows the host’s actual visibility.

Captures stay in the ignored `private/` directory. Use the [device checklist](docs/acceptance.md) for real Slack authorization, Dot responses and hardware behavior.

[Source on GitHub](https://github.com/rdasilveiracabral/g2-dots-slack-bridge) · [Assistant research](docs/research.md) · [Even starter license](docs/starter-license.txt)
