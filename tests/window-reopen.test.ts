import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  const windows: BrowserWindow[] = [];
  class BrowserWindow extends EventEmitter {
    static getAllWindows = () => windows;
    static getFocusedWindow = () => null;
    private destroyed = false;
    private contents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      send: vi.fn(),
    });
    // Like Electron, every use of a closed window throws.
    private live<T>(value: T): T {
      if (this.destroyed) throw new TypeError("Object has been destroyed");
      return value;
    }
    get webContents() {
      return this.live(this.contents);
    }
    loadFile = vi.fn();
    setAutoHideMenuBar = vi.fn(() => this.live(undefined));
    setMenuBarVisibility = vi.fn(() => this.live(undefined));
    setBackgroundColor = vi.fn(() => this.live(undefined));
    setOverlayIcon = vi.fn(() => this.live(undefined));
    isMinimized = vi.fn(() => this.live(false));
    restore = vi.fn(() => this.live(undefined));
    show = vi.fn(() => this.live(undefined));
    focus = vi.fn(() => this.live(undefined));
    constructor() {
      super();
      windows.push(this);
    }
    close() {
      this.emit("close", { preventDefault: vi.fn() });
      this.destroyed = true;
      windows.splice(windows.indexOf(this), 1);
      this.emit("closed");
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
      quit: vi.fn(),
    }),
    ipcMain: Object.assign(new EventEmitter(), { handle: vi.fn() }),
    Menu: { buildFromTemplate: vi.fn(), setApplicationMenu: vi.fn() },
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
    constructor({ defaults }: { defaults: Record<string, unknown> }) {
      this.store = { ...defaults };
      if ("trayIcon" in defaults) this.store.trayIcon = { value: false };
    }
    get(key: string) {
      return this.store[key];
    }
    set(key: string, value: unknown) {
      this.store[key] = value;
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

async function startAndClose() {
  const { app, BrowserWindow, ipcMain } = await import("electron");
  app.removeAllListeners();
  ipcMain.removeAllListeners();
  BrowserWindow.getAllWindows().length = 0;
  const { electronI18N } = await import("../src/i18n/electron");
  vi.spyOn(electronI18N, "loadLanguage").mockResolvedValue({});
  await import("../src/main");
  app.emit("ready");
  await new Promise((resolve) => setTimeout(resolve, 0));
  BrowserWindow.getAllWindows()[0].close();
  expect(BrowserWindow.getAllWindows()).toHaveLength(0);
  return { app, BrowserWindow, ipcMain, electronI18N };
}

it("sends webview events to the window reopened from the dock", async () => {
  const { app, BrowserWindow, ipcMain } = await startAndClose();
  app.emit("activate");
  const [window] = BrowserWindow.getAllWindows();

  const detail = { messageCount: 1, tabId: "tab" };
  ipcMain.emit("message-count", {}, detail);
  expect(window.webContents.send).toHaveBeenCalledWith("message-count", detail);

  ipcMain.emit("notification-click", {}, "tab");
  expect(window.show).toHaveBeenCalled();
  expect(window.webContents.send).toHaveBeenCalledWith("notification-click", "tab");
});

it("updates the reopened window when a setting changes", async () => {
  const { app, BrowserWindow, ipcMain } = await startAndClose();
  app.emit("activate");
  const [window] = BrowserWindow.getAllWindows();
  const setSetting = vi.mocked(ipcMain.handle).mock.calls.find(
    ([channel]) => channel === "settings-store-set"
  )![1];

  setSetting({} as Electron.IpcMainInvokeEvent, "appTheme", "dark");
  expect(window.setBackgroundColor).toHaveBeenCalled();
  expect(window.webContents.send).toHaveBeenCalledWith("reload-custom-title-bar");
});

it("ignores late events and language changes while no window is open", async () => {
  const { ipcMain, electronI18N } = await startAndClose();
  expect(() => {
    ipcMain.emit("message-count", {}, { messageCount: 1, tabId: "tab" });
    ipcMain.emit("notification-click", {}, "tab");
    electronI18N.onLanguageLoaded();
  }).not.toThrow();
});
