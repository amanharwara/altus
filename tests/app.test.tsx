import { render, screen, waitFor } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { getDefaultTab, type TabStore } from "../src/stores/tabs/common";
import { installBridge } from "./setup";

// Keep the full application shell; replace only the remote WhatsApp surface.
vi.mock("../src/components/WebView", () => ({
  default: (props: { tab: { id: string } }) => <div id={`webview-${props.tab.id}`} data-testid={`offline-webview-${props.tab.id}`} />,
}));
beforeEach(() => vi.resetModules());

it("opens app dialogs from menu events and renders the selected offline tab panel", async () => {
  const bridge = installBridge();
  const { default: App } = await import("../src/App");
  const { tabStore } = await import("../src/stores/tabs/solid");
  const { unmount } = render(() => <App />);
  expect(screen.getByRole("tabpanel")).toHaveAttribute("id", `tabpanel-${tabStore.selectedTabId}`);
  expect(screen.getByTestId(`offline-webview-${tabStore.selectedTabId}`)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Add new tab" }));
  const panels = screen.getAllByRole("tabpanel");
  expect(panels).toHaveLength(2);
  for (const panel of panels) {
    if (panel.id === `tabpanel-${tabStore.selectedTabId}`) {
      expect(panel).not.toHaveClass("hidden");
    } else {
      expect(panel).toHaveClass("hidden");
    }
  }
  bridge.emit("onOpenSettings");
  const settings = await screen.findByRole("dialog", { name: "Settings" });
  expect(settings).toHaveAttribute("data-expanded");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(settings).toHaveAttribute("data-closed"));
  bridge.emit("onOpenThemeManager");
  expect(await screen.findByRole("dialog", { name: "Theme Manager" })).toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  bridge.emit("onOpenScriptsManager");
  expect(await screen.findByRole("dialog", { name: "Scripts Manager" })).toBeInTheDocument();
  unmount();
  expect(bridge.listenerCount()).toBe(0);
});

it("runs a manually runnable script in the active tab on menu event", async () => {
  const bridge = installBridge();
  vi.mocked(window.electronScriptStore.getStore).mockResolvedValue({
    scripts: [
      {
        id: "script-1",
        name: "Quick Ping",
        code: "window.ping()",
        enabled: true,
        runAt: "never",
        allowManualRun: true,
      },
    ],
  });
  const { default: App } = await import("../src/App");
  const { tabStore } = await import("../src/stores/tabs/solid");
  render(() => <App />);
  const webview = (await screen.findByTestId(
    `offline-webview-${tabStore.selectedTabId}`
  )) as HTMLElement & { send?: ReturnType<typeof vi.fn> };
  webview.send = vi.fn();
  bridge.emit("onRunScript", "script-1");
  expect(webview.send).toHaveBeenCalledExactlyOnceWith("run-script", {
    id: "script-1",
    name: "Quick Ping",
    code: "window.ping()",
  });
});

it("waits for the selected tab to hydrate before accepting a launch link", async () => {
  const bridge = installBridge();
  const { promise, resolve } = Promise.withResolvers<TabStore>();
  vi.mocked(window.electronTabStore.getStore).mockReturnValue(promise);
  const { default: App } = await import("../src/App");
  const url = "https://web.whatsapp.com/send?phone=15551234567";
  bridge.whatsappLinksReady.mockImplementation(() => bridge.emit("onOpenWhatsappLink", url));

  render(() => <App />);
  expect(bridge.whatsappLinksReady).not.toHaveBeenCalled();

  const first = getDefaultTab();
  const selected = getDefaultTab();
  resolve({ tabs: [first, selected], selectedTabId: selected.id, previouslyClosedTab: null });
  const webview = (await screen.findByTestId(`offline-webview-${selected.id}`)) as HTMLElement & { src?: string };
  expect(bridge.whatsappLinksReady).toHaveBeenCalledTimes(1);
  expect(webview.src).toBe(url);
  expect(screen.getByTestId(`offline-webview-${first.id}`)).not.toHaveProperty("src");
});
