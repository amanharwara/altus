import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SettingKey, SettingValue } from "../src/stores/settings/common";

const normal = "data:image/png;base64,bm9ybWFs";
const unread = "data:image/png;base64,dW5yZWFk";
const hostPlatform = process.platform;

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  function image(source: string, width = 64, height = 64, bitmap?: Buffer) {
    const pixels = bitmap ?? Buffer.alloc(Math.max(0, width * height * 4));
    return {
      source,
      bitmap: pixels,
      isEmpty: () => source === "invalid",
      getSize: () => ({ width, height }),
      toBitmap: () => Buffer.from(pixels),
      resize: vi.fn((size: { width: number; height: number }) => image(source, size.width, size.height)),
      toDataURL: () => "data:image/png;base64,aW1wb3J0ZWQ=",
    };
  }
  class BrowserWindow extends EventEmitter {
    static getAllWindows = () => [];
    webContents = Object.assign(new EventEmitter(), { mainFrame: {}, send: vi.fn() });
    loadFile = vi.fn();
    setAutoHideMenuBar = vi.fn();
    setMenuBarVisibility = vi.fn();
    setOverlayIcon = vi.fn();
    setBackgroundColor = vi.fn();
  }
  class Tray extends EventEmitter {
    static instances: Tray[] = [];
    setImage = vi.fn();
    setToolTip = vi.fn();
    setContextMenu = vi.fn();
    destroy = vi.fn();
    constructor(public image: unknown) {
      super();
      Tray.instances.push(this);
    }
  }
  return {
    BrowserWindow,
    Tray,
    app: Object.assign(new EventEmitter(), {
      userAgentFallback: "",
      getVersion: () => "test",
      getPath: () => __dirname,
      requestSingleInstanceLock: () => true,
      setAppUserModelId: vi.fn(),
    }),
    ipcMain: Object.assign(new EventEmitter(), { handle: vi.fn() }),
    Menu: { buildFromTemplate: vi.fn(), setApplicationMenu: vi.fn() },
    nativeImage: {
      createFromPath: vi.fn((source: string) => image(source)),
      createFromDataURL: vi.fn((source: string) => image(source)),
      createFromBuffer: vi.fn(() => image("imported", 1024, 512)),
      createFromBitmap: vi.fn((buffer: Buffer, size: { width: number; height: number }) =>
        image("badged", size.width, size.height, Buffer.from(buffer))
      ),
    },
    dialog: { showOpenDialog: vi.fn() },
    nativeTheme: Object.assign(new EventEmitter(), { shouldUseDarkColors: true }),
    clipboard: {}, MenuItem: {}, session: {}, shell: {},
  };
});

vi.mock("electron-store", () => ({
  default: class {
    store: Record<string, unknown>;
    constructor({ defaults }: { defaults: Record<string, unknown> }) {
      this.store = { ...defaults };
    }
    get(key: string) { return this.store[key]; }
    set(key: string, value: unknown) { this.store[key] = value; }
    onDidChange = vi.fn();
  },
}));
vi.mock("auto-launch", () => ({ default: class { disable = vi.fn(); } }));
vi.mock("electron-context-menu", () => ({ default: vi.fn() }));
vi.mock("electron-dl", () => ({ default: vi.fn() }));

let tempDirectory: string;
beforeEach(async () => {
  vi.resetModules();
  // Exercise the unread tray behavior independently of the host OS.
  Object.defineProperty(process, "platform", { value: "linux" });
  vi.stubGlobal("MAIN_WINDOW_VITE_DEV_SERVER_URL", undefined);
  vi.stubGlobal("MAIN_WINDOW_VITE_NAME", "main_window");
  vi.stubEnv("DEV", false);
  tempDirectory = await mkdtemp(path.join(tmpdir(), "altus-tray-test-"));
});
afterEach(async () => {
  Object.defineProperty(process, "platform", { value: hostPlatform });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(tempDirectory, { recursive: true, force: true });
});

async function startMain(savedIcon = "") {
  const { app, ipcMain, Tray } = await import("electron");
  app.removeAllListeners();
  ipcMain.removeAllListeners();
  vi.mocked(ipcMain.handle).mockClear();
  const { electronSettingsStore } = await import("../src/stores/settings/electron");
  electronSettingsStore.set("customTrayIcon", { value: savedIcon });
  const { electronI18N } = await import("../src/i18n/electron");
  vi.spyOn(electronI18N, "loadLanguage").mockResolvedValue({});
  await import("../src/main");
  app.emit("ready");
  await new Promise<void>((resolve) => setImmediate(resolve));
  const instances = (Tray as unknown as { instances: { image: unknown; setImage: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }[] }).instances;
  const handler = (channel: string) => {
    const call = vi.mocked(ipcMain.handle).mock.calls.find(([name]) => name === channel);
    if (!call) throw new Error(`Missing IPC handler: ${channel}`);
    return call[1];
  };
  return {
    instances, ipcMain, handler,
    set: (key: SettingKey, value: SettingValue[SettingKey]) => handler("settings-store-set")({} as Electron.IpcMainInvokeEvent, key, value),
  };
}

it("restores a saved icon at startup and preserves custom images through unread changes, reset, and tray recreation", async () => {
  const { instances, set, ipcMain } = await startMain(normal);
  const tray = instances.at(-1)!;
  expect(tray.image).toMatchObject({ source: normal });
  set("customTrayNotificationIcon", unread);
  ipcMain.emit("message-count", {}, { messageCount: 3, tabId: "test" });
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: unread }));

  set("customTrayIcon", "");
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: unread }));
  set("trayIcon", false);
  expect(tray.destroy).toHaveBeenCalledOnce();
  set("trayIcon", true);
  const recreated = instances.at(-1)!;
  expect(recreated.image).toMatchObject({ source: unread });

  set("customTrayNotificationIcon", "");
  expect(recreated.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: expect.stringContaining("tray-notification.png") }));
  ipcMain.emit("message-count", {}, { messageCount: 0, tabId: "test" });
  expect(recreated.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: expect.stringContaining(process.platform === "win32" ? "icon.ico" : "tray.png") }));
  set("customTrayIcon", normal);
  expect(recreated.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: normal }));
});

