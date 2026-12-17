# Check the installed Beta

Use your own Dot DM and harmless test content. Skip real credentials in simulator or browser debug logs.

1. Install the Beta and turn off the development computer. Open Dots from the glasses menu. Before entering a token, check that Setup shows Ricardo Silveira Cabral, **Source on GitHub** opens the [public repository](https://github.com/rdasilveiracabral/g2-dots-slack-bridge) and **About Dots** has separate paragraphs. **Open Slack apps** should open [Your Apps](https://api.slack.com/apps) without a workspace or app ID. Follow the [phone setup](../README.md#connect-on-your-phone), including the desktop-site option if Slack redirects to a download. Verify the account and peer before confirming.
2. Swipe past the last page. Verify the mic stays off. Pick Quick reply, send a prompt and double tap back to the list before Dot answers. After the status changes, reopen the conversation. Check that the new answer starts on page one and swiping shows its second page. Continue into a later batch of messages in a long thread.
3. Record a short English sentence. Check that words appear while speaking and that the last words appear on review. Discard and check that nothing appeared in Slack. Repeat with phone lock, removing the glasses, disconnecting Bluetooth and reaching 20 seconds. Verify the microphone stops and the app never shares without confirmation.
4. Record a request to repeat a unique phrase. Say the phrase only in the audio. Select Send WAV. In Slack on the web, verify the file plays in the intended DM and thread, with the expected duration. Verify the Dot independently repeats the phrase. File delivery and Dot comprehension are separate checks.
5. Test an offline send and a lost receipt. Check the DM before retrying. Test Disconnect and forget, reopening, opt-in storage, and revocation in Slack. The plugin must return to setup after an invalid token.

The simulator verifies interaction logic. These checks require real glasses, the installed WebView and a live Slack grant.
