import fs from "node:fs";
import { readdir, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pruneUnusedPartitions, registerStorageHandlers } from "../src/storage";
import { getDefaultTab } from "../src/stores/tabs/common";
import { electronTabStore } from "../src/stores/tabs/electron";

const desktop = vi.hoisted(() => {
  const sender = { mainFrame: {} };
  const makeSession = () => ({
    clearCodeCaches: vi.fn(),
    clearCache: vi.fn(),
    clearData: vi.fn(),
  });
  return {
    sender,
    handlers: new Map<string, (event: unknown) => Promise<unknown>>(),
    app: { on: vi.fn(), exit: vi.fn(), relaunch: vi.fn(), getPath: vi.fn() },
    dialog: { showMessageBox: vi.fn() },
    sessions: [makeSession(), makeSession(), makeSession()],
    cleared: vi.fn(),
  };
});

vi.mock("electron", () => ({
  app: desktop.app,
  dialog: desktop.dialog,
  BrowserWindow: { getAllWindows: () => [{ webContents: desktop.sender }] },
  ipcMain: { handle: desktop.handlers.set.bind(desktop.handlers) },
  session: {
    defaultSession: desktop.sessions[0],
    fromPartition: (id: string) => desktop.sessions[id === "persist:open" ? 1 : 2],
  },
}));
vi.mock("electron-store", () => ({
  default: class {
    constructor(private options: { name: string; defaults: Record<string, unknown> }) {}
    get store() { return this.options.defaults; }
    get(key: string) { return this.store[key]; }
    clear() { desktop.cleared(this.options.name); }
    onDidChange = vi.fn();
  },
}));

let profile: string;
const event = { sender: desktop.sender, senderFrame: desktop.sender.mainFrame };
const invoke = (action: string) => desktop.handlers.get("storage-" + action)!(event);

beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), "altus-storage-"));
  desktop.app.getPath.mockReturnValue(profile);
  const tabs = electronTabStore.store;
  tabs.tabs = [{ ...getDefaultTab(), id: "open" }];
  tabs.previouslyClosedTab = { ...getDefaultTab(), id: "closed" };
  const { electronI18N } = await import("../src/i18n/electron");
  vi.spyOn(electronI18N, "t").mockImplementation((key) => key);
  registerStorageHandlers({ clear: () => desktop.cleared("windowState") });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(profile, { recursive: true, force: true });
});

it("clears HTTP and code caches for the shell, open tab and restorable tab", async () => {
  await invoke("clear-cache");
  for (const current of desktop.sessions) {
    expect(current.clearCache).toHaveBeenCalledOnce();
    expect(current.clearCodeCaches).toHaveBeenCalledExactlyOnceWith({});
    expect(current.clearData).not.toHaveBeenCalled();
  }
  expect(desktop.cleared).not.toHaveBeenCalled();
});

it("rejects subframes and defaults the native reset prompt to cancel", async () => {
  expect(() => desktop.handlers.get("storage-reset")!({ ...event, senderFrame: {} })).toThrow();
  expect(desktop.dialog.showMessageBox).not.toHaveBeenCalled();
  desktop.dialog.showMessageBox.mockResolvedValue({ response: 0 });
  await invoke("reset");
  expect(desktop.dialog.showMessageBox).toHaveBeenCalledWith(expect.anything(),
    expect.objectContaining({ defaultId: 0, cancelId: 0 }));
  expect(desktop.cleared).not.toHaveBeenCalled();
  expect(desktop.sessions[0].clearData).not.toHaveBeenCalled();
  expect(desktop.app.relaunch).not.toHaveBeenCalled();
});

it("resets the shell and all stores before restarting after confirmation", async () => {
  desktop.dialog.showMessageBox.mockResolvedValue({ response: 1 });
  await invoke("reset");
  expect(desktop.sessions[0].clearData).toHaveBeenCalledOnce();
  expect(desktop.cleared.mock.calls.flat()).toEqual(["settings", "themes", "scripts", "windowState", "tabs"]);
  expect(desktop.app.relaunch).toHaveBeenCalledBefore(desktop.app.exit);
});

it("keeps restorable partitions until reset and leaves downloads alone on restart", async () => {
  const partitions = join(profile, "Partitions");
  for (const name of ["open", "closed", "obsolete"]) {
    await mkdir(join(partitions, name), { recursive: true });
  }
  await mkdir(join(profile, "Downloads"));
  pruneUnusedPartitions(
    [{ ...getDefaultTab(), id: "Open" }],
    { ...getDefaultTab(), id: "Closed" },
    profile
  );
  expect((await readdir(partitions)).sort()).toEqual(["closed", "open"]);
  pruneUnusedPartitions([], null, profile);
  expect(await readdir(partitions)).toEqual([]);
  expect(await readdir(profile)).toContain("Downloads");
});

