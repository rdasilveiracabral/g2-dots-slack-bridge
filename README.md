# Dots Bridge for Even G2

Read a Slack conversation with your OpenAI Dot on your glasses. Swipe through a long response, go back to an earlier question, or open its replies. Choose a silent reply on G2, send text from the phone or try a short voice attachment.

![Even simulator showing a sample Dot response with page controls](docs/simulator.png)

**Status** — Private prototype for one person and one Slack conversation. The default build uses synthetic messages and never contacts Slack. Live voice is experimental. A successful Slack upload does not establish that your Dot heard it.

## What is a Dot?

[OpenAI Dots](https://openai.com/business/dots/) are AI assistants that can take ongoing responsibilities, use connected tools and follow up over time. For example, you could ask a Dot to monitor a project and surface blockers. In a supported workspace a Dot can have its own Slack identity. Here “Dot” means the specific assistant you already talk to in Slack.

Two separate connections make this work. **ChatGPT connects your Dot to Slack** so it can receive and answer messages. **Dots Bridge connects you to Slack** so the glasses can show the conversation and send as you. This app uses Slack as the transport and history store. It does not create a Dot, call a model directly or require an OpenAI API key.

## Feature screenshots

These are captures from the Even Hub simulator. The conversation is synthetic. The setup screen uses an example bridge address. The simulator cannot render the Dashboard widget.

### Read and navigate on G2

| Open the action menu | Check an earlier thread |
| --- | --- |
| ![Glasses menu with previous, next, thread, refresh, older history, record and quick reply](docs/screenshots/menu.png) | ![Dot answering inside a thread marked Thread](docs/screenshots/thread.png) |

| Swipe through a long answer | Stay on the same message |
| --- | --- |
| ![First page of a two-page answer](docs/screenshots/long.png) | ![Second page of the same answer with a 2 of 2 indicator](docs/screenshots/page.png) |

### Reply without speaking

Inspired by [OcuClaw’s silent input](https://ocuclaw.com/silentinput) and [reusable tasks](https://ocuclaw.com/liveui), Quick reply lets you save three phrases under **Edit quick replies** on the phone. Each phrase can contain up to 24 characters. They stay in local storage until you change them or clear the app data.

| Choose a phrase | Review before sending |
| --- | --- |
| ![Three saved phrases on the glasses](docs/screenshots/replies.png) | ![Review a request for a short summary with Cancel selected](docs/screenshots/confirm.png) |

Tap to open the menu and swipe up once to **Quick reply**. Pick a phrase, then explicitly select **Send reply** to post in the selected message’s thread. Cancel is selected first. Double tap to leave without sending. No microphone or additional AI service is involved.

### Record and review

| Capture on G2 | Decide what to share |
| --- | --- |
| ![Recording indicator, elapsed time and cancel gesture](docs/screenshots/record.png) | ![Clip duration and the Discard and Send WAV choices](docs/screenshots/review.png) |

### Set up and browse on the phone

| Connect your Slack account | Scroll the shared conversation |
| --- | --- |
| ![Phone setup with Slack permissions, browser link and pairing code field](docs/screenshots/setup.png) | ![Phone preview and scrollable history with a selected Dot response](docs/screenshots/phone.png) |

## Try it without accounts

Use Node 22.16+ with npm. From a fresh checkout run the following.

```sh
npm ci
npm test
npm run dev
# In another terminal
npm run simulate -- --automation-port 9898
```

Open http://localhost:5173 for the phone view alone. On headless Linux the simulator needs a graphical environment such as Xvfb and WebKitGTK. Keep the automation port local. Use synthetic inputs because SDK debug output can include audio.

| Action | On G2 |
| --- | --- |
| Read | Start on the newest message. Swipe up or down within it. A boundary hint prevents crossing into another message. |
| Change messages | Tap, swipe to Previous message or Next message, tap again. Load older fetches another history page. |
| Read a thread | Select the parent with replies, choose Open thread, then Load replies for more. Double tap returns to history. |
| Check for replies | Choose Refresh. Selection stays in place. A new message marker means something arrived. Check the sender and thread. |
| Record | Choose Record, speak, tap to stop, then choose Discard or Send WAV. Double tap cancels. Capture stops after 20 seconds. Demo sends discard locally. |
| Exit | Double tap at the top level. |

The phone has a scrollable transcript. Tap a bubble to put it on the glasses. The phone composer and voice clips start top-level posts. Quick replies go into the selected thread. Times use UTC.

## Connect a real workspace

### 1. Check the Dot

Start in a test workspace. Ask the owner to enable Dots and permission to add Dots to Slack. Complete the Dot's Slack connection in ChatGPT and obtain Slack admin approval if required. [OpenAI documents the separate permissions here](https://help.openai.com/en/articles/20001554-managing-dots-in-chatgpt-workspaces). Send a normal message in a dedicated DM or test channel first. Confirm the right Dot answers.

### 2. Set up the private bridge once

The operator needs an HTTPS host and a Slack app. Use [Create New App](https://api.slack.com/apps) → From a manifest. Pick your test workspace and paste [slack-manifest.yaml](slack-manifest.yaml) after replacing the redirect host. Keep just one history scope. Match it in the server configuration.

| Destination | User history scope |
| --- | --- |
| Direct message | `im:history` |
| Public channel | `channels:history` |
| Private channel | `groups:history` |

`chat:write` and `files:write` allow posting text and sharing files as the consenting member. User scopes can cover conversations beyond the selected one. The bridge pins a single channel server-side. Copy Client ID and Client Secret from Basic Information into private server configuration. Keep token rotation disabled for this prototype, which has no refresh-token store.

Create a private file **outside the checkout** with these environment variables. Slack desktop links of the form `app.slack.com/client/T…/D…` contain workspace and conversation IDs. Use Copy member ID on your own and your Dot's Slack profiles. Confirm the ID belongs to the intended conversation before sharing anything.

```dotenv
ORIGIN=https://bridge.example.org
CLIENT_ID=replace
CLIENT_SECRET=replace
TEAM=T123
USER_ID=U123
DOT_ID=U456
CHANNEL=D123
HISTORY_SCOPE=im:history
ALLOWED_ORIGINS=http://localhost:5173
PORT=8787
```

Run `node --env-file=/private/path/bridge.env server.mjs` on that host. Proxy HTTPS to loopback port 8787. Disable request/query/body logging and disk buffering, limit request sizes and rate-limit login and pairing. Allow the exact comma-separated browser origins used for testing. The localhost example only covers Vite. Inspect the Origin header of the packaged preflight at your proxy and add that value for the phone. [Even's network allowlist and WebView CORS](https://hub.evenrealities.com/docs/build/networking) both apply.

The [Slack OAuth flow](https://docs.slack.dev/authentication/installing-with-oauth/) checks state, workspace and member. A single-use five-minute code pairs the browser to the plugin. Slack credentials stay in server memory. Restarting requires pairing again. The phone stores a bridge session and a separate status key. Re-pairing replaces the previous session. Use Setup → Disconnect to clear the session, then revoke the app in Slack to remove the grant. Already shared messages and files remain subject to Slack retention.

### 3. Build and install with Even Hub

Use the Even Realities app 2.5.0+ and compatible firmware. Sign in to the [developer portal](https://evenhub.evenrealities.com/). Check your namespace with `npx evenhub login` and `npx evenhub self-check`. Choose a package ID you own. Configure writes the public origin and ID to app.json and updates the widget manifest. Never put secrets there.

```sh
node configure.mjs https://bridge.example.org com.yourname.g2dots
npm run pack
```

This builds `out.ehpk`. Run `node configure.mjs` without arguments to restore the offline defaults. The checked-in package ID is an example. Before subsequent uploads increment the version in app.json after configuration.

1. For a LAN preview, run `npm run dev -- --host 0.0.0.0` on a trusted network and `npx evenhub qr --url http://YOUR_LAN_IP:5173/`. Scan in Developer hub → Prototype. Allow that exact origin for live testing.
2. Upload the package in the portal. [Private testing](https://hub.evenrealities.com/docs/test/private-testing) launches from the phone. For the **glasses menu**, assign the build to [Beta](https://hub.evenrealities.com/docs/test/beta-testing), invite your Even account under Testing group and accept the invitation until it shows Active. Install that Beta through Even Hub on the phone. No public release is needed.
3. Open the plugin on your phone. In Setup, tap **Continue with Slack**, select the approved workspace and review the user permissions. If the WebView cannot open the link, open the displayed login address in your browser. Tap Allow and copy the short pairing code back into the dialog. Never copy a Slack token. Check the conversation ID and messages before sending.
4. To try the optional [Dashboard widget](https://hub.evenrealities.com/docs/build/widgets), add Dots Bridge to the Dashboard after pairing. Test Card and Expanded. It reports the latest top-level sender category and check time, without message text. It can stay cached while offline. The widget has no custom tap actions. Use the plugin for reading and recording. QR Widget preview is separate from Prototype. The simulator only covers the plugin.

## What has been tested

Automated tests exercise the reader and a local HTTP bridge with mocked Slack. The Linux Even simulator exercised synthetic history, message boundaries, threads, quick reply confirmation and cancellation, and recording controls. Automatic stop reached review with 19.9 seconds of simulated audio and Discard selected. Its microphone stop call returned false despite frames ceasing. Demo mode permits a simulated review. Live mode retries and discards on an unconfirmed stop.

**Still required on hardware** — Verify installed launch, CORS, Slack consent, actual G2 mic and lock behavior, widget refresh and Dot comprehension. Follow the [acceptance tests](docs/acceptance.md) in order. Compare native Slack voice with a user-authored WAV and an unpredictable phrase. No transcription service is used. If a send times out, check Slack before retrying.

Read the [architecture review](docs/implementation.md), [initial research](docs/research.md) and [original proposal](docs/design.md). The frontend is based on [Even's minimal starter](https://github.com/even-realities/evenhub-templates) under its [MIT license](docs/starter-license.txt). Tool versions are pinned in package.json and package-lock.json.
