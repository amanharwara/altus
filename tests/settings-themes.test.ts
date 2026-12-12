import { beforeEach, expect, it, vi } from "vitest";
import { getDefaultSettings } from "../src/stores/settings/common";
import { getDefaultTab } from "../src/stores/tabs/common";
import {
  ThemeStoreDefaults,
  buildCustomAppThemeCSS,
  deriveAppThemeVariables,
  getAppThemeWindowBackground,
  getReadableForeground,
  normalizeHexColor,
  resolveAppThemeId,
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
  expect(normalizeHexColor("red")).toBeNull();
  expect(normalizeHexColor("#abcd")).toBeNull();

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

it("derives dark and light app surfaces and accent shades", () => {
  const dark = deriveAppThemeVariables({ bg: "#101010", fg: "#ffffff", ac: "#0000ff" });
  expect(dark["--color-altus-700"]).toBe("#282828");
  expect(dark["--color-altus-950"]).toBe("#0c0c0c");
  expect(dark["--color-brand-400"]).toBe("#4040ff");

  const light = deriveAppThemeVariables({ bg: "#eeeeee", fg: "#111111", ac: "#0000ff" });
  expect(light["--color-altus-700"]).toBe("#e0e0e0");
  expect(light["--color-altus-800"]).toBe("#fafafa");
  expect(light["--color-brand-200"]).toBe("#0000ff");
});

it("resolves system app theme and window background from OS color scheme", () => {
  expect(resolveAppThemeId("system", true)).toBe("altus");
  expect(resolveAppThemeId("system", false)).toBe("light");
  expect(resolveAppThemeId("system", true, { light: "light", dark: "dark" })).toBe("dark");
  expect(resolveAppThemeId("system", false, { light: "custom-light", dark: "dark" })).toBe("custom-light");
  expect(resolveAppThemeId("system", true, { light: "system", dark: "system" })).toBe("altus");
  expect(resolveAppThemeId("dark", false)).toBe("dark");
  expect(getAppThemeWindowBackground("system", [], true)).toBe("#080714");
  expect(getAppThemeWindowBackground("system", [], true, { dark: "dark" })).toBe("#171717");
  expect(getAppThemeWindowBackground("system", [], false)).toBe("#e2e8f0");
});
