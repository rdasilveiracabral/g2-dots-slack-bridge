export type Message = {
  ts: string;
  who: string;
  text: string;
  replies?: number;
  suggestions?: string[];
  files?: string[];
  latest?: string;
};
export function merge(old: Message[], fresh: Message[]) {
  return [...new Map([...old, ...fresh].map((m) => [m.ts, m])).values()].sort(
    (a, b) => Number(a.ts) - Number(b.ts),
  );
}
export function pages(text: string) {
  const lines: string[] = [];
  const clean = text
    .replace(/<https?:\/\/[^>|]+\|([^>]+)>/g, "$1")
    .replace(/<@[A-Z0-9]+>/g, "@member")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replace(/[\u0000-\u0009\u000b-\u001f\u202a-\u202e]/g, " ");
  for (const paragraph of clean.split("\n")) {
    let line = "",
      width = 0;
    for (const word of paragraph.match(/\S+| +/gu) || []) {
      const cost = (c: string) =>
        /[ -~]/.test(c) ? (/[MW@%]/.test(c) ? 21 : 14) : 26;
      const length = Array.from(word).reduce((a, c) => a + cost(c), 0);
      if (width && length <= 536 && width + length > 536) {
        lines.push(line);
        line = "";
        width = 0;
      }
      for (const c of word) {
        if (width + cost(c) > 536) {
          lines.push(line);
          line = "";
          width = 0;
        }
        line += c;
        width += cost(c);
      }
    }
    lines.push(line);
  }
  const result = [];
  for (let i = 0; i < lines.length; i += 6) {
    const page = lines.slice(i, i + 6).join("\n");
    if (page.trim()) result.push(page);
  }
  return result.length ? result : ["[No text]"];
}
