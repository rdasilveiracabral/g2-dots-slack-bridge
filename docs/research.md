# G2 assistant options

Checked 18 December 2026.

| Option | Relevant behavior | Decision for Dots |
| --- | --- | --- |
| [Even AI](https://support.evenrealities.com/hc/en-us/articles/14274515708559-Even-AI) | Wake phrase, continuous follow-ups and hold to talk | The plugin offers opt-in hold and release with a separate send confirmation. |
| [Custom Agent](https://support.evenrealities.com/hc/en-us/articles/18505639031055-Custom-Agent-Setup-Guide) | Sends recognized text to a compatible chat endpoint | An extra endpoint and speech conversion are unnecessary for sending a WAV to Slack. |
| [OcuClaw](https://ocuclaw.com/features) | Session list, saved tasks, silent input and contextual suggestions | Keep thread navigation, local prompts and confirmed suggestions when the Dot supplies them. |
| [Dot Link](https://github.com/YusukeIt0/dot-link) | Can share context such as location and routes with a Dot | This plugin only needs the G2 mic and Slack network access. |
| [Even Hub](https://hub.evenrealities.com/docs/test) | An installed Beta appears on the glasses menu. The simulator covers the plugin. | Build one phone plugin and test physical gestures and audio on the Beta. |

## Live speech

The [Even Hub SDK](https://www.npmjs.com/package/@evenrealities/even_hub_sdk) at 0.0.16 supplies PCM, source, direction and speaker role. There is no transcript field or method to invoke Even’s internal recognizer. [Even’s ASR starter](https://github.com/even-realities/evenhub-templates/blob/main/asr/README.md) leaves speech recognition to the plugin developer.

[STT Even G2](https://github.com/nickustinov/stt-even-g2) streams speech to Soniox. [Even Voice Shim](https://github.com/tntpsu/even-voice-shim) uses a worker and an external service. [Notion Ultimate Brain for G2](https://github.com/hofstede-matheus/notion-ultimate-brain-even-g2) describes an on-device Vosk option. Dots uses [vosk-browser](https://github.com/ccoreilly/vosk-browser) with the [small English model](https://alphacephei.com/vosk/models) packaged at build time so the phone can caption audio without an extra account, API key or server.

Slack documents [uploading bytes](https://docs.slack.dev/reference/methods/files.getUploadURLExternal/) followed by [sharing the file](https://docs.slack.dev/reference/methods/files.completeUploadExternal/). Neither method guarantees the recipient will receive a speech transcript. The [hardware test](acceptance.md) checks this in the real DM.

## Dashboard

[Even's widget format](https://hub.evenrealities.com/docs/build/widgets) supports a card and an expanded view. Only the plugin can handle custom interaction. Dots uses the SDK's local storage for three titles, unread markers and optional excerpts. The required request goes to [Slack's public connectivity check](https://docs.slack.dev/reference/methods/api.test/) without credentials or excerpts. Native Dashboard refresh needs device testing.
