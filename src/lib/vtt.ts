export type VttSegment = {
  text: string;
  italic: boolean;
};

export type VttCue = {
  start: number;
  end: number;
  lines: VttSegment[][];
  text: string;
};

const LANG_CODES: ReadonlyMap<string, string> = new Map([
  ["arabic", "ar"],
  ["chinese", "zh"],
  ["english", "en"],
  ["french", "fr"],
  ["german", "de"],
  ["indonesian", "id"],
  ["italian", "it"],
  ["japanese", "ja"],
  ["korean", "ko"],
  ["malay", "ms"],
  ["polish", "pl"],
  ["portuguese", "pt"],
  ["russian", "ru"],
  ["spanish", "es"],
  ["thai", "th"],
  ["turkish", "tr"],
  ["vietnamese", "vi"],
]);

const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
  ["lrm", "\u200e"],
  ["rlm", "\u200f"],
]);

const TIMESTAMP_RE = /^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/;
const OPEN_ITALIC_RE = /^<i(?:\.[^>\s]+)*>$/i;
const CLOSE_ITALIC_RE = /^<\/i>$/i;
const BR_TAG_RE = /^<br\s*\/?>$/i;
const VTT_TAG_RE = /^<(?:\/?[a-zA-Z][^>]*|\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})>$/;
const ASS_OVERRIDE_RE = /\{\\[^}]*\}/g;
// Files converted from ASS keep vector drawings as text: "m 0 0 l 470 0 470 70 0 70".
const ASS_DRAWING_RE = /^m(?:\s+-?[\d.]+){2}(?:\s+(?:[mnlbspc]|-?[\d.]+))*$/i;

export function inferTrackLangCode(language: string, id: string): string {
  const firstWord = (language || id)
    .trim()
    .toLowerCase()
    .split(/[\s(-]+/)[0];
  return (firstWord && LANG_CODES.get(firstWord)) || "und";
}

function parseTimestamp(raw: string): number {
  const match = TIMESTAMP_RE.exec(raw.trim());
  if (!match) return Number.NaN;
  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const minutes = Number.parseInt(match[2], 10);
  const seconds = Number.parseInt(match[3], 10);
  const fracRaw = match[4] ?? "";
  const millis = fracRaw ? Number.parseInt(fracRaw.padEnd(3, "0"), 10) : 0;
  if (minutes >= 60 || seconds >= 60) return Number.NaN;
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function decodeHtmlEntities(input: string): string {
  if (!input.includes("&")) return input;
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    if (body.startsWith("#")) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : full;
    }
    return NAMED_ENTITIES.get(body.toLowerCase()) ?? full;
  });
}

function appendSegment(line: VttSegment[], text: string, italic: boolean): void {
  if (!text) return;
  const prev = line[line.length - 1];
  if (prev && prev.italic === italic) {
    prev.text += text;
  } else {
    line.push({ text, italic });
  }
}

function trimLineSegments(line: VttSegment[]): VttSegment[] {
  const out: VttSegment[] = [];
  for (const seg of line) {
    out.push({ text: seg.text, italic: seg.italic });
  }
  while (out.length > 0) {
    out[0].text = out[0].text.replace(/^\s+/, "");
    if (out[0].text.length === 0) out.shift();
    else break;
  }
  while (out.length > 0) {
    const last = out[out.length - 1];
    last.text = last.text.replace(/\s+$/, "");
    if (last.text.length === 0) out.pop();
    else break;
  }
  return out;
}

