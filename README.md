# G2 Dots Slack Bridge

Research and design for an Even G2 app that lets you speak to your Dot in Slack and read the conversation on the glasses. This repository contains no app implementation or credentials.

- [Platform research](docs/research.md): Even Hub packaging, launch, widgets, notifications, and Slack audio delivery.
- [Design proposal](docs/design.md): interaction, architecture, privacy, and milestones.
- [Acceptance tests](docs/acceptance.md): real Slack delivery, audio comprehension, history, and hardware checks.

**Build order:** Validate user-authorized Slack text and raw-audio delivery first. Then build the interactive Even Hub Plugin and verify glasses-menu launch in Beta. An optional Dashboard Widget is glance-only, not a recorder shortcut. No app-side transcription.
