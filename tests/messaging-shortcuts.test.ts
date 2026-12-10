import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DefaultKeybindings, type Keybindings } from "../src/stores/settings/keybindings";

const storeValues = new Map<string, unknown>();

vi.mock("electron", async () => {
  const { EventEmitter: NodeEventEmitter } = await import("node:events");
  class BrowserWindow extends NodeEventEmitter {
    static getAllWindows = () => [];
    webContents = Object.assign(new NodeEventEmitter(), {
      mainFrame: {},
      send: vi.fn(),
    });
    loadFile = vi.fn();
    setAutoHideMenuBar = vi.fn();
    setMenuBarVisibility = vi.fn();
  }
  return {
    BrowserWindow,
    app: Object.assign(new NodeEventEmitter(), {
      userAgentFallback: "",
      getVersion: () => "test",
      getPath: () => __dirname,
      requestSingleInstanceLock: () => true,
      setAppUserModelId: vi.fn(),
    }),
    ipcMain: Object.assign(new NodeEventEmitter(), { handle: vi.fn() }),
    Menu: { buildFromTemplate: vi.fn(), setApplicationMenu: vi.fn() },
    nativeImage: { createFromPath: vi.fn() },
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
      return storeValues.has(key) ? storeValues.get(key) : this.store[key];
    }
    set(key: string, value: unknown) {
      storeValues.set(key, value);
      this.store[key] = value;
    }
    delete(key: string) {
      storeValues.delete(key);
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
  storeValues.clear();
  vi.stubGlobal("MAIN_WINDOW_VITE_DEV_SERVER_URL", undefined);
  vi.stubGlobal("MAIN_WINDOW_VITE_NAME", "main_window");
  vi.stubEnv("DEV", false);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function createMockWebviewContents() {
  const emitter = new EventEmitter();
  const sendInputEvent = vi.fn((inputEvent: Electron.KeyboardInputEvent) => {
    // Mirror Electron's synchronous before-input-event re-entry for keyDown/keyUp.
    if (inputEvent.type === "keyDown" || inputEvent.type === "keyUp") {
      const modifiers = inputEvent.modifiers ?? [];
      const syntheticEvent = { preventDefault: vi.fn() };
      emitter.emit("before-input-event", syntheticEvent, {
        type: inputEvent.type,
        key: inputEvent.keyCode === "Return" ? "Enter" : inputEvent.keyCode,
        code: inputEvent.keyCode === "Return" ? "Enter" : "",
        shift: modifiers.includes("shift"),
        control: modifiers.includes("control") || modifiers.includes("ctrl"),
        alt: modifiers.includes("alt"),
        meta: modifiers.includes("meta") || modifiers.includes("command"),
      });
      expect(syntheticEvent.preventDefault).not.toHaveBeenCalled();
    }
  });

  return Object.assign(emitter, {
    getType: () => "webview",
    isDestroyed: vi.fn(() => false),
    sendInputEvent,
    executeJavaScript: vi.fn(),
  });
}

function flushImmediate() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

async function setupWebviewWithKeybindings(overrides: Partial<Keybindings>) {
  storeValues.set("keybindings", {
    value: {
      ...DefaultKeybindings,
      ...overrides,
    },
  });

  const { app, ipcMain } = await import("electron");
  app.removeAllListeners();
  ipcMain.removeAllListeners();
  const { electronI18N } = await import("../src/i18n/electron");
  vi.spyOn(electronI18N, "loadLanguage").mockResolvedValue({});

  await import("../src/main");

  const webviewContents = createMockWebviewContents();
  app.emit("web-contents-created", {}, webviewContents);
  return webviewContents;
}

describe("webview messaging shortcut dispatch", () => {
  it("dispatches locale-independent synthetic Return for custom Send Message and Shift+Return for custom Insert New Line", async () => {
    const webContents = await setupWebviewWithKeybindings({
      sendMessage: "CmdOrCtrl+S",
      insertNewLine: "Return",
    });

    const isMac = process.platform === "darwin";
    const sendEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", sendEvent, {
      type: "keyDown",
      key: "s",
      code: "KeyS",
      shift: false,
      control: !isMac,
      alt: false,
      meta: isMac,
    });

    expect(sendEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
    await flushImmediate();
    expect(webContents.executeJavaScript).not.toHaveBeenCalled();
    expect(webContents.sendInputEvent.mock.calls).toEqual([
      [{ type: "keyDown", keyCode: "Return", modifiers: [] }],
      [{ type: "char", keyCode: "\r", modifiers: [] }],
      [{ type: "keyUp", keyCode: "Return", modifiers: [] }],
    ]);

    webContents.sendInputEvent.mockClear();

    const newLineEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", newLineEvent, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: false,
      meta: false,
    });

    expect(newLineEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
    await flushImmediate();
    expect(webContents.sendInputEvent.mock.calls).toEqual([
      [{ type: "keyDown", keyCode: "Return", modifiers: ["shift"] }],
      [{ type: "char", keyCode: "\r", modifiers: ["shift"] }],
      [{ type: "keyUp", keyCode: "Return", modifiers: ["shift"] }],
    ]);
  });

  it("handles swapped Shift+Enter send and Enter newline without infinite recursion", async () => {
    const webContents = await setupWebviewWithKeybindings({
      sendMessage: "Shift+Return",
      insertNewLine: "Return",
    });

    const sendEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", sendEvent, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: true,
      control: false,
      alt: false,
      meta: false,
    });

    expect(sendEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
    await flushImmediate();
    expect(webContents.sendInputEvent.mock.calls).toEqual([
      [{ type: "keyDown", keyCode: "Return", modifiers: [] }],
      [{ type: "char", keyCode: "\r", modifiers: [] }],
      [{ type: "keyUp", keyCode: "Return", modifiers: [] }],
    ]);

    webContents.sendInputEvent.mockClear();

    const newLineEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", newLineEvent, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: false,
      meta: false,
    });

    expect(newLineEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
    await flushImmediate();
    expect(webContents.sendInputEvent.mock.calls).toEqual([
      [{ type: "keyDown", keyCode: "Return", modifiers: ["shift"] }],
      [{ type: "char", keyCode: "\r", modifiers: ["shift"] }],
      [{ type: "keyUp", keyCode: "Return", modifiers: ["shift"] }],
    ]);
  });

  it("handles QWERTZ logical keys and Alt+Enter custom messaging shortcuts", async () => {
    const webContents = await setupWebviewWithKeybindings({
      sendMessage: "Alt+Return",
      insertNewLine: "CmdOrCtrl+Z",
    });

    const isMac = process.platform === "darwin";
    const altEnterEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", altEnterEvent, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: true,
      meta: false,
    });

    expect(altEnterEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
    await flushImmediate();
    expect(webContents.sendInputEvent.mock.calls).toEqual([
      [{ type: "keyDown", keyCode: "Return", modifiers: [] }],
      [{ type: "char", keyCode: "\r", modifiers: [] }],
      [{ type: "keyUp", keyCode: "Return", modifiers: [] }],
    ]);

    webContents.sendInputEvent.mockClear();

    // QWERTZ Ctrl+Z reports physical code KeyY with logical key "z".
    const qwertzNewLineEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", qwertzNewLineEvent, {
      type: "keyDown",
      key: "z",
      code: "KeyY",
      shift: false,
      control: !isMac,
      alt: false,
      meta: isMac,
    });

    expect(qwertzNewLineEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
    await flushImmediate();
    expect(webContents.sendInputEvent.mock.calls).toEqual([
      [{ type: "keyDown", keyCode: "Return", modifiers: ["shift"] }],
      [{ type: "char", keyCode: "\r", modifiers: ["shift"] }],
      [{ type: "keyUp", keyCode: "Return", modifiers: ["shift"] }],
    ]);
  });

  it("blocks bare Enter when Send Message is unbound and passes defaults through untouched", async () => {
    const unboundWebContents = await setupWebviewWithKeybindings({
      sendMessage: "",
      insertNewLine: "Shift+Return",
    });

    const blockedEnter = { preventDefault: vi.fn() };
    unboundWebContents.emit("before-input-event", blockedEnter, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: false,
      meta: false,
    });

    expect(blockedEnter.preventDefault).toHaveBeenCalledTimes(1);
    expect(unboundWebContents.sendInputEvent).not.toHaveBeenCalled();

    const defaultWebContents = await setupWebviewWithKeybindings({});
    const defaultEnter = { preventDefault: vi.fn() };
    defaultWebContents.emit("before-input-event", defaultEnter, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: false,
      meta: false,
    });

    expect(defaultEnter.preventDefault).not.toHaveBeenCalled();
    await flushImmediate();
    expect(defaultWebContents.sendInputEvent).not.toHaveBeenCalled();
  });

  it("skips deferred synthetic input if the webview is destroyed before dispatch", async () => {
    const webContents = await setupWebviewWithKeybindings({
      sendMessage: "CmdOrCtrl+Return",
      insertNewLine: "Return",
    });

    const newLineEvent = { preventDefault: vi.fn() };
    webContents.emit("before-input-event", newLineEvent, {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: false,
      meta: false,
    });

    expect(newLineEvent.preventDefault).toHaveBeenCalledTimes(1);
    webContents.isDestroyed.mockReturnValue(true);
    await flushImmediate();
    expect(webContents.sendInputEvent).not.toHaveBeenCalled();
  });
});
