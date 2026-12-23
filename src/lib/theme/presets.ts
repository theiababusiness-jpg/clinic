export interface BrandPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  /** Base brand color (hex). Foreground/background derived in CSS. */
  color: string;
}

export const BRAND_PRESETS: BrandPreset[] = [
  { id: "teal", nameAr: "فيروزي طبي", nameEn: "Medical Teal", color: "#0f766e" },
  { id: "blue", nameAr: "أزرق مؤسسي", nameEn: "Institutional Blue", color: "#1d4ed8" },
  { id: "emerald", nameAr: "أخضر زمردي", nameEn: "Emerald", color: "#047857" },
  { id: "violet", nameAr: "بنفسجي هادئ", nameEn: "Calm Violet", color: "#7c3aed" },
  { id: "rose", nameAr: "وردي دافئ", nameEn: "Warm Rose", color: "#be123c" },
  { id: "amber", nameAr: "عنبري ذهبي", nameEn: "Golden Amber", color: "#b45309" },
  { id: "slate", nameAr: "رمادي محايد", nameEn: "Neutral Slate", color: "#475569" },
  { id: "cyan", nameAr: "سماوي منعش", nameEn: "Fresh Cyan", color: "#0e7490" },
];

export function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

/** Relative luminance (WCAG) for a #RRGGBB color. */
export function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** White text on the brand must keep WCAG AA (>= 4.5:1) for primary buttons. */
export function brandMeetsAa(hex: string): boolean {
  if (!isValidHexColor(hex)) return false;
  return contrastRatio(hex, "#ffffff") >= 4.5;
}

export function normalizeBrandColor(hex: string): string {
  return hex.toLowerCase();
}
