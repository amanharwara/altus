import { z } from "zod";

export type KeybindingCategory = "general" | "tabs" | "messaging";

export interface KeybindingDefinition {
  id: KeybindingAction;
  category: KeybindingCategory;
  labelKey: string;
  defaultAccelerator: string;
  allowBareReturn?: boolean;
}

export const DefaultKeybindings = {
  openSettings: "Ctrl+,",
  openThemeManager: "Alt+T",
  openScriptsManager: "Alt+Shift+S",
  startNewChat: "",
  checkForUpdates: "CmdOrCtrl+Shift+U",
  quit: "CmdOrCtrl+Q",
  addNewTab: "CmdOrCtrl+T",
  editActiveTab: "CmdOrCtrl+E",
  closeActiveTab: "CmdOrCtrl+W",
  restoreTab: "CmdOrCtrl+Shift+T",
  openTabDevTools: "CmdOrCtrl+Shift+D",
  nextTab: "CmdOrCtrl+Tab",
  previousTab: "CmdOrCtrl+Shift+Tab",
  firstTab: "CmdOrCtrl+1",
  lastTab: "CmdOrCtrl+9",
  sendMessage: "Return",
  insertNewLine: "Shift+Return",
} as const;

export type KeybindingAction = keyof typeof DefaultKeybindings;
export type Keybindings = Record<KeybindingAction, string>;

export const KeybindingsSchema = z.object({
  openSettings: z.string(),
  openThemeManager: z.string(),
  openScriptsManager: z.string(),
  startNewChat: z.string(),
  checkForUpdates: z.string(),
  quit: z.string(),
  addNewTab: z.string(),
  editActiveTab: z.string(),
  closeActiveTab: z.string(),
  restoreTab: z.string(),
  openTabDevTools: z.string(),
  nextTab: z.string(),
  previousTab: z.string(),
  firstTab: z.string(),
  lastTab: z.string(),
  sendMessage: z.string(),
  insertNewLine: z.string(),
});

export const KEYBINDING_DEFINITIONS: readonly KeybindingDefinition[] = [
  {
    id: "openSettings",
    category: "general",
    labelKey: "Settings",
    defaultAccelerator: DefaultKeybindings.openSettings,
  },
  {
    id: "openThemeManager",
    category: "general",
    labelKey: "Theme Manager",
    defaultAccelerator: DefaultKeybindings.openThemeManager,
  },
  {
    id: "openScriptsManager",
    category: "general",
    labelKey: "Scripts Manager",
    defaultAccelerator: DefaultKeybindings.openScriptsManager,
  },
  {
    id: "startNewChat",
    category: "general",
    labelKey: "Start &New Chat",
    defaultAccelerator: DefaultKeybindings.startNewChat,
  },
  {
    id: "checkForUpdates",
    category: "general",
    labelKey: "Check For &Updates",
    defaultAccelerator: DefaultKeybindings.checkForUpdates,
  },
  {
    id: "quit",
    category: "general",
    labelKey: "Quit",
    defaultAccelerator: DefaultKeybindings.quit,
  },
  {
    id: "addNewTab",
    category: "tabs",
    labelKey: "Add New Tab",
    defaultAccelerator: DefaultKeybindings.addNewTab,
  },
  {
    id: "editActiveTab",
    category: "tabs",
    labelKey: "Edit Active Tab",
    defaultAccelerator: DefaultKeybindings.editActiveTab,
  },
  {
    id: "closeActiveTab",
    category: "tabs",
    labelKey: "Close Active Tab",
    defaultAccelerator: DefaultKeybindings.closeActiveTab,
  },
  {
    id: "restoreTab",
    category: "tabs",
    labelKey: "Restore Tab",
    defaultAccelerator: DefaultKeybindings.restoreTab,
  },
  {
    id: "openTabDevTools",
    category: "tabs",
    labelKey: "Open Tab DevTools",
    defaultAccelerator: DefaultKeybindings.openTabDevTools,
  },
  {
    id: "nextTab",
    category: "tabs",
    labelKey: "Go to Next Tab",
    defaultAccelerator: DefaultKeybindings.nextTab,
  },
  {
    id: "previousTab",
    category: "tabs",
    labelKey: "Go to Previous Tab",
    defaultAccelerator: DefaultKeybindings.previousTab,
  },
  {
    id: "firstTab",
    category: "tabs",
    labelKey: "Go to First Tab",
    defaultAccelerator: DefaultKeybindings.firstTab,
  },
  {
    id: "lastTab",
    category: "tabs",
    labelKey: "Go to Last Tab",
    defaultAccelerator: DefaultKeybindings.lastTab,
  },
  {
    id: "sendMessage",
    category: "messaging",
    labelKey: "sendMessage",
    defaultAccelerator: DefaultKeybindings.sendMessage,
    allowBareReturn: true,
  },
  {
    id: "insertNewLine",
    category: "messaging",
    labelKey: "insertNewLine",
    defaultAccelerator: DefaultKeybindings.insertNewLine,
    allowBareReturn: true,
  },
];

