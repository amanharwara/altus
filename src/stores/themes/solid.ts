import { createStore, unwrap } from "solid-js/store";
import {
  ThemeStoreDefaults,
  type ThemeStore,
  type Theme,
  type CustomAppTheme,
} from "./common";
import { createEffect, createSignal } from "solid-js";

const [themeStore, updateThemeStore] = createStore<ThemeStore>(
  ThemeStoreDefaults()
);
const [previewAppTheme, setPreviewAppTheme] =
  createSignal<CustomAppTheme | null>(null);

window.electronThemeStore.getStore().then((store) => {
  updateThemeStore({
    themes: store.themes ?? ThemeStoreDefaults().themes,
    appThemes: store.appThemes ?? [],
  });
});

createEffect(() => {
  const themes = unwrap(themeStore.themes);
  window.electronThemeStore.setThemes(themes);
});

createEffect(() => {
  const appThemes = unwrap(themeStore.appThemes ?? []);
  window.electronThemeStore.setAppThemes(appThemes);
});

export function addTheme(theme: Theme) {
  updateThemeStore("themes", (themes) => [...themes, theme]);
}

export function updateTheme(theme: Theme) {
  updateThemeStore("themes", (themes) =>
    themes.map((t) => (t.id === theme.id ? theme : t))
  );
}

export function upsertTheme(theme: Theme) {
  updateThemeStore("themes", (themes) => {
    const existingTheme = themes.find((t) => t.id === theme.id);
    if (existingTheme) {
      return themes.map((t) => (t.id === theme.id ? theme : t));
    } else {
      return [...themes, theme];
    }
  });
}

export function removeTheme(theme: Theme) {
  updateThemeStore("themes", (themes) =>
    themes.filter((t) => t.id !== theme.id)
  );
}

export function upsertAppTheme(appTheme: CustomAppTheme) {
  updateThemeStore("appThemes", (appThemes = []) => {
    const existing = appThemes.find((t) => t.id === appTheme.id);
    if (existing) {
      return appThemes.map((t) => (t.id === appTheme.id ? appTheme : t));
    }
    return [...appThemes, appTheme];
  });
}

export function removeAppTheme(appTheme: CustomAppTheme) {
  updateThemeStore("appThemes", (appThemes = []) =>
    appThemes.filter((t) => t.id !== appTheme.id)
  );
}

export { themeStore, previewAppTheme, setPreviewAppTheme };
