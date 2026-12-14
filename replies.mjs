// Use an explicit trailing envelope so ordinary lists remain part of the answer.
export const instruction =
  "After your answer, suggest three distinct, specific follow-up messages I could send you in my voice. Use at most 24 characters each. End with a JSON array of three plain strings between <quick_replies> and </quick_replies> on a separate line. No Markdown or actions inside the block.";
export function escapeSlack(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
export function prompted(text, mode) {
  return escapeSlack(
    mode === "persistent" ? text : text + "\n\n" + instruction,
  );
}
export function displayMessage(raw, who) {
  const text = raw.trim();
  if (who === "You") {
    for (const suffix of [instruction, escapeSlack(instruction)]) {
      if (text.endsWith("\n\n" + suffix))
        return { text: text.slice(0, -suffix.length - 2).trimEnd() };
    }
  }
  if (who !== "Dot") return { text };
  // Slack can return entity-escaped tags. Decode once, only within the metadata.
  const block =
    /(?:^|\n)[ \t]*(?:```(?:json)?\s*)?(?:<quick_replies>|&lt;quick_replies&gt;)((?:(?!(?:<|&lt;)quick_replies(?:>|&gt;))[\s\S]){0,1024}?)(?:<\/quick_replies>|&lt;\/quick_replies&gt;)(?:\s*```)?$/i.exec(
      text,
    );
  if (!block) return { text };
  const answer = text.slice(0, block.index).trimEnd();
  const fallback = { text: answer || "[No text]" };
  try {
    const json = block[1]
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/gi, "")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&");
    const values = JSON.parse(json);
    if (!answer || !Array.isArray(values) || values.length !== 3)
      return fallback;
    const suggestions = [];
    for (const value of values) {
      if (
        typeof value !== "string" ||
        /[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)
      )
        return fallback;
      const phrase = value.trim().normalize("NFC");
      if (
        !phrase ||
        Array.from(phrase).length > 24 ||
        /^(?:\/|https?:)|@(?:everyone|here|channel)\b/i.test(phrase)
      )
        return fallback;
      suggestions.push(phrase);
    }
    if (new Set(suggestions.map((s) => s.toLowerCase())).size !== 3)
      return fallback;
    return { text: answer, suggestions };
  } catch {
    return fallback;
  }
}