it("is a no-op when the Partitions directory does not exist", () => {
  const rmSyncSpy = vi.spyOn(fs, "rmSync");
  expect(() =>
    pruneUnusedPartitions([{ id: "ActiveTab1" }], { id: "ClosedTab2" }, profile)
  ).not.toThrow();
  expect(rmSyncSpy).not.toHaveBeenCalled();
  expect(fs.existsSync(join(profile, "Partitions"))).toBe(false);
});

it("continues pruning remaining unused partitions if one removal fails", async () => {
  const partitions = join(profile, "Partitions");
  const activePartition = join(partitions, "keepme123");
  const lockedPartition = join(partitions, "locked_unused");
  const removablePartition = join(partitions, "removable_unused");
  for (const dir of [activePartition, lockedPartition, removablePartition]) {
    await mkdir(dir, { recursive: true });
  }

  const realRmSync = fs.rmSync.bind(fs);
  const lockError = Object.assign(new Error("EBUSY: resource busy or locked"), {
    code: "EBUSY",
  });
  const rmSyncSpy = vi.spyOn(fs, "rmSync").mockImplementation((target, options) => {
    if (target === lockedPartition) throw lockError;
    return realRmSync(target, options);
  });
  const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() =>
    pruneUnusedPartitions([{ id: "KeepMe123" }], null, profile)
  ).not.toThrow();

  expect(rmSyncSpy).toHaveBeenCalledWith(lockedPartition, {
    recursive: true,
    force: true,
    maxRetries: 3,
  });
  expect(rmSyncSpy).toHaveBeenCalledWith(removablePartition, {
    recursive: true,
    force: true,
    maxRetries: 3,
  });
  expect(consoleErrorSpy).toHaveBeenCalledOnce();
  expect(consoleErrorSpy).toHaveBeenCalledWith(
    expect.stringContaining("locked_unused"),
    lockError
  );
  expect((await readdir(partitions)).sort()).toEqual(["keepme123", "locked_unused"]);
});

it("logs and returns without throwing if reading the Partitions directory fails", async () => {
  await mkdir(join(profile, "Partitions"), { recursive: true });
  const readError = Object.assign(new Error("EACCES: permission denied"), {
    code: "EACCES",
  });
  vi.spyOn(fs, "readdirSync").mockImplementation(() => {
    throw readError;
  });
  const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() =>
    pruneUnusedPartitions([{ id: "ActiveTab1" }], null, profile)
  ).not.toThrow();

  expect(consoleErrorSpy).toHaveBeenCalledOnce();
  expect(consoleErrorSpy).toHaveBeenCalledWith(
    expect.stringContaining("partitions directory"),
    readError
  );
});

async function addFile(relativePath: string, bytes: number) {
  const path = join(profile, relativePath);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, Buffer.alloc(bytes));
}

it("counts HTTP, compiled code, graphics and shader caches once across profiles", async () => {
  await addFile("settings.json", 2);
  await addFile("Partitions/OPEN/IndexedDB/data", 4);
  await addFile("Partitions/closed/Cookies", 6);
  await addFile("Cache/Cache_Data/data_0", 10);
  await addFile("Partitions/open/Code Cache/js/script", 20);
  await addFile("Partitions/closed/GPUCache/index", 30);
  await addFile("ShaderCache/GPUCache/index", 40);
  await addFile("Partitions/open/DawnWebGPUCache/index", 50);
  await addFile("DawnGraphiteCache/index", 60);
  expect(await invoke("stats")).toEqual({
    profileBytes: 222,
    cacheBytes: 210,
    appBytes: 2,
    sessions: [
      { name: "New Tab", closed: true, bytes: 6 },
      { name: "New Tab", closed: false, bytes: 4 },
    ],
  });
});

it("keeps untracked partitions and site storage out of app data and HTTP cache", async () => {
  await addFile("Partitions/old/Service Worker/CacheStorage/data", 7);
  await addFile("Partitions/old/Cache/data", 3);
  expect(await invoke("stats")).toEqual({
    profileBytes: 10,
    cacheBytes: 3,
    appBytes: 0,
    sessions: [
      { name: null, closed: false, bytes: 7 },
      { name: "New Tab", closed: false, bytes: 0 },
      { name: "New Tab", closed: true, bytes: 0 },
    ],
  });
});

it("reports partial failure and waits for outstanding cache work before allowing a retry", async () => {
  const pending = Promise.withResolvers<void>();
  desktop.sessions[0].clearCodeCaches.mockRejectedValueOnce(new Error("Unavailable"));
  desktop.sessions[1].clearCache.mockReturnValueOnce(pending.promise);
  const clearing = invoke("clear-cache");
  await expect(invoke("reset")).rejects.toThrow("in progress");
  pending.resolve();
  await expect(clearing).rejects.toThrow("Unavailable");
  await invoke("clear-cache");
  expect(desktop.sessions[2].clearCodeCaches).toHaveBeenCalledTimes(2);
  expect(desktop.dialog.showMessageBox).not.toHaveBeenCalled();
});
