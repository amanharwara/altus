import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDefaultTab } from "../src/stores/tabs/common";
import {
  ScriptStoreDefaults,
  type UserScript,
  canManuallyRunScriptInTab,
  getTabScriptOverride,
  isScriptEnabledForTab,
  normalizeScripts,
  shouldAutoRunScriptInTab,
  wrapScriptForExecution,
} from "../src/stores/scripts/common";
import { installBridge } from "./setup";

beforeEach(() => {
  vi.resetModules();
  installBridge();
});

describe("script helpers", () => {
  it("normalizes scripts defensively without sharing defaults", () => {
    const defaults = ScriptStoreDefaults();
    defaults.scripts.push({
      id: "mutated",
      name: "Mutated",
      code: "",
      enabled: true,
      runAt: "page-load",
      allowManualRun: true,
    });
    expect(ScriptStoreDefaults().scripts).toEqual([]);

    expect(
      normalizeScripts([
        null,
        { id: "", name: "Missing id" },
        { id: "no-name", name: "   " },
        { id: "s1", name: "  First  ", runAt: "unknown", code: 123 },
        { id: "s1", name: "Duplicate" },
        {
          id: "s2",
          name: "Manual",
          code: "console.log(1)",
          enabled: false,
          runAt: "never",
          allowManualRun: false,
        },
      ])
    ).toEqual([
      {
        id: "s1",
        name: "First",
        code: "",
        enabled: true,
        runAt: "page-load",
        allowManualRun: true,
      },
      {
        id: "s2",
        name: "Manual",
        code: "console.log(1)",
        enabled: false,
        runAt: "never",
        allowManualRun: false,
      },
    ]);
  });

  it("evaluates global settings, runAt timing, manual toggle and per-tab overrides", () => {
    const autoEnabled: UserScript = {
      id: "s1",
      name: "Auto",
      code: "window.a = 1",
      enabled: true,
      runAt: "whatsapp-ready",
      allowManualRun: true,
    };
    const autoDisabled: UserScript = {
      ...autoEnabled,
      id: "s2",
      enabled: false,
    };
    const manualOnly: UserScript = {
      ...autoEnabled,
      id: "s3",
      runAt: "never",
    };
    const noManual: UserScript = {
      ...autoEnabled,
      id: "s4",
      allowManualRun: false,
    };

    const defaultTab = getDefaultTab();
    const overrideTab = {
      ...getDefaultTab(),
      config: {
        ...getDefaultTab().config,
        scriptOverrides: {
          s1: "disabled" as const,
          s2: "enabled" as const,
          s3: "disabled" as const,
        },
      },
    };

    expect(getTabScriptOverride(defaultTab, "s1")).toBe("default");
    expect(getTabScriptOverride(overrideTab, "s1")).toBe("disabled");
    expect(getTabScriptOverride(overrideTab, "s2")).toBe("enabled");

    // Default tab follows script defaults.
    expect(isScriptEnabledForTab(autoEnabled, defaultTab)).toBe(true);
    expect(shouldAutoRunScriptInTab(autoEnabled, defaultTab)).toBe(true);
    expect(canManuallyRunScriptInTab(autoEnabled, defaultTab)).toBe(true);

    expect(isScriptEnabledForTab(autoDisabled, defaultTab)).toBe(false);
    expect(shouldAutoRunScriptInTab(autoDisabled, defaultTab)).toBe(false);
    expect(canManuallyRunScriptInTab(autoDisabled, defaultTab)).toBe(false);

    expect(shouldAutoRunScriptInTab(manualOnly, defaultTab)).toBe(false);
    expect(canManuallyRunScriptInTab(manualOnly, defaultTab)).toBe(true);

    expect(shouldAutoRunScriptInTab(noManual, defaultTab)).toBe(true);
    expect(canManuallyRunScriptInTab(noManual, defaultTab)).toBe(false);

    // Tab overrides flip enabled/disabled independently of global defaults.
    expect(shouldAutoRunScriptInTab(autoEnabled, overrideTab)).toBe(false);
    expect(canManuallyRunScriptInTab(autoEnabled, overrideTab)).toBe(false);

    expect(shouldAutoRunScriptInTab(autoDisabled, overrideTab)).toBe(true);
    expect(canManuallyRunScriptInTab(autoDisabled, overrideTab)).toBe(true);

    expect(canManuallyRunScriptInTab(manualOnly, overrideTab)).toBe(false);
  });

  it("wraps user script code in an async error-trapping IIFE with sourceURL", () => {
    const wrapped = wrapScriptForExecution({
      id: "my script/1",
      name: 'Quote "Test"',
      code: "console.log('hi');",
    });
    expect(wrapped).toContain("(async () => {");
    expect(wrapped).toContain("console.log('hi');");
    expect(wrapped).toContain('console.error("[Altus Script: " + "Quote \\"Test\\"" + "]", error)');
    expect(wrapped).toContain("//# sourceURL=altus-script-my_script_1.js");
  });
});

