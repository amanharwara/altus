import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatBytes } from "../src/storageStatsCommon";
import {
  CacheClearableSession,
  clearAltusCache,
  getStorageStats,
} from "../src/storageStats";
import { TabStore, getDefaultTab } from "../src/stores/tabs/common";

const tempDirs: string[] = [];

function createTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "altus-storage-test-"));
  tempDirs.push(dir);
  return dir;
}

function writeSizedFile(filePath: string, size: number) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, Buffer.alloc(size, 65));
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("formatBytes", () => {
  it("formats byte counts into human-readable units", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(250 * 1024)).toBe("250 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2.0 GB");
  });
});

describe("getStorageStats", () => {
  it("categorizes sessions, caches, app data, and per-tab partition sizes", async () => {
    const userDataPath = createTempDir();

    // App data
    writeSizedFile(path.join(userDataPath, "settings.json"), 100);
    writeSizedFile(path.join(userDataPath, "Local Storage", "leveldb", "001.ldb"), 200);

    // Top-level caches
    writeSizedFile(path.join(userDataPath, "Cache", "data_0"), 400);
    writeSizedFile(path.join(userDataPath, "GPUCache", "index"), 150);

    // Partition 1 (matches Tab 1 case-insensitively)
    writeSizedFile(path.join(userDataPath, "Partitions", "tab-a", "IndexedDB", "wa.db"), 1000);
    writeSizedFile(path.join(userDataPath, "Partitions", "tab-a", "Code Cache", "js.bin"), 350);

    // Partition 2 (matches Tab 2)
    writeSizedFile(path.join(userDataPath, "Partitions", "tab-b", "Cookies"), 500);

    // Orphan partition
    writeSizedFile(path.join(userDataPath, "Partitions", "orphan", "Cookies"), 250);

    const stats = await getStorageStats(userDataPath, [
      { id: "TAB-A", name: "Personal" },
      { id: "tab-b", name: "Work" },
      { id: "tab-empty", name: "Fresh" },
    ]);

    expect(stats.appDataBytes).toBe(300);
    expect(stats.cacheBytes).toBe(900);
    expect(stats.sessionsBytes).toBe(1750);
    expect(stats.totalBytes).toBe(2950);
    expect(stats.tabs).toEqual([
      { id: "TAB-A", name: "Personal", bytes: 1000 },
      { id: "tab-b", name: "Work", bytes: 500 },
      { id: "tab-empty", name: "Fresh", bytes: 0 },
    ]);
  });

  it("returns zeroes when userDataPath does not exist", async () => {
    const stats = await getStorageStats("/nonexistent/altus-path-xyz", [
      { id: "tab-1", name: "Personal" },
    ]);

    expect(stats).toEqual({
      totalBytes: 0,
      sessionsBytes: 0,
      cacheBytes: 0,
      appDataBytes: 0,
      tabs: [{ id: "tab-1", name: "Personal", bytes: 0 }],
    });
  });
});

describe("clearAltusCache", () => {
  it("clears only caches across sessions and disk while preserving settings and session data", async () => {
    const userDataPath = createTempDir();

    writeSizedFile(path.join(userDataPath, "settings.json"), 120);
    writeSizedFile(path.join(userDataPath, "Cache", "entry"), 600);
    writeSizedFile(path.join(userDataPath, "Partitions", "tab-1", "IndexedDB", "chats.db"), 2000);
    writeSizedFile(path.join(userDataPath, "Partitions", "tab-1", "Cache", "img.webp"), 800);
    writeSizedFile(path.join(userDataPath, "Partitions", "tab-1", "Code Cache", "bundle"), 400);

    const tab1 = { ...getDefaultTab(), id: "tab-1", name: "Personal" };
    const defaultSession: CacheClearableSession = {
      clearCache: vi.fn(async () => undefined),
      clearCodeCaches: vi.fn(async () => undefined),
    };
    const partitionSessions = new Map<string, CacheClearableSession>();
    const getPartitionSession = vi.fn((partition: string) => {
      let s = partitionSessions.get(partition);
      if (!s) {
        s = {
          clearCache: vi.fn(async () => undefined),
          clearCodeCaches: vi.fn(async () => undefined),
        };
        partitionSessions.set(partition, s);
      }
      return s;
    });

    const tabStoreData: TabStore = {
      tabs: [tab1],
      previouslyClosedTab: null,
      selectedTabId: tab1.id,
    };

    const updated = await clearAltusCache({
      tabStore: {
        get: (key) => tabStoreData[key],
      },
      userDataPath,
      defaultSession,
      getPartitionSession,
    });

    expect(defaultSession.clearCache).toHaveBeenCalledOnce();
    expect(defaultSession.clearCodeCaches).toHaveBeenCalledOnce();
    expect(getPartitionSession).toHaveBeenCalledWith("persist:tab-1");
    expect(partitionSessions.get("persist:tab-1")?.clearCache).toHaveBeenCalledOnce();
    expect(partitionSessions.get("persist:tab-1")?.clearCodeCaches).toHaveBeenCalledOnce();

    // Cache files removed, settings and session data intact
    expect(fs.existsSync(path.join(userDataPath, "Cache"))).toBe(false);
    expect(fs.existsSync(path.join(userDataPath, "Partitions", "tab-1", "Cache"))).toBe(false);
    expect(fs.existsSync(path.join(userDataPath, "settings.json"))).toBe(true);
    expect(
      fs.existsSync(path.join(userDataPath, "Partitions", "tab-1", "IndexedDB", "chats.db"))
    ).toBe(true);

    expect(updated).toEqual({
      totalBytes: 2120,
      sessionsBytes: 2000,
      cacheBytes: 0,
      appDataBytes: 120,
      tabs: [{ id: "tab-1", name: "Personal", bytes: 2000 }],
    });
  });
});
