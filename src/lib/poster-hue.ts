/** Hue in degrees, and how colourful that part of the poster is (OKLCH chroma). */
export type PosterHue = { hue: number; chroma: number };

const BASE83 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";
const COLUMNS = 16;
const ROWS = 24;
const BINS = 36;
const MIN_CHROMA = 0.035;
/** Below this share of colourful points the poster counts as grey. */
const MIN_SHARE = 0.08;

const decode83 = (text: string) =>
  [...text].reduce((value, digit) => value * 83 + BASE83.indexOf(digit), 0);

const toLinear = (byte: number) => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const signedSquare = (value: number) => Math.sign(value) * value * value;

/** Points of the picture in linear RGB. */
function decodeBlurhash(hash: string): [number, number, number][] {
  const size = decode83(hash.slice(0, 1));
  const nx = (size % 9) + 1;
  const ny = Math.floor(size / 9) + 1;
  const max = (decode83(hash.slice(1, 2)) + 1) / 166;
  const parts = Array.from({ length: nx * ny }, (_, i) => {
    if (i === 0) {
      const dc = decode83(hash.slice(2, 6));
      return [toLinear(dc >> 16), toLinear((dc >> 8) & 255), toLinear(dc & 255)];
    }
    const ac = decode83(hash.slice(4 + i * 2, 6 + i * 2));
    return [Math.floor(ac / 361), Math.floor(ac / 19) % 19, ac % 19].map(
      (v) => signedSquare((v - 9) / 9) * max,
    );
  });
  return Array.from({ length: COLUMNS * ROWS }, (_, point) => {
    const x = ((point % COLUMNS) + 0.5) / COLUMNS;
    const y = (Math.floor(point / COLUMNS) + 0.5) / ROWS;
    const rgb: [number, number, number] = [0, 0, 0];
    parts.forEach((part, i) => {
      const basis = Math.cos(Math.PI * x * (i % nx)) * Math.cos(Math.PI * y * Math.floor(i / nx));
      rgb[0] += part[0] * basis;
      rgb[1] += part[1] * basis;
      rgb[2] += part[2] * basis;
    });
    return rgb;
  });
}

function toOklch([r, g, b]: [number, number, number]) {
  const l = Math.cbrt(Math.max(0, 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b));
  const m = Math.cbrt(Math.max(0, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b));
  const s = Math.cbrt(Math.max(0, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b));
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    chroma: Math.hypot(A, B),
    hue: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
  };
}

/** The main colour of a poster, or null when the poster has almost no colour. */
export function hueFromBlurhash(hash: string): PosterHue | null {
  const points = decodeBlurhash(hash).map(toOklch);
  const colourful = points.filter((p) => p.chroma >= MIN_CHROMA && p.lightness > 0.18);
  if (colourful.length < points.length * MIN_SHARE) return null;

  const weightOf = (p: (typeof points)[number]) => {
    // Faces fill many posters, so pale skin counts less than a strong colour.
    const skin = p.hue > 35 && p.hue < 80 && p.chroma < 0.09 && p.lightness > 0.6;
    return p.chroma ** 1.5 * (skin ? 0.35 : 1);
  };
  const bins = new Array<number>(BINS).fill(0);
  for (const p of colourful) bins[Math.floor(p.hue / (360 / BINS)) % BINS] += weightOf(p);
  const smooth = bins.map(
    (v, i) => v + 0.6 * (bins[(i + 1) % BINS] + bins[(i + BINS - 1) % BINS]),
  );
  const centre = (smooth.indexOf(Math.max(...smooth)) + 0.5) * (360 / BINS);

  let total = 0;
  let turn = 0;
  let chroma = 0;
  for (const p of colourful) {
    const away = ((p.hue - centre + 540) % 360) - 180;
    if (Math.abs(away) > 20) continue;
    const weight = weightOf(p);
    total += weight;
    turn += away * weight;
    chroma += p.chroma * weight;
  }
  return { hue: (centre + turn / total + 360) % 360, chroma: chroma / total };
}

/** `#rrggbb` for an OKLCH colour. A colour outside sRGB loses chroma, not lightness or hue. */
export function oklch(lightness: number, chroma: number, hue: number): string {
  const angle = (hue * Math.PI) / 180;
  for (let c = chroma; ; c = Math.max(0, c - 0.005)) {
    const a = c * Math.cos(angle);
    const b = c * Math.sin(angle);
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) continue;
    return `#${rgb
      .map((v) => {
        const u = Math.min(1, Math.max(0, v));
        const encoded = u <= 0.0031308 ? u * 12.92 : 1.055 * u ** (1 / 2.4) - 0.055;
        return Math.round(encoded * 255)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")}`;
  }
}
