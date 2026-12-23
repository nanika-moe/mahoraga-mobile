export function isAssContent(content: string): boolean {
  return /^﻿?\s*\[Script Info\]/i.test(content);
}

// Karaoke, drawings and lines with a place of their own are signs and effects. As plain text they
// would pile up: one Frieren episode has 8000 of them, up to 93 at once.
const EFFECT_RE = /\\(?:k[fo]?\d|K\d|pos|move|i?clip|org|fr[xyz]?-?[\d.]|p[1-9])/;

// A track with less dialogue than this holds signs only, and the viewer picked it for them.
const MIN_DIALOGUE = 30;
const MAX_SIGNS = 500;

/** The dialogue of an ASS track as WebVTT. Styles, signs and animation are left out. */
export function assToVtt(content: string): string {
  let inEvents = false;
  let fields: string[] = [];
  const dialogue = new Set<string>();
  const all = new Set<string>();
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith("[")) inEvents = /^\[Events\]/i.test(line);
    if (!inEvents) continue;
    if (line.startsWith("Format:")) {
      fields = line.slice("Format:".length).split(",");
      fields = fields.map((field) => field.trim().toLowerCase());
    }
    if (!line.startsWith("Dialogue:")) continue;
    const values = line.slice("Dialogue:".length).split(",");
    const start = values[fields.indexOf("start")]?.trim();
    const end = values[fields.indexOf("end")]?.trim();
    if (!start || !end) continue;
    // The text is the last field and can hold commas.
    const raw = values.slice(fields.length - 1).join(",");
    const tags = raw.match(/\{[^}]*\}/g)?.join("") ?? "";
    // A vector drawing has no text.
    if (/\\p[1-9]/.test(tags)) continue;
    const text = raw
      .replace(/\{[^}]*\}/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/(?:\\[Nn]\s*)+/g, "\n")
      .trim();
    if (!text) continue;
    // Effects often draw the same line in several layers; a Set keeps it once.
    const cue = `${start} --> ${end}\n${text}`;
    all.add(cue);
    if (!EFFECT_RE.test(tags)) dialogue.add(cue);
  }
  const signsOnly = dialogue.size < MIN_DIALOGUE && all.size <= MAX_SIGNS;
  return ["WEBVTT", ...(signsOnly ? all : dialogue)].join("\n\n");
}
