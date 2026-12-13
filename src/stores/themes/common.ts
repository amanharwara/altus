import { getLuminance, mix, toHex } from "color2k";

export const BUILT_IN_APP_THEME_IDS = [
  "altus",
  "dark",
  "light",
  "system",
] as const;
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
  colors?: ThemeColors;
};

export const APP_THEMES: readonly AppThemeDefinition[] = [
  {
    id: "system",
    nameKey: "appThemeSystem",
    descriptionKey: "appThemeSystemDescription",
    windowBackground: "#080714",
  },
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
export const DEFAULT_SYSTEM_LIGHT_APP_THEME: BuiltInAppThemeId = "light";
export const DEFAULT_SYSTEM_DARK_APP_THEME: BuiltInAppThemeId = "altus";

export type SystemAppThemes = {
  light?: string;
  dark?: string;
};

export function isBuiltInAppTheme(id: string): id is BuiltInAppThemeId {
  return (BUILT_IN_APP_THEME_IDS as readonly string[]).includes(id);
}

export function resolveAppThemeId(
  id: string | undefined,
  prefersDark: boolean,
  systemThemes?: SystemAppThemes
): string {
  if (id === "system") {
    const target = prefersDark ? systemThemes?.dark : systemThemes?.light;
    if (target && target !== "system") return target;
    return prefersDark
      ? DEFAULT_SYSTEM_DARK_APP_THEME
      : DEFAULT_SYSTEM_LIGHT_APP_THEME;
  }
  return id ?? DEFAULT_APP_THEME;
}

export function getAppThemeDefinition(
  id: string | undefined
): AppThemeDefinition {
  return (
    APP_THEMES.find((theme) => theme.id === id) ??
    APP_THEMES.find((theme) => theme.id === DEFAULT_APP_THEME) ??
    APP_THEMES[0]
  );
}

function mixHex(base: string, target: string, weight: number): string {
  return toHex(mix(base, target, weight));
}

export function normalizeHexColor(hex: string): string | null {
  const cleaned = hex.trim().replace(/^#/, "");
  // Preserve support for hashless hex without accepting new color formats.
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleaned)) return null;
  return toHex(`#${cleaned}`);
}

export function getReadableForeground(
  backgroundColor: string | null | undefined
): "#ffffff" | "#1b173e" | null {
  if (!backgroundColor || !backgroundColor.trim()) return null;
  const trimmed = backgroundColor.trim();
  try {
    return getLuminance(normalizeHexColor(trimmed) ?? trimmed) >= 0.204
      ? "#1b173e"
      : "#ffffff";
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
  const isLight = getLuminance(bg) >= 0.25;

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
  customAppThemes: readonly CustomAppTheme[] = [],
  prefersDark = true,
  systemThemes?: SystemAppThemes
): string {
  const resolvedId = resolveAppThemeId(id, prefersDark, systemThemes);
  const custom = customAppThemes.find((theme) => theme.id === resolvedId);
  if (custom?.colors) {
    return deriveAppThemeVariables(custom.colors)["--color-altus-950"];
  }
  return getAppThemeDefinition(resolvedId).windowBackground;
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
