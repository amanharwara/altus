import {
  SetStoreFunction,
  createStore,
  reconcile,
  unwrap,
} from "solid-js/store";
import {
  TabStoreDefaults,
  type TabStore,
  type Tab,
  getDefaultTab,
} from "./common";
import type { TabScriptOverride } from "../scripts/common";
import { WebviewTag } from "electron";
import { createEffect, createMemo } from "solid-js";

const [tabStore, _updateTabStore] = createStore<TabStore>(TabStoreDefaults());

/**
 * Used to make sure the rendered webviews are not moved when a tab is drag-n-dropped.
 */
export const stableTabArray = createMemo(() => {
  return tabStore.tabs.toSorted((a, b) =>
    a.id > b.id ? 1 : a.id < b.id ? -1 : 0
  );
});

createEffect(() => {
  for (const tab of tabStore.tabs) {
    const mediaPermsValue = tab.config.media;
    if (mediaPermsValue === undefined) {
      const defaultValue = getDefaultTab().config.media;
      updateAndSyncTabStore(
        "tabs",
        (t) => t.id === tab.id,
        "config",
        "media",
        defaultValue
      );
    }
  }
});

window.electronTabStore.getStore().then((store) => {
  const hasNoTabsOnLoad = store.tabs.length === 0;
  if (hasNoTabsOnLoad) {
    const tab = getDefaultTab();
    store.tabs.push(tab);
    store.selectedTabId = tab.id;
  }
  const hasNoSelectedTabOnLoad = !store.selectedTabId && store.tabs.length > 0;
  if (hasNoSelectedTabOnLoad) {
    store.selectedTabId = store.tabs[0].id;
  }
  _updateTabStore(store);
  if (hasNoTabsOnLoad || hasNoSelectedTabOnLoad) {
    syncElectronTabStore();
  }
});

const updateAndSyncTabStore: SetStoreFunction<TabStore> = (
  ...args: unknown[]
) => {
  // @ts-expect-error Difficult to type, but works correctly
  _updateTabStore(...args);
  syncElectronTabStore();
};

function syncElectronTabStore() {
  const tabs = unwrap(tabStore.tabs);
  window.electronTabStore.set("tabs", tabs);

  const selectedTabId = unwrap(tabStore.selectedTabId);
  window.electronTabStore.set("selectedTabId", selectedTabId);

  const previouslyClosedTab = unwrap(tabStore.previouslyClosedTab);
  window.electronTabStore.set("previouslyClosedTab", previouslyClosedTab);
}

export function addTab(tab: Tab) {
  updateAndSyncTabStore("tabs", (tabs) => [...tabs, tab]);
  updateAndSyncTabStore("selectedTabId", tab.id);
}

export function removeTab(tab: Tab) {
  updateAndSyncTabStore("tabs", (tabs) => tabs.filter((t) => t.id !== tab.id));
  updateAndSyncTabStore("previouslyClosedTab", tab);
  if (tabStore.tabs.length > 0) {
    updateAndSyncTabStore("selectedTabId", tabStore.tabs[0].id);
  } else {
    addTab(getDefaultTab());
  }
}

export function moveTabToIndex(from: number, to: number) {
  updateAndSyncTabStore("tabs", (_tabs) => {
    const tabs = _tabs.slice();
    const [splicedTab] = tabs.splice(from, 1);
    tabs.splice(to, 0, splicedTab);
    return tabs;
  });
}

export function restoreTab() {
  const previouslyClosedTab = tabStore.previouslyClosedTab;
  if (previouslyClosedTab) {
    addTab(previouslyClosedTab);
    updateAndSyncTabStore("previouslyClosedTab", null);
  }
}

export function setTabActive(id: string) {
  updateAndSyncTabStore("selectedTabId", id);
}

export function setTabScriptOverride(
  tabId: string,
  scriptId: string,
  override: TabScriptOverride
) {
  const tab = tabStore.tabs.find((t) => t.id === tabId);
  if (!tab) return;
  const next = { ...(unwrap(tab.config.scriptOverrides) ?? {}) };
  if (override === "default") {
    delete next[scriptId];
  } else {
    next[scriptId] = override;
  }
  updateAndSyncTabStore(
    "tabs",
    (t) => t.id === tabId,
    "config",
    "scriptOverrides",
    reconcile(next)
  );
}

export function removeScriptOverridesForScript(scriptId: string) {
  let changed = false;
  for (const tab of tabStore.tabs) {
    const current = unwrap(tab.config.scriptOverrides);
    if (!current || !(scriptId in current)) continue;
    const next = { ...current };
    delete next[scriptId];
    _updateTabStore(
      "tabs",
      (t) => t.id === tab.id,
      "config",
      "scriptOverrides",
      reconcile(next)
    );
    changed = true;
  }
  const closed = unwrap(tabStore.previouslyClosedTab);
  if (closed?.config.scriptOverrides && scriptId in closed.config.scriptOverrides) {
    const next = { ...closed.config.scriptOverrides };
    delete next[scriptId];
    _updateTabStore("previouslyClosedTab", "config", "scriptOverrides", reconcile(next));
    changed = true;
  }
  if (changed) {
    syncElectronTabStore();
  }
}

export function getActiveWebviewElement() {
  const webviewElement = document.getElementById(
    `webview-${tabStore.selectedTabId}`
  ) as WebviewTag | null;
  return webviewElement;
}

export { tabStore, updateAndSyncTabStore };
