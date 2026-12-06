import { beforeEach, expect, it, vi } from "vitest";
import { DefaultKeybindings } from "../src/stores/settings/keybindings";

const storage = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  set: vi.fn((key: string, value: unknown) => {
    storage.data.set(key, value);
  }),
  delete: vi.fn((key: string) => {
    storage.data.delete(key);
  }),
}));

vi.mock("electron-store", () => ({
  default: class {
    has(key: string) {
      return storage.data.has(key);
    }
    get(key: string) {
      return storage.data.get(key);
    }
    set = storage.set;
    delete = storage.delete;
    onDidChange = vi.fn();
  },
}));

beforeEach(() => {
  vi.resetModules();
  storage.data.clear();
  storage.set.mockClear();
  storage.delete.mockClear();
});

it("migrates preventEnter=true to Ctrl+Enter for sendMessage and Enter for insertNewLine", async () => {
  storage.data.set("preventEnter", { value: true });
  storage.data.set("keybindings", {
    value: { ...DefaultKeybindings, addNewTab: "CmdOrCtrl+N" },
  });

  await import("../src/stores/settings/electron");

  expect(storage.set).toHaveBeenCalledExactlyOnceWith("keybindings", {
    value: {
      ...DefaultKeybindings,
      addNewTab: "CmdOrCtrl+N",
      sendMessage: "Ctrl+Return",
      insertNewLine: "Return",
    },
  });
  expect(storage.delete).toHaveBeenCalledExactlyOnceWith("preventEnter");
});

it("removes legacy preventEnter=false without modifying keybindings", async () => {
  storage.data.set("preventEnter", { value: false });

  await import("../src/stores/settings/electron");

  expect(storage.set).not.toHaveBeenCalled();
  expect(storage.delete).toHaveBeenCalledExactlyOnceWith("preventEnter");
});

it("does nothing when preventEnter is already absent", async () => {
  await import("../src/stores/settings/electron");

  expect(storage.set).not.toHaveBeenCalled();
  expect(storage.delete).not.toHaveBeenCalled();
});
