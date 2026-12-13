import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  MenuItem,
  nativeImage,
  nativeTheme,
  session,
  shell,
  Tray,
  webContents,
} from "electron";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "node:url";
import { electronTabStore } from "./stores/tabs/electron";
import { Tab, TabStore } from "./stores/tabs/common";
import { electronThemeStore } from "./stores/themes/electron";
import {
  APP_THEMES,
  ThemeStore,
  getAppThemeWindowBackground,
} from "./stores/themes/common";
import { electronScriptStore } from "./stores/scripts/electron";
import {
  ScriptStore,
  canManuallyRunScriptInTab,
  normalizeScripts,
  shouldAutoRunScriptInTab,
} from "./stores/scripts/common";
import { electronSettingsStore } from "./stores/settings/electron";
import { languages } from "./i18n/langauges.config";
import os from "os";
import Store from "electron-store";
import { electronI18N } from "./i18n/electron";
import {
  DefaultSettingValues,
  SettingKey,
  Settings,
} from "./stores/settings/common";
import {
  normalizeKeybindings,
  resolveMessagingInputAction,
} from "./stores/settings/keybindings";
import AutoLaunch from "auto-launch";
import electronDl from "electron-dl";
import contextMenu from "electron-context-menu";
import { isPartitionPermissionGranted } from "./permissions";
import { isShowcaseModeArgv } from "./utils/cli";
import { getDefaultWindowState, resetAltus, WindowState } from "./resetApp";
import { clearAltusCache, getStorageStats } from "./storageStats";

let showcaseMode = import.meta.env.DEV && isShowcaseModeArgv(process.argv);

const windowState = new Store<WindowState>({
  name: "windowState",
  defaults: getDefaultWindowState(),
});

function getSettingWithDefault<Key extends SettingKey>(
  setting: Key
): Settings[Key]["value"] {
  const defaultValue = DefaultSettingValues[setting];
  try {
    const value = electronSettingsStore.get(setting).value;
    return value ?? defaultValue;
  } catch (error) {
    console.error(error);
    return defaultValue;
  }
}

let tray: Tray | undefined;
let isI18NInitialized = false;
let lastMenuScriptsSignature = "";
const pendingWhatsappLinks: string[] = [];
const whatsappLinkReceivers = new WeakSet<Electron.WebContents>();

// Closing to tray with no tray icon would hide the window with no way to
// restore it, so the two settings are kept consistent where they are stored.
function applySettingIntent(settings: Settings, key: SettingKey): Settings {
  if (key === "closeToTray" && settings.closeToTray.value) {
    return { ...settings, trayIcon: { value: true } };
  }
  return settings;
}

function applySettingInvariants(settings: Settings): Settings {
  let next = settings;
  if (!next.trayIcon.value && next.closeToTray.value) {
    next = { ...next, closeToTray: { value: false } };
  }
  const normalizedKeybindings = normalizeKeybindings(next.keybindings?.value);
  const currentKeybindings = next.keybindings?.value;
  const needsKeybindingsRepair =
    !currentKeybindings ||
    Object.keys(normalizedKeybindings).some(
      (key) =>
        currentKeybindings[key as keyof typeof normalizedKeybindings] !==
        normalizedKeybindings[key as keyof typeof normalizedKeybindings]
    );
  if (needsKeybindingsRepair) {
    next = { ...next, keybindings: { value: normalizedKeybindings } };
  }
  return next;
}

const iconsPath = path.join(__dirname, "assets", "icons");

const mainIcon = nativeImage.createFromPath(
  path.join(iconsPath, process.platform === "win32" ? "icon.ico" : "icon.png")
);

const mainNotificationIcon = nativeImage.createFromPath(
  path.join(iconsPath, "icon-notification.png")
);

const trayIcon = nativeImage.createFromPath(
  path.join(iconsPath, process.platform === "win32" ? "icon.ico" : "tray.png")
);

const trayNotificationIcon = nativeImage.createFromPath(
  path.join(iconsPath, "tray-notification.png")
);

function confirmAndExit() {
  dialog
    .showMessageBox({
      type: "question",
      buttons: [electronI18N.t("Exit"), electronI18N.t("Cancel")],
      title: electronI18N.t("Exit"),
      message: electronI18N.t("Are you sure you want to exit?"),
    })
    .then(({ response }) => {
      if (response !== 0) {
        return;
      }
      if (tray) tray.destroy();
      app.exit(0);
    });
}

function quitApp() {
  const shouldPrompt = getSettingWithDefault("exitPrompt");
  if (shouldPrompt) confirmAndExit();
  else app.exit(0);
}

function getActiveAppThemeWindowBackground(): string {
  return getAppThemeWindowBackground(
    getSettingWithDefault("appTheme"),
    electronThemeStore.get("appThemes") ?? [],
    nativeTheme?.shouldUseDarkColors ?? true,
    {
      light: getSettingWithDefault("systemLightAppTheme"),
      dark: getSettingWithDefault("systemDarkAppTheme"),
    }
  );
}

function getActiveMainWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
}

function applyAppThemeSelection(appThemeId: string) {
  electronSettingsStore.set("appTheme", { value: appThemeId });
  const window = getActiveMainWindow();
  if (window) {
    window.setBackgroundColor(getActiveAppThemeWindowBackground());
    window.webContents.send("app-theme-changed", appThemeId);
    refreshApplicationMenu(window);
  }
}

function createWindow() {
  const useCustomTitlebar =
    process.platform !== "darwin" && getSettingWithDefault("customTitlebar");
  const rememberWindowSize = getSettingWithDefault("rememberWindowSize");
  const rememberWindowPosition = getSettingWithDefault(
    "rememberWindowPosition"
  );

  const mainWindow = new BrowserWindow({
    minWidth: 520,
    minHeight: 395,
    width: rememberWindowSize ? windowState.get("width") || 800 : undefined,
    height: rememberWindowSize ? windowState.get("height") || 600 : undefined,
    x: rememberWindowPosition ? windowState.get("x") || undefined : undefined,
    y: rememberWindowPosition ? windowState.get("y") || undefined : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      webviewTag: true,
    },
    title: `Altus ${app.getVersion()}`,
    backgroundColor: getActiveAppThemeWindowBackground(),
    show: false,
    frame: !useCustomTitlebar,
    titleBarStyle: useCustomTitlebar ? "hidden" : "default",
    icon: mainIcon,
  });

  mainWindow.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) {
      whatsappLinkReceivers.delete(mainWindow.webContents);
    }
  });

  mainWindow.webContents.on(
    "will-attach-webview",
    (_event, webPreferences, params) => {
      const partition = params.partition;
      if (partition?.startsWith("persist:")) {
        const tabId = partition.slice("persist:".length);
        webPreferences.additionalArguments = [
          ...(webPreferences.additionalArguments ?? []),
          `--altus-tab-id=${tabId}`,
        ];
      }
    }
  );

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`)
    );
  }

  // When "Start Minimized" is enabled, keep the window hidden and start in the
  // tray: programmatic minimize is unreliable on Wayland compositors and a
  // no-op on tiling window managers (issue #394), while staying hidden works
  // everywhere. The tray icon, the tray menu or launching the app again shows
  // the window.
  if (!getSettingWithDefault("launchMinimized")) {
    mainWindow.once("ready-to-show", () => {
      mainWindow.show();
      mainWindow.focus();
    });
  }

  changeAutoHideMenuBar(mainWindow, getSettingWithDefault("autoHideMenuBar"));

  mainWindow.on("resize", () => {
    windowState.store = mainWindow.getBounds();
  });

  mainWindow.on("move", () => {
    windowState.store = mainWindow.getBounds();
  });

  mainWindow.on("blur", () => mainWindow.webContents.send("window-blurred"));
  mainWindow.on("focus", () => mainWindow.webContents.send("window-focused"));

  const handleNativeThemeUpdated = () => {
    if (getSettingWithDefault("appTheme") === "system" && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(getActiveAppThemeWindowBackground());
    }
  };
  nativeTheme?.on?.("updated", handleNativeThemeUpdated);
  mainWindow.on("closed", () => {
    nativeTheme?.off?.("updated", handleNativeThemeUpdated);
  });

  mainWindow.on("close", (event) => {
    const shouldCloseToTray = getSettingWithDefault("closeToTray");
    const shouldPrompt = getSettingWithDefault("exitPrompt");
    if (shouldCloseToTray && tray) {
      event.preventDefault();
      mainWindow.hide();
    } else if (shouldPrompt) {
      event.preventDefault();
      confirmAndExit();
    } else if (tray) {
      tray.destroy();
    }
  });

  return mainWindow;
}

// Windows toasts show the AUMID as the sender; without it they read "electron.app.Altus".
if (process.platform === "win32") app.setAppUserModelId("harwara.aman.altus");

const singleInstanceLock = app.requestSingleInstanceLock();

if (!singleInstanceLock) {
  app.exit();
} else {
  ipcMain.on("whatsapp-links-ready", ({ sender, senderFrame }) => {
    const mainWindow = BrowserWindow.getAllWindows()[0];
    if (
      !mainWindow ||
      sender !== mainWindow.webContents ||
      senderFrame !== sender.mainFrame
    ) return;

    whatsappLinkReceivers.add(sender);
    deliverWhatsappLinks(mainWindow);
  });

  app.on("second-instance", (_, argv) => {
    if (import.meta.env.DEV && isShowcaseModeArgv(argv)) {
      showcaseMode = true;
      for (const contents of webContents.getAllWebContents()) {
        if (contents.getType() === "webview") {
          contents.send("set-showcase-mode", true);
        }
      }
    }
    queueWhatsappLink(argv);
    const mainWindow = BrowserWindow.getAllWindows()[0];
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    deliverWhatsappLinks(mainWindow);
  });

  app.on("ready", () => {
    const userAgentFallback = app.userAgentFallback;
    app.userAgentFallback = userAgentFallback.replace(
      /(Altus|Electron)([^\s]+\s)/g,
      ""
    );

    if (app.isPackaged && getSettingWithDefault("registerProtocol")) {
      app.setAsDefaultProtocolClient("whatsapp");
    }

    pruneUnusedPartitions(
      electronTabStore.get("tabs"),
      electronTabStore.get("previouslyClosedTab"),
      app.getPath("userData")
    );

    const autoLauncher = new AutoLaunch({
      name: "Altus",
    });

    if (getSettingWithDefault("autoLaunch")) {
      autoLauncher.enable();
    } else {
      autoLauncher.disable();
    }

    contextMenu();

    const defaultDownloadDir = getSettingWithDefault("defaultDownloadDir");
    electronDl({
      saveAs: getSettingWithDefault("showSaveDialog"),
      directory: defaultDownloadDir ? defaultDownloadDir : undefined,
    });

    // Register session listeners before the first window creates its session.
    const mainWindow = createWindow();
    const startHidden = getSettingWithDefault("launchMinimized");

    initializeI18N(mainWindow).then(() => {
      // Keep a tray available when the window starts hidden so the app stays
      // reachable even with the tray icon setting turned off.
      toggleTray(mainWindow, getSettingWithDefault("trayIcon") || startHidden);
    });

    addIPCHandlers(mainWindow);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("activate", () => {
    const mainWindow = BrowserWindow.getAllWindows()[0];
    if (mainWindow) {
      // Reveal a window that is hidden because the app started in the tray.
      mainWindow.show();
    } else {
      createWindow();
    }
  });

  app.on("web-contents-created", (_, webContents) => {
    if (webContents.getType() === "webview") {
      contextMenu({
        window: webContents,
        showSaveImageAs: true,
        showInspectElement: true,
        append: (_default, params) => [
          {
            label: "Bold",
            visible: params.isEditable,
            click: () => {
              webContents.send("format-text", "*");
            },
          },
          {
            label: "Italic",
            visible: params.isEditable,
            click: () => {
              webContents.send("format-text", "_");
            },
          },
          {
            label: "Strike",
            visible: params.isEditable,
            click: () => {
              webContents.send("format-text", "~");
            },
          },
          {
            label: "Monospaced",
            visible: params.isEditable,
            click: () => {
              webContents.send("format-text", "```");
            },
          },
        ],
      });
    }

    if (webContents.getType() === "webview") {
      let dispatchingSyntheticInput = false;
      webContents.on("before-input-event", (event, input) => {
        if (dispatchingSyntheticInput) {
          return;
        }

        const keybindings = normalizeKeybindings(
          getSettingWithDefault("keybindings")
        );
        const action = resolveMessagingInputAction(
          input,
          keybindings,
          process.platform
        );

        if (action === "insert-new-line" || action === "send-message") {
          event.preventDefault();
          const modifiers: Electron.KeyboardInputEvent["modifiers"] =
            action === "insert-new-line" ? ["shift"] : [];
          // Defer synthetic input until after before-input-event returns so
          // Chromium suppresses the original key's follow-up char event (e.g.
          // bare Enter's "\r" would otherwise insert a second newline).
          setImmediate(() => {
            if (webContents.isDestroyed()) {
              return;
            }
            dispatchingSyntheticInput = true;
            try {
              sendSyntheticReturn(webContents, modifiers);
            } finally {
              dispatchingSyntheticInput = false;
            }
          });
        } else if (action === "block") {
          event.preventDefault();
        }
      });
    }
  });

  queueWhatsappLink(process.argv);
}

