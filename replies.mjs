// Use plain text in new messages. Slack and assistants can reformat XML and JSON.
const previous = [
  "End your answer with two plain text lines. Summarize the whole thread in up to 46 characters, key topic first. Suggest three distinct follow-ups I could send about this answer, each up to 24 characters. Replace the placeholders. Keep the labels and | separators.",
  "G2 Summary: [thread summary]",
  "G2 Replies: [first] | [second] | [third]",
].join("\n");

const lead =
  "For my glasses, start with the answer or next action in one or two short lines. Put details below. Lead with any change. Use absolute local times and name the place. Never guess live information.";
const tailored =
  lead +
  " Write the follow-ups in my voice, using my goal and specific details from this thread and your latest answer. Each should make sense here, without generic prompts like 'Tell me more'.";
export const instruction = tailored + "\n" + previous;
const cardRequest = [
  "Only for a useful, time-sensitive update, add one plain line immediately before G2 Summary. Use the format below with real values. Choose one kind (briefing, flight, change or task). Use full ISO dates and times with UTC offsets. Start when actionable and expire by the deadline, arrival or end of day, within 36 hours. Keep the same flight in one thread. Give a short action and a specific reason or source with the time checked. Omit the line if uncertain.",
  "G2 Card: kind | start | expiry | action (30 chars) | detail (60 chars)",
  previous,
].join("\n");
export const todayInstruction = tailored + "\n" + cardRequest;

const legacy =
  "Based on this conversation, suggest 3 distinct follow-ups I could send about your answer, each up to 24 characters. End on a new line with a JSON array of 3 plain strings inside <quick_replies> and </quick_replies>.";
