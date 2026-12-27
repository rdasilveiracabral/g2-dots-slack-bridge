# Code map

| File | Responsibility |
| --- | --- |
| [src/setup.ts](../src/setup.ts) | Slack settings link, clipboard fallback, DM picker, verification and optional local storage |
| [src/slack.ts](../src/slack.ts) | Direct Slack requests, workspace and DM checks, history, messages and file sharing |
| [src/audio.ts](../src/audio.ts) | WAV encoding and credential-free upload to the signed Slack URL |
| [src/captions.ts](../src/captions.ts) | Live and final English recognition with the [bundled model](../scripts/model.mjs) |
| [src/main.ts](../src/main.ts) | G2 SDK lifecycle, glasses gestures, capture and review, reader and reply checks |
| [src/poll.ts](../src/poll.ts) | Foreground read scheduling, cancellation and retry delays |
| [src/today.ts](../src/today.ts) and [src/pins.ts](../src/pins.ts) | Timed cards, priority order and local thread pins |
| [src/pixel.ts](../src/pixel.ts) | Static pixel expressions for the glasses and Today |
| [src/widget.ts](../src/widget.ts) and [public/widget](../public/widget) | Opt-in Dashboard snapshot, SDK storage, card and expanded layouts |
| [src/reader.ts](../src/reader.ts) and [src/inbox.ts](../src/inbox.ts) | Paging, message order, timestamps and local read indicators |
| [replies.mjs](../replies.mjs) | Escaping outgoing messages, reading verified Slack text and rich-text blocks, and separating thread summaries from suggested replies |
| [tests](../tests) and [scripts](../scripts) | Request fixtures, Chrome phone tests and official simulator checks |

See [phone setup](../README.md), [data flow](design.md) and [device verification](acceptance.md).
