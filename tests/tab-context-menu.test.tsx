import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import { getDefaultSettings } from "../src/stores/settings/common";
import { getDefaultTab } from "../src/stores/tabs/common";

beforeEach(() => vi.resetModules());

async function renderTabs(options: { buttons?: boolean; prompt?: boolean } = {}) {
  const settings = getDefaultSettings();
  settings.tabButtons.value = options.buttons ?? true;
  settings.tabClosePrompt.value = options.prompt ?? true;
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(settings);
  const tabs = [
    { ...getDefaultTab(), id: "personal", name: "Personal" },
    { ...getDefaultTab(), id: "work", name: "Work" },
  ];
  vi.mocked(window.electronTabStore.getStore).mockResolvedValue({
    tabs,
    selectedTabId: "personal",
    previouslyClosedTab: null,
  });
  const { default: TabsList } = await import("../src/components/TabsList");
  const { tabStore } = await import("../src/stores/tabs/solid");
  const view = render(() => <TabsList />);
  await screen.findByRole("tab", { name: /Work/ });
  return { ...view, tabStore };
}

async function openWorkMenu() {
  const event = new MouseEvent("contextmenu", {
    bubbles: true, cancelable: true, button: 2, clientX: 100, clientY: 20,
  });
  fireEvent(await screen.findByRole("tab", { name: /Work/ }), event);
  expect(event.defaultPrevented).toBe(true);
  return screen.findByRole("menu");
}

it("opens settings for a background tab with hidden buttons and keeps dialog focus", async () => {
  const { tabStore } = await renderTabs({ buttons: false });
  expect(screen.queryByRole("button", { name: "Tab settings" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Close tab" })).not.toBeInTheDocument();
  const menu = await openWorkMenu();
  expect(within(menu).getAllByRole("menuitem").map(item => item.textContent)).toEqual([
    "Tab settings", "Refresh tab", "Close tab",
  ]);
  expect(tabStore.selectedTabId).toBe("personal");
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Tab settings" }));
  const dialog = await screen.findByRole("dialog", { name: "Edit tab" });
  const name = within(dialog).getByRole("textbox", { name: "Name" });
  expect(name).toHaveValue("Work");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  fireEvent.input(name, { target: { value: "Office" } });
  expect(tabStore.tabs[1].name).toBe("Office");
  expect(tabStore.tabs[0].name).toBe("Personal");
});

it("refreshes only the clicked tab's webview and dismisses the menu", async () => {
  const { container, tabStore } = await renderTabs();
  const personalReload = vi.fn();
  const workReload = vi.fn();
  for (const [id, reload] of [["personal", personalReload], ["work", workReload]] as const) {
    // The external WhatsApp webview is the only mocked surface.
    const webview = Object.assign(document.createElement("div"), { id: `webview-${id}`, reload });
    container.append(webview);
  }
  const menu = await openWorkMenu();
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Refresh tab" }));
  expect(workReload).toHaveBeenCalledOnce();
  expect(personalReload).not.toHaveBeenCalled();
  expect(tabStore.selectedTabId).toBe("personal");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
});

it("honors close cancellation and confirmation for the clicked background tab", async () => {
  const { tabStore } = await renderTabs();
  vi.mocked(window.showMessageBox).mockResolvedValueOnce({ response: 1, checkboxChecked: false });
  let menu = await openWorkMenu();
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Close tab" }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  expect(window.showMessageBox).toHaveBeenCalledOnce();
  expect(tabStore.tabs.map(tab => tab.id)).toEqual(["personal", "work"]);
  expect(tabStore.selectedTabId).toBe("personal");
  menu = await openWorkMenu();
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Close tab" }));
  await waitFor(() => expect(tabStore.tabs.map(tab => tab.id)).toEqual(["personal"]));
  expect(tabStore.previouslyClosedTab?.id).toBe("work");
});

it("closes a tab without prompting when confirmation is disabled", async () => {
  const { tabStore } = await renderTabs({ buttons: false, prompt: false });
  const menu = await openWorkMenu();
  await userEvent.click(within(menu).getByRole("menuitem", { name: "Close tab" }));
  await waitFor(() => expect(tabStore.tabs.map(tab => tab.id)).toEqual(["personal"]));
  expect(window.showMessageBox).not.toHaveBeenCalled();
});

it("dismisses the menu with Escape without acting on the tab", async () => {
  const { tabStore } = await renderTabs();
  await openWorkMenu();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  expect(tabStore.tabs).toHaveLength(2);
  expect(tabStore.selectedTabId).toBe("personal");
  expect(window.showMessageBox).not.toHaveBeenCalled();
});

it("persists the button visibility setting and updates the tabs immediately", async () => {
  await renderTabs();
  expect(screen.getAllByRole("button", { name: "Tab settings" })).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: "Close tab" })).toHaveLength(2);
  const { default: SettingsDialog } = await import("../src/components/SettingsDialog");
  const [open, setOpen] = createSignal(true);
  render(() => <SettingsDialog isOpen={open} setIsOpen={setOpen} />);
  const toggle = await screen.findByRole("switch", { name: /showTabButtons/ });
  expect(toggle).toBeChecked();
  await userEvent.click(toggle);
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("tabButtons", false);
  expect(toggle).not.toBeChecked();
  setOpen(false);
  await screen.findByRole("tab", { name: "Work" });
  expect(screen.queryByRole("button", { name: "Tab settings" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Close tab" })).not.toBeInTheDocument();
  setOpen(true);
  await userEvent.click(await screen.findByRole("switch", { name: /showTabButtons/ }));
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledWith("tabButtons", true);
  setOpen(false);
  expect(await screen.findAllByRole("button", { name: "Tab settings" })).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: "Close tab" })).toHaveLength(2);
});
