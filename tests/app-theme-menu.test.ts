import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MenuItemConstructorOptions } from "electron";

const storeState = vi.hoisted(() => ({
  appTheme: "altus",
  appThemes: [
    {
      id: "ocean",
      name: "Ocean",
      colors: { bg: "#0c1418", fg: "#eefaf5", ac: "#10b981" },
    },
  ],
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  const windows: BrowserWindow[] = [];
  class BrowserWindow extends EventEmitter {
    static getAllWindows = () => windows;
    static getFocusedWindow = () => windows[0] ?? null;
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      send: vi.fn(),
    });
    loadFile = vi.fn();
    setAutoHideMenuBar = vi.fn();
    setMenuBarVisibility = vi.fn();
    setBackgroundColor = vi.fn();
    isMinimized = vi.fn(() => false);
    restore = vi.fn();
    show = vi.fn();
    focus = vi.fn();
    constructor() {
      super();
      windows.push(this);
    }
  }
  return {
    BrowserWindow,
    app: Object.assign(new EventEmitter(), {
      userAgentFallback: "",
      getVersion: () => "test",
      getPath: () => __dirname,
      requestSingleInstanceLock: () => true,
      setAppUserModelId: vi.fn(),
    }),
    ipcMain: Object.assign(new EventEmitter(), { handle: vi.fn() }),
    Menu: {
      buildFromTemplate: vi.fn((template: MenuItemConstructorOptions[]) => ({
        template,
      })),
      setApplicationMenu: vi.fn(),
    },
    nativeImage: { createFromPath: vi.fn() },
    nativeTheme: Object.assign(new EventEmitter(), {
      shouldUseDarkColors: true,
    }),
    clipboard: {},
    dialog: {},
    MenuItem: {},
    session: {},
    shell: {},
    Tray: {},
  };
});

vi.mock("electron-store", () => ({
  default: class {
    store: Record<string, unknown>;
    constructor({ name, defaults }: { name?: string; defaults: Record<string, unknown> }) {
      this.store = { ...defaults };
      if (name === "settings") {
        this.store.trayIcon = { value: false };
        this.store.appTheme = { value: storeState.appTheme };
      }
      if (name === "themes") {
        this.store.appThemes = storeState.appThemes;
      }
    }
    get(key: string) {
      return this.store[key];
    }
    set(key: string, value: unknown) {
      this.store[key] = value;
    }
    delete(key: string) {
      delete this.store[key];
    }
    onDidChange = vi.fn();
  },
}));
vi.mock("auto-launch", () => ({ default: class { disable = vi.fn(); } }));
vi.mock("electron-context-menu", () => ({ default: vi.fn() }));
vi.mock("electron-dl", () => ({ default: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("MAIN_WINDOW_VITE_DEV_SERVER_URL", undefined);
  vi.stubGlobal("MAIN_WINDOW_VITE_NAME", "main_window");
  vi.stubEnv("DEV", false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function getAppThemeSubmenu(activeAppTheme: string) {
  storeState.appTheme = activeAppTheme;
  const { app, BrowserWindow, Menu, ipcMain } = await import("electron");
  app.removeAllListeners();
  ipcMain.removeAllListeners();
  BrowserWindow.getAllWindows().length = 0;

  const { electronI18N } = await import("../src/i18n/electron");
  vi.spyOn(electronI18N, "loadLanguage").mockResolvedValue({});

  await import("../src/main");
  app.emit("ready");
  await new Promise((resolve) => setTimeout(resolve, 0));

  const lastBuildCall = vi.mocked(Menu.buildFromTemplate).mock.calls.at(-1);
  if (!lastBuildCall) throw new Error("Menu.buildFromTemplate was not called");
  const template = lastBuildCall[0];
  const themesMenu = template.find((item) => item.label === "Themes");
  const themesSubmenu = (themesMenu?.submenu ?? []) as MenuItemConstructorOptions[];
  const appThemeMenu = themesSubmenu.find((item) => item.label === "appTheme");
  return (appThemeMenu?.submenu ?? []) as MenuItemConstructorOptions[];
}

/**
 * Electron groups contiguous `type: "radio"` items into independent radio groups
 * separated by non-radio items (such as `type: "separator"`), and on menu open
 * ensures every radio group has a checked item.
 */
function countElectronRadioGroups(items: MenuItemConstructorOptions[]) {
  let groups = 0;
  let inRadioGroup = false;
  for (const item of items) {
    if (item.type === "radio") {
      if (!inRadioGroup) {
        groups += 1;
        inRadioGroup = true;
      }
    } else {
      inRadioGroup = false;
    }
  }
  return groups;
}

it.each(["system", "altus", "ocean"])(
  "keeps built-in and custom app themes in one mutually exclusive radio group when %s is active",
  async (activeId) => {
    const submenu = await getAppThemeSubmenu(activeId);
    expect(submenu.map((item) => item.id)).toEqual([
      "app-theme-system",
      "app-theme-altus",
      "app-theme-dark",
      "app-theme-light",
      "app-theme-ocean",
    ]);
    expect(submenu.every((item) => item.type === "radio")).toBe(true);
    expect(countElectronRadioGroups(submenu)).toBe(1);
    expect(submenu.filter((item) => item.checked).map((item) => item.id)).toEqual([
      `app-theme-${activeId}`,
    ]);
  }
);