export function outgoing(text, suggest, today = false) {
  return escapeSlack(
    suggest ? text + "\n\n" + (today ? todayInstruction : instruction) : text,
  );
}
export function escapeSlack(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
function decode(text) {
  return text
    .replace(/&amp;(?=(?:lt|gt|quot|#39);)/gi, "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

// Treat output as untrusted text. Never turn a label into an action, mention
// or command. Preserve the complete draft for confirmation, including replies
// a little longer than requested. A bad option cannot hide its safe siblings.
function safe(value, limit) {
  if (typeof value !== "string" || /[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value))
    return "";
  const trimmed = value.trim().normalize("NFC");
  if (/^\[(?:thread summary|first|second|third)\]$/i.test(trimmed)) return "";
  // Some assistants fill the template but retain its surrounding brackets.
  const phrase = trimmed.replace(/^\[([^\[\]]+)\]$/, "$1").trim();
  return Array.from(phrase).length <= limit &&
    !/^(?:\/|https?:)|https?:\/\/|www\.|@(?:everyone|here|channel)\b|xox[a-z]-/i.test(
      phrase,
    )
    ? phrase
    : "";
}
function parseChoices(value, explicit, tagged) {
  const raw = value
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/gi, "")
    .trim();
  if (/^[\[{]/.test(raw)) {
    try {
      const parsed = JSON.parse(raw.replace(/[“”]/g, '"'));
      return Array.isArray(parsed)
        ? parsed
        : (parsed?.quick_replies ?? parsed?.replies);
    } catch {
      if (!/^\[[^\[\]]+\]\s*\|/.test(raw)) return [];
    }
  }
  const items = raw
    .split(/[|｜\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const bullet = /^(?:[-•*–]|\d+[.)])\s+/;
  if (
    !items.length ||
    (tagged && items.length < 2) ||
    (!explicit &&
      (items.length < 2 ||
        (!/[|｜]/.test(raw) && !items.every((s) => bullet.test(s)))))
  )
    return [];
  return items.map((s) => s.replace(bullet, ""));
}
function metadata(answer, summaryText, choices) {
  const result = { text: answer.trimEnd() || "[No text]" };
  const summary = safe(summaryText, 120);
  if (summary) result.summary = summary;
  if (!Array.isArray(choices)) return result;
  const seen = new Set();
  const suggestions = [];
  for (const item of choices) {
    const phrase = safe(item, 48);
    const key = phrase.toLowerCase();
    if (!phrase || seen.has(key)) continue;
    suggestions.push(phrase);
    seen.add(key);
    if (suggestions.length === 3) break;
  }
  if (suggestions.length) result.suggestions = suggestions;
  return result;
}

// Only inspect a bounded footer. Never treat an ordinary list in the body as
// suggestions. Match the last marker so examples earlier in the answer survive.
function parseReplies(text) {
  const offset = Math.max(0, text.length - 2048);
  const tail = text.slice(offset);
  const marker =
    /(?:^|\n)[ \t]*(?:`{1,3}(?:json)?\s*)?(?:\*{0,2}(?:(?:G2\s+)?(?:quick[ _-]?replies|suggested (?:replies|follow[- ]?ups)|next (?:replies|answers|steps to ask)|reply hints)|G2 (?:replies|hints|suggestions))\*{0,2}\s*[:：]\*{0,2}|(?:<|&(?:amp;)?lt;)quick\\?[ _-]?replies(?:>|&(?:amp;)?gt;))/gi;
  const match = Array.from(tail.matchAll(marker)).at(-1);
  let answer = text;
  let choices;
  if (match && (match.index || !offset || match[0].startsWith("\n"))) {
    let payload = decode(tail.slice(match.index + match[0].length))
      .trim()
      .replace(/\s*`{1,3}$/, "")
      .trim();
    const tagged = /<|&(?:amp;)?lt;/i.test(match[0]);
    if (tagged) {
      const end = /<\/quick\\?[ _-]?replies>$/i;
      if (!end.test(payload)) return { text };
      payload = payload.replace(end, "");
    }
    const explicit = tagged || /\bG2 /i.test(match[0]);
    choices = parseChoices(payload, explicit, tagged);
    if (!explicit && !choices?.length) return { text };
    answer = text.slice(0, offset + match.index).trimEnd();
  }
  const summary =
    /(?:^|\n)[ \t]*\*{0,2}(?:G2 summary|thread summary)\*{0,2}\s*[:：]\*{0,2}[ \t]*([^\n]{1,220})$/i.exec(
      answer,
    );
  if (summary && (match || /G2 summary/i.test(summary[0]))) {
    return metadata(
      answer.slice(0, summary.index),
      decode(summary[1]),
      choices,
    );
  }
  return match ? metadata(answer, "", choices) : { text };
}

// Dates without a zone cannot be compared safely on a traveller's phone.
function instant(value) {
  if (
    !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.test(
      value,
    )
  )
    return NaN;
  const date = value.slice(0, 10);
  const day = Date.parse(date);
  if (
    !Number.isFinite(day) ||
    new Date(day).toISOString().slice(0, 10) !== date
  )
    return NaN;
  return Date.parse(value);
}
function parseFooter(text) {
  const result = parseReplies(text);
  const answer = result.text;
  const footer =
    /(?:^|\n)[ \t]*\*{0,2}G2 Card\*{0,2}\s*[:：]\*{0,2}[ \t]*([^\n]{1,512})$/i.exec(
      answer,
    );
  if (!footer) return result;
  result.text = answer.slice(0, footer.index).trimEnd() || "[No text]";
  const parts = decode(footer[1])
    .split("|")
    .map((s) => s.trim());
  if (parts.length !== 5) return result;
  const [kind, a, b, action, detail] = parts;
  const start = instant(a),
    end = instant(b);
  if (
    !/^(briefing|flight|change|task)$/i.test(kind) ||
    !(end > start && end - start <= 36 * 3600000)
  )
    return result;
  const headline = safe(action, 60),
    reason = safe(detail, 110);
  if (headline && reason)
    result.card = {
      kind: kind.toLowerCase(),
      start,
      end,
      headline,
      detail: reason,
    };
  return result;
}

// Slack can supply a short fallback in text and the full answer in blocks.
// Only use literal text from message sections, never action values or URLs.
function blockText(blocks) {
  if (!Array.isArray(blocks)) return "";
  function read(node) {
    if (!node || typeof node !== "object") return "";
    if (node.type === "section") return read(node.text);
    if (["mrkdwn", "plain_text", "text", "markdown"].includes(node.type))
      return typeof node.text === "string" ? node.text : "";
    if (!Array.isArray(node.elements) || !/^rich_text(?:_|$)/.test(node.type))
      return "";
    return node.elements
      .map(read)
      .join(["rich_text", "rich_text_list"].includes(node.type) ? "\n" : "");
  }
  return blocks.map(read).filter(Boolean).join("\n").trim();
}

// A scheduled update can arrive without a footer. Only offer a local draft
// if the answer supplies its subject. Never reuse drafts from another turn.
export function replyDrafts(message) {
  if (message?.who !== "Dot") return [];
  if (message.suggestions?.length) return message.suggestions;
  const text = message.text.slice(0, 1000);
  const gate =
    /\bgate(?: changed to| is now| is|:)?\s+([a-z]?\d{1,3}[a-z]?)\b/i.exec(
      text,
    )?.[1];
  if (gate) {
    const id = gate.toUpperCase();
    return [
      "How far to gate " + id + "?",
      "Is " + id + " boarding?",
      "Directions to " + id,
    ];
  }
  const platform = /\bplatform\s+([0-9]{1,3}[a-z]?)\b/i.exec(text)?.[1];
  if (platform)
    return ["Find platform " + platform, "Check platform " + platform];
  const flight = /\bflight\s+([a-z]{2})\s?(\d{1,4})\b/i.exec(text);
  if (flight) {
    const id = flight[1].toUpperCase() + flight[2];
    return [
      "Check " + id + " status",
      "Which gate for " + id + "?",
      "When does " + id + " board?",
    ];
  }
  return [];
}

export function displayMessage(raw, who, blocks) {
  const text = raw.trim();
  if (who === "You") {
    for (const suffix of [
      todayInstruction,
      instruction,
      lead + "\n" + cardRequest,
      lead + "\n" + previous,
      previous,
      legacy,
      escapeSlack(legacy),
    ]) {
      if (text.endsWith("\n\n" + suffix))
        return { text: text.slice(0, -suffix.length - 2).trimEnd() };
    }
  }
  if (who !== "Dot") return { text };
  const result = parseFooter(text);
  if (!blocks || (result.suggestions && result.summary && result.card))
    return result;
  const rich = blockText(blocks);
  if (!rich || rich === text) return result;
  const alternate = parseFooter(rich);
  if (
    !text ||
    (!result.card && alternate.card) ||
    (!result.suggestions && alternate.suggestions) ||
    (!result.summary && alternate.summary)
  )
    return {
      ...result,
      ...alternate,
      text: alternate.text === "[No text]" ? result.text : alternate.text,
    };
  return result;
}
