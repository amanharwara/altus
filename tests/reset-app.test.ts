import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getDefaultSettings } from "../src/stores/settings/common";
import { TabStore, TabStoreDefaults, getDefaultTab } from "../src/stores/tabs/common";
import { ThemeStoreDefaults } from "../src/stores/themes/common";
import { ScriptStoreDefaults } from "../src/stores/scripts/common";
import {
  ResetAltusDeps,
  ResettableSession,
  getDefaultWindowState,
  resetAltus,
} from "../src/resetApp";

const tempDirs: string[] = [];

function createTempUserDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altus-reset-test-"));
  tempDirs.push(dir);
  return dir;
}

function createMockSession(): ResettableSession & {
  clearStorageData: ReturnType<typeof vi.fn>;
  clearCache: ReturnType<typeof vi.fn>;
} {
  return {
    clearStorageData: vi.fn(async () => undefined),
    clearCache: vi.fn(async () => undefined),
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("resetAltus", () => {
  it("clears sessions, resets all stores and partitions, disables auto-launch, and relaunches", async () => {
    const userDataPath = createTempUserDataDir();
    const partitionsDir = path.join(userDataPath, "Partitions");
    fs.mkdirSync(path.join(partitionsDir, "tab-1"), { recursive: true });
    fs.mkdirSync(path.join(partitionsDir, "orphan-partition"), { recursive: true });
    fs.writeFileSync(path.join(partitionsDir, "tab-1", "cookies"), "secret");

    const tab1 = { ...getDefaultTab(), id: "tab-1", name: "Work" };
    const closedTab = { ...getDefaultTab(), id: "tab-closed", name: "Old" };

    const tabStoreData: TabStore = {
      tabs: [tab1],
      previouslyClosedTab: closedTab,
      selectedTabId: tab1.id,
    };
    const tabStore: ResetAltusDeps["tabStore"] = {
      get: (key) => tabStore.store[key],
      store: tabStoreData,
    };
    const settingsStore = {
      store: {
        ...getDefaultSettings(),
        trayIcon: { value: false },
        language: { value: "es" as const },
        autoLaunch: { value: true },
      },
    };
    const themeStore = {
      store: {
        themes: [
          ...ThemeStoreDefaults().themes,
          { id: "custom-1", name: "Custom", css: "body {}" },
        ],
      },
    };
    const scriptStore = {
      store: {
        scripts: [
          {
            id: "script-1",
            name: "My Script",
            code: "console.log(1);",
            enabled: true,
            runAt: "page-load" as const,
            allowManualRun: true,
          },
        ],
      },
    };
    const windowStateStore = {
      store: { width: 1200, height: 800, x: 100, y: 200 },
    };
    const sessionPermissions = {
      notifications: new Set(["persist:tab-1"]),
      media: new Set(["persist:tab-1"]),
    };

    const defaultSession = createMockSession();
    const partitionSessions = new Map<string, ReturnType<typeof createMockSession>>();
    const getPartitionSession = vi.fn((partition: string) => {
      let s = partitionSessions.get(partition);
      if (!s) {
        s = createMockSession();
        partitionSessions.set(partition, s);
      }
      return s;
    });

    const disableAutoLaunch = vi.fn(async () => undefined);
    const destroyTray = vi.fn();
    const releaseSingleInstanceLock = vi.fn();
    const relaunch = vi.fn();
    const exit = vi.fn();

    await resetAltus({
      tabStore,
      settingsStore,
      themeStore,
      scriptStore,
      windowStateStore,
      sessionPermissions,
      userDataPath,
      defaultSession,
      getPartitionSession,
      disableAutoLaunch,
      destroyTray,
      releaseSingleInstanceLock,
      relaunch,
      exit,
    });

    expect([...partitionSessions.keys()].sort()).toEqual([
      "persist:orphan-partition",
      "persist:tab-1",
      "persist:tab-closed",
    ]);
    for (const s of partitionSessions.values()) {
      expect(s.clearStorageData).toHaveBeenCalledOnce();
      expect(s.clearCache).toHaveBeenCalledOnce();
    }
    expect(defaultSession.clearStorageData).toHaveBeenCalledOnce();
    expect(defaultSession.clearCache).toHaveBeenCalledOnce();

    expect(settingsStore.store).toEqual(getDefaultSettings());
    expect(tabStore.store).toEqual(TabStoreDefaults());
    expect(themeStore.store).toEqual(ThemeStoreDefaults());
    expect(scriptStore.store).toEqual(ScriptStoreDefaults());
    expect(windowStateStore.store).toEqual(getDefaultWindowState());

    expect(sessionPermissions.notifications.size).toBe(0);
    expect(sessionPermissions.media.size).toBe(0);

    expect(disableAutoLaunch).toHaveBeenCalledOnce();
    expect(fs.readdirSync(partitionsDir)).toEqual([]);

    expect(destroyTray).toHaveBeenCalledOnce();
    expect(releaseSingleInstanceLock).toHaveBeenCalledOnce();
    expect(relaunch).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("still completes store reset and relaunch if session clearing or auto-launch cleanup fails", async () => {
    const userDataPath = createTempUserDataDir();
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const tab1 = { ...getDefaultTab(), id: "tab-1" };
    const tabStore: ResetAltusDeps["tabStore"] = {
      get: (key) => tabStore.store[key],
      store: { tabs: [tab1], previouslyClosedTab: null, selectedTabId: tab1.id },
    };
    const settingsStore = {
      store: { ...getDefaultSettings(), exitPrompt: { value: true } },
    };
    const themeStore = { store: ThemeStoreDefaults() };
    const scriptStore = { store: ScriptStoreDefaults() };
    const windowStateStore = { store: { width: 900, height: 700, x: 10, y: 20 } };

    const failingSession: ResettableSession = {
      clearStorageData: vi.fn(async () => {
        throw new Error("storage locked");
      }),
      clearCache: vi.fn(async () => {
        throw new Error("cache locked");
      }),
    };

    const relaunch = vi.fn();
    const exit = vi.fn();

    await resetAltus({
      tabStore,
      settingsStore,
      themeStore,
      scriptStore,
      windowStateStore,
      sessionPermissions: { notifications: new Set(), media: new Set() },
      userDataPath,
      defaultSession: failingSession,
      getPartitionSession: () => failingSession,
      disableAutoLaunch: vi.fn(async () => {
        throw new Error("auto-launch unavailable");
      }),
      destroyTray: vi.fn(),
      relaunch,
      exit,
    });

    expect(settingsStore.store).toEqual(getDefaultSettings());
    expect(tabStore.store).toEqual(TabStoreDefaults());
    expect(windowStateStore.store).toEqual(getDefaultWindowState());
    expect(relaunch).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});
