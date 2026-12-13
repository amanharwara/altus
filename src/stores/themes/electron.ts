import Store from "electron-store";
import { type Theme, type ThemeStore, ThemeStoreDefaults } from "./common";

export const electronThemeStore = new Store<ThemeStore>({
  name: "themes",
  defaults: ThemeStoreDefaults(),
});

function isSameBuiltInTheme(existing: Theme, builtIn: Theme): boolean {
  if (existing.name !== builtIn.name) return false;
  if (Boolean(existing.customCSS) !== Boolean(builtIn.customCSS)) return false;
  if ((existing.css ?? "") !== (builtIn.css ?? "")) return false;
  if (builtIn.colors) {
    return (
      existing.colors?.bg === builtIn.colors.bg &&
      existing.colors?.fg === builtIn.colors.fg &&
      existing.colors?.ac === builtIn.colors.ac
    );
  }
  return existing.colors === undefined;
}

/**
 * Keep built-in WhatsApp themes in sync with the current defaults:
 * - Resets stale Altus 4.x built-in "Default"/"Dark" CSS or colors that break
 *   modern WhatsApp Web.
 * - Ensures newly added built-in themes (such as "Altus") are present for
 *   existing users without touching custom user themes.
 */
function syncBuiltInThemes() {
  const defaults = ThemeStoreDefaults().themes;
  const themes = electronThemeStore.get("themes");
  let changed = false;

  const builtInIds = new Set(defaults.map((d) => d.id));
  const cleaned = themes.map((theme) => {
    const builtIn = defaults.find((d) => d.id === theme.id);
    if (!builtIn) return theme;
    if (isSameBuiltInTheme(theme, builtIn)) return theme;
    changed = true;
    return {
      ...builtIn,
      ...(builtIn.colors ? { colors: { ...builtIn.colors } } : {}),
    };
  });

  const presentIds = new Set(cleaned.map((theme) => theme.id));
  const missingBuiltIns = defaults.filter((d) => !presentIds.has(d.id));

  if (missingBuiltIns.length > 0) {
    changed = true;
    const builtInList = cleaned.filter((theme) => builtInIds.has(theme.id));
    const customList = cleaned.filter((theme) => !builtInIds.has(theme.id));
    const mergedBuiltIns = defaults.map(
      (d) =>
        builtInList.find((theme) => theme.id === d.id) ?? {
          ...d,
          ...(d.colors ? { colors: { ...d.colors } } : {}),
        }
    );
    electronThemeStore.set("themes", [...mergedBuiltIns, ...customList]);
    return;
  }

  if (changed) electronThemeStore.set("themes", cleaned);
}

syncBuiltInThemes();