function sendSyntheticReturn(
  webContents: Electron.WebContents,
  modifiers: Electron.KeyboardInputEvent["modifiers"] = []
) {
  webContents.sendInputEvent({
    type: "keyDown",
    keyCode: "Return",
    modifiers,
  });
  webContents.sendInputEvent({
    type: "char",
    keyCode: "\r",
    modifiers,
  });
  webContents.sendInputEvent({
    type: "keyUp",
    keyCode: "Return",
    modifiers,
  });
}

function queueWhatsappLink(argv: string[]) {
  const arg = argv.find((arg) => /^whatsapp:\/\//i.test(arg));
  if (!arg) return;

  const link = URL.parse(arg);
  if (!link) return;
  const url = new URL("https://web.whatsapp.com/");
  const route = link.hostname.toLowerCase();
  if (route === "send" && link.searchParams.has("phone")) {
    url.pathname = "/send";
    url.search = link.search;
  } else if (route === "chat" && link.searchParams.has("code")) {
    url.pathname = "/accept";
    url.search = link.search;
  }
  pendingWhatsappLinks.push(url.href);
}

function deliverWhatsappLinks(mainWindow: BrowserWindow) {
  const contents = mainWindow.webContents;
  if (!whatsappLinkReceivers.has(contents)) return;
  for (const url of pendingWhatsappLinks.splice(0)) {
    contents.send("open-whatsapp-link", url);
  }
}

function pruneUnusedPartitions(
  tabs: Tab[],
  previouslyClosedTab: Tab | null,
  userDataPath: string
) {
  const partitionsDirectoryPath = path.join(userDataPath, "Partitions");

  const doesPartitionsDirectoryExist = fs.existsSync(partitionsDirectoryPath);
  if (!doesPartitionsDirectoryExist) return;

  const partitions = fs.readdirSync(partitionsDirectoryPath);

  const tabIds = tabs.map((tab) => tab.id.toLowerCase());
  if (previouslyClosedTab) {
    tabIds.push(previouslyClosedTab.id);
  }

  partitions
    .filter((id) => !tabIds.includes(id))
    .forEach((id) => {
      const partitionPath = path.join(partitionsDirectoryPath, id);
      fs.rmSync(partitionPath, {
        recursive: true,
      });
    });
}

function changeAutoHideMenuBar(mainWindow: BrowserWindow, value: boolean) {
  mainWindow.setAutoHideMenuBar(value);
  mainWindow.setMenuBarVisibility(!value);
}

function toggleTray(mainWindow: BrowserWindow, enabled: boolean) {
  if (!enabled) {
    if (tray) tray.destroy();
    tray = undefined;
    return;
  }
  if (process.platform === "darwin") {
    app.dock?.setMenu(getLocalizedTrayMenu());
  }
  tray = new Tray(
    process.platform === "darwin"
      ? trayIcon.resize({
          width: 16,
          height: 16,
        })
      : trayIcon
  );
  tray.setToolTip("Altus");
  tray.setContextMenu(getLocalizedTrayMenu());
  tray.on("click", () => {
    if (process.platform !== "darwin") {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
      }
    }
  });
}

