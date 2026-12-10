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
  resolveMessagingInputAction,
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

    expect(
      keyboardEventToAccelerator(
        {
          key: "Enter",
          code: "Enter",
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
          key: "Enter",
          code: "Enter",
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "linux",
        { allowBareReturn: true }
      )
    ).toEqual({ accelerator: "Return" });

    // Non-QWERTY layouts (e.g. German QWERTZ, French AZERTY) resolve by logical key.
    expect(
      keyboardEventToAccelerator(
        {
          key: "z",
          code: "KeyY",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "win32"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+Z" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "y",
          code: "KeyZ",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "win32"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+Y" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "-",
          code: "Slash",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "win32"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+-" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "+",
          code: "BracketRight",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "win32"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+Plus" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "a",
          code: "KeyQ",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "linux"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+A" });

    // Shifted digits and AZERTY unshifted number row fall back to physical Digit code.
    expect(
      keyboardEventToAccelerator(
        {
          key: "!",
          code: "Digit1",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: true,
        },
        "linux"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+Shift+1" });

    expect(
      keyboardEventToAccelerator(
        {
          key: "&",
          code: "Digit1",
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
        },
        "linux"
      )
    ).toEqual({ accelerator: "CmdOrCtrl+1" });
  });

  it("formats accelerators for display and detects conflicts", () => {
    expect(formatAcceleratorForDisplay("CmdOrCtrl+Shift+T", "linux")).toBe(
      "Ctrl + Shift + T"
    );
    expect(formatAcceleratorForDisplay("CmdOrCtrl+Alt+T", "darwin")).toBe(
      "Cmd + Option + T"
    );
    expect(formatAcceleratorForDisplay("Return", "linux")).toBe("Enter");
    expect(formatAcceleratorForDisplay("Shift+Return", "linux")).toBe(
      "Shift + Enter"
    );
    expect(formatAcceleratorForDisplay("Ctrl+Return", "darwin")).toBe(
      "Ctrl + Enter"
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

  it("resolves messaging input actions for default, migrated, swapped, and unbound shortcuts", () => {
    const enterDown = {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      shift: false,
      control: false,
      alt: false,
      meta: false,
    };
    const ctrlEnterDown = { ...enterDown, control: true };
    const shiftEnterDown = { ...enterDown, shift: true };

    // Native defaults pass through without interception.
    expect(
      resolveMessagingInputAction(enterDown, DefaultKeybindings, "linux")
    ).toBe("pass");
    expect(
      resolveMessagingInputAction(shiftEnterDown, DefaultKeybindings, "linux")
    ).toBe("pass");

    // Migrated preventEnter behavior: Enter inserts new line, Ctrl+Enter sends.
    const migrated = { sendMessage: "Ctrl+Return", insertNewLine: "Return" };
    expect(resolveMessagingInputAction(enterDown, migrated, "linux")).toBe(
      "insert-new-line"
    );
    expect(resolveMessagingInputAction(ctrlEnterDown, migrated, "linux")).toBe(
      "send-message"
    );
    expect(resolveMessagingInputAction(ctrlEnterDown, migrated, "darwin")).toBe(
      "send-message"
    );
    expect(
      resolveMessagingInputAction(
        { ...enterDown, type: "keyUp" },
        migrated,
        "linux"
      )
    ).toBe("pass");

    // Swapped: Shift+Enter sends, Enter inserts new line.
    const swapped = { sendMessage: "Shift+Return", insertNewLine: "Return" };
    expect(resolveMessagingInputAction(shiftEnterDown, swapped, "linux")).toBe(
      "send-message"
    );
    expect(resolveMessagingInputAction(enterDown, swapped, "linux")).toBe(
      "insert-new-line"
    );

    // Unbound sendMessage blocks bare Enter so WhatsApp does not send.
    const unboundSend = { sendMessage: "", insertNewLine: "Shift+Return" };
    expect(resolveMessagingInputAction(enterDown, unboundSend, "linux")).toBe(
      "block"
    );
    expect(
      resolveMessagingInputAction(shiftEnterDown, unboundSend, "linux")
    ).toBe("pass");

    // Non-Enter and QWERTZ messaging shortcuts match the logical key.
    const customQwertz = {
      sendMessage: "CmdOrCtrl+Z",
      insertNewLine: "CmdOrCtrl+Y",
    };
    expect(
      resolveMessagingInputAction(
        {
          type: "keyDown",
          key: "z",
          code: "KeyY",
          shift: false,
          control: true,
          alt: false,
          meta: false,
        },
        customQwertz,
        "win32"
      )
    ).toBe("send-message");
    expect(
      resolveMessagingInputAction(
        {
          type: "keyDown",
          key: "y",
          code: "KeyZ",
          shift: false,
          control: true,
          alt: false,
          meta: false,
        },
        customQwertz,
        "win32"
      )
    ).toBe("insert-new-line");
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

  it("removes preventEnter from general settings and allows binding Enter and Ctrl+Enter for messaging", async () => {
    const { default: SettingsDialog } = await import(
      "../src/components/SettingsDialog"
    );

    render(() => {
      const [open, setOpen] = createSignal(true);
      return <SettingsDialog isOpen={open} setIsOpen={setOpen} />;
    });

    await screen.findByRole("switch", { name: /trayIcon/ });
    expect(
      screen.queryByRole("switch", { name: /preventEnter/ })
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("tab", { name: "keyboardShortcuts" })
    );

    const sendShortcut = screen.getByRole("button", {
      name: /sendMessage: Enter/,
    });
    const newLineShortcut = screen.getByRole("button", {
      name: /insertNewLine: Shift \+ Enter/,
    });

    await userEvent.click(sendShortcut);
    fireEvent.keyDown(window, { key: "Enter", code: "Enter", ctrlKey: true });
    expect(sendShortcut).toHaveTextContent("Ctrl + Enter");

    await userEvent.click(newLineShortcut);
    fireEvent.keyDown(window, { key: "Enter", code: "Enter" });
    expect(newLineShortcut).toHaveTextContent("Enter");
    expect(window.electronSettingsStore.setSetting).toHaveBeenLastCalledWith(
      "keybindings",
      expect.objectContaining({
        sendMessage: "CmdOrCtrl+Return",
        insertNewLine: "Return",
      })
    );
  });
});
