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

export function hexToRgbTriplet(hex: string): string {
  const rgb = parseHexColor(hex);
  if (!rgb) return "14, 13, 32";
  return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
}

export function buildWhatsAppThemeColorsCSS(colors: ThemeColors): string {
  const bg = normalizeHexColor(colors.bg) ?? ALTUS_WHATSAPP_THEME_COLORS.bg;
  const fg = normalizeHexColor(colors.fg) ?? ALTUS_WHATSAPP_THEME_COLORS.fg;
  const ac = normalizeHexColor(colors.ac) ?? ALTUS_WHATSAPP_THEME_COLORS.ac;
  const isLight = relativeLuminance(bg) >= 0.25;
  const mixDir = isLight ? "#000000" : "#ffffff";
  const mixOpp = isLight ? "#ffffff" : "#000000";

  const bgDeep = isLight ? mixHex(bg, "#000000", 0.05) : mixHex(bg, "#000000", 0.24);
  const surfaceEmphasized = isLight ? mixHex(bg, "#ffffff", 0.55) : mixHex(bg, "#ffffff", 0.06);
  const surfaceElevated = isLight ? mixHex(bg, "#ffffff", 0.78) : mixHex(bg, "#ffffff", 0.11);
  const surfaceHover = isLight ? mixHex(bg, "#000000", 0.06) : mixHex(bg, "#ffffff", 0.09);
  const bubbleIncoming = isLight ? mixHex(bg, "#ffffff", 0.85) : mixHex(bg, "#ffffff", 0.09);
  const bubbleOutgoing = isLight ? mixHex(ac, "#ffffff", 0.78) : mixHex(ac, bg, 0.7);
  const contentSecondary = mixHex(fg, bg, 0.35);
  const contentDisabled = mixHex(fg, bg, 0.55);
  const contentOnAccent = relativeLuminance(ac) >= 0.204 ? "#1b173e" : "#ffffff";
  const accentEmphasized = mixHex(ac, "#ffffff", 0.18);
  const accentDeemphasized = isLight ? mixHex(ac, "#ffffff", 0.82) : mixHex(ac, bg, 0.78);
  const divider = mixHex(bg, mixDir, 0.13);

  const wdsToken = (name: string, hex: string) => {
    const rgb = hexToRgbTriplet(hex);
    return [
      `  --WDS-${name}: ${hex} !important;`,
      `  --WDS-${name}-RGB: ${rgb} !important;`,
      `  --WDS-${name}-rgb: ${rgb} !important;`,
    ].join("\n");
  };

  return `
:root:has(> body.custom),
body.custom,
body.custom.dark,
body.custom .color-refresh,
body.custom.color-refresh,
body.custom .app-wrapper-web,
body.custom.dark .app-wrapper-web {
  --bg: ${bg};
  --fg: ${fg};
  --ac: ${ac};
  --border: ${divider};

  /* Modern WhatsApp Web (WDS) tokens */
${wdsToken("accent", ac)}
${wdsToken("accent-emphasized", accentEmphasized)}
${wdsToken("accent-deemphasized", accentDeemphasized)}
${wdsToken("persistent-always-branded", ac)}
${wdsToken("content-default", fg)}
${wdsToken("content-deemphasized", contentSecondary)}
${wdsToken("content-disabled", contentDisabled)}
${wdsToken("content-on-accent", contentOnAccent)}
${wdsToken("content-action-default", ac)}
${wdsToken("content-action-emphasized", accentEmphasized)}
${wdsToken("content-external-link", accentEmphasized)}
${wdsToken("content-read", accentEmphasized)}
${wdsToken("content-inverse", bgDeep)}
${wdsToken("background-wash-inset", bgDeep)}
${wdsToken("background-wash-plain", bgDeep)}
${wdsToken("background-elevated-wash-plain", bgDeep)}
${wdsToken("background-elevated-wash-inset", bgDeep)}
${wdsToken("modal-backdrop-solid", bgDeep)}
${wdsToken("app-wash", bgDeep)}
${wdsToken("surface-default", bg)}
${wdsToken("surface-emphasized", surfaceEmphasized)}
${wdsToken("surface-elevated-default", surfaceElevated)}
${wdsToken("surface-elevated-emphasized", surfaceHover)}
${wdsToken("surface-highlight", surfaceHover)}
${wdsToken("surface-pressed", surfaceHover)}
${wdsToken("surface-inverse", fg)}
${wdsToken("lines-divider", divider)}
${wdsToken("lines-outline-default", divider)}
${wdsToken("lines-outline-deemphasized", divider)}
${wdsToken("components-surface-nav-bar", surfaceEmphasized)}
${wdsToken("systems-chat-background-wallpaper", bgDeep)}
${wdsToken("systems-chat-foreground-wallpaper", surfaceEmphasized)}
${wdsToken("systems-chat-surface-composer", surfaceEmphasized)}
${wdsToken("systems-chat-surface-tray", surfaceEmphasized)}
${wdsToken("systems-bubble-surface-incoming", bubbleIncoming)}
${wdsToken("systems-bubble-surface-outgoing", bubbleOutgoing)}
${wdsToken("systems-bubble-surface-overlay", surfaceElevated)}
${wdsToken("systems-bubble-surface-system", surfaceEmphasized)}
${wdsToken("systems-bubble-content-deemphasized", contentSecondary)}

  /* Legacy WhatsApp Web CSS variables */
  --app-background: ${bgDeep} !important;
  --navbar-background: ${surfaceEmphasized} !important;
  --navbar-border: ${divider} !important;
  --conversation-header-border: ${divider} !important;
  --border-list: ${divider} !important;
  --intro-background: ${bg} !important;
  --startup-background: ${bgDeep} !important;
  --status-background: ${bg} !important;
  --conversation-panel-background: ${bgDeep} !important;
  --background-default: ${bg} !important;
  --background-default-active: ${surfaceHover} !important;
  --background-default-hover: ${surfaceHover} !important;
  --background-lighter: ${surfaceEmphasized} !important;
  --background-lighter-active: ${surfaceElevated} !important;
  --background-lighter-hover: ${surfaceElevated} !important;
  --incoming-background: ${bubbleIncoming} !important;
  --incoming-background-deeper: ${surfaceEmphasized} !important;
  --outgoing-background: ${bubbleOutgoing} !important;
  --outgoing-background-deeper: ${mixHex(bubbleOutgoing, mixOpp, 0.12)} !important;
  --system-message-background: ${surfaceEmphasized} !important;
  --notification-e2e-background: ${surfaceEmphasized} !important;
  --notification-non-e2e-background: ${surfaceEmphasized} !important;
  --dropdown-background: ${surfaceElevated} !important;
  --dropdown-background-hover: ${surfaceHover} !important;
  --panel-header-background: ${surfaceEmphasized} !important;
  --panel-background-colored: ${surfaceEmphasized} !important;
  --filters-container-background: ${bg} !important;
  --filters-item-background: ${surfaceEmphasized} !important;
  --filters-item-active-background: ${accentDeemphasized} !important;
  --search-container-background: ${bg} !important;
  --search-input-container-background: ${bg} !important;
  --search-input-container-background-active: ${bg} !important;
  --search-input-background: ${surfaceEmphasized} !important;
  --compose-input-background: ${surfaceElevated} !important;
  --compose-input-border: ${divider} !important;
  --rich-text-panel-background: ${surfaceEmphasized} !important;
  --drawer-background: ${bg} !important;
  --drawer-section-background: ${bg} !important;
  --avatar-placeholder-background: ${surfaceElevated} !important;
  --butterbar-update-background: ${surfaceEmphasized} !important;
  --butterbar-update-icon: ${ac} !important;
  --drawer-background-deep: ${bgDeep} !important;
  --modal-background: ${surfaceElevated} !important;
  --modal-backdrop: color-mix(in srgb, ${bgDeep}, transparent 15%) !important;
  --icon-ack: ${accentEmphasized} !important;
  --checkbox-background: ${ac} !important;
  --app-background-stripe: ${ac} !important;
  --primary: ${fg} !important;
  --primary-strong: ${fg} !important;
  --message-primary: ${fg} !important;
  --secondary: ${contentSecondary} !important;
  --secondary-stronger: ${fg} !important;
  --chat-meta: ${contentSecondary} !important;
  --panel-header-icon: ${ac} !important;
  --archived-chat-marker: ${contentSecondary} !important;
  --text-secondary-emphasized: ${contentSecondary} !important;
  --filters-item-color: ${contentSecondary} !important;
  --icon: ${contentSecondary} !important;
  --icon-strong: ${fg} !important;
  --filters-item-active-color: ${fg} !important;
  --archived-chat-marker-background: ${surfaceEmphasized} !important;
  --archived-chat-marker-border: ${divider} !important;
  --round-icon-background: ${ac} !important;
  --teal: ${ac} !important;
}

@media (min-width: 1441px) {
  body.custom #app > div > [tabindex],
  body.custom [data-animate-status-v3-modal-background] > div:first-child {
    border: 1px solid ${divider};
    border-radius: 4px;
  }
}
`;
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