type PartitionID = string;
/**
 * For every permission that we want to handle, we keep track of the partitions
 * where it is enabled.
 */
const sessionPermissions = {
  notifications: new Set<PartitionID>(),
  media: new Set<PartitionID>(),
};

function addIPCHandlers(mainWindow: BrowserWindow) {
  ipcMain.handle("get-storage-stats", async ({ sender, senderFrame }) => {
    if (sender !== mainWindow.webContents || senderFrame !== sender.mainFrame) {
      return null;
    }

    return getStorageStats(
      app.getPath("userData"),
      electronTabStore.get("tabs") ?? []
    );
  });

  let isClearingCache = false;
  ipcMain.handle("clear-altus-cache", async ({ sender, senderFrame }) => {
    if (
      isClearingCache ||
      sender !== mainWindow.webContents ||
      senderFrame !== sender.mainFrame
    ) {
      return getStorageStats(
        app.getPath("userData"),
        electronTabStore.get("tabs") ?? []
      );
    }
    isClearingCache = true;

    try {
      return await clearAltusCache({
        tabStore: electronTabStore,
        userDataPath: app.getPath("userData"),
        defaultSession: session.defaultSession,
        getPartitionSession: (partition) => session.fromPartition(partition),
      });
    } finally {
      isClearingCache = false;
    }
  });

  let isResetting = false;
  ipcMain.handle("reset-altus", async ({ sender, senderFrame }) => {
    if (
      isResetting ||
      sender !== mainWindow.webContents ||
      senderFrame !== sender.mainFrame
    ) {
      return;
    }
    isResetting = true;

    try {
      const autoLauncher = new AutoLaunch({ name: "Altus" });
      await resetAltus({
        tabStore: electronTabStore,
        settingsStore: electronSettingsStore,
        themeStore: electronThemeStore,
        scriptStore: electronScriptStore,
        windowStateStore: windowState,
        sessionPermissions,
        userDataPath: app.getPath("userData"),
        defaultSession: session.defaultSession,
        getPartitionSession: (partition) => session.fromPartition(partition),
        disableAutoLaunch: () => autoLauncher.disable(),
        destroyTray: () => {
          if (tray) {
            tray.destroy();
            tray = undefined;
          }
        },
        releaseSingleInstanceLock: () => app.releaseSingleInstanceLock(),
        relaunch: () => app.relaunch(),
        exit: (code = 0) => app.exit(code),
      });
    } finally {
      isResetting = false;
    }
  });

  ipcMain.handle("get-whatsapp-preload-path", () => {
    return pathToFileURL(path.join(__dirname, "whatsapp.preload.cjs")).href;
  });

  if (import.meta.env.DEV) {
    ipcMain.on("is-showcase-mode", (event) => {
      event.returnValue = showcaseMode;
    });
  }

  ipcMain.handle("settings-store-get", () => {
    // Repair settings written before the tray dependency existed.
    const settings = applySettingInvariants(electronSettingsStore.store);
    if (settings !== electronSettingsStore.store) {
      electronSettingsStore.store = settings;
    }
    return settings;
  });

  ipcMain.handle(
    "settings-store-set",
    (_event, key: SettingKey, value: Settings[SettingKey]["value"] | undefined) => {
      if (value === undefined) {
        electronSettingsStore.delete(key);
        return electronSettingsStore.store;
      }

      const previous = electronSettingsStore.store;
      const settings = applySettingInvariants(
        applySettingIntent({ ...previous, [key]: { value } }, key)
      );
      electronSettingsStore.store = settings;

      if (settings.autoHideMenuBar.value !== previous.autoHideMenuBar.value) {
        changeAutoHideMenuBar(mainWindow, settings.autoHideMenuBar.value);
      }
      if (settings.trayIcon.value !== previous.trayIcon.value) {
        toggleTray(mainWindow, settings.trayIcon.value);
      }
      if (key === "keybindings") {
        refreshApplicationMenu(mainWindow);
      }
      if (settings.appTheme?.value !== previous.appTheme?.value) {
        mainWindow.setBackgroundColor(getActiveAppThemeWindowBackground());
        refreshApplicationMenu(mainWindow);
      } else if (
        settings.systemLightAppTheme?.value !==
          previous.systemLightAppTheme?.value ||
        settings.systemDarkAppTheme?.value !==
          previous.systemDarkAppTheme?.value
      ) {
        mainWindow.setBackgroundColor(getActiveAppThemeWindowBackground());
      }
      if (settings.translucentUI?.value !== previous.translucentUI?.value) {
        refreshApplicationMenu(mainWindow);
      }

      return settings;
    }
  );

  ipcMain.handle("tab-store-get", () => {
    return electronTabStore.store;
  });

  ipcMain.handle(
    "tab-store-set",
    (_event, key: keyof TabStore, value: TabStore[keyof TabStore] | undefined) => {
      if (value === undefined) {
        electronTabStore.delete(key);
      } else {
        electronTabStore.set(key, value);
      }
      if (key === "tabs" || key === "selectedTabId") {
        refreshMenuIfScriptsChanged(mainWindow);
      }
    }
  );

  ipcMain.handle("theme-store-get", () => {
    return electronThemeStore.store;
  });

  ipcMain.handle(
    "theme-store-set",
    (_event, key: keyof ThemeStore, value: ThemeStore[keyof ThemeStore] | undefined) => {
      const result =
        value === undefined
          ? electronThemeStore.delete(key)
          : electronThemeStore.set(key, value);
      if (key === "appThemes") {
        mainWindow.setBackgroundColor(getActiveAppThemeWindowBackground());
        refreshApplicationMenu(mainWindow);
      }
      return result;
    }
  );

  ipcMain.handle("script-store-get", () => {
    return {
      scripts: normalizeScripts(electronScriptStore.get("scripts")),
    };
  });

  ipcMain.handle(
    "script-store-set",
    (
      _event,
      key: keyof ScriptStore,
      value: ScriptStore[keyof ScriptStore] | undefined
    ) => {
      if (value === undefined) {
        electronScriptStore.delete(key);
      } else if (key === "scripts") {
        electronScriptStore.set(key, normalizeScripts(value));
      }
      refreshMenuIfScriptsChanged(mainWindow);
    }
  );

  ipcMain.on("get-tab-scripts-sync", (event, tabId?: string) => {
    const tabs = electronTabStore.get("tabs") ?? [];
    let tab = typeof tabId === "string" ? tabs.find((t) => t.id === tabId) : undefined;
    if (!tab && event.sender.session?.storagePath) {
      const partitionBasename = path
        .basename(event.sender.session.storagePath)
        .toLowerCase();
      tab = tabs.find((t) => t.id.toLowerCase() === partitionBasename);
    }
    const scripts = normalizeScripts(electronScriptStore.get("scripts"));
    event.returnValue = scripts.filter((script) =>
      shouldAutoRunScriptInTab(script, tab)
    );
  });

  ipcMain.handle("init-permission-handler", (_, partitionId: string) => {
    session
      .fromPartition(partitionId)
      .setPermissionRequestHandler((_, permission, callback) => {
        callback(isPartitionPermissionGranted(sessionPermissions, partitionId, permission));
      });
  });

  ipcMain.handle(
    "toggle-notifications",
    (_event, enabled: boolean, partitionId: string) => {
      if (enabled) {
        sessionPermissions.notifications.add(partitionId);
      } else {
        sessionPermissions.notifications.delete(partitionId);
      }
    }
  );

  ipcMain.handle(
    "toggle-media-permission",
    (_event, enabled: boolean, partitionId: string) => {
      if (enabled) {
        sessionPermissions.media.add(partitionId);
      } else {
        sessionPermissions.media.delete(partitionId);
      }
    }
  );

  ipcMain.on("open-link", (_event, url: string) => {
    shell.openExternal(url);
  });

  ipcMain.handle(
    "show-message-box",
    (_event, options: Electron.MessageBoxOptions) => {
      return dialog.showMessageBox(options);
    }
  );

  ipcMain.handle("get-app-menu", () => {
    const menu = Menu.getApplicationMenu();
    if (!menu) return;
    const cloneableMenu = getCloneableMenu(menu);
    return cloneableMenu;
  });

  ipcMain.handle("menu-item-click", (_event, id: string) => {
    const menu = Menu.getApplicationMenu();
    if (!menu) return;
    const item = menu.getMenuItemById(id);
    if (!item) return;
    const focusedWindow = BrowserWindow.getFocusedWindow();
    if (!focusedWindow) return;
    const focusedWebContents = focusedWindow.webContents;
    item.click(undefined, focusedWindow, focusedWebContents);
  });

  ipcMain.handle("minimize-window", () => {
    mainWindow.minimize();
  });

  ipcMain.handle("maximize-window", () => {
    mainWindow.maximize();
  });

  ipcMain.handle("restore-window", () => {
    mainWindow.restore();
  });

  ipcMain.handle("close-window", () => {
    mainWindow.close();
  });

  ipcMain.handle("is-maximized", () => {
    return mainWindow.isMaximized();
  });

  ipcMain.handle("is-blurred", () => {
    return !mainWindow.isFocused();
  });

  ipcMain.on("zoom", ({ sender }, type) => {
    const currentZoomFactor = sender.getZoomFactor();
    switch (type) {
      case "in":
        sender.setZoomFactor(currentZoomFactor + 0.1);
        break;
      case "out":
        sender.setZoomFactor(currentZoomFactor - 0.1);
        break;
      default:
        sender.setZoomFactor(1);
        break;
    }
  });

  ipcMain.on("notification-click", (_, tabId) => {
    if (typeof tabId !== "string") return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send("notification-click", tabId);
  });

  ipcMain.on("message-count", (_, detail) => {
    mainWindow.webContents.send("message-count", detail);
    if (!getSettingWithDefault("notificationBadge")) {
      return;
    }
    const messageCount = detail.messageCount;
    if (messageCount) {
      switch (process.platform) {
        case "darwin":
          app.dock?.setBadge("·");
          break;
        default:
          if (tray) tray.setImage(trayNotificationIcon);
          mainWindow.setOverlayIcon(mainNotificationIcon, "Notification badge");
          break;
      }
    } else {
      switch (process.platform) {
        case "darwin":
          app.dock?.setBadge("");
          break;
        default:
          if (tray) tray.setImage(trayIcon);
          mainWindow.setOverlayIcon(null, "Notification badge empty");
          break;
      }
    }
  });
}