function parseCuePayload(rawPayload: string) {
  const cleaned = rawPayload.replace(ASS_OVERRIDE_RE, "").replaceAll("\\h", " ");
  const lines: VttSegment[][] = [];
  let currentLine: VttSegment[] = [];
  let italicDepth = 0;

  const flushLine = () => {
    const trimmed = trimLineSegments(currentLine);
    if (trimmed.length > 0) lines.push(trimmed);
    currentLine = [];
  };

  let cursor = 0;
  const len = cleaned.length;

  while (cursor < len) {
    const ch = cleaned[cursor];
    if (ch === "\n") {
      flushLine();
      cursor++;
      continue;
    }

    if (ch === "<") {
      const closeIdx = cleaned.indexOf(">", cursor + 1);
      if (closeIdx !== -1) {
        const tag = cleaned.slice(cursor, closeIdx + 1);
        if (OPEN_ITALIC_RE.test(tag)) {
          italicDepth++;
          cursor = closeIdx + 1;
          continue;
        }
        if (CLOSE_ITALIC_RE.test(tag)) {
          italicDepth = Math.max(0, italicDepth - 1);
          cursor = closeIdx + 1;
          continue;
        }
        if (BR_TAG_RE.test(tag)) {
          flushLine();
          cursor = closeIdx + 1;
          continue;
        }
        if (VTT_TAG_RE.test(tag)) {
          cursor = closeIdx + 1;
          continue;
        }
      }
    }

    let nextSpecial = cursor + 1;
    while (nextSpecial < len && cleaned[nextSpecial] !== "<" && cleaned[nextSpecial] !== "\n") {
      nextSpecial++;
    }
    const chunk = decodeHtmlEntities(cleaned.slice(cursor, nextSpecial));
    appendSegment(currentLine, chunk, italicDepth > 0);
    cursor = nextSpecial;
  }

  flushLine();

  const text = lines.map((line) => line.map((seg) => seg.text).join("")).join("\n");
  return { lines, text };
}

/**
 * Parses a WebVTT document into cues sorted chronologically by start time.
 * Re:ANIME VTT files frequently emit cues out of time order, so sorting is required.
 */
export function parseVtt(raw: string): VttCue[] {
  const normalized = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const blocks = normalized.split(/\n{2,}/);
  const cues: VttCue[] = [];

  for (const block of blocks) {
    const trimmedBlock = block.trim();
    if (!trimmedBlock) continue;
    if (
      trimmedBlock.startsWith("WEBVTT") ||
      /^NOTE(?:\s|$)/.test(trimmedBlock) ||
      /^STYLE(?:\s|$)/.test(trimmedBlock) ||
      /^REGION(?:\s|$)/.test(trimmedBlock)
    ) {
      continue;
    }

    const blockLines = trimmedBlock.split("\n");
    let timingIdx = -1;
    if (blockLines[0]?.includes("-->")) {
      timingIdx = 0;
    } else if (blockLines[1]?.includes("-->")) {
      timingIdx = 1;
    }
    if (timingIdx === -1) continue;

    const timingLine = blockLines[timingIdx];
    const arrowIdx = timingLine.indexOf("-->");
    const startRaw = timingLine.slice(0, arrowIdx).trim().split(/\s+/)[0] ?? "";
    const endRaw =
      timingLine
        .slice(arrowIdx + 3)
        .trim()
        .split(/\s+/)[0] ?? "";
    const start = parseTimestamp(startRaw);
    const end = parseTimestamp(endRaw);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      continue;
    }

    const payloadLines = blockLines.slice(timingIdx + 1);
    if (payloadLines.length === 0) continue;

    const { lines, text } = parseCuePayload(payloadLines.join("\n"));
    if (lines.length === 0 || ASS_DRAWING_RE.test(text)) continue;

    cues.push({ start, end, lines, text });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

/** Returns all cues active at `time` (seconds), handling overlapping cues. */
export function getActiveCues(cues: readonly VttCue[], time: number): VttCue[] {
  if (cues.length === 0 || !Number.isFinite(time) || time < 0) return [];

  // Binary search for the first cue whose start time exceeds `time`.
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].start <= time) lo = mid + 1;
    else hi = mid;
  }

  const active: VttCue[] = [];
  for (let i = 0; i < lo; i++) {
    const cue = cues[i];
    if (time < cue.end) active.push(cue);
  }
  return active;
}

/**
 * Returns the earliest cue start or end timestamp strictly greater than `time`,
 * or null if no further cue transitions remain.
 */
export function getNextCueBoundary(cues: readonly VttCue[], time: number): number | null {
  if (cues.length === 0 || !Number.isFinite(time)) return null;

  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].start <= time) lo = mid + 1;
    else hi = mid;
  }

  let next = lo < cues.length ? cues[lo].start : Number.POSITIVE_INFINITY;
  for (let i = 0; i < lo; i++) {
    const end = cues[i].end;
    if (end > time && end < next) next = end;
  }
  return Number.isFinite(next) ? next : null;
}
