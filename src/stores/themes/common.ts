import { getLuminance } from "color2k";

export const BUILT_IN_APP_THEME_IDS = ["altus", "dark", "light"] as const;
export type BuiltInAppThemeId = (typeof BUILT_IN_APP_THEME_IDS)[number];
export type AppThemeId = string;

export type ThemeColors = {
  bg: string;
  fg: string;
  ac: string;
};

export type AppThemeColors = ThemeColors;

export type CustomAppTheme = {
  id: string;
  name: string;
  colors?: ThemeColors;
  css?: string;
};

export type AppThemeDefinition = {
  id: BuiltInAppThemeId;
  nameKey: string;
  descriptionKey: string;
  windowBackground: string;
  colors: ThemeColors;
};

export const APP_THEMES: readonly AppThemeDefinition[] = [
  {
    id: "altus",
    nameKey: "appThemeAltus",
    descriptionKey: "appThemeAltusDescription",
    windowBackground: "#080714",
    colors: { bg: "#0c0b1d", fg: "#ffffff", ac: "#0365db" },
  },
  {
    id: "dark",
    nameKey: "appThemeDark",
    descriptionKey: "appThemeDarkDescription",
    windowBackground: "#171717",
    colors: { bg: "#18181b", fg: "#ffffff", ac: "#2563eb" },
  },
  {
    id: "light",
    nameKey: "appThemeLight",
    descriptionKey: "appThemeLightDescription",
    windowBackground: "#e2e8f0",
    colors: { bg: "#f1f5f9", fg: "#1b173e", ac: "#0365db" },
  },
] as const;

export const DEFAULT_APP_THEME: BuiltInAppThemeId = "altus";

export function isBuiltInAppTheme(id: string): id is BuiltInAppThemeId {
  return (BUILT_IN_APP_THEME_IDS as readonly string[]).includes(id);
}

export function getAppThemeDefinition(
  id: string | undefined
): AppThemeDefinition {
  return APP_THEMES.find((theme) => theme.id === id) ?? APP_THEMES[0];
}

function parseHexColor(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return null;
}

function toHexColor([r, g, b]: [number, number, number]): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(base: string, target: string, weight: number): string {
  const c1 = parseHexColor(base);
  const c2 = parseHexColor(target);
  if (!c1 || !c2) return base;
  return toHexColor([
    c1[0] * (1 - weight) + c2[0] * weight,
    c1[1] * (1 - weight) + c2[1] * weight,
    c1[2] * (1 - weight) + c2[2] * weight,
  ]);
}

function relativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function normalizeHexColor(hex: string): string | null {
  const rgb = parseHexColor(hex);
  return rgb ? toHexColor(rgb) : null;
}

export function getReadableForeground(
  backgroundColor: string | null | undefined
): "#ffffff" | "#1b173e" | null {
  if (!backgroundColor || !backgroundColor.trim()) return null;
  const trimmed = backgroundColor.trim();
  const normalizedHex = normalizeHexColor(trimmed);
  if (normalizedHex) {
    return relativeLuminance(normalizedHex) >= 0.204 ? "#1b173e" : "#ffffff";
  }
  try {
    return getLuminance(trimmed) >= 0.204 ? "#1b173e" : "#ffffff";
  } catch {
    return null;
  }
}

