import { parseHex } from "./colour.ts";

/** Blade and bolt colours to pick from; any other through the colour input. */
export const FX_PRESETS: [string, string][] = [
  ["#3f8cff", "Blue"], ["#35d04f", "Green"], ["#ffd93b", "Yellow"], ["#a259ff", "Purple"], ["#ff3b30", "Red"], ["#ff9130", "Orange"], ["#f4f7ff", "White"],
];

/** The pictures drawn once per preset: static/icons/weapons/lightsaber-blue.webp and the rest. */
const SABER_PICTURE = /^(systems\/holocron\/icons\/weapons\/(?:lightsaber|lightsaber-staff|shotosaber)-)([a-z]+)(\.webp)$/;

/** Hue in degrees, and how far the colour is from grey (0 to 255). */
function hueOf([r, g, b]: readonly number[]): { hue: number; spread: number } {
  const [red = 0, green = 0, blue = 0] = [r, g, b];
  const max = Math.max(red, green, blue);
  const spread = max - Math.min(red, green, blue);
  if (!spread) return { hue: 0, spread };
  const sixth = max === red ? (green - blue) / spread : max === green ? 2 + (blue - red) / spread : 4 + (red - green) / spread;
  return { hue: (sixth * 60 + 360) % 360, spread };
}

/** The preset nearest a colour: by hue, or White for a colour with almost none. */
export function nearestPreset(colour: string): string {
  const rgb = parseHex(colour);
  const { hue, spread } = hueOf(rgb ?? [0, 0, 0]);
  if (spread < 48) return "White";
  const away = (hex: string) => {
    const d = Math.abs(hueOf(parseHex(hex)!).hue - hue);
    return Math.min(d, 360 - d);
  };
  return FX_PRESETS.filter(([, name]) => name !== "White").reduce((a, b) => (away(b[0]) < away(a[0]) ? b : a))[1];
}

/** One of our saber pictures with its blade in `colour`; any other picture, or no colour, unchanged. */
export const bladePicture = (img: string, colour: string | null): string =>
  colour ? img.replace(SABER_PICTURE, (_, start: string, _was: string, end: string) => `${start}${nearestPreset(colour).toLowerCase()}${end}`) : img;

/** The colour a saber picture is drawn in, or null for any other picture. */
export function pictureColour(img: string): string | null {
  const name = SABER_PICTURE.exec(img)?.[2];
  return FX_PRESETS.find(([, label]) => label.toLowerCase() === name)?.[0] ?? null;
}
