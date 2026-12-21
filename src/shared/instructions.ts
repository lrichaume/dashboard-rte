// Instructions for the assistant, written by the user: named profiles kept on this computer (general
// instructions and colour codes, one profile active) and the instructions of the current session (saved in the
// session file). The assistant reads them (system prompt) and never changes them.
// Everything here may come from the network or from a file: checked by parseInstructions / parseSessionInstructions.

/** A colour convention: what is shown (a technology, a country, a series...) and its colour, "#rrggbb". */
export type ColorCode = { label: string; color: string };

export type InstructionProfile = { name: string; text: string; colors: ColorCode[] };

/** The profiles of this computer; `active`: name of the profile the assistant uses (null: none). */
export type InstructionProfiles = { profiles: InstructionProfile[]; active: string | null };

/** As sent to the UI: the profiles, and the built-in default profile (for "Reset to default"). */
export type InstructionsInfo = InstructionProfiles & { defaultProfile: InstructionProfile };

export const MAX_PROFILES = 30;
export const MAX_PROFILE_NAME = 60;
export const MAX_PROFILE_TEXT = 20_000;
export const MAX_SESSION_INSTRUCTIONS = 10_000;
export const MAX_COLORS = 200;
export const MAX_COLOR_LABEL = 100;

export class InstructionsError extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A colour as typed by the user: "#rrggbb", "#rgb", "rgb(r, g, b)" or "rgba(r, g, b, a)" (alpha ignored), case
 * and spaces free. Returns "#rrggbb" (the form Perspective's colour settings take), or null if not a colour.
 */
export function parseColor(input: string): string | null {
  const s = input.trim().toLowerCase();
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const long = /^#?([0-9a-f]{6})$/.exec(s);
  if (long) return `#${long[1]}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*(?:\d*\.?\d+%?)\s*)?\)$/.exec(s);
  if (rgb) {
    const parts = rgb.slice(1, 4).map(Number);
    if (parts.some((n) => n > 255)) return null;
    return "#" + parts.map((n) => n.toString(16).padStart(2, "0")).join("");
  }
  return null;
}

/** "rgb(r, g, b)" of a "#rrggbb" colour (shown next to the hexadecimal form). */
export function rgbText(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function text(v: unknown, where: string, max: number, allowEmpty: boolean): string {
  if (typeof v !== "string" || v.length > max || (!allowEmpty && v.trim() === "")) {
    throw new InstructionsError(`${where} must be a ${allowEmpty ? "" : "non-empty "}text of at most ${max} characters`);
  }
  return v;
}

/** One line: no line break or control character (a label or a name is shown and sent on one line). */
function oneLine(v: unknown, where: string, max: number): string {
  // eslint-disable-next-line no-control-regex -- control characters are refused
  const s = text(v, where, max, false).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return s;
}

export function parseColors(raw: unknown, where = "colors"): ColorCode[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_COLORS) throw new InstructionsError(`${where} must be a list of at most ${MAX_COLORS} colours`);
  return raw.map((c, i) => {
    if (!isObject(c)) throw new InstructionsError(`${where}[${i}] must be an object`);
    const label = oneLine(c.label, `the label of colour ${i + 1}`, MAX_COLOR_LABEL);
    const color = typeof c.color === "string" ? parseColor(c.color) : null;
    if (color === null) throw new InstructionsError(`the colour of "${label}" must be "#rrggbb", "#rgb" or "rgb(r, g, b)"`);
    return { label, color };
  });
}

export function parseProfile(raw: unknown, where = "profile"): InstructionProfile {
  if (!isObject(raw)) throw new InstructionsError(`${where} must be an object`);
  return {
    name: oneLine(raw.name, "a profile name", MAX_PROFILE_NAME),
    text: text(raw.text ?? "", `the instructions of the profile`, MAX_PROFILE_TEXT, true),
    colors: parseColors(raw.colors),
  };
}

/** The profiles of the computer, checked: unique names (case ignored), `active` one of them or null. */
export function parseInstructions(raw: unknown): InstructionProfiles {
  if (!isObject(raw) || !Array.isArray(raw.profiles) || raw.profiles.length > MAX_PROFILES) {
    throw new InstructionsError(`profiles must be a list of at most ${MAX_PROFILES} profiles`);
  }
  const profiles = raw.profiles.map((p, i) => parseProfile(p, `profiles[${i}]`));
  const names = new Set<string>();
  for (const p of profiles) {
    const key = p.name.toLowerCase();
    if (names.has(key)) throw new InstructionsError(`two profiles are named "${p.name}"`);
    names.add(key);
  }
  let active: string | null = null;
  if (raw.active !== null && raw.active !== undefined) {
    if (typeof raw.active !== "string" || !profiles.some((p) => p.name === raw.active)) throw new InstructionsError("the active profile must be one of the profiles");
    active = raw.active;
  }
  return { profiles, active };
}

export function parseSessionInstructions(raw: unknown): string {
  return text(raw ?? "", "the session instructions", MAX_SESSION_INSTRUCTIONS, true);
}