type CloneableMenuItem = Omit<MenuItem, "menu" | "submenu" | "click"> & {
  submenu?: CloneableMenu;
};
export type CloneableMenu = CloneableMenuItem[];

function getCloneableMenu(menu: Menu) {
  return menu.items.map(getCloneableMenuItem);
}

function getCloneableMenuItem(item: MenuItem): CloneableMenuItem {
  const cloneableItem = { ...item } as CloneableMenuItem & {
    menu?: Menu;
    submenu?: Menu;
    click?: () => void;
  };
  delete cloneableItem["menu"];
  delete cloneableItem["click"];
  if (cloneableItem.submenu) {
    (cloneableItem as CloneableMenuItem).submenu = getCloneableMenu(
      cloneableItem.submenu as Menu
    );
  }
  cloneableItem.checked = item.checked;
  return cloneableItem;
}

function getManualScriptsForActiveTab() {
  const tabs = electronTabStore.get("tabs") ?? [];
  const selectedTabId = electronTabStore.get("selectedTabId");
  const activeTab =
    tabs.find((tab) => tab.id === selectedTabId) ?? tabs[0] ?? null;
  const scripts = normalizeScripts(electronScriptStore.get("scripts"));
  return scripts.filter((script) =>
    canManuallyRunScriptInTab(script, activeTab)
  );
}

