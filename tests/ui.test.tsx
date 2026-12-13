import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import { installBridge } from "./setup";

let bridge: ReturnType<typeof installBridge>;
beforeEach(() => { vi.resetModules(); bridge = installBridge(); });

it("selects the tab whose notification was clicked and ignores unknown ids", async () => {
  const { default: TabsList } = await import("../src/components/TabsList");
  const { tabStore } = await import("../src/stores/tabs/solid");
  render(() => <TabsList />);
  const original = tabStore.selectedTabId;
  await userEvent.click(screen.getByRole("button", { name: "Add new tab" }));
  bridge.emit("onNotificationClick", original);
  expect(tabStore.selectedTabId).toBe(original);
  bridge.emit("onNotificationClick", "missing");
  expect(tabStore.selectedTabId).toBe(original);
});

it("adds and selects tabs, wraps keyboard navigation, honors close cancellation and cleans listeners", async () => {
  const { default: TabsList } = await import("../src/components/TabsList");
  const { tabStore } = await import("../src/stores/tabs/solid");
  const { unmount } = render(() => <TabsList />);
  const original = tabStore.selectedTabId;
  await userEvent.click(screen.getByRole("button", { name: "Add new tab" }));
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  expect(tabStore.selectedTabId).not.toBe(original);
  bridge.emit("onNextTab");
  expect(tabStore.selectedTabId).toBe(original);
  bridge.emit("onPreviousTab");
  expect(tabStore.selectedTabId).toBe(tabStore.tabs[1].id);
  vi.mocked(window.showMessageBox).mockResolvedValueOnce({ response: 1, checkboxChecked: false });
  bridge.emit("onCloseActiveTab");
  await waitFor(() => expect(window.showMessageBox).toHaveBeenCalled());
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  bridge.emit("onCloseActiveTab");
  await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(1));
  bridge.emit("onRestoreTab");
  expect(screen.getAllByRole("tab")).toHaveLength(2);
  unmount();
  expect(bridge.listenerCount()).toBe(0);
});

it("updates notification badges only for the matching tab and caps large counts", async () => {
  const { default: TabsList } = await import("../src/components/TabsList");
  const { tabStore } = await import("../src/stores/tabs/solid");
  render(() => <TabsList />);
  bridge.emit("onMessageCount", { tabId: "other", messageCount: 123 });
  expect(screen.queryByText("99+")).not.toBeInTheDocument();
  bridge.emit("onMessageCount", { tabId: tabStore.selectedTabId, messageCount: 123 });
  expect(screen.getByText("99+")).toBeInTheDocument();
  bridge.emit("onMessageCount", { tabId: tabStore.selectedTabId, messageCount: 0 });
  expect(screen.queryByText("99+")).not.toBeInTheDocument();
});

it("persists settings changed through the real settings dialog", async () => {
  const { default: SettingsDialog } = await import("../src/components/SettingsDialog");
  render(() => {
    const [open, setOpen] = createSignal(true);
    return <SettingsDialog isOpen={open} setIsOpen={setOpen} />;
  });
  const tray = await screen.findByRole("switch", { name: /trayIcon/ });
  expect(tray).toBeChecked();
  await userEvent.click(tray);
  expect(tray).not.toBeChecked();
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("trayIcon", false);
  const directory = screen.getByRole("textbox", { name: /defaultDownloadDir/ });
  fireEvent.input(directory, { target: { value: "/tmp/downloads" } });
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("defaultDownloadDir", "/tmp/downloads");
});

it("requires confirmation in the Danger Zone before resetting Altus and surfaces errors", async () => {
  const { default: SettingsDialog } = await import("../src/components/SettingsDialog");
  render(() => {
    const [open, setOpen] = createSignal(true);
    return <SettingsDialog isOpen={open} setIsOpen={setOpen} />;
  });

  await userEvent.click(await screen.findByRole("tab", { name: "storageAndReset" }));
  const resetButton = await screen.findByRole("button", { name: "resetAltus" });
  expect(screen.getByText("dangerZone")).toBeInTheDocument();

  await userEvent.click(resetButton);
  expect(await screen.findByRole("alertdialog", { name: "resetAltusConfirmTitle" })).toBeInTheDocument();
  expect(window.resetAltus).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() =>
    expect(screen.queryByRole("alertdialog", { name: "resetAltusConfirmTitle" })).not.toBeInTheDocument()
  );
  expect(window.resetAltus).not.toHaveBeenCalled();

  const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(window.resetAltus).mockRejectedValueOnce(new Error("boom"));

  await userEvent.click(await screen.findByRole("button", { name: "resetAltus" }));
  await screen.findByRole("alertdialog", { name: "resetAltusConfirmTitle" });
  await userEvent.click(screen.getByRole("button", { name: "resetAltusConfirmAction" }));

  expect(window.resetAltus).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole("alert")).toHaveTextContent("resetAltusFailed");
  expect(consoleErrorSpy).toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "resetAltusConfirmAction" }));
  expect(window.resetAltus).toHaveBeenCalledTimes(2);
});