describe("script store and tab overrides", () => {
  it("hydrates, mutates, removes tab overrides on deletion, and runs scripts in allowed tabs", async () => {
    const script: UserScript = {
      id: "s1",
      name: "Logger",
      code: "console.log('ok')",
      enabled: true,
      runAt: "dom-ready",
      allowManualRun: true,
    };
    const tab1 = { ...getDefaultTab(), id: "tab-1", name: "Personal" };
    const tab2 = {
      ...getDefaultTab(),
      id: "tab-2",
      name: "Work",
      config: { ...getDefaultTab().config, scriptOverrides: { s1: "disabled" as const } },
    };

    vi.mocked(window.electronScriptStore.getStore).mockResolvedValue({ scripts: [script] });
    vi.mocked(window.electronTabStore.getStore).mockResolvedValue({
      tabs: [tab1, tab2],
      selectedTabId: "tab-1",
      previouslyClosedTab: null,
    });

    const scripts = await import("../src/stores/scripts/solid");
    const tabs = await import("../src/stores/tabs/solid");

    await waitFor(() => expect(scripts.scriptStore.scripts).toHaveLength(1));
    await waitFor(() => expect(tabs.tabStore.tabs).toHaveLength(2));

    const sendTab1 = vi.fn();
    const sendTab2 = vi.fn();
    const wv1 = Object.assign(document.createElement("div"), { id: "webview-tab-1", send: sendTab1 });
    const wv2 = Object.assign(document.createElement("div"), { id: "webview-tab-2", send: sendTab2 });
    document.body.append(wv1, wv2);

    expect(scripts.runScriptInTab(script, "tab-1")).toBe(true);
    expect(sendTab1).toHaveBeenCalledExactlyOnceWith("run-script", {
      id: "s1",
      name: "Logger",
      code: "console.log('ok')",
    });

    // Disabled in tab-2 via override.
    expect(scripts.runScriptInTab(script, "tab-2")).toBe(false);
    expect(sendTab2).not.toHaveBeenCalled();

    // Flipping override to enabled allows running in tab-2.
    tabs.setTabScriptOverride("tab-2", "s1", "enabled");
    expect(tabs.tabStore.tabs[1].config.scriptOverrides).toEqual({ s1: "enabled" });
    expect(scripts.runScriptInTab(script, "tab-2")).toBe(true);
    expect(sendTab2).toHaveBeenCalledOnce();

    // Resetting override back to default removes the key cleanly.
    tabs.setTabScriptOverride("tab-2", "s1", "default");
    expect(tabs.tabStore.tabs[1].config.scriptOverrides).toEqual({});

    // Re-add an override and verify deleting the script cleans it up.
    tabs.setTabScriptOverride("tab-2", "s1", "disabled");
    expect(tabs.tabStore.tabs[1].config.scriptOverrides).toEqual({ s1: "disabled" });
    scripts.removeScript(script);
    expect(scripts.scriptStore.scripts).toEqual([]);
    expect(tabs.tabStore.tabs[1].config.scriptOverrides).toEqual({});
    expect(window.electronScriptStore.setScripts).toHaveBeenLastCalledWith([]);

    wv1.remove();
    wv2.remove();
  });
});

