export const SCRIPT_RUN_AT_OPTIONS = [
  "document-start",
  "dom-ready",
  "page-load",
  "whatsapp-ready",
  "never",
] as const;

export type ScriptRunAt = (typeof SCRIPT_RUN_AT_OPTIONS)[number];

export type TabScriptOverrideValue = "enabled" | "disabled";
export type TabScriptOverride = "default" | TabScriptOverrideValue;

export type UserScript = {
  id: string;
  name: string;
  code: string;
  enabled: boolean;
  runAt: ScriptRunAt;
  allowManualRun: boolean;
};

export type ScriptStore = {
  scripts: UserScript[];
};

export const ScriptStoreDefaults = (): ScriptStore => ({
  scripts: [],
});

export type ElectronScriptStoreIpcApi = {
  getStore: () => Promise<ScriptStore>;
  setScripts: (scripts: UserScript[]) => Promise<void>;
};

export type TabScriptConfig = {
  scriptOverrides?: Record<string, TabScriptOverrideValue>;
};

const VALID_RUN_AT = new Set<string>(SCRIPT_RUN_AT_OPTIONS);

export function normalizeScriptRunAt(value: unknown): ScriptRunAt {
  if (typeof value === "string" && VALID_RUN_AT.has(value)) {
    return value as ScriptRunAt;
  }
  return "page-load";
}

export function normalizeScript(value: unknown): UserScript | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || !candidate.id.trim()) return null;
  if (typeof candidate.name !== "string" || !candidate.name.trim()) return null;

  return {
    id: candidate.id,
    name: candidate.name.trim(),
    code: typeof candidate.code === "string" ? candidate.code : "",
    enabled: typeof candidate.enabled === "boolean" ? candidate.enabled : true,
    runAt: normalizeScriptRunAt(candidate.runAt),
    allowManualRun:
      typeof candidate.allowManualRun === "boolean"
        ? candidate.allowManualRun
        : true,
  };
}

export function normalizeScripts(value: unknown): UserScript[] {
  if (!Array.isArray(value)) return [];
  const scripts: UserScript[] = [];
  const seenIds = new Set<string>();
  for (const item of value) {
    const normalized = normalizeScript(item);
    if (!normalized || seenIds.has(normalized.id)) continue;
    seenIds.add(normalized.id);
    scripts.push(normalized);
  }
  return scripts;
}

export function getTabScriptOverride(
  tab: { config?: TabScriptConfig } | null | undefined,
  scriptId: string
): TabScriptOverride {
  const override = tab?.config?.scriptOverrides?.[scriptId];
  if (override === "enabled" || override === "disabled") {
    return override;
  }
  return "default";
}

export function isScriptEnabledForTab(
  script: Pick<UserScript, "id" | "enabled">,
  tab?: { config?: TabScriptConfig } | null
): boolean {
  const override = getTabScriptOverride(tab, script.id);
  if (override === "enabled") return true;
  if (override === "disabled") return false;
  return script.enabled;
}

export function shouldAutoRunScriptInTab(
  script: Pick<UserScript, "id" | "enabled" | "runAt">,
  tab?: { config?: TabScriptConfig } | null
): boolean {
  if (script.runAt === "never") return false;
  return isScriptEnabledForTab(script, tab);
}

export function canManuallyRunScriptInTab(
  script: Pick<UserScript, "id" | "enabled" | "allowManualRun">,
  tab?: { config?: TabScriptConfig } | null
): boolean {
  if (!script.allowManualRun) return false;
  return isScriptEnabledForTab(script, tab);
}

export function wrapScriptForExecution(
  script: Pick<UserScript, "id" | "name" | "code">
): string {
  const safeId = script.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  const serializedName = JSON.stringify(script.name);
  return `(async () => {\n  try {\n${script.code}\n  } catch (error) {\n    console.error("[Altus Script: " + ${serializedName} + "]", error);\n  }\n})();\n//# sourceURL=altus-script-${safeId}.js`;
}