it("displays storage stats with per-tab breakdown and clears cache without resetting Altus", async () => {
  vi.mocked(window.getStorageStats).mockResolvedValueOnce({
    totalBytes: 15 * 1024 * 1024,
    sessionsBytes: 10 * 1024 * 1024,
    cacheBytes: 4 * 1024 * 1024,
    appDataBytes: 1 * 1024 * 1024,
    tabs: [
      { id: "tab-1", name: "Personal", bytes: 6 * 1024 * 1024 },
      { id: "tab-2", name: "Work", bytes: 4 * 1024 * 1024 },
    ],
  });

  const { default: SettingsDialog } = await import("../src/components/SettingsDialog");
  render(() => {
    const [open, setOpen] = createSignal(true);
    return <SettingsDialog isOpen={open} setIsOpen={setOpen} />;
  });

  expect(window.getStorageStats).not.toHaveBeenCalled();
  await userEvent.click(await screen.findByRole("tab", { name: "storageAndReset" }));

  expect(await screen.findByText("15.0 MB")).toBeInTheDocument();
  expect(screen.getByText("10.0 MB")).toBeInTheDocument();
  expect(screen.getByText("Personal")).toBeInTheDocument();
  expect(screen.getByText("6.0 MB")).toBeInTheDocument();
  expect(screen.getByText("Work")).toBeInTheDocument();
  expect(screen.getByText("1.0 MB")).toBeInTheDocument();

  vi.mocked(window.clearAltusCache).mockResolvedValueOnce({
    totalBytes: 11 * 1024 * 1024,
    sessionsBytes: 10 * 1024 * 1024,
    cacheBytes: 0,
    appDataBytes: 1 * 1024 * 1024,
    tabs: [
      { id: "tab-1", name: "Personal", bytes: 6 * 1024 * 1024 },
      { id: "tab-2", name: "Work", bytes: 4 * 1024 * 1024 },
    ],
  });

  await userEvent.click(screen.getByRole("button", { name: "clearCache" }));
  expect(window.clearAltusCache).toHaveBeenCalledOnce();
  expect(window.resetAltus).not.toHaveBeenCalled();
  expect(await screen.findByText("11.0 MB")).toBeInTheDocument();
  expect(screen.getByText("0 B")).toBeInTheDocument();

  vi.mocked(window.getStorageStats).mockResolvedValueOnce({
    totalBytes: 12 * 1024 * 1024,
    sessionsBytes: 10 * 1024 * 1024,
    cacheBytes: 1 * 1024 * 1024,
    appDataBytes: 1 * 1024 * 1024,
    tabs: [],
  });
  await userEvent.click(screen.getByRole("button", { name: "refreshStorage" }));
  expect(await screen.findByText("12.0 MB")).toBeInTheDocument();
});

it("creates a CSS theme through the theme manager and confirms deletion", async () => {
  const { default: ThemeManager } = await import("../src/components/ThemeManagerDialog");
  const { themeStore } = await import("../src/stores/themes/solid");
  render(() => <ThemeManager isOpen={() => true} setIsOpen={() => undefined} />);
  expect(screen.queryByRole("button", { name: "deleteTheme" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "addTheme" }));
  // The parent modal is hidden from accessibility after an animation frame.
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Theme Manager" })).not.toBeInTheDocument());
  expect(screen.getByRole("dialog", { name: "addTheme" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "addTheme" })).toBeDisabled();
  await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "My theme");
  await userEvent.click(screen.getByRole("radio", { name: "useCSS" }));
  fireEvent.input(screen.getByRole("textbox", { name: "CSS" }), { target: { value: "body { color: red; }" } });
  await userEvent.click(screen.getByRole("button", { name: "addTheme" }));
  expect(themeStore.themes.at(-1)).toMatchObject({ name: "My theme", css: "body { color: red; }" });
  // Kobalte restores the parent modal's accessibility after an animation frame.
  // Wait for the manager to become accessible again, not just for store updates.
  await screen.findByRole("dialog", { name: "Theme Manager" });
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  await userEvent.click(screen.getByRole("button", { name: "deleteTheme" }));
  expect(screen.getByText("My theme")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "deleteTheme" }));
  expect(screen.queryByText("My theme")).not.toBeInTheDocument();
  expect(themeStore.themes.map(t => t.id)).toEqual(["default", "dark", "altus"]);
});

