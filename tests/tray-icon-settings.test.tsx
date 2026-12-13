import { render, screen, waitFor } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { getDefaultSettings } from "../src/stores/settings/common";

const custom = "data:image/png;base64,Y3VzdG9t";
beforeEach(() => vi.resetModules());

async function renderSettings() {
  const { default: SettingsDialog } = await import("../src/components/SettingsDialog");
  render(() => <SettingsDialog isOpen={() => true} setIsOpen={() => undefined} />);
  return screen.findByRole("button", { name: "chooseTrayIcon: customTrayIcon" });
}

it("shows persisted previews and lets users replace and reset both tray images", async () => {
  const saved = getDefaultSettings();
  saved.customTrayIcon.value = custom;
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(saved);
  const chooseNormal = await renderSettings();
  expect(screen.getByRole("img", { name: "customTrayIcon" })).toHaveAttribute("src", custom);
  vi.mocked(window.electronSettingsStore.chooseTrayIcon).mockResolvedValue({ dataUrl: custom });
  await userEvent.click(chooseNormal);
  expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith("customTrayIcon", custom);
  await userEvent.click(screen.getByRole("button", { name: "chooseTrayIcon: customTrayNotificationIcon" }));
  expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith("customTrayNotificationIcon", custom);
  expect(screen.getByRole("img", { name: "customTrayNotificationIcon" })).toHaveAttribute("src", custom);
  await userEvent.click(screen.getByRole("button", { name: "resetTrayIcon: customTrayIcon" }));
  expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith("customTrayIcon", "");
  expect(screen.getByRole("img", { name: "customTrayIcon" })).toHaveAttribute("src", "./assets/icons/tray.png");
  await userEvent.click(screen.getByRole("button", { name: "resetTrayIcon: customTrayNotificationIcon" }));
  expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith("customTrayNotificationIcon", "");
});

it("keeps the saved icon on cancellation or import errors and allows retrying", async () => {
  const choose = await renderSettings();
  await userEvent.click(choose);
  expect(window.electronSettingsStore.setSetting).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  vi.mocked(window.electronSettingsStore.chooseTrayIcon).mockResolvedValueOnce({ error: true });
  await userEvent.click(choose);
  expect(screen.getByRole("alert")).toHaveTextContent("trayIconImportError");
  expect(window.electronSettingsStore.setSetting).not.toHaveBeenCalled();
  vi.mocked(window.electronSettingsStore.chooseTrayIcon).mockRejectedValueOnce(new Error("Dialog unavailable"));
  await userEvent.click(choose);
  expect(choose).toBeEnabled();
  vi.mocked(window.electronSettingsStore.chooseTrayIcon).mockResolvedValueOnce({ dataUrl: custom });
  await userEvent.click(choose);
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(window.electronSettingsStore.setSetting).toHaveBeenCalledExactlyOnceWith("customTrayIcon", custom);
});

it("keeps defaults for older settings and only offers the icon used on macOS", async () => {
  window.platform = "darwin";
  const saved: Partial<ReturnType<typeof getDefaultSettings>> = getDefaultSettings();
  delete saved.customTrayIcon;
  delete saved.customTrayNotificationIcon;
  vi.mocked(window.electronSettingsStore.getStore).mockResolvedValue(saved as ReturnType<typeof getDefaultSettings>);
  await renderSettings();
  expect(screen.getByRole("button", { name: "resetTrayIcon: customTrayIcon" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "chooseTrayIcon: customTrayNotificationIcon" })).not.toBeInTheDocument();
});