describe("ScriptsManagerDialog UI", () => {
  it("adds, edits, toggles manual run, executes in active tab, and deletes scripts", async () => {
    const tab = { ...getDefaultTab(), id: "active-tab", name: "Main" };
    vi.mocked(window.electronTabStore.getStore).mockResolvedValue({
      tabs: [tab],
      selectedTabId: tab.id,
      previouslyClosedTab: null,
    });

    const { default: ScriptsManagerDialog } = await import(
      "../src/components/ScriptsManagerDialog"
    );
    const { scriptStore } = await import("../src/stores/scripts/solid");
    const { setTabScriptOverride } = await import("../src/stores/tabs/solid");

    const send = vi.fn();
    const webview = Object.assign(document.createElement("div"), {
      id: `webview-${tab.id}`,
      send,
    });
    document.body.append(webview);

    render(() => (
      <ScriptsManagerDialog isOpen={() => true} setIsOpen={() => undefined} />
    ));

    expect(screen.getByText("noScriptsYet")).toBeInTheDocument();

    // Open Add Script dialog.
    await userEvent.click(screen.getByRole("button", { name: "addScript" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Scripts Manager" })
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole("dialog", { name: "addScript" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "addScript" })).toBeDisabled();

    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Auto Scroll");
    fireEvent.input(screen.getByRole("textbox", { name: "scriptCode" }), {
      target: { value: "window.scrollTo(0, 999);" },
    });

    // Default timing description is shown, and updates when changing timing to WhatsApp ready.
    expect(screen.getByText("scriptRunAtPageLoadDescription")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /scriptRunAt/ }));
    await userEvent.click(
      await screen.findByRole("option", { name: "scriptRunAtWhatsappReady" })
    );
    expect(screen.getByText("scriptRunAtWhatsappReadyDescription")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "addScript" }));

    await screen.findByRole("dialog", { name: "Scripts Manager" });
    expect(scriptStore.scripts).toHaveLength(1);
    expect(scriptStore.scripts[0]).toMatchObject({
      name: "Auto Scroll",
      code: "window.scrollTo(0, 999);",
      enabled: true,
      runAt: "whatsapp-ready",
      allowManualRun: true,
    });

    // Run script manually in active tab.
    const runBtn = screen.getByRole("button", { name: "runScript Auto Scroll" });
    expect(runBtn).toBeEnabled();
    await userEvent.click(runBtn);
    expect(send).toHaveBeenCalledExactlyOnceWith("run-script", {
      id: scriptStore.scripts[0].id,
      name: "Auto Scroll",
      code: "window.scrollTo(0, 999);",
    });

    // When active tab overrides the script to disabled, the Run button disables and shows badge.
    setTabScriptOverride(tab.id, scriptStore.scripts[0].id, "disabled");
    expect(await screen.findByText("tabOverrideDisabled")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "runScript Auto Scroll" })).toBeDisabled();

    // Edit script and disable allowManualRun.
    await userEvent.click(screen.getByRole("button", { name: "editScript Auto Scroll" }));
    await screen.findByRole("dialog", { name: "editScript" });
    const allowManualSwitch = screen.getByRole("switch", { name: /allowManualRun/ });
    expect(allowManualSwitch).toBeChecked();
    await userEvent.click(allowManualSwitch);
    expect(allowManualSwitch).not.toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "saveScript" }));

    await screen.findByRole("dialog", { name: "Scripts Manager" });
    expect(scriptStore.scripts[0].allowManualRun).toBe(false);
    expect(
      screen.queryByRole("button", { name: "runScript Auto Scroll" })
    ).not.toBeInTheDocument();

    // Delete confirmation and cancellation.
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await userEvent.click(screen.getByRole("button", { name: "deleteScript Auto Scroll" }));
    expect(screen.getByText("Auto Scroll")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "deleteScript Auto Scroll" }));
    expect(screen.queryByText("Auto Scroll")).not.toBeInTheDocument();
    expect(scriptStore.scripts).toEqual([]);

    webview.remove();
  });
});