it("uses the normal custom icon when notification badges are disabled", async () => {
  const { instances, set, ipcMain } = await startMain(normal);
  const tray = instances.at(-1)!;
  set("customTrayNotificationIcon", unread);
  ipcMain.emit("message-count", {}, { messageCount: 1, tabId: "test" });
  set("notificationBadge", false);
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: normal }));
  set("notificationBadge", true);
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: unread }));
});

it("imports and resizes the selected image into settings-ready data, handles cancellation and reports unreadable files", async () => {
  const { dialog } = await import("electron");
  const { handler } = await startMain();
  const choose = () => handler("choose-tray-icon")({} as Electron.IpcMainInvokeEvent);
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: true, filePaths: [] });
  expect(await choose()).toBeNull();
  const filePath = path.join(tempDirectory, "image.png");
  await writeFile(filePath, "image bytes");
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [filePath] });
  expect(await choose()).toEqual({ dataUrl: "data:image/png;base64,aW1wb3J0ZWQ=" });
  const { nativeImage } = await import("electron");
  const imported = vi.mocked(nativeImage.createFromBuffer).mock.results.at(-1)!.value;
  expect(imported.resize).toHaveBeenCalledWith({ width: 256, height: 128 });
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [path.join(tempDirectory, "missing.png")] });
  expect(await choose()).toEqual({ error: true });
});

it("rejects oversized and undecodable images", async () => {
  const { nativeImage } = await import("electron");
  const { importTrayIcon } = await import("../src/trayIcons");
  const filePath = path.join(tempDirectory, "image.png");
  await writeFile(filePath, Buffer.alloc(5 * 1024 * 1024 + 1));
  await expect(importTrayIcon(filePath)).rejects.toThrow("too large");
  expect(nativeImage.createFromBuffer).not.toHaveBeenCalled();
  await writeFile(filePath, "invalid");
  vi.mocked(nativeImage.createFromBuffer).mockReturnValueOnce(nativeImage.createFromDataURL("invalid"));
  await expect(importTrayIcon(filePath)).rejects.toThrow("Invalid tray icon");
});

it("falls back for invalid saved images and sizes custom images for the macOS menu bar", async () => {
  const { nativeImage } = await import("electron");
  const { resolveTrayIcon } = await import("../src/trayIcons");
  const fallback = nativeImage.createFromPath("default");
  expect(resolveTrayIcon("invalid", fallback, "linux")).toBe(fallback);
  vi.mocked(nativeImage.createFromDataURL).mockReturnValueOnce(nativeImage.createFromDataURL("invalid"));
  expect(resolveTrayIcon(normal, fallback, "win32")).toBe(fallback);
  expect(resolveTrayIcon(normal, fallback, "darwin").getSize()).toEqual({ width: 16, height: 16 });
});

it("composites a notification dot onto the custom normal icon when no custom unread icon is set", async () => {
  const { instances, set, ipcMain } = await startMain(normal);
  const tray = instances.at(-1)!;
  expect(tray.image).toMatchObject({ source: normal });

  ipcMain.emit("message-count", {}, { messageCount: 2, tabId: "test" });
  const badgedImage = tray.setImage.mock.calls.at(-1)?.[0] as { source: string; bitmap: Buffer; getSize: () => { width: number; height: number } };
  expect(badgedImage).toMatchObject({ source: "badged" });

  // Top-right corner has the opaque red badge (BGRA: 35, 35, 239, 255), bottom-left stays untouched.
  const { width, height } = badgedImage.getSize();
  const dotIdx = (15 * width + (width - 16)) * 4;
  expect([...badgedImage.bitmap.subarray(dotIdx, dotIdx + 4)]).toEqual([35, 35, 239, 255]);
  const untouchedIdx = ((height - 1) * width) * 4;
  expect([...badgedImage.bitmap.subarray(untouchedIdx, untouchedIdx + 4)]).toEqual([0, 0, 0, 0]);

  // Explicit custom unread icon still takes precedence, and clearing it falls back to the badged custom icon.
  set("customTrayNotificationIcon", unread);
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: unread }));
  set("customTrayNotificationIcon", "");
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: "badged" }));

  // Clearing unread messages restores the unbadged custom normal icon.
  ipcMain.emit("message-count", {}, { messageCount: 0, tabId: "test" });
  expect(tray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ source: normal }));
});

it("returns the original image when addNotificationBadge receives empty or invalid bitmap data", async () => {
  const { nativeImage } = await import("electron");
  const { addNotificationBadge } = await import("../src/trayIcons");

  const zeroSized = { ...nativeImage.createFromPath("zero"), getSize: () => ({ width: 0, height: 0 }) };
  expect(addNotificationBadge(zeroSized as unknown as Electron.NativeImage)).toBe(zeroSized);

  const shortBitmap = { ...nativeImage.createFromPath("short"), toBitmap: () => Buffer.alloc(4) };
  expect(addNotificationBadge(shortBitmap as unknown as Electron.NativeImage)).toBe(shortBitmap);

  vi.mocked(nativeImage.createFromBitmap).mockReturnValueOnce(nativeImage.createFromDataURL("invalid"));
  const valid = nativeImage.createFromDataURL(normal);
  expect(addNotificationBadge(valid)).toBe(valid);
});