const KEYBINDING_ACTIONS = Object.keys(
  DefaultKeybindings
) as KeybindingAction[];

export function getDefaultKeybindings(): Keybindings {
  return { ...DefaultKeybindings };
}

export function normalizeKeybindings(value: unknown): Keybindings {
  const normalized = getDefaultKeybindings();
  if (!value || typeof value !== "object") {
    return normalized;
  }
  const record = value as Record<string, unknown>;
  for (const action of KEYBINDING_ACTIONS) {
    const candidate = record[action];
    if (typeof candidate === "string") {
      normalized[action] = candidate.trim();
    }
  }
  return normalized;
}

export function areKeybindingsDefault(keybindings: Keybindings): boolean {
  return KEYBINDING_ACTIONS.every(
    (action) => keybindings[action] === DefaultKeybindings[action]
  );
}

const MODIFIER_KEYS = new Set([
  "Control",
  "Shift",
  "Alt",
  "AltGraph",
  "Meta",
  "OS",
  "CapsLock",
  "NumLock",
  "ScrollLock",
]);

const CODE_TO_ACCELERATOR_KEY: Record<string, string> = {
  Space: "Space",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
};

const KEY_TO_ACCELERATOR_KEY: Record<string, string> = {
  " ": "Space",
  Spacebar: "Space",
  Tab: "Tab",
  Enter: "Return",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  "+": "Plus",
};

const ALLOWED_PUNCTUATION = new Set([
  ",",
  ".",
  "/",
  ";",
  "'",
  "[",
  "]",
  "\\",
  "-",
  "=",
  "`",
]);

const FUNCTION_KEY_RE = /^F([1-9]|1[0-9]|2[0-4])$/i;

function resolveAcceleratorKey(
  event: Pick<KeyboardEvent, "key" | "code">
): string | null {
  const code = event.code ?? "";
  if (code) {
    const letterMatch = /^Key([A-Z])$/.exec(code);
    if (letterMatch) return letterMatch[1];

    const digitMatch = /^Digit([0-9])$/.exec(code);
    if (digitMatch) return digitMatch[1];

    if (code in CODE_TO_ACCELERATOR_KEY) {
      return CODE_TO_ACCELERATOR_KEY[code];
    }
  }

  const key = event.key ?? "";
  if (key in KEY_TO_ACCELERATOR_KEY) {
    return KEY_TO_ACCELERATOR_KEY[key];
  }
  if (/^[a-zA-Z]$/.test(key)) {
    return key.toUpperCase();
  }
  if (/^[0-9]$/.test(key)) {
    return key;
  }
  if (FUNCTION_KEY_RE.test(key)) {
    return key.toUpperCase();
  }
  if (ALLOWED_PUNCTUATION.has(key)) {
    return key;
  }

  return null;
}

export type KeybindingCaptureResult =
  | { accelerator: string }
  | { error: "modifier-only" | "needs-modifier" | "unsupported" };

export function keyboardEventToAccelerator(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
  >,
  platform: string = "linux",
  options?: { allowBareReturn?: boolean }
): KeybindingCaptureResult {
  if (MODIFIER_KEYS.has(event.key)) {
    return { error: "modifier-only" };
  }

  const key = resolveAcceleratorKey(event);
  if (!key) {
    return { error: "unsupported" };
  }

  const isMac = platform === "darwin";
  const modifiers: string[] = [];

  if (isMac) {
    if (event.metaKey) modifiers.push("CmdOrCtrl");
    if (event.ctrlKey) modifiers.push("Ctrl");
  } else {
    if (event.ctrlKey) modifiers.push("CmdOrCtrl");
    if (event.metaKey) modifiers.push("Super");
  }
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");

  const isFunctionKey = FUNCTION_KEY_RE.test(key);
  const isBareReturnAllowed =
    options?.allowBareReturn === true && key === "Return";
  const isPrintableKey =
    /^[A-Z0-9]$/.test(key) ||
    ALLOWED_PUNCTUATION.has(key) ||
    key === "Space" ||
    key === "Plus";

  if (modifiers.length === 0 && !isFunctionKey && !isBareReturnAllowed) {
    return { error: "needs-modifier" };
  }

  if (
    modifiers.length === 1 &&
    modifiers[0] === "Shift" &&
    isPrintableKey
  ) {
    return { error: "needs-modifier" };
  }

  return {
    accelerator: [...modifiers, key].join("+"),
  };
}