function getManualScriptsMenuSignature() {
  return JSON.stringify(
    getManualScriptsForActiveTab().map((script) => [script.id, script.name])
  );
}

function refreshApplicationMenu(mainWindow: BrowserWindow) {
  lastMenuScriptsSignature = getManualScriptsMenuSignature();
  const menu = getLocalizedMainMenu();
  Menu.setApplicationMenu(menu);
  mainWindow.webContents.send("reload-custom-title-bar");
}

function refreshMenuIfScriptsChanged(mainWindow: BrowserWindow) {
  if (!isI18NInitialized) return;
  const nextSignature = getManualScriptsMenuSignature();
  if (nextSignature === lastMenuScriptsSignature) return;
  refreshApplicationMenu(mainWindow);
}

async function initializeI18N(mainWindow: BrowserWindow) {
  electronI18N.setLanguageChangeCallback((language) => {
    electronSettingsStore.set("language", {
      value: language,
    });
  });

  electronI18N.setLanguageLoadedCallback(() => {
    isI18NInitialized = true;
    refreshApplicationMenu(mainWindow);
    mainWindow.webContents.send("reload-translations");
  });

  try {
    await electronI18N.initialize();

    const initialLanguage = getSettingWithDefault("language");
    electronI18N.setLanguage(initialLanguage);
  } catch (error) {
    console.error(error);
  }
}

