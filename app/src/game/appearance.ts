export const HAT_STYLES = ["No hat", "Crown", "Horns", "Halo", "Wizard Hat", "Santa Hat"] as const;
export const SANTA_HAT_INDEX = 5;
export const DEFAULT_HAT_INDEX = SANTA_HAT_INDEX;
export const SKIN_TONES = [
  { name: "Porcelain", color: "#f6d5bd" },
  { name: "Sand", color: "#e0a77a" },
  { name: "Honey", color: "#c98f62" },
  { name: "Copper", color: "#ac704b" },
  { name: "Umber", color: "#805032" },
  { name: "Ebony", color: "#4c3025" },
] as const;
export interface PlayerAppearance { hat: number; tone: number; base?: number; cape?: number; name?: string }
export const APPEARANCE_KEY = "ephirum.appearance.v1";
let sessionAppearance: PlayerAppearance | null = null;
export function readAppearance(): PlayerAppearance {
  if (sessionAppearance) return { ...sessionAppearance };
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(APPEARANCE_KEY) : null;
    const value = JSON.parse(raw ?? "null");
    if (value && Number.isInteger(value.hat) && value.hat >= 0 && value.hat < HAT_STYLES.length &&
      Number.isInteger(value.tone) && value.tone >= 0 && value.tone < SKIN_TONES.length) return { hat: value.hat, tone: value.tone, base: Number.isInteger(value.base) && value.base >= 0 && value.base < 6 ? value.base : 0, cape: Number.isInteger(value.cape) && value.cape >= 0 && value.cape < 7 ? value.cape : 0, name: typeof value.name === "string" ? value.name.trim().slice(0,24) || "YOU" : "YOU" };
  } catch { /* Storage may be unavailable. */ }
  return { hat: DEFAULT_HAT_INDEX, tone: 1, base: 0, cape: 0, name: "YOU" };
}
export function saveAppearance(value: PlayerAppearance): boolean {
  sessionAppearance = { ...value };
  try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(value)); return true; }
  catch { return false; }
}