it("switches app themes from Theme Manager and syncs the document attribute", async () => {
  const { default: App } = await import("../src/App");
  render(() => <App />);
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));

  bridge.emit("onOpenThemeManager");
  await screen.findByRole("dialog", { name: "Theme Manager" });
  await userEvent.click(screen.getByRole("tab", { name: "appThemes" }));

  const lightOption = screen.getByRole("radio", { name: /appThemeLight/ });
  await userEvent.click(lightOption);
  expect(lightOption).toHaveAttribute("aria-checked", "true");
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("appTheme", "light");
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("light"));

  bridge.emit("onAppThemeChanged", "dark");
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("dark"));

  expect(document.documentElement.dataset.translucentUi).toBe("true");
  const translucentSwitch = screen.getByRole("switch", { name: /translucentUI/ });
  expect(translucentSwitch).toBeChecked();
  await userEvent.click(translucentSwitch);
  expect(translucentSwitch).not.toBeChecked();
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("translucentUI", false);
  await waitFor(() => expect(document.documentElement.dataset.translucentUi).toBe("false"));

  bridge.emit("onTranslucentUIChanged", true);
  await waitFor(() => expect(document.documentElement.dataset.translucentUi).toBe("true"));
});

it("creates, applies, and deletes a custom app theme from Theme Manager", async () => {
  const { default: App } = await import("../src/App");
  const { themeStore } = await import("../src/stores/themes/solid");
  render(() => <App />);

  bridge.emit("onOpenThemeManager");
  await screen.findByRole("dialog", { name: "Theme Manager" });
  await userEvent.click(screen.getByRole("tab", { name: "appThemes" }));
  await userEvent.click(screen.getByRole("button", { name: "addAppTheme" }));

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Theme Manager" })).not.toBeInTheDocument());
  expect(screen.getByRole("dialog", { name: "addAppTheme" })).toBeInTheDocument();
  await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Ocean");
  await userEvent.click(screen.getByRole("button", { name: "addAppTheme" }));

  await screen.findByRole("dialog", { name: "Theme Manager" });
  expect(themeStore.appThemes).toHaveLength(1);
  expect(themeStore.appThemes?.[0]).toMatchObject({ name: "Ocean" });
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("custom"));
  expect(document.getElementById("altus-app-theme-style")?.textContent).toContain("--color-altus-900:");

  vi.spyOn(window, "confirm").mockReturnValueOnce(true);
  await userEvent.click(screen.getByRole("button", { name: "deleteAppTheme" }));
  expect(themeStore.appThemes).toHaveLength(0);
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));
  expect(document.getElementById("altus-app-theme-style")).toBeNull();
});

it("applies live preview in the app theme editor and restores the active theme when toggled off or closed", async () => {
  const { default: App } = await import("../src/App");
  render(() => <App />);
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));

  bridge.emit("onOpenThemeManager");
  await screen.findByRole("dialog", { name: "Theme Manager" });
  await userEvent.click(screen.getByRole("tab", { name: "appThemes" }));
  await userEvent.click(screen.getByRole("button", { name: "addAppTheme" }));

  await screen.findByRole("dialog", { name: "addAppTheme" });
  const livePreviewSwitch = screen.getByRole("switch", { name: /livePreviewToggle/ });
  expect(livePreviewSwitch).not.toBeChecked();
  expect(document.documentElement.dataset.appTheme).toBe("altus");

  await userEvent.click(livePreviewSwitch);
  expect(livePreviewSwitch).toBeChecked();
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("custom"));
  expect(document.getElementById("altus-app-theme-style")?.textContent).toContain("--color-altus-900: #0c0b1d;");

  const bgInput = screen.getByRole("textbox", { name: "bgColor" });
  fireEvent.input(bgInput, { target: { value: "#112233" } });
  await waitFor(() =>
    expect(document.getElementById("altus-app-theme-style")?.textContent).toContain("--color-altus-900: #112233;")
  );

  await userEvent.click(livePreviewSwitch);
  expect(livePreviewSwitch).not.toBeChecked();
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));
  expect(document.getElementById("altus-app-theme-style")).toBeNull();

  await userEvent.click(livePreviewSwitch);
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("custom"));
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));
  expect(document.getElementById("altus-app-theme-style")).toBeNull();
});

