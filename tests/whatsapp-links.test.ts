import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  const windows: BrowserWindow[] = [];
  class BrowserWindow extends EventEmitter {
    static getAllWindows = () => windows;
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      send: vi.fn(),
    });
    loadFile = vi.fn();
    setAutoHideMenuBar = vi.fn();
    setMenuBarVisibility = vi.fn();
    isMinimized = vi.fn(() => true);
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

async function startMain(argv: string[]) {
  const { app, BrowserWindow, ipcMain } = await import("electron");
  app.removeAllListeners();
  ipcMain.removeAllListeners();
  BrowserWindow.getAllWindows().length = 0;
  const { electronI18N } = await import("../src/i18n/electron");
  vi.spyOn(electronI18N, "loadLanguage").mockResolvedValue({});
  const originalArgv = process.argv;
  try {
    process.argv = argv;
    await import("../src/main");
  } finally {
    process.argv = originalArgv;
  }
  return { app, BrowserWindow, ipcMain };
}

function rendererReady(ipcMain: Electron.IpcMain, sender: Electron.WebContents) {
  ipcMain.emit("whatsapp-links-ready", { sender, senderFrame: sender.mainFrame });
}

it("keeps the cold-start link and a second-instance link received before window creation", async () => {
  const { app, BrowserWindow, ipcMain } = await startMain([
    "C:\\Program Files\\whatsapp apps\\Altus.exe",
    "whatsapp://send/?phone=15551234567&text=hello%20world",
  ]);

  app.emit("second-instance", {}, ["Altus.exe", "whatsapp://chat/?code=invite"]);
  expect(BrowserWindow.getAllWindows()).toHaveLength(0);
  app.emit("ready");
  const { webContents } = BrowserWindow.getAllWindows()[0];
  expect(webContents.send).not.toHaveBeenCalled();
  ipcMain.emit("whatsapp-links-ready", { sender: webContents, senderFrame: {} });
  expect(webContents.send).not.toHaveBeenCalled();

  rendererReady(ipcMain, webContents);
  expect(webContents.send).toHaveBeenNthCalledWith(
    1, "open-whatsapp-link", "https://web.whatsapp.com/send?phone=15551234567&text=hello%20world"
  );
  expect(webContents.send).toHaveBeenNthCalledWith(
    2, "open-whatsapp-link", "https://web.whatsapp.com/accept?code=invite"
  );
  rendererReady(ipcMain, webContents);
  expect(webContents.send).toHaveBeenCalledTimes(2);
});

it("restores the running window and waits for the replacement renderer during reload", async () => {
  const { app, BrowserWindow, ipcMain } = await startMain(["Altus.exe"]);
  app.emit("ready");
  const window = BrowserWindow.getAllWindows()[0];
  const contents = window.webContents;
  rendererReady(ipcMain, contents);

  app.emit("second-instance", {}, ["Altus.exe", "--whatsapp"]);
  expect(contents.send).not.toHaveBeenCalled();
  app.emit("second-instance", {}, ["Altus.exe", "whatsapp://send?phone=15551234567"]);
  expect(window.restore).toHaveBeenCalled();
  expect(window.focus).toHaveBeenCalled();
  expect(contents.send).toHaveBeenCalledExactlyOnceWith(
    "open-whatsapp-link", "https://web.whatsapp.com/send?phone=15551234567"
  );

  contents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
  app.emit("second-instance", {}, ["Altus.exe", "whatsapp://send/?phone=15551234568"]);
  expect(contents.send).toHaveBeenCalledTimes(1);
  rendererReady(ipcMain, contents);
  expect(contents.send).toHaveBeenLastCalledWith(
    "open-whatsapp-link", "https://web.whatsapp.com/send?phone=15551234568"
  );
});