export function formatAcceleratorForDisplay(
  accelerator: string,
  platform: string = "linux"
): string {
  if (!accelerator) return "";
  const isMac = platform === "darwin";
  return accelerator
    .split("+")
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === "cmdorctrl" || lower === "commandorcontrol") {
        return isMac ? "Cmd" : "Ctrl";
      }
      if (lower === "cmd" || lower === "command") return "Cmd";
      if (lower === "ctrl" || lower === "control") return "Ctrl";
      if (lower === "alt" || lower === "option") {
        return isMac ? "Option" : "Alt";
      }
      if (lower === "shift") return "Shift";
      if (lower === "super" || lower === "meta") {
        return isMac ? "Cmd" : "Super";
      }
      if (lower === "return" || lower === "enter") {
        return "Enter";
      }
      return part;
    })
    .join(" + ");
}

const MODIFIER_ORDER = new Map([
  ["cmd", 0],
  ["ctrl", 1],
  ["super", 2],
  ["alt", 3],
  ["shift", 4],
]);

export function normalizeAcceleratorForComparison(
  accelerator: string,
  platform: string = "linux"
): string {
  if (!accelerator.trim()) return "";
  const isMac = platform === "darwin";
  const parts = accelerator
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";

  const modifiers: string[] = [];
  let key = "";

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "cmdorctrl" || lower === "commandorcontrol") {
      modifiers.push(isMac ? "cmd" : "ctrl");
    } else if (lower === "cmd" || lower === "command") {
      modifiers.push("cmd");
    } else if (lower === "ctrl" || lower === "control") {
      modifiers.push("ctrl");
    } else if (lower === "alt" || lower === "option") {
      modifiers.push("alt");
    } else if (lower === "shift") {
      modifiers.push("shift");
    } else if (lower === "super" || lower === "meta") {
      modifiers.push("super");
    } else {
      key = lower === "enter" ? "return" : lower;
    }
  }

  const uniqueModifiers = [...new Set(modifiers)].sort(
    (a, b) => (MODIFIER_ORDER.get(a) ?? 99) - (MODIFIER_ORDER.get(b) ?? 99)
  );

  return [...uniqueModifiers, key].filter(Boolean).join("+");
}

export function findConflictingAction(
  keybindings: Keybindings,
  targetAction: KeybindingAction,
  accelerator: string,
  platform: string = "linux"
): KeybindingAction | null {
  const normalizedTarget = normalizeAcceleratorForComparison(
    accelerator,
    platform
  );
  if (!normalizedTarget) return null;

  for (const action of KEYBINDING_ACTIONS) {
    if (action === targetAction) continue;
    const normalizedExisting = normalizeAcceleratorForComparison(
      keybindings[action],
      platform
    );
    if (normalizedExisting && normalizedExisting === normalizedTarget) {
      return action;
    }
  }
  return null;
}

export interface ElectronInputLike {
  type: string;
  key: string;
  code: string;
  shift: boolean;
  control: boolean;
  alt: boolean;
  meta: boolean;
}

export type MessagingInputAction =
  | "pass"
  | "send-message"
  | "insert-new-line"
  | "block";

export function resolveMessagingInputAction(
  input: ElectronInputLike,
  keybindings: Pick<Keybindings, "sendMessage" | "insertNewLine">,
  platform: string = "linux"
): MessagingInputAction {
  if (input.type !== "keyDown") {
    return "pass";
  }

  const sendNorm = normalizeAcceleratorForComparison(
    keybindings.sendMessage,
    platform
  );
  const newLineNorm = normalizeAcceleratorForComparison(
    keybindings.insertNewLine,
    platform
  );

  // When both messaging shortcuts are at their native WhatsApp defaults,
  // don't intercept any input.
  if (sendNorm === "return" && newLineNorm === "shift+return") {
    return "pass";
  }

  const captured = keyboardEventToAccelerator(
    {
      key: input.key,
      code: input.code,
      ctrlKey: input.control,
      metaKey: input.meta,
      altKey: input.alt,
      shiftKey: input.shift,
    },
    platform,
    { allowBareReturn: true }
  );

  if ("error" in captured) {
    return "pass";
  }

  const inputNorm = normalizeAcceleratorForComparison(
    captured.accelerator,
    platform
  );

  if (newLineNorm && inputNorm === newLineNorm) {
    return inputNorm === "shift+return" ? "pass" : "insert-new-line";
  }

  if (sendNorm && inputNorm === sendNorm) {
    return inputNorm === "return" ? "pass" : "send-message";
  }

  // Prevent bare Enter from triggering WhatsApp's built-in send when
  // Send Message has been reassigned or unbound.
  if (inputNorm === "return" && sendNorm !== "return") {
    return "block";
  }

  return "pass";
}
