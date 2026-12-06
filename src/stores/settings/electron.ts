import Store from "electron-store";
import { type Settings, getDefaultSettings } from "./common";
import { normalizeKeybindings } from "./keybindings";

export const electronSettingsStore = new Store<Settings>({
  name: "settings",
  defaults: getDefaultSettings(),
});

/**
 * Migrate the legacy "Prevent sending message on Enter" toggle into the
 * Send Message / Insert New Line keyboard shortcuts.
 */
function migratePreventEnterSetting() {
  const legacyStore = electronSettingsStore as unknown as Store<
    Settings & { preventEnter?: { value?: boolean } }
  >;

  const preventEnter = legacyStore.get("preventEnter");
  if (preventEnter === undefined) return;

  if (preventEnter?.value === true) {
    const existing = normalizeKeybindings(
      electronSettingsStore.get("keybindings")?.value
    );
    electronSettingsStore.set("keybindings", {
      value: {
        ...existing,
        sendMessage: "Ctrl+Return",
        insertNewLine: "Return",
      },
    });
  }

  legacyStore.delete("preventEnter");
}

migratePreventEnterSetting();

electronSettingsStore.onDidChange("customTitlebar", (newValue) => {
  console.log("customTitlebar changed to", newValue);
});
