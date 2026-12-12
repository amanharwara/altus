import { beforeEach, expect, it, vi } from "vitest";
import { getDefaultSettings } from "../src/stores/settings/common";
import { getDefaultTab } from "../src/stores/tabs/common";
import {
  ALTUS_WHATSAPP_THEME_COLORS,
  ThemeStoreDefaults,
  buildCustomAppThemeCSS,
  buildWhatsAppThemeColorsCSS,
  deriveAppThemeVariables,
  getReadableForeground,
  normalizeHexColor,
} from "../src/stores/themes/common";

beforeEach(() => vi.resetModules());

it("default factories do not share mutable settings, tabs or themes", () => {
  const settings = getDefaultSettings();
  settings.trayIcon.value = false;
  expect(getDefaultSettings().trayIcon.value).toBe(true);
  const themes = ThemeStoreDefaults();
  themes.themes[0].name = "Changed";
  expect(ThemeStoreDefaults().themes[0].name).toBe("Default");
  const first = getDefaultTab();
  const second = getDefaultTab();
  expect(first.id).not.toBe(second.id);
  first.config.sound = false;
  expect(second.config.sound).toBe(true);
});

it("hydrates settings and synchronizes edits without overwriting other values", async () => {
  const saved = getDefaultSettings();
  saved.language.value = "es";
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(saved);
  const { getSettingValue, setSettingValue } = await import("../src/stores/settings/solid");
  expect(getSettingValue("language")).toBe("es");
  setSettingValue("tabBarPosition", "bottom");
  expect(getSettingValue("tabBarPosition")).toBe("bottom");
  expect(getSettingValue("language")).toBe("es");
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledExactlyOnceWith("tabBarPosition", "bottom");
});

it("defaults to showing tab buttons for settings saved before the toggle existed", async () => {
  const saved: Partial<ReturnType<typeof getDefaultSettings>> = getDefaultSettings();
  delete saved.tabButtons;
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(saved as ReturnType<typeof getDefaultSettings>);
  const { getSettingValue } = await import("../src/stores/settings/solid");
  expect(getSettingValue("tabButtons")).toBe(true);
});

it("restores hidden tab buttons from saved settings", async () => {
  const saved = getDefaultSettings();
  saved.tabButtons.value = false;
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(saved);
  const { getSettingValue } = await import("../src/stores/settings/solid");
  expect(getSettingValue("tabButtons")).toBe(false);
});

it("defaults appTheme to altus for older settings and persists updates", async () => {
  const saved: Partial<ReturnType<typeof getDefaultSettings>> = getDefaultSettings();
  delete saved.appTheme;
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(saved as ReturnType<typeof getDefaultSettings>);
  const { getSettingValue, setSettingValue } = await import("../src/stores/settings/solid");
  expect(getSettingValue("appTheme")).toBe("altus");
  setSettingValue("appTheme", "light");
  expect(getSettingValue("appTheme")).toBe("light");
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledExactlyOnceWith("appTheme", "light");
});

it("hydrates, adds, updates, upserts and removes themes while preserving built-ins", async () => {
  const custom = { id: "custom", name: "Custom", css: "body { color: red }" };
  vi.mocked(window.electronThemeStore.getStore).mockResolvedValue({ themes: [...ThemeStoreDefaults().themes, custom] });
  const store = await import("../src/stores/themes/solid");
  expect(store.themeStore.themes).toHaveLength(4);
  store.updateTheme({ ...custom, name: "Updated" });
  expect(store.themeStore.themes[3].name).toBe("Updated");
  store.upsertTheme({ ...custom, name: "Replaced" });
  expect(store.themeStore.themes).toHaveLength(4);
  const another = { id: "another", name: "Another" };
  store.upsertTheme(another);
  store.addTheme({ id: "third", name: "Third" });
  expect(store.themeStore.themes).toHaveLength(6);
  store.removeTheme(custom);
  expect(store.themeStore.themes.map(t => t.id)).toEqual(["default", "dark", "altus", "another", "third"]);
  expect(window.electronThemeStore.setThemes).toHaveBeenLastCalledWith(expect.arrayContaining([another]));
});

it("normalizes hashless, shorthand, and whitespace hex inputs into canonical #rrggbb CSS variables", () => {
  expect(normalizeHexColor("0c0b1d")).toBe("#0c0b1d");
  expect(normalizeHexColor(" #AbC ")).toBe("#aabbcc");
  expect(normalizeHexColor("fff")).toBe("#ffffff");
  expect(normalizeHexColor("not-a-color")).toBeNull();

  const hashlessVars = deriveAppThemeVariables({
    bg: "0c0b1d",
    fg: "ffffff",
    ac: "0365db",
  });
  expect(hashlessVars["--color-altus-900"]).toBe("#0c0b1d");
  expect(hashlessVars["--color-altus-fg"]).toBe("#ffffff");
  expect(hashlessVars["--color-brand-600"]).toBe("#0365db");
  for (const value of Object.values(hashlessVars)) {
    expect(value).toMatch(/^#[0-9a-f]{6}$/);
  }

  const shorthandVars = deriveAppThemeVariables({
    bg: " 123 ",
    fg: "#FFF",
    ac: "06d",
  });
  expect(shorthandVars["--color-altus-900"]).toBe("#112233");
  expect(shorthandVars["--color-altus-fg"]).toBe("#ffffff");
  expect(shorthandVars["--color-brand-600"]).toBe("#0066dd");

  const css = buildCustomAppThemeCSS({
    id: "custom-1",
    name: "Custom",
    colors: { bg: "0c0b1d", fg: "fff", ac: "0365db" },
  });
  expect(css).toContain("--color-altus-900: #0c0b1d;");
  expect(css).toContain("--color-altus-fg: #ffffff;");
  expect(css).toContain("--color-brand-600: #0365db;");
});

it("chooses a readable foreground color for dark and light custom backgrounds", () => {
  expect(getReadableForeground("#18181b")).toBe("#ffffff");
  expect(getReadableForeground("18181b")).toBe("#ffffff");
  expect(getReadableForeground("#f8fafc")).toBe("#1b173e");
  expect(getReadableForeground("fff")).toBe("#1b173e");
  expect(getReadableForeground("navy")).toBe("#ffffff");
  expect(getReadableForeground("rgb(255, 255, 200)")).toBe("#1b173e");
  expect(getReadableForeground(null)).toBeNull();
  expect(getReadableForeground("")).toBeNull();
});

it("generates modern WDS and legacy WhatsApp theme CSS variables with RGB triplets", () => {
  const css = buildWhatsAppThemeColorsCSS(ALTUS_WHATSAPP_THEME_COLORS);
  expect(css).toContain("body.custom .color-refresh");
  expect(css).toContain("--WDS-surface-default: #0e0d20 !important;");
  expect(css).toContain("--WDS-surface-default-RGB: 14, 13, 32 !important;");
  expect(css).toContain("--WDS-accent: #3a88d6 !important;");
  expect(css).toContain("--WDS-accent-RGB: 58, 136, 214 !important;");
  expect(css).toContain("--WDS-systems-bubble-surface-outgoing:");
  expect(css).toContain("--background-default: #0e0d20 !important;");
});