export function deriveAppThemeVariables(
  colors: AppThemeColors
): Record<string, string> {
  const bg = normalizeHexColor(colors.bg) ?? "#0c0b1d";
  const fg = normalizeHexColor(colors.fg) ?? "#ffffff";
  const ac = normalizeHexColor(colors.ac) ?? "#0365db";
  const isLight = relativeLuminance(bg) >= 0.25;

  if (isLight) {
    return {
      "--color-altus-fg": fg,
      "--color-altus-100": mixHex(fg, bg, 0.08),
      "--color-altus-200": mixHex(fg, bg, 0.2),
      "--color-altus-300": mixHex(fg, bg, 0.34),
      "--color-altus-400": mixHex(fg, bg, 0.5),
      "--color-altus-500": mixHex(bg, "#000000", 0.2),
      "--color-altus-600": mixHex(bg, "#000000", 0.12),
      "--color-altus-700": mixHex(bg, "#000000", 0.06),
      "--color-altus-800": mixHex(bg, "#ffffff", 0.7),
      "--color-altus-900": bg,
      "--color-altus-950": mixHex(bg, "#000000", 0.08),
      "--color-brand-200": ac,
      "--color-brand-300": mixHex(ac, "#ffffff", 0.15),
      "--color-brand-400": mixHex(ac, "#ffffff", 0.28),
      "--color-brand-500": mixHex(ac, "#ffffff", 0.12),
      "--color-brand-600": ac,
    };
  }

  return {
    "--color-altus-fg": fg,
    "--color-altus-100": mixHex(fg, bg, 0.05),
    "--color-altus-200": mixHex(fg, bg, 0.16),
    "--color-altus-300": mixHex(fg, bg, 0.32),
    "--color-altus-400": mixHex(fg, bg, 0.48),
    "--color-altus-500": mixHex(bg, "#ffffff", 0.24),
    "--color-altus-600": mixHex(bg, "#ffffff", 0.16),
    "--color-altus-700": mixHex(bg, "#ffffff", 0.1),
    "--color-altus-800": mixHex(bg, "#ffffff", 0.05),
    "--color-altus-900": bg,
    "--color-altus-950": mixHex(bg, "#000000", 0.28),
    "--color-brand-200": mixHex(ac, "#ffffff", 0.65),
    "--color-brand-300": mixHex(ac, "#ffffff", 0.45),
    "--color-brand-400": mixHex(ac, "#ffffff", 0.25),
    "--color-brand-500": mixHex(ac, "#ffffff", 0.12),
    "--color-brand-600": ac,
  };
}

export function buildCustomAppThemeCSS(theme: CustomAppTheme): string {
  if (theme.colors) {
    const vars = deriveAppThemeVariables(theme.colors);
    const declarations = Object.entries(vars)
      .map(([key, value]) => `  ${key}: ${value};`)
      .join("\n");
    return `:root {\n${declarations}\n}`;
  }
  return theme.css ?? "";
}

export function getAppThemeWindowBackground(
  id: string | undefined,
  customAppThemes: readonly CustomAppTheme[] = []
): string {
  const custom = customAppThemes.find((theme) => theme.id === id);
  if (custom?.colors) {
    return deriveAppThemeVariables(custom.colors)["--color-altus-950"];
  }
  return getAppThemeDefinition(id).windowBackground;
}

export const BUILT_IN_WHATSAPP_THEME_IDS = ["default", "dark", "altus"] as const;

export function isBuiltInWhatsAppTheme(id: string): boolean {
  return (BUILT_IN_WHATSAPP_THEME_IDS as readonly string[]).includes(id);
}

export const ALTUS_WHATSAPP_THEME_COLORS = {
  bg: "#0e0d20",
  fg: "#eef1fa",
  ac: "#3a88d6",
} as const;

export type Theme = {
  id: string;
  name: string;
  css?: string;
  customCSS?: boolean;
  preset?: string;
  colors?: ThemeColors;
};

export type ThemeStore = {
  themes: Theme[];
  appThemes?: CustomAppTheme[];
};

export const ThemeStoreDefaults = (): ThemeStore => ({
  themes: [
    {
      id: "default",
      name: "Default",
      css: "",
    },
    {
      id: "dark",
      name: "Dark",
      css: "",
    },
    {
      id: "altus",
      name: "Altus",
      colors: { ...ALTUS_WHATSAPP_THEME_COLORS },
    },
  ],
  appThemes: [],
});

export type ElectronThemeStoreIpcApi = {
  getStore: () => Promise<ThemeStore>;
  setThemes: (themes: Theme[]) => Promise<void>;
  setAppThemes: (appThemes: CustomAppTheme[]) => Promise<void>;
};
