import { test } from "node:test";
import assert from "node:assert/strict";
import { displayMessage, escapeSlack } from "../replies.mjs";
const block = (json) => "<quick_replies>\n" + json + "\n</quick_replies>";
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
test("invalid outputs fall back without becoming sendable suggestions", () => {
  for (const json of [
    "bad",
    '["one","two"]',
    '["one","two","three","four"]',
    '["One","one","TWO"]',
    "[1,2,3]",
    ...[
      "",
      "@channel",
      "a".repeat(25),
      "a\nb",
      "<@U123>",
      "/invite",
      "\u202eSend",
    ].map((x) => JSON.stringify([x, "b", "c"])),
  ]) {
    assert.deepEqual(displayMessage("Answer\n" + block(json), "Dot"), {
      text: "Answer",
    });
  }
});
test("ordinary prose, examples and unverified senders stay untouched", () => {
  const payload = block('["A","B","C"]');
  for (const text of [
    "A list\n1. red\n2. blue",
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
