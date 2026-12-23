import { z } from "zod";

const STYLE_KEY = "mahoraga:subtitle-style";

// Each value also names its CSS rule: `.player-subtitles[data-size="large"]`.
const styleSchema = z.object({
  size: z.enum(["small", "normal", "large", "huge"]).catch("normal"),
  background: z.enum(["none", "soft", "solid"]).catch("none"),
  position: z.enum(["bottom", "raised", "high", "top"]).catch("bottom"),
  color: z.enum(["white", "yellow"]).catch("white"),
});

export type SubtitleStyle = z.infer<typeof styleSchema>;

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  size: "normal",
  background: "none",
  position: "bottom",
  color: "white",
};

type StyleOption = {
  [K in keyof SubtitleStyle]: {
    key: K;
    title: string;
    choices: readonly { value: SubtitleStyle[K]; label: string }[];
  };
}[keyof SubtitleStyle];

export const SUBTITLE_STYLE_OPTIONS: readonly StyleOption[] = [
  {
    key: "size",
    title: "Size",
    choices: [
      { value: "small", label: "S" },
      { value: "normal", label: "M" },
      { value: "large", label: "L" },
      { value: "huge", label: "XL" },
    ],
  },
  {
    key: "background",
    title: "Background",
    choices: [
      { value: "none", label: "None" },
      { value: "soft", label: "Soft" },
      { value: "solid", label: "Solid" },
    ],
  },
  {
    key: "position",
    title: "Position",
    choices: [
      { value: "bottom", label: "Low" },
      { value: "raised", label: "Mid" },
      { value: "high", label: "High" },
      { value: "top", label: "Top" },
    ],
  },
  {
    key: "color",
    title: "Color",
    choices: [
      { value: "white", label: "White" },
      { value: "yellow", label: "Yellow" },
    ],
  },
];

/** A value that this version does not know becomes its default, and the others stay. */
export function parseSubtitleStyle(raw: string | null): SubtitleStyle {
  if (!raw) return DEFAULT_SUBTITLE_STYLE;
  try {
    const parsed = styleSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_SUBTITLE_STYLE;
  } catch {
    return DEFAULT_SUBTITLE_STYLE;
  }
}

export function readSubtitleStyle(): SubtitleStyle {
  try {
    return parseSubtitleStyle(localStorage.getItem(STYLE_KEY));
  } catch {
    return DEFAULT_SUBTITLE_STYLE;
  }
}

export function writeSubtitleStyle(style: SubtitleStyle): void {
  try {
    localStorage.setItem(STYLE_KEY, JSON.stringify(style));
  } catch {
    // storage blocked
  }
}
