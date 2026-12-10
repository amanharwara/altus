import { createStore, unwrap } from "solid-js/store";
import type { WebviewTag } from "electron";
import {
  ScriptStoreDefaults,
  type ScriptStore,
  type UserScript,
  canManuallyRunScriptInTab,
  normalizeScripts,
} from "./common";
import {
  removeScriptOverridesForScript,
  tabStore,
} from "../tabs/solid";

const [scriptStore, updateScriptStore] = createStore<ScriptStore>(
  ScriptStoreDefaults()
);

window.electronScriptStore.getStore().then((store) => {
  updateScriptStore("scripts", normalizeScripts(store?.scripts));
});

function syncElectronScriptStore() {
  const scripts = unwrap(scriptStore.scripts);
  window.electronScriptStore.setScripts(scripts);
}

export function addScript(script: UserScript) {
  updateScriptStore("scripts", (scripts) => [...scripts, script]);
  syncElectronScriptStore();
}

export function updateScript(script: UserScript) {
  updateScriptStore("scripts", (scripts) =>
    scripts.map((s) => (s.id === script.id ? script : s))
  );
  syncElectronScriptStore();
}

export function upsertScript(script: UserScript) {
  updateScriptStore("scripts", (scripts) => {
    const existing = scripts.find((s) => s.id === script.id);
    if (existing) {
      return scripts.map((s) => (s.id === script.id ? script : s));
    }
    return [...scripts, script];
  });
  syncElectronScriptStore();
}

export function toggleScriptEnabled(scriptId: string, enabled: boolean) {
  updateScriptStore("scripts", (scripts) =>
    scripts.map((s) => (s.id === scriptId ? { ...s, enabled } : s))
  );
  syncElectronScriptStore();
}

export function removeScript(script: Pick<UserScript, "id">) {
  updateScriptStore("scripts", (scripts) =>
    scripts.filter((s) => s.id !== script.id)
  );
  syncElectronScriptStore();
  removeScriptOverridesForScript(script.id);
}

export function runScriptInTab(
  script: Pick<UserScript, "id" | "name" | "code" | "enabled" | "allowManualRun">,
  tabId?: string
): boolean {
  const targetTabId = tabId ?? tabStore.selectedTabId;
  if (!targetTabId) return false;
  const tab = tabStore.tabs.find((t) => t.id === targetTabId);
  if (!tab || !canManuallyRunScriptInTab(script, tab)) return false;

  const webview = document.getElementById(
    `webview-${tab.id}`
  ) as WebviewTag | null;
  if (!webview || typeof webview.send !== "function") return false;

  webview.send("run-script", {
    id: script.id,
    name: script.name,
    code: script.code,
  });
  return true;
}

export { scriptStore };
