# Acceptance plan

## 1. Transport gate (Slack first)

Use a dedicated test workspace and one selected conversation. Randomize short, harmless phrases so the assistant cannot infer the spoken words from the caption, previous test, or filename. Record date, identity, conversation type, whether it was thread/top-level, Slack receipt, whether the assistant replied without a nudge, whether the words were recovered, and time to first reply. Use three distinct phrases per path if the first passes. Keep evidence in the test workspace, not GitHub.

| Run | Input | Pass condition |
|---|---|---|
| A | Human-authored text sent in the target conversation | Assistant sees the text and replies under the expected routing. |
| B | Authorized user-token text via API to the same target | Slack attributes it to the user and the assistant independently replies without a follow-up. In channels use a proper mention; in DMs test direct routing. |
| C | Native Slack voice clip, different phrase, no clues in caption | Control: assistant repeats the recorded words. Record whether the integration delivered a transcript if it can be observed. |
| D | User-token WAV via documented files API, different phrase, same target | Slack shows the user-authored share, the assistant wakes, and the assistant recovers the spoken phrase. “I see a file” is not a pass. No local transcription. |
| E (diagnostic) | Human posts the same kind of ordinary WAV attachment | If D fails, controls for the difference between API authorship/routing and file type. A human nudge may help diagnose readability but cannot count as autonomous receipt. |

If A fails, fix target/routing before testing voice. If A works and B fails, isolate top-level versus thread and check workspace policy; don't broaden scopes to force a wake. If B and C pass but D and E fail, treat plain audio attachments as unsupported by the receiving path until proven otherwise. A normal files API success does not override this gate.

## 2. Hardware and reader

- Run with the G2 mic identified and phone mic quiet; capture a known 2–3 second phrase. Compare data length against the sample rate, replay only under the owner’s control, then discard.
- On real G2, test tap, release, swipes and optional R1. While recording, cancel, lock phone, leave page, disconnect Bluetooth, and reach the 20-second cap. Confirm mic stops and no partial clip shares automatically. Recording must remain obvious.
- Fixture messages: short text, several paragraphs, a 300-character unbroken token, emoji/non-ASCII, code block, blank attachment-only message, and a multi-reply thread. No clipping, lost words, duplicate events, or accidental cross-message moves. The current message stays stable when new data comes in.
- Use at least two Slack history pages and one older thread. Simulate throttling, offline and duplicated provider responses. Never present stale data as live.
- Test a failed upload, authorization revoked, wrong workspace/user/channel, stale upload ticket and ambiguous finalize. No token in JS bundle, manifest, QR, URLs or logs. No audio sent to any unsanctioned host.

## 3. Installed launch

QR and simulator results are not launch evidence. Use a real Beta .ehpk, unplug the dev server, check glasses menu visibility and workflow with the actual phone unlocked and locked. Document number of actions to record, which gesture mappings worked, and where manual unlock is needed. If testing a Widget, separately verify Card and Expanded and that generic data still displays offline; make no custom launch claims. Notifications are out of scope until an installed build with explicit opt-in is available.

## 4. Identity and thread checks for the updated build

- Reauthorize the Slack app with the profile and destination metadata scopes. Compare the workspace, sending member, Dot member and destination against Slack. Cancel the review and verify that no new session was created.
- In a dedicated DM try automatic resolution, then intentionally configure a different member ID. The latter must fail before a code is issued. For channels, verify both members have joined. Confirm a matching display name cannot bypass an ID mismatch.
- Open a long thread, turn to page two, visit another conversation, then return. Check the title, message number and page. Confirm a draft typed in one thread stays with it.
- With explicit permission, compare a new voice upload with a reply in a nested message. Confirm Slack attached the reply to the root of the selected thread. Check the actual Dot response separately. Verify unrelated top-level messages appear as separate conversations.

## 5. Dot-generated replies

- Send two unrelated requests in separate threads. Verify the three choices fit each Dot response, and switching between them restores their own suggestions. Try confirmed quick replies as well as typed text and WAV captions.
- Check that the inserted instruction and trailing metadata remain visible in Slack and are removed from the plugin reader. Inspect the fallback when a response lacks the expected format or comes from someone else.
- Confirm Cancel returns to the same page without posting. Verify Send reply produces one user-authored message in the original thread. Repeat with persistent instructions and check the bridge no longer appends the request.