describe("Per-tab script overrides and context menu execution", () => {
  it("overrides script execution per tab in TabEditDialog and runs manual scripts from tab context menu", async () => {
    const scriptA: UserScript = {
      id: "script-a",
      name: "Export Chat",
      code: "window.exportChat()",
      enabled: true,
      runAt: "never",
      allowManualRun: true,
    };
    const scriptB: UserScript = {
      id: "script-b",
      name: "Auto Only",
      code: "window.autoOnly()",
      enabled: true,
      runAt: "document-start",
      allowManualRun: false,
    };
    const scriptC: UserScript = {
      id: "script-c",
      name: "Off By Default",
      code: "window.offDefault()",
      enabled: false,
      runAt: "page-load",
      allowManualRun: true,
    };

    const personal = { ...getDefaultTab(), id: "personal", name: "Personal" };
    const work = { ...getDefaultTab(), id: "work", name: "Work" };

    vi.mocked(window.electronScriptStore.getStore).mockResolvedValue({
      scripts: [scriptA, scriptB, scriptC],
    });
    vi.mocked(window.electronTabStore.getStore).mockResolvedValue({
      tabs: [personal, work],
      selectedTabId: "personal",
      previouslyClosedTab: null,
    });

    const { default: TabsList } = await import("../src/components/TabsList");
    const { tabStore } = await import("../src/stores/tabs/solid");

    const { container } = render(() => <TabsList />);
    await screen.findByRole("tab", { name: /Work/ });

    const personalSend = vi.fn();
    const workSend = vi.fn();
    container.append(
      Object.assign(document.createElement("div"), { id: "webview-personal", send: personalSend }),
      Object.assign(document.createElement("div"), { id: "webview-work", send: workSend })
    );

    // Open Work tab settings via context menu and override scripts for Work tab.
    fireEvent(
      screen.getByRole("tab", { name: /Work/ }),
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 })
    );
    const menu = await screen.findByRole("menu");
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Tab settings" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit tab" });
    const exportGroup = within(dialog).getByRole("radiogroup", { name: "Export Chat" });
    const offDefaultGroup = within(dialog).getByRole("radiogroup", { name: "Off By Default" });

    // Disable Export Chat on Work tab, enable Off By Default on Work tab.
    await userEvent.click(within(exportGroup).getByRole("radio", { name: "scriptOverrideDisabled" }));
    await userEvent.click(within(offDefaultGroup).getByRole("radio", { name: "scriptOverrideEnabled" }));

    expect(tabStore.tabs[1].config.scriptOverrides).toEqual({
      "script-a": "disabled",
      "script-c": "enabled",
    });
    // Personal tab must remain untouched.
    expect(tabStore.tabs[0].config.scriptOverrides).toEqual({});

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Open Work tab context menu -> Run script submenu should only list Off By Default.
    fireEvent(
      await screen.findByRole("tab", { name: /Work/ }),
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 })
    );
    const workMenu = await screen.findByRole("menu");
    const runSubTrigger = within(workMenu).getByRole("menuitem", { name: "Run script" });
    await userEvent.hover(runSubTrigger);
    await userEvent.click(runSubTrigger);

    const runOption = await screen.findByRole("menuitem", { name: "Off By Default" });
    expect(screen.queryByRole("menuitem", { name: "Export Chat" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Auto Only" })).not.toBeInTheDocument();

    await userEvent.click(runOption);
    expect(workSend).toHaveBeenCalledExactlyOnceWith("run-script", {
      id: "script-c",
      name: "Off By Default",
      code: "window.offDefault()",
    });
    expect(personalSend).not.toHaveBeenCalled();
    expect(tabStore.selectedTabId).toBe("personal");
  });
});
