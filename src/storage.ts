import { app, BrowserWindow, dialog, ipcMain, session } from "electron";
import fs from "node:fs";
import type { Tab } from "./stores/tabs/common";
import { opendir, lstat } from "node:fs/promises";
import { join } from "node:path";
import { electronI18N } from "./i18n/electron";
import { electronTabStore } from "./stores/tabs/electron";
import { electronSettingsStore } from "./stores/settings/electron";
import { electronScriptStore } from "./stores/scripts/electron";
import { electronThemeStore } from "./stores/themes/electron";

type SessionUsage = { name: string | null; closed: boolean; bytes: number };
export type StorageStats = {
  profileBytes: number;
  cacheBytes: number;
  appBytes: number;
  sessions: SessionUsage[];
};

export type StorageApi = {
  stats(): Promise<StorageStats>;
  clearCache(): Promise<void>;
  reset(): Promise<void>;
};

export function pruneUnusedPartitions(
  tabs: readonly Pick<Tab, "id">[],
  previouslyClosedTab: Pick<Tab, "id"> | null | undefined,
  userDataPath: string
) {
  const partitions = join(userDataPath, "Partitions");
  if (!fs.existsSync(partitions)) return;

  let entries: string[];
  try {
    entries = fs.readdirSync(partitions);
  } catch (error) {
    console.error("Failed to read partitions directory:", error);
    return;
  }

  const keep = new Set(tabs.map((tab) => tab.id.toLowerCase()));
  if (previouslyClosedTab) keep.add(previouslyClosedTab.id.toLowerCase());
  for (const id of entries) {
    if (keep.has(id.toLowerCase())) continue;

    try {
      fs.rmSync(join(partitions, id), {
        recursive: true,
        force: true,
        maxRetries: 3,
      });
    } catch (error) {
      console.error(`Failed to remove unused partition "${id}":`, error);
    }
  }
}

const cacheDirectories = new Set([
  "cache", "code cache", "gpucache", "dawncache", "dawngraphitecache",
  "dawnwebgpucache", "grshadercache", "shadercache", "component_crx_cache",
  "extensions_crx_cache",
]);

async function measureProfile(root: string): Promise<StorageStats> {
  const { tabs, previouslyClosedTab } = electronTabStore.store;
  const partitions = new Map<string, SessionUsage>();
  for (const tab of [...tabs, previouslyClosedTab]) {
    if (!tab) continue;
    const id = tab.id.toLowerCase();
    if (!partitions.has(id)) {
      partitions.set(id, { name: tab.name, closed: tab === previouslyClosedTab, bytes: 0 });
    }
  }

  const appData = { bytes: 0 };
  const cache = { bytes: 0 };
  const otherSessions: SessionUsage = { name: null, closed: false, bytes: 0 };
  const partitionsDir = join(root, "Partitions");

  // Each file contributes to exactly one category, including nested cache files.
  async function scan(directory: string, category: { bytes: number }) {
    for await (const entry of await opendir(directory)) {
      const path = join(directory, entry.name);
      try {
        if (entry.isFile()) {
          category.bytes += (await lstat(path)).size;
        } else if (entry.isDirectory()) {
          const name = entry.name.toLowerCase();
          if (directory === partitionsDir) {
            await scan(path, partitions.get(name) ?? otherSessions);
          } else {
            await scan(path, cacheDirectories.has(name) ? cache : category);
          }
        }
      } catch (error) {
        // Chromium can evict files or directories during the scan.
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }

  await scan(root, appData);
  const sessions = [...partitions.values()];
  if (otherSessions.bytes) sessions.push(otherSessions);
  sessions.sort((a, b) => b.bytes - a.bytes);
  const sessionBytes = sessions.reduce((sum, row) => sum + row.bytes, 0);
  return {
    profileBytes: sessionBytes + cache.bytes + appData.bytes,
    cacheBytes: cache.bytes,
    appBytes: appData.bytes,
    sessions,
  };
}

export function registerStorageHandlers(windowState: { clear(): void }) {
  const sessions = new Set<Electron.Session>();
  // Retain sessions for tabs closed since startup until their partitions are pruned.
  app.on("session-created", (current) => sessions.add(current));

  function profileSessions() {
    sessions.add(session.defaultSession);
    const { tabs, previouslyClosedTab } = electronTabStore.store;
    for (const tab of [...tabs, previouslyClosedTab]) {
      if (tab) sessions.add(session.fromPartition(`persist:${tab.id}`));
    }
    return [...sessions];
  }

  function shellWindow({ sender, senderFrame }: Electron.IpcMainInvokeEvent) {
    const shell = BrowserWindow.getAllWindows()[0];
    if (!shell || sender !== shell.webContents || senderFrame !== sender.mainFrame) {
      throw new Error("Storage controls are restricted to the Altus window");
    }
    return shell;
  }

  ipcMain.handle("storage-stats", async (event) => {
    shellWindow(event);
    return measureProfile(app.getPath("userData"));
  });

  let busy = false;
  async function exclusive(action: () => Promise<void>) {
    if (busy) throw new Error("Storage operation in progress");
    busy = true;
    try {
      await action();
    } finally {
      busy = false;
    }
  }

  ipcMain.handle("storage-clear-cache", (event) => {
    shellWindow(event);
    return exclusive(async () => {
      // Wait for every session before releasing the lock, even on partial failure.
      const results = await Promise.allSettled(profileSessions().flatMap((current) => [
        current.clearCache(),
        current.clearCodeCaches({}),
      ]));
      const failure = results.find((result) => result.status === "rejected");
      if (failure) throw failure.reason;
    });
  });

  ipcMain.handle("storage-reset", (event) => {
    const shell = shellWindow(event);
    return exclusive(async () => {
      const { t } = electronI18N;
      const { response } = await dialog.showMessageBox(shell, {
        type: "warning",
        message: t("resetAltusConfirm"),
        detail: t("resetAltusDescription"),
        buttons: [t("Cancel"), t("resetAndRestart")],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (response !== 1) return;

      await session.defaultSession.clearData();
      electronSettingsStore.clear();
      electronThemeStore.clear();
      electronScriptStore.clear();
      windowState.clear();
      // On relaunch, pruneUnusedPartitions removes all account directories
      // before any webview opens them. Never delete a live Chromium database.
      electronTabStore.clear();
      app.relaunch();
      app.exit(0);
    });
  });
}
