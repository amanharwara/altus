import fs from "fs";
import path from "path";
import { Tab, TabStore, TabStoreDefaults } from "./stores/tabs/common";
import { Settings, getDefaultSettings } from "./stores/settings/common";
import { ThemeStore, ThemeStoreDefaults } from "./stores/themes/common";
import { ScriptStore, ScriptStoreDefaults } from "./stores/scripts/common";

export type WindowState = {
  width: number | null;
  height: number | null;
  x: number | null;
  y: number | null;
};

export const getDefaultWindowState = (): WindowState => ({
  width: null,
  height: null,
  x: null,
  y: null,
});

export interface ResettableSession {
  clearStorageData: () => Promise<void>;
  clearCache: () => Promise<void>;
}

export interface ResetAltusDeps {
  tabStore: {
    get: <K extends keyof TabStore>(key: K) => TabStore[K];
    store: TabStore;
  };
  settingsStore: {
    store: Settings;
  };
  themeStore: {
    store: ThemeStore;
  };
  scriptStore: {
    store: ScriptStore;
  };
  windowStateStore: {
    store: WindowState;
  };
  sessionPermissions: {
    notifications: Set<string>;
    media: Set<string>;
  };
  userDataPath: string;
  defaultSession: ResettableSession;
  getPartitionSession: (partition: string) => ResettableSession;
  disableAutoLaunch: () => Promise<unknown> | void;
  destroyTray: () => void;
  releaseSingleInstanceLock?: () => void;
  relaunch: () => void;
  exit: (exitCode?: number) => void;
}

function collectPartitionIds(
  tabs: Tab[] | undefined,
  previouslyClosedTab: Tab | null | undefined,
  partitionsDir: string
): string[] {
  const ids = new Set<string>();

  for (const tab of tabs ?? []) {
    if (tab?.id) ids.add(tab.id);
  }
  if (previouslyClosedTab?.id) {
    ids.add(previouslyClosedTab.id);
  }

  if (fs.existsSync(partitionsDir)) {
    try {
      for (const entry of fs.readdirSync(partitionsDir)) {
        if (entry) ids.add(entry);
      }
    } catch (error) {
      console.error("Failed to read Partitions directory during reset:", error);
    }
  }

  return [...ids];
}

async function clearSessionData(targetSession: ResettableSession) {
  try {
    await targetSession.clearStorageData();
  } catch (error) {
    console.error("Failed to clear session storage data during reset:", error);
  }

  try {
    await targetSession.clearCache();
  } catch (error) {
    console.error("Failed to clear session cache during reset:", error);
  }
}

export async function resetAltus(deps: ResetAltusDeps): Promise<void> {
  const partitionsDir = path.join(deps.userDataPath, "Partitions");
  const partitionIds = collectPartitionIds(
    deps.tabStore.get("tabs"),
    deps.tabStore.get("previouslyClosedTab"),
    partitionsDir
  );

  // Clear active Chromium session storage and caches before resetting stores.
  for (const id of partitionIds) {
    await clearSessionData(deps.getPartitionSession(`persist:${id}`));
  }
  await clearSessionData(deps.defaultSession);

  // Reset all persisted application stores to fresh defaults.
  deps.settingsStore.store = getDefaultSettings();
  deps.tabStore.store = TabStoreDefaults();
  deps.themeStore.store = ThemeStoreDefaults();
  deps.scriptStore.store = ScriptStoreDefaults();
  deps.windowStateStore.store = getDefaultWindowState();

  deps.sessionPermissions.notifications.clear();
  deps.sessionPermissions.media.clear();

  try {
    await deps.disableAutoLaunch();
  } catch (error) {
    console.error("Failed to disable auto-launch during reset:", error);
  }

  // Best-effort removal of partition directories. Any directory still locked
  // by Chromium (e.g. on Windows) will be pruned on the next startup since
  // tabStore has been cleared.
  if (fs.existsSync(partitionsDir)) {
    try {
      for (const entry of fs.readdirSync(partitionsDir)) {
        const partitionPath = path.join(partitionsDir, entry);
        try {
          fs.rmSync(partitionPath, { recursive: true, force: true });
        } catch (error) {
          console.error(
            `Failed to remove partition directory ${entry} during reset:`,
            error
          );
        }
      }
    } catch (error) {
      console.error("Failed to enumerate Partitions directory during reset:", error);
    }
  }

  deps.destroyTray();
  deps.releaseSingleInstanceLock?.();
  deps.relaunch();
  deps.exit(0);
}
