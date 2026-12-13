import fs from "fs";
import path from "path";
import type { Tab, TabStore } from "./stores/tabs/common";
import type { StorageStats, TabStorageStat } from "./storageStatsCommon";

const CACHE_DIR_NAMES = new Set([
  "cache",
  "code cache",
  "gpucache",
  "dawncache",
  "dawngraphitecache",
  "dawnwebgpucache",
  "grshadercache",
  "shadercache",
  "component_crx_cache",
  "extensions_crx_cache",
]);

function isCacheDirName(name: string): boolean {
  return CACHE_DIR_NAMES.has(name.toLowerCase());
}

async function measureDirectory(
  dirPath: string,
  insideCache = false
): Promise<{ cacheBytes: number; nonCacheBytes: number }> {
  let cacheBytes = 0;
  let nonCacheBytes = 0;

  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return { cacheBytes: 0, nonCacheBytes: 0 };
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;

    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const childInsideCache = insideCache || isCacheDirName(entry.name);
      const child = await measureDirectory(fullPath, childInsideCache);
      cacheBytes += child.cacheBytes;
      nonCacheBytes += child.nonCacheBytes;
    } else if (entry.isFile()) {
      try {
        const stat = await fs.promises.lstat(fullPath);
        if (insideCache) {
          cacheBytes += stat.size;
        } else {
          nonCacheBytes += stat.size;
        }
      } catch {
        // Ignore transient or unreadable files while Chromium is running.
      }
    }
  }

  return { cacheBytes, nonCacheBytes };
}

export async function getStorageStats(
  userDataPath: string,
  tabs: readonly Pick<Tab, "id" | "name">[]
): Promise<StorageStats> {
  let sessionsBytes = 0;
  let cacheBytes = 0;
  let appDataBytes = 0;

  const partitionNonCacheBytes = new Map<string, number>();

  let rootEntries: fs.Dirent[];
  try {
    rootEntries = await fs.promises.readdir(userDataPath, {
      withFileTypes: true,
    });
  } catch {
    return {
      totalBytes: 0,
      sessionsBytes: 0,
      cacheBytes: 0,
      appDataBytes: 0,
      tabs: tabs.map((tab) => ({ id: tab.id, name: tab.name, bytes: 0 })),
    };
  }

  for (const entry of rootEntries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.join(userDataPath, entry.name);

    if (entry.isDirectory() && entry.name.toLowerCase() === "partitions") {
      let partitionEntries: fs.Dirent[];
      try {
        partitionEntries = await fs.promises.readdir(fullPath, {
          withFileTypes: true,
        });
      } catch {
        continue;
      }

      for (const partition of partitionEntries) {
        if (partition.isSymbolicLink() || !partition.isDirectory()) continue;
        const partitionPath = path.join(fullPath, partition.name);
        const measured = await measureDirectory(partitionPath, false);
        cacheBytes += measured.cacheBytes;
        sessionsBytes += measured.nonCacheBytes;
        partitionNonCacheBytes.set(
          partition.name.toLowerCase(),
          measured.nonCacheBytes
        );
      }
    } else if (entry.isDirectory()) {
      const measured = await measureDirectory(
        fullPath,
        isCacheDirName(entry.name)
      );
      cacheBytes += measured.cacheBytes;
      appDataBytes += measured.nonCacheBytes;
    } else if (entry.isFile()) {
      try {
        const stat = await fs.promises.lstat(fullPath);
        appDataBytes += stat.size;
      } catch {
        // Ignore transient files.
      }
    }
  }

  const tabStats: TabStorageStat[] = tabs.map((tab) => ({
    id: tab.id,
    name: tab.name,
    bytes: partitionNonCacheBytes.get(tab.id.toLowerCase()) ?? 0,
  }));

  return {
    totalBytes: sessionsBytes + cacheBytes + appDataBytes,
    sessionsBytes,
    cacheBytes,
    appDataBytes,
    tabs: tabStats,
  };
}

export interface CacheClearableSession {
  clearCache: () => Promise<void>;
  clearCodeCaches?: (options: Record<string, unknown>) => Promise<void>;
}

export interface ClearAltusCacheDeps {
  tabStore: {
    get: <K extends keyof TabStore>(key: K) => TabStore[K];
  };
  userDataPath: string;
  defaultSession: CacheClearableSession;
  getPartitionSession: (partition: string) => CacheClearableSession;
}

async function clearSessionCacheOnly(targetSession: CacheClearableSession) {
  try {
    await targetSession.clearCache();
  } catch (error) {
    console.error("Failed to clear session cache:", error);
  }

  if (typeof targetSession.clearCodeCaches === "function") {
    try {
      await targetSession.clearCodeCaches({});
    } catch (error) {
      console.error("Failed to clear session code caches:", error);
    }
  }
}

async function removeCacheDirsIn(dirPath: string) {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    if (!isCacheDirName(entry.name)) continue;

    const fullPath = path.join(dirPath, entry.name);
    try {
      await fs.promises.rm(fullPath, { recursive: true, force: true });
    } catch (error) {
      console.error(`Failed to remove cache directory ${entry.name}:`, error);
    }
  }
}

export async function clearAltusCache(
  deps: ClearAltusCacheDeps
): Promise<StorageStats> {
  const tabs = deps.tabStore.get("tabs") ?? [];
  const previouslyClosedTab = deps.tabStore.get("previouslyClosedTab");
  const partitionsDir = path.join(deps.userDataPath, "Partitions");

  const partitionIds = new Set<string>();
  for (const tab of tabs) {
    if (tab?.id) partitionIds.add(tab.id);
  }
  if (previouslyClosedTab?.id) {
    partitionIds.add(previouslyClosedTab.id);
  }

  try {
    const entries = await fs.promises.readdir(partitionsDir, {
      withFileTypes: true,
    });
    for (const entry of entries) {
      if (entry.isDirectory()) partitionIds.add(entry.name);
    }
  } catch {
    // Partitions directory may not exist yet.
  }

  for (const id of partitionIds) {
    await clearSessionCacheOnly(deps.getPartitionSession(`persist:${id}`));
  }
  await clearSessionCacheOnly(deps.defaultSession);

  // Best-effort removal of on-disk cache folders (never touches session data).
  await removeCacheDirsIn(deps.userDataPath);
  for (const id of partitionIds) {
    await removeCacheDirsIn(path.join(partitionsDir, id));
  }

  return getStorageStats(deps.userDataPath, tabs);
}