it("syncs app theme with OS color scheme when System is selected", async () => {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mediaQuery = {
    matches: true,
    media: "(prefers-color-scheme: dark)",
    addEventListener: vi.fn((_event: string, listener: (e: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_event: string, listener: (e: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    }),
  };
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn(() => mediaQuery),
  });

  const { default: App } = await import("../src/App");
  render(() => <App />);

  bridge.emit("onOpenThemeManager");
  await screen.findByRole("dialog", { name: "Theme Manager" });
  await userEvent.click(screen.getByRole("tab", { name: "appThemes" }));
  await userEvent.click(screen.getByRole("radio", { name: /appThemeSystem/ }));

  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("appTheme", "system");
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));

  mediaQuery.matches = false;
  for (const listener of listeners) {
    listener({ matches: false } as MediaQueryListEvent);
  }
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("light"));

  mediaQuery.matches = true;
  for (const listener of listeners) {
    listener({ matches: true } as MediaQueryListEvent);
  }
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("altus"));

  const darkThemeSelect = screen.getByRole("button", { name: /systemDarkAppTheme/ });
  await userEvent.click(darkThemeSelect);
  await userEvent.click(await screen.findByRole("option", { name: "appThemeDark" }));
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("systemDarkAppTheme", "dark");
  await waitFor(() => expect(document.documentElement.dataset.appTheme).toBe("dark"));
});

it("uses readable foreground colors for custom-colored tabs while keeping default tabs theme-aware", async () => {
  const { getDefaultSettings } = await import("../src/stores/settings/common");
  const { getDefaultTab } = await import("../src/stores/tabs/common");
  const settings = getDefaultSettings();
  settings.appTheme.value = "light";
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(settings);

  const darkTab = getDefaultTab();
  darkTab.name = "Dark Custom";
  darkTab.config.color = "#18181b";
  const lightTab = getDefaultTab();
  lightTab.name = "Light Custom";
  lightTab.config.color = "#f8fafc";
  const defaultTab = getDefaultTab();
  defaultTab.name = "Theme Default";
  defaultTab.config.color = null;

  vi.mocked(window.electronTabStore.getStore).mockResolvedValue({
    tabs: [darkTab, lightTab, defaultTab],
    selectedTabId: darkTab.id,
    previouslyClosedTab: null,
  });

  const { default: TabsList } = await import("../src/components/TabsList");
  render(() => <TabsList />);

  const darkTabEl = await screen.findByRole("tab", { name: /Dark Custom/ });
  const lightTabEl = screen.getByRole("tab", { name: /Light Custom/ });
  const defaultTabEl = screen.getByRole("tab", { name: /Theme Default/ });

  expect(darkTabEl).toHaveStyle({ background: "#18181b", color: "rgb(255, 255, 255)" });
  expect(lightTabEl).toHaveStyle({ background: "#f8fafc", color: "rgb(27, 23, 62)" });
  expect(defaultTabEl.style.background).toBe("");
  expect(defaultTabEl.style.color).toBe("");
});

it("renders the custom titlebar icon cleanly and closes open menus on webview click or focus", async () => {
  Object.assign(window, {
    windowActions: {
      isMaximized: vi.fn(async () => false),
      isBlurred: vi.fn(async () => false),
      onBlurred: vi.fn(),
      onFocused: vi.fn(),
      minimize: vi.fn(),
      maximize: vi.fn(),
      restore: vi.fn(),
      close: vi.fn(),
    },
  });

  const { createResource } = await import("solid-js");
  const { default: CustomTitlebar } = await import("../src/components/CustomTitlebar");
  const { default: WebView } = await import("../src/components/WebView");
  const { getDefaultTab } = await import("../src/stores/tabs/common");
  const tab = getDefaultTab();

  render(() => {
    const [menu] = createResource(async () => [
      {
        label: "Themes",
        type: "submenu",
        id: "themes",
        commandId: 1,
        checked: false,
        submenu: [
          {
            label: "Theme Manager",
            type: "normal",
            id: "open-theme-manager",
            commandId: 2,
            checked: false,
          },
        ],
      },
    ] as unknown as import("../src/main").CloneableMenu);
    return (
      <>
        <CustomTitlebar menu={menu} />
        <WebView tab={tab} />
      </>
    );
  });

  const icon = screen.getByRole("img", { name: "Altus" });
  expect(icon).toHaveAttribute("src", "./assets/icons/icon.png");

  const themesTrigger = await screen.findByRole("menuitem", { name: "Themes" });
  await userEvent.click(themesTrigger);
  expect(await screen.findByRole("menuitem", { name: "Theme Manager" })).toBeInTheDocument();

  const webview = document.getElementById(`webview-${tab.id}`)!;
  const ipcEvent = Object.assign(new Event("ipc-message"), { channel: "webview-pointerdown" });
  webview.dispatchEvent(ipcEvent);
  await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Theme Manager" })).not.toBeInTheDocument());

  await userEvent.click(themesTrigger);
  expect(await screen.findByRole("menuitem", { name: "Theme Manager" })).toBeInTheDocument();

  webview.dispatchEvent(new Event("focus"));
  await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Theme Manager" })).not.toBeInTheDocument());
});
