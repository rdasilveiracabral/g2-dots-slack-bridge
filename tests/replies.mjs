import { test } from "node:test";
import assert from "node:assert/strict";
import {
  displayMessage,
  escapeSlack,
  replyDrafts,
  instruction,
  todayInstruction,
} from "../replies.mjs";
const block = (json) => "<quick_replies>\n" + json + "\n</quick_replies>";
test("follow-ups belong only to the selected assistant answer", () => {
  const drafts = (text, who = "Dot") =>
    replyDrafts({ who, ...displayMessage(text, who) });
  assert.deepEqual(
    drafts("Gate changed to A08.\nG2 Hints: Walking time? ｜ Check gate"),
    ["Walking time?", "Check gate"],
  );
  assert.deepEqual(drafts("Tomorrow at 10.\nG2 Replies: Move to 11?"), [
    "Move to 11?",
  ]);
  assert.deepEqual(drafts("Lunch\nReply hints:\n– Book for two\n– See menu"), [
    "Book for two",
    "See menu",
  ]);
  assert.deepEqual(drafts("Lunch"), []);
  assert.deepEqual(drafts("Gate changed to A08."), [
    "How far to gate A08?",
    "Is A08 boarding?",
    "Directions to A08",
  ]);
  assert.deepEqual(drafts("Meet at platform 11B."), [
    "Find platform 11B",
    "Check platform 11B",
  ]);
  assert.deepEqual(drafts("Flight LX 123 is delayed."), [
    "Check LX123 status",
    "Which gate for LX123?",
    "When does LX123 board?",
  ]);
  for (const who of ["You", "Other"])
    assert.deepEqual(
      drafts("Gate A08\nG2 Replies: Directions | Check gate", who),
      [],
    );
});
test("opening older chats hides the previous request with and without Today", () => {
  for (const prompt of [instruction, todayInstruction]) {
    const old = prompt.replace(/ Write the follow-ups[^\n]+/, "");
    assert.notEqual(prompt, old);
    assert.deepEqual(displayMessage("Briefing\n\n" + old, "You"), {
      text: "Briefing",
    });
  }
});
test("decode Slack entities and fenced JSON once", () => {
  const values = ["Show R&D costs", "Compare the risks", "What comes next?"];
  const payload = block(JSON.stringify(values));
  for (const suffix of [
    payload,
    escapeSlack(payload),
    "```json\n" + payload + "\n```",
    block("```json\n" + JSON.stringify(values) + "\n```"),
  ]) {
    assert.deepEqual(displayMessage("Plan\n\n" + suffix, "Dot"), {
      text: "Plan",
      suggestions: values,
    });
  }
});

test("only safe, unique drafts survive. A long or unsafe sibling cannot suppress valid ones", () => {
  for (const item of [
    "",
    1,
    "@channel",
    "a".repeat(49),
    "a\nb",
    "<@U123>",
    "/invite",
    "\u202eSend",
    "https://example.org",
    "xoxp-sample",
  ]) {
    assert.deepEqual(
      displayMessage(
        "Answer\n" + block(JSON.stringify([item, "b", "c"])),
        "Dot",
      ),
      {
        text: "Answer",
        suggestions: ["b", "c"],
      },
    );
  }
  for (const json of ["bad", "[1,2,3]", '["/send","@here",""]'])
    assert.deepEqual(displayMessage("Answer\n" + block(json), "Dot"), {
      text: "Answer",
    });
  assert.deepEqual(
    displayMessage("A\n" + block('["One","one","two","three","four"]'), "Dot")
      .suggestions,
    ["One", "two", "three"],
  );
});
test("escaped or formatted hints and slightly long labels become confirmation drafts", () => {
  const expected = [
    "Which platform?",
    "Find the coach",
    "Where can I buy this ticket?",
  ];
  const old = block(JSON.stringify(expected));
  for (const footer of [
    escapeSlack(escapeSlack(old)),
    old.replaceAll('"', "&quot;"),
    old.replaceAll('"', "”"),
    old.replaceAll("_", "\\_"),
    "Quick replies: " + expected.join(" | "),
    "**Suggested replies:**\n• " + expected.join("\n• "),
    "Next answers:\n1. " + expected.join("\n2. "),
    "G2 Replies: " + JSON.stringify(expected),
  ])
    assert.deepEqual(
      displayMessage("Train\n" + footer, "Dot"),
      { text: "Train", suggestions: expected },
      footer,
    );
});
test("filled template brackets are stripped before validation and placeholders are ignored", () => {
  assert.deepEqual(
    displayMessage(
      "Done\nG2 Summary: [Train to Zurich]\nG2 Replies: [Show tickets] | [/invite] | [Next train?]",
      "Dot",
    ),
    {
      text: "Done",
      summary: "Train to Zurich",
      suggestions: ["Show tickets", "Next train?"],
    },
  );
  assert.deepEqual(
    displayMessage(
      "Done\nG2 Summary: [thread summary]\nG2 Replies: [first] | [second] | [third]",
      "Dot",
    ),
    { text: "Done" },
  );
});
test("thread summaries are independent of reply validation and confined to the verified peer", () => {
  const footer =
    "*G2 Summary:* Zurich train &amp; platform\n*G2 Replies:* Book it | /invite | Find alternatives";
  const text = "Train at noon.\n" + footer;
  assert.deepEqual(displayMessage(text, "Dot"), {
    text: "Train at noon.",
    summary: "Zurich train & platform",
    suggestions: ["Book it", "Find alternatives"],
  });
  for (const who of ["Other", "You"])
    assert.deepEqual(displayMessage(text, who), { text });
  assert.deepEqual(displayMessage("Done\nG2 Summary: Coffee reminder", "Dot"), {
    text: "Done",
    summary: "Coffee reminder",
  });
  for (const summary of [
    "<@U123>",
    "https://example.org",
    "xoxp-test",
    "\u202eHidden",
  ])
    assert.deepEqual(
      displayMessage(
        "Done\nG2 Summary: " + summary + "\nG2 Replies: One | Two",
        "Dot",
      ),
      { text: "Done", suggestions: ["One", "Two"] },
    );
});
test("hidden block actions never supply answers or quick replies", () => {
  const text = "Only the fallback";
  assert.deepEqual(
    displayMessage(text, "Dot", [
      {
        type: "actions",
        elements: [{ type: "text", text: "G2 Replies: X | Y" }],
      },
    ]),
    { text },
  );
});
test("ordinary prose, examples and unverified senders stay untouched", () => {
  const payload = block('["A","B","C"]');
  for (const text of [
    "A list\n1. red\n2. blue",
    "Quick replies:\nThese can save time.\nThey are optional.",
    "Example\n" + payload + "\nMore text",
    "inline " + payload,
  ]) {
    assert.deepEqual(displayMessage(text, "Dot"), { text });
  }
  for (const who of ["Other", "You"])
    assert.deepEqual(displayMessage(payload, who), { text: payload });
});
test("an earlier example in the answer survives stripping the final block", () => {
  const example = block('["a","b","c"]');
  const text =
    "The format looks like this.\n" + example + "\nThese are just examples.";
  assert.deepEqual(
    displayMessage(text + "\n" + block('["x","y","z"]'), "Dot"),
    { text, suggestions: ["x", "y", "z"] },
  );
});
