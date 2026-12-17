# G2 assistant options

Checked 17 December 2026.

| Option | Relevant behavior | Decision for Dots |
| --- | --- | --- |
| [Even AI](https://support.evenrealities.com/hc/en-us/articles/14274515708559-Even-AI) | Wake phrase, continuous follow-ups and hold to talk | The plugin offers opt-in hold and release with a separate send confirmation. |
| [Custom Agent](https://support.evenrealities.com/hc/en-us/articles/18505639031055-Custom-Agent-Setup-Guide) | Sends recognized text to a compatible chat endpoint | An extra endpoint and speech conversion are unnecessary for sending a WAV to Slack. |
| [OcuClaw](https://ocuclaw.com/features) | Session list, saved tasks, silent input and contextual suggestions | Keep thread navigation, local prompts and confirmed suggestions when the Dot supplies them. |
| [Dot Link](https://github.com/YusukeIt0/dot-link) | Can share context such as location and routes with a Dot | This plugin only needs the G2 mic and Slack network access. |
| [Even Hub](https://hub.evenrealities.com/docs/test) | An installed Beta appears on the glasses menu. The simulator covers the plugin. | Build one phone plugin and test physical gestures and audio on the Beta. |

Slack documents [uploading bytes](https://docs.slack.dev/reference/methods/files.getUploadURLExternal/) followed by [sharing the file](https://docs.slack.dev/reference/methods/files.completeUploadExternal/). Neither method guarantees the recipient will receive a speech transcript. The [hardware test](acceptance.md) checks this in the real DM.

The bridge, dashboard widget and pairing flow from the earlier prototype are retired. Keeping a widget would require an additional data path for a Slack credential or a separate service. All interactions now live in the plugin.
