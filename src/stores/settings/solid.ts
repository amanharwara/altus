import { createStore } from "solid-js/store";
import {
  SettingKey,
  SettingValue,
  Settings,
  getDefaultSettings,
} from "./common";
import { normalizeKeybindings } from "./keybindings";

const [settingsStore, updateSettingsStore] = createStore<Settings>(
  getDefaultSettings()
);

window.electronSettingsStore.getStore().then((store) => {
  updateSettingsStore({
    ...store,
    keybindings: {
      value: normalizeKeybindings(store.keybindings?.value),
    },
  });
});

export function getSettingValue<Key extends SettingKey>(
  key: Key
): SettingValue[Key] {
  const value = settingsStore[key].value;
  return value as SettingValue[Key];
}

export function setSettingValue<Key extends SettingKey>(
  key: Key,
  value: SettingValue[Key]
) {
  const plainValue =
    key === "keybindings"
      ? (normalizeKeybindings(value) as SettingValue[Key])
      : value;
  updateSettingsStore((prev) => ({ ...prev, [key]: { value: plainValue } }));
  // The main process enforces settings dependencies and returns the stored
  // settings, which may differ from the optimistic update above.
  window.electronSettingsStore
    .setSetting(key, plainValue)
    .then((stored) => {
      if (stored) {
        updateSettingsStore({
          ...stored,
          keybindings: {
            value: normalizeKeybindings(stored.keybindings?.value),
          },
        });
      }
    });
}

export function syncSettingFromMain<Key extends SettingKey>(
  key: Key,
  value: SettingValue[Key]
) {
  updateSettingsStore((prev) => ({ ...prev, [key]: { value } }));
}

export { settingsStore };
