import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pruneUnusedPartitions } from "../src/partitions";

let tempUserDataDir: string;

beforeEach(() => {
  tempUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "altus-partitions-"));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(tempUserDataDir, { recursive: true, force: true });
});

function createPartitionDir(name: string): string {
  const dir = path.join(tempUserDataDir, "Partitions", name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "session.dat"), "session-data");
  return dir;
}

it("preserves lowercase and mixed-case partitions for active tabs and previouslyClosedTab while pruning unused ones", () => {
  const activePartition = createPartitionDir("ab_c123xyz");
  const mixedCasePartition = createPartitionDir("DeF456_UvW");
  const closedPartition = createPartitionDir("closedtab_789abc");
  const unusedPartitionA = createPartitionDir("stale_partition_1");
  const unusedPartitionB = createPartitionDir("Stale_Partition_2");

  pruneUnusedPartitions(
    [{ id: "Ab_C123xYz" }, { id: "dEf456_uVw" }],
    { id: "ClosedTab_789AbC" },
    tempUserDataDir
  );

  expect(fs.existsSync(activePartition)).toBe(true);
  expect(fs.existsSync(path.join(activePartition, "session.dat"))).toBe(true);
  expect(fs.existsSync(mixedCasePartition)).toBe(true);
  expect(fs.existsSync(closedPartition)).toBe(true);
  expect(fs.existsSync(path.join(closedPartition, "session.dat"))).toBe(true);
  expect(fs.existsSync(unusedPartitionA)).toBe(false);
  expect(fs.existsSync(unusedPartitionB)).toBe(false);
});

it("prunes all partitions when there are no active tabs and no previouslyClosedTab", () => {
  const orphan = createPartitionDir("orphan_tab");

  pruneUnusedPartitions([], null, tempUserDataDir);

  expect(fs.existsSync(orphan)).toBe(false);
  expect(fs.readdirSync(path.join(tempUserDataDir, "Partitions"))).toEqual([]);
});

it("is a no-op when the Partitions directory does not exist", () => {
  const rmSyncSpy = vi.spyOn(fs, "rmSync");

  expect(() =>
    pruneUnusedPartitions([{ id: "ActiveTab1" }], { id: "ClosedTab2" }, tempUserDataDir)
  ).not.toThrow();

  expect(rmSyncSpy).not.toHaveBeenCalled();
  expect(fs.existsSync(path.join(tempUserDataDir, "Partitions"))).toBe(false);
});

it("uses force: true and continues pruning remaining unused partitions if one removal fails", () => {
  const activePartition = createPartitionDir("keepme123");
  const lockedPartition = createPartitionDir("locked_unused");
  const removablePartition = createPartitionDir("removable_unused");

  const realRmSync = fs.rmSync.bind(fs);
  const lockError = Object.assign(new Error("EBUSY: resource busy or locked"), {
    code: "EBUSY",
  });
  const rmSyncSpy = vi.spyOn(fs, "rmSync").mockImplementation((target, options) => {
    if (target === lockedPartition) {
      throw lockError;
    }
    return realRmSync(target, options);
  });
  const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() =>
    pruneUnusedPartitions([{ id: "KeepMe123" }], null, tempUserDataDir)
  ).not.toThrow();

  expect(rmSyncSpy).toHaveBeenCalledWith(lockedPartition, {
    recursive: true,
    force: true,
  });
  expect(rmSyncSpy).toHaveBeenCalledWith(removablePartition, {
    recursive: true,
    force: true,
  });
  expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  expect(consoleErrorSpy).toHaveBeenCalledWith(
    expect.stringContaining("locked_unused"),
    lockError
  );
  expect(fs.existsSync(activePartition)).toBe(true);
  expect(fs.existsSync(lockedPartition)).toBe(true);
  expect(fs.existsSync(removablePartition)).toBe(false);
});

it("logs and returns without throwing if reading the Partitions directory fails", () => {
  fs.mkdirSync(path.join(tempUserDataDir, "Partitions"), { recursive: true });
  const readError = Object.assign(new Error("EACCES: permission denied"), {
    code: "EACCES",
  });
  vi.spyOn(fs, "readdirSync").mockImplementation(() => {
    throw readError;
  });
  const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  expect(() =>
    pruneUnusedPartitions([{ id: "ActiveTab1" }], null, tempUserDataDir)
  ).not.toThrow();

  expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  expect(consoleErrorSpy).toHaveBeenCalledWith(
    expect.stringContaining("partitions directory"),
    readError
  );
});
