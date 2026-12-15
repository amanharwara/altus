import "@testing-library/jest-dom/vitest";
import { cleanup } from "@solidjs/testing-library";
import { afterEach, beforeEach, vi } from "vitest";
import { getDefaultSettings } from "../src/stores/settings/common";
import { TabStoreDefaults } from "../src/stores/tabs/common";
import { ThemeStoreDefaults } from "../src/stores/themes/common";
import { ScriptStoreDefaults } from "../src/stores/scripts/common";
import type { ElectronIPCHandlers } from "../src/ipcHandlersType";

// Install before importing any renderer store: these modules hydrate at import time.
export function installBridge() {
  const listeners = new Map<keyof ElectronIPCHandlers, Set<(...args: unknown[]) => void>>();
  const names: (keyof ElectronIPCHandlers)[] = [
    "onOpenSettings", "onEditActiveTab", "onCloseActiveTab", "onOpenTabDevTools",
    "onAddNewTab", "onRestoreTab", "onNextTab", "onPreviousTab", "onFirstTab",
    "onLastTab", "onOpenWhatsappLink", "onReloadCustomTitleBar",
    "onReloadTranslations", "onNewChat", "onOpenThemeManager", "onAppThemeChanged",
    "onTranslucentUIChanged", "onOpenScriptsManager", "onRunScript", "onMessageCount",
    "onNotificationClick",
  ];
  const listenersByName = Object.fromEntries(names.map((name) => [name, vi.fn((callback) => {
    const callbacks = listeners.get(name) ?? new Set();
    callbacks.add(callback);
    listeners.set(name, callbacks);
    return () => callbacks.delete(callback);
  })]));
  const whatsappLinksReady = vi.fn();
  const handlers = { ...listenersByName, whatsappLinksReady } as unknown as ElectronIPCHandlers;
  Object.assign(window, {
    altusStorage: {
      stats: vi.fn(async () => ({
        profileBytes: 2000000, cacheBytes: 500000, appBytes: 400000,
        sessions: [
          { name: "Work", closed: true, bytes: 800000 },
          { name: "Personal", closed: false, bytes: 300000 },
        ],
      })),
      clearCache: vi.fn(async () => undefined),
      reset: vi.fn(async () => undefined),
    },
    electronTabStore: { getStore: vi.fn(async () => TabStoreDefaults()), set: vi.fn(async () => undefined) },
    electronSettingsStore: { getStore: vi.fn(async () => getDefaultSettings()), setSetting: vi.fn(async () => undefined), chooseTrayIcon: vi.fn(async () => null) },
    electronThemeStore: {
      getStore: vi.fn(async () => ThemeStoreDefaults()),
      setThemes: vi.fn(async () => undefined),
      setAppThemes: vi.fn(async () => undefined),
    },
    electronScriptStore: { getStore: vi.fn(async () => ScriptStoreDefaults()), setScripts: vi.fn(async () => undefined) },
    electronIPCHandlers: handlers,
    i18n: { getTranslations: vi.fn(async () => ({ current: {}, fallback: {} })), keyMissing: vi.fn(async () => undefined) },
    showMessageBox: vi.fn(async () => ({ response: 0, checkboxChecked: false })),
    getAppMenu: vi.fn(async () => []),
    clickMenuItem: vi.fn(async () => undefined),
    platform: "linux",
  });
  return {
    whatsappLinksReady,
    emit(name: keyof ElectronIPCHandlers, ...args: unknown[]) {
      listeners.get(name)?.forEach((callback) => callback(...args));
    },
    listenerCount() {
      return [...listeners.values()].reduce((count, callbacks) => count + callbacks.size, 0);
    },
  };
}

beforeEach(() => {
  installBridge();
  // Kobalte restores scroll position when its dialog scroll lock is released.
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
