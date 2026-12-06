import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSignal } from "solid-js";
import { getDefaultSettings } from "../src/stores/settings/common";
import {
  DefaultKeybindings,
  areKeybindingsDefault,
  findConflictingAction,
  formatAcceleratorForDisplay,
  getDefaultKeybindings,
  keyboardEventToAccelerator,
  normalizeKeybindings,
} from "../src/stores/settings/keybindings";
import { installBridge } from "./setup";

beforeEach(() => {
  vi.resetModules();
  installBridge();
});

describe("keybindings utilities", () => {
  it("normalizes missing, partial, or invalid keybindings with defaults without sharing state", () => {
    expect(normalizeKeybindings(undefined)).toEqual(DefaultKeybindings);
    expect(
      normalizeKeybindings({
        addNewTab: "  CmdOrCtrl+N  ",
        quit: 123,
        unknownAction: "Ctrl+K",
      })
    ).toEqual({
      ...DefaultKeybindings,
      addNewTab: "CmdOrCtrl+N",
      quit: DefaultKeybindings.quit,
    });

    const first = getDefaultSettings();
    first.keybindings.value.addNewTab = "Alt+N";
    expect(getDefaultSettings().keybindings.value.addNewTab).toBe(
      DefaultKeybindings.addNewTab
    );
  });

  it("converts keyboard events to Electron accelerators across platforms", () => {
    expect(
      keyboardEventToAccelerator(
        {
          key: "Control",
          code: "ControlLeft",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "linux"
      )
    ).toEqual({ error: "modifier-only" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "a",
          code: "KeyA",
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "linux"
      )
    ).toEqual({ error: "needs-modifier" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "A",
          code: "KeyA",
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: true,
        },
        "linux"
      )
    ).toEqual({ error: "needs-modifier" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "F5",
          code: "F5",
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "linux"
      )
    ).toEqual({ accelerator: "F5" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "k",
          code: "KeyK",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: true,
        },
        "linux"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+Shift+K" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "†",
          code: "KeyT",
          ctrlKey: false,
          metaKey: true,
          altKey: true,
          shiftKey: false,
        },
        "darwin"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+Alt+T" });
  });

  it("formats accelerators for display and detects conflicts", () => {
    expect(formatAcceleratorForDisplay("CmdOrCtrl+Shift+T", "linux")).toBe(
      "Ctrl + Shift + T"
    );
    expect(formatAcceleratorForDisplay("CmdOrCtrl+Alt+T", "darwin")).toBe(
      "Cmd + Option + T"
    );
    expect(formatAcceleratorForDisplay("", "linux")).toBe("");

    const bindings = getDefaultKeybindings();
    expect(areKeybindingsDefault(bindings)).toBe(true);
    expect(
      findConflictingAction(bindings, "startNewChat", "Ctrl+T", "linux")
    ).toBe("addNewTab");
    expect(
      findConflictingAction(bindings, "addNewTab", "CmdOrCtrl+T", "linux")
    ).toBeNull();
    expect(
      findConflictingAction(bindings, "startNewChat", "CmdOrCtrl+N", "linux")
    ).toBeNull();
  });
});

describe("keyboard shortcuts settings page", () => {
  it("records, validates, clears, and resets keyboard bindings from the settings dialog", async () => {
    const { default: SettingsDialog } = await import(
      "../src/components/SettingsDialog"
    );

    render(() => {
      const [open, setOpen] = createSignal(true);
      return <SettingsDialog isOpen={open} setIsOpen={setOpen} />;
    });

    await userEvent.click(
      await screen.findByRole("tab", { name: "keyboardShortcuts" })
    );

    const resetAllButton = screen.getByRole("button", {
      name: "resetAllShortcuts",
    });
    expect(resetAllButton).toBeDisabled();

    // Start recording for Add New Tab and cancel with Escape without closing the dialog.
    const addTabShortcut = screen.getByRole("button", {
      name: /Add New Tab: Ctrl \+ T/,
    });
    await userEvent.click(addTabShortcut);
    expect(addTabShortcut).toHaveAttribute("aria-pressed", "true");
    expect(addTabShortcut).toHaveTextContent("pressShortcut");

    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    expect(addTabShortcut).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("dialog", { name: "Settings" })).toHaveAttribute(
      "data-expanded"
    );

    // Reject a key without a modifier and reject a conflicting shortcut.
    await userEvent.click(addTabShortcut);
    fireEvent.keyDown(window, { key: "k", code: "KeyK" });
    expect(screen.getByRole("alert")).toHaveTextContent("shortcutNeedsModifier");

    fireEvent.keyDown(window, {
      key: "w",
      code: "KeyW",
      ctrlKey: true,
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "shortcutConflict Close Active Tab"
    );

    // Record a valid non-conflicting shortcut.
    fireEvent.keyDown(window, {
      key: "k",
      code: "KeyK",
      ctrlKey: true,
      shiftKey: true,
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(addTabShortcut).toHaveTextContent("Ctrl + Shift + K");
    expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith(
      "keybindings",
      expect.objectContaining({ addNewTab: "CmdOrCtrl+Shift+K" })
    );
    expect(resetAllButton).toBeEnabled();

    // Clear the binding.
    await userEvent.click(
      screen.getByRole("button", { name: "clearShortcut Add New Tab" })
    );
    expect(addTabShortcut).toHaveTextContent("unbound");
    expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith(
      "keybindings",
      expect.objectContaining({ addNewTab: "" })
    );

    // Reset the single binding back to default.
    await userEvent.click(
      screen.getByRole("button", { name: "resetShortcut Add New Tab" })
    );
    expect(addTabShortcut).toHaveTextContent("Ctrl + T");
    expect(resetAllButton).toBeDisabled();

    // Change another binding, then Reset All.
    const newChatShortcut = screen.getByRole("button", {
      name: /Start New Chat: unbound/,
    });
    await userEvent.click(newChatShortcut);
    fireEvent.keyDown(window, {
      key: "n",
      code: "KeyN",
      ctrlKey: true,
      altKey: true,
    });
    expect(newChatShortcut).toHaveTextContent("Ctrl + Alt + N");
    expect(resetAllButton).toBeEnabled();

    await userEvent.click(resetAllButton);
    await waitFor(() => expect(newChatShortcut).toHaveTextContent("unbound"));
    expect(resetAllButton).toBeDisabled();
    expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith(
      "keybindings",
      DefaultKeybindings
    );
  });
});
