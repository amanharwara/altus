import { nanoid } from "nanoid";
import type { TabScriptOverrideValue } from "../scripts/common";

export type Tab = {
  id: string;
  name: string;
  messageCount?: number;
  config: {
    theme: string;
    media: boolean;
    notifications: boolean;
    sound: boolean;
    color: string | null;
    spellChecker: boolean;
    scriptOverrides?: Record<string, TabScriptOverrideValue>;
  };
};

export type TabStore = {
  tabs: Tab[];
  previouslyClosedTab: Tab | null;
  selectedTabId: string | undefined;
};

export const getDefaultTab = (): Tab => ({
  id: nanoid(),
  name: "New Tab",
  messageCount: 0,
  config: {
    theme: "altus",
    notifications: true,
    media: true,
    sound: true,
    color: null,
    spellChecker: true,
    scriptOverrides: {},
  },
});

export const TabStoreDefaults = (): TabStore => ({
  tabs: [],
  previouslyClosedTab: null,
  selectedTabId: undefined,
});

export type ElectronTabStoreIpcApi = {
  getStore: () => Promise<TabStore>;
  set: <T extends keyof TabStore>(key: T, value: TabStore[T]) => Promise<void>;
};