const versionInfo = `Altus: ${app.getVersion()}
Electron: ${process.versions.electron}
Chrome: ${process.versions.chrome}
V8: ${process.versions.v8}
OS: ${os.type()} ${os.arch()} ${os.release()}`;

const aboutDialogText = `With help from: MarceloZapatta, Dafnik, dmcdo, insign, srevinsaju, maicol07, ngmoviedo.

Thanks to: vednoc for Dark WhatsApp theme.
  
${versionInfo}`;

function getLocalizedMainMenu() {
  const keybindings = normalizeKeybindings(getSettingWithDefault("keybindings"));
  const manualScriptsForActiveTab = getManualScriptsForActiveTab();
  const menuTemplate: (
    | Electron.MenuItemConstructorOptions
    | Electron.MenuItem
  )[] = [
    {
      label: electronI18N.t("&File"),
      submenu: [
        {
          label: electronI18N.t("Start &New Chat"),
          accelerator: keybindings.startNewChat || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("new-chat");
          },
          id: "start-new-chat",
        },
        {
          label: electronI18N.t("Force &Reload"),
          role: "forceReload",
          id: "force-reload",
        },
        {
          label: electronI18N.t("&Quit"),
          id: "quit",
          accelerator: keybindings.quit || undefined,
          acceleratorWorksWhenHidden: false,
          click: quitApp,
        },
      ],
    },
    {
      label: electronI18N.t("&Edit"),
      submenu: [
        {
          label: electronI18N.t("Undo"),
          role: "undo",
          id: "undo",
        },
        {
          label: electronI18N.t("Redo"),
          role: "redo",
          id: "redo",
        },
        {
          type: "separator",
        },
        {
          label: electronI18N.t("Cut"),
          role: "cut",
          id: "cut",
        },
        {
          label: electronI18N.t("Copy"),
          role: "copy",
          id: "copy",
        },
        {
          label: electronI18N.t("Paste"),
          role: "paste",
          id: "paste",
        },
        {
          label: electronI18N.t("Select All"),
          role: "selectAll",
          id: "select-all",
        },
        {
          type: "separator",
        },
        {
          label: electronI18N.t("Language"),
          submenu: languages.map((lang) => {
            return {
              label: electronI18N.t(lang),
              type: "radio",
              checked: electronI18N.getLanguage() === lang,
              click: () => {
                electronI18N.setLanguage(lang);
              },
              id: lang,
            };
          }),
        },
      ],
    },
    {
      label: electronI18N.t("Tab"),
      submenu: [
        {
          label: electronI18N.t("Add New Tab"),
          accelerator: keybindings.addNewTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("add-new-tab");
          },
          id: "add-new-tab",
        },
        {
          label: electronI18N.t("Edit Active Tab"),
          accelerator: keybindings.editActiveTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("edit-active-tab");
          },
          id: "edit-active-tab",
        },
        {
          label: electronI18N.t("Close Active Tab"),
          accelerator: keybindings.closeActiveTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("close-active-tab");
          },
          id: "close-active-tab",
        },
        {
          label: electronI18N.t("Open Tab DevTools"),
          accelerator: keybindings.openTabDevTools || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("open-tab-devtools");
          },
          id: "open-tab-devtools",
        },
        {
          label: electronI18N.t("Restore Tab"),
          accelerator: keybindings.restoreTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("restore-tab");
          },
          id: "restore-tab",
        },
        {
          type: "separator",
        },
        {
          label: electronI18N.t("Go to Next Tab"),
          accelerator: keybindings.nextTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("next-tab");
          },
          id: "next-tab",
        },
        {
          label: electronI18N.t("Go to Previous Tab"),
          accelerator: keybindings.previousTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("previous-tab");
          },
          id: "previous-tab",
        },
        {
          type: "separator",
        },
        {
          label: electronI18N.t("Go to First Tab"),
          accelerator: keybindings.firstTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("first-tab");
          },
          id: "first-tab",
        },
        {
          label: electronI18N.t("Go to Last Tab"),
          accelerator: keybindings.lastTab || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("last-tab");
          },
          id: "last-tab",
        },
      ],
    },
    {
      label: electronI18N.t("Themes"),
      submenu: [
        {
          label: electronI18N.t("Theme Manager"),
          accelerator: keybindings.openThemeManager || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("open-theme-manager");
          },
          id: "open-theme-manager",
        },
        {
          type: "separator",
        },
        {
          label: electronI18N.t("appTheme"),
          submenu: [
            ...APP_THEMES.map((appTheme) => ({
              id: appTheme.id,
              label: electronI18N.t(appTheme.nameKey),
            })),
            ...(electronThemeStore.get("appThemes") ?? []).map(
              (customTheme) => ({
                id: customTheme.id,
                label: customTheme.name,
              })
            ),
          ].map((entry) => ({
            label: entry.label,
            type: "radio" as const,
            checked: getSettingWithDefault("appTheme") === entry.id,
            click: () => applyAppThemeSelection(entry.id),
            id: `app-theme-${entry.id}`,
          })),
        },
        {
          label: electronI18N.t("translucentUI"),
          type: "checkbox",
          checked: getSettingWithDefault("translucentUI"),
          click: () => {
            const next = !getSettingWithDefault("translucentUI");
            electronSettingsStore.set("translucentUI", { value: next });
            const window = getActiveMainWindow();
            if (window) {
              window.webContents.send("translucent-ui-changed", next);
              refreshApplicationMenu(window);
            }
          },
          id: "toggle-translucent-ui",
        },
      ],
    },
    {
      label: electronI18N.t("Scripts"),
      submenu: [
        {
          label: electronI18N.t("Scripts Manager"),
          accelerator: keybindings.openScriptsManager || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("open-scripts-manager");
          },
          id: "open-scripts-manager",
        },
        ...(manualScriptsForActiveTab.length > 0
          ? [
              {
                type: "separator" as const,
              },
              {
                label: electronI18N.t("Run Script"),
                id: "run-script-menu",
                submenu: manualScriptsForActiveTab.map((script) => ({
                  label: script.name,
                  id: `run-script-${script.id}`,
                  click() {
                    const window = BrowserWindow.getFocusedWindow();
                    if (window) {
                      window.webContents.send("run-script", script.id);
                    }
                  },
                })),
              },
            ]
          : []),
      ],
    },
    {
      label: electronI18N.t("&Settings"),
      submenu: [
        {
          label: electronI18N.t("&Settings"),
          accelerator: keybindings.openSettings || undefined,
          click() {
            const window = BrowserWindow.getFocusedWindow();
            if (window) window.webContents.send("open-settings");
          },
          id: "open-settings",
        },
      ],
    },
    {
      label: electronI18N.t("&Help"),
      submenu: [
        {
          label: electronI18N.t("&About"),
          click() {
            dialog
              .showMessageBox({
                type: "info",
                title: `Altus v${app.getVersion()}`,
                message: `Made by Aman Harwara.`,
                detail: aboutDialogText,
                icon: mainIcon,
                buttons: ["Copy Version Info", "OK"],
              })
              .then(async (res) => {
                const buttonClicked = res.response;
                switch (buttonClicked) {
                  case 0:
                    await clipboard.writeText(versionInfo);
                    break;
                }
              })
              .catch((err) => {
                console.error(err);
              });
          },
          id: "about",
        },
        {
          label: electronI18N.t("Check For &Updates"),
          accelerator: keybindings.checkForUpdates || undefined,
          click() {
            dialog
              .showMessageBox({
                type: "question",
                message: "Check for Updates?",
                detail: `Current version: v${app.getVersion()}`,
                buttons: ["Yes", "No"],
              })
              .then((res) => {
                const buttonClicked = res.response;
                if (buttonClicked === 0) {
                  // checkUpdates().catch((err) => console.error(err));
                }
              })
              .catch((err) => console.error(err));
          },
          id: "check-for-updates",
        },
        {
          label: electronI18N.t("Links"),
          submenu: [
            {
              label: electronI18N.t("Report Bugs/Issues"),
              click: () => {
                shell.openExternal(
                  "https://gitlab.com/amanharwara/altus/-/issues"
                );
              },
              id: "report-bugs-issues",
            },
            {
              label: electronI18N.t("Website"),
              click: () => {
                shell.openExternal("https://amanharwara.com");
              },
              id: "website",
            },
            {
              label: electronI18N.t("Repository"),
              click: () => {
                shell.openExternal("https://www.github.com/amanharwara/altus");
              },
              id: "repository",
            },
          ],
        },
        {
          label: electronI18N.t("Open &DevTools"),
          role: "toggleDevTools",
          id: "toggle-dev-tools",
        },
      ],
    },
  ];

  return Menu.buildFromTemplate(menuTemplate);
}

function getLocalizedTrayMenu() {
  const menuTemplate: (
    | Electron.MenuItemConstructorOptions
    | Electron.MenuItem
  )[] = [
    {
      label: electronI18N.t("Maximize"),
      click() {
        const window = BrowserWindow.getAllWindows()[0];
        if (window) window.show();
      },
    },
    {
      label: electronI18N.t("Minimize to Tray"),
      click() {
        const window = BrowserWindow.getAllWindows()[0];
        if (window) window.hide();
      },
    },
    {
      label: electronI18N.t("Quit"),
      click: quitApp,
    },
  ];

  return Menu.buildFromTemplate(menuTemplate);
}
