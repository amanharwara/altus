import {
  Component,
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from "solid-js";
import { I18NContext } from "../i18n/solid";
import { getSettingValue, setSettingValue } from "../stores/settings/solid";
import {
  KEYBINDING_DEFINITIONS,
  type KeybindingAction,
  type KeybindingCategory,
  areKeybindingsDefault,
  findConflictingAction,
  formatAcceleratorForDisplay,
  getDefaultKeybindings,
  keyboardEventToAccelerator,
} from "../stores/settings/keybindings";

const CATEGORIES: readonly { id: KeybindingCategory; labelKey: string }[] = [
  { id: "messaging", labelKey: "shortcutCategoryMessaging" },
  { id: "general", labelKey: "shortcutCategoryGeneral" },
  { id: "tabs", labelKey: "shortcutCategoryTabs" },
];

const KeyboardShortcutsSettings: Component<{
  onRecordingChange?: (recording: boolean) => void;
}> = (props) => {
  const { t } = useContext(I18NContext);
  const [recordingAction, setRecordingAction] =
    createSignal<KeybindingAction | null>(null);
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null);

  const keybindings = createMemo(() => getSettingValue("keybindings"));
  const isAllDefault = createMemo(() => areKeybindingsDefault(keybindings()));

  const getActionLabel = (action: KeybindingAction) => {
    const def = KEYBINDING_DEFINITIONS.find((item) => item.id === action);
    return def ? t(def.labelKey).replace(/&/g, "") : action;
  };

  const stopRecording = () => {
    setRecordingAction(null);
    setErrorMessage(null);
  };

  createEffect(() => {
    const activeAction = recordingAction();
    props.onRecordingChange?.(activeAction !== null);
    if (!activeAction) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape") {
        stopRecording();
        return;
      }

      const activeDef = KEYBINDING_DEFINITIONS.find(
        (item) => item.id === activeAction
      );
      const result = keyboardEventToAccelerator(event, window.platform, {
        allowBareReturn: activeDef?.allowBareReturn,
      });
      if ("error" in result) {
        if (result.error === "modifier-only") {
          return;
        }
        setErrorMessage(t("shortcutNeedsModifier"));
        return;
      }

      const current = keybindings();
      const conflict = findConflictingAction(
        current,
        activeAction,
        result.accelerator,
        window.platform
      );
      if (conflict) {
        setErrorMessage(
          `${t("shortcutConflict")} ${getActionLabel(conflict)}`
        );
        return;
      }

      setSettingValue("keybindings", {
        ...current,
        [activeAction]: result.accelerator,
      });
      stopRecording();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    onCleanup(() => {
      window.removeEventListener("keydown", handleKeyDown, true);
    });
  });

  onCleanup(() => {
    props.onRecordingChange?.(false);
  });

  const clearBinding = (action: KeybindingAction) => {
    const current = keybindings();
    if (!current[action]) return;
    if (recordingAction() === action) {
      setRecordingAction(null);
    }
    setErrorMessage(null);
    setSettingValue("keybindings", {
      ...current,
      [action]: "",
    });
  };

  const resetBinding = (action: KeybindingAction) => {
    const def = KEYBINDING_DEFINITIONS.find((item) => item.id === action);
    if (!def) return;
    const current = keybindings();
    if (current[action] === def.defaultAccelerator) return;

    if (def.defaultAccelerator) {
      const conflict = findConflictingAction(
        current,
        action,
        def.defaultAccelerator,
        window.platform
      );
      if (conflict) {
        setErrorMessage(
          `${t("shortcutConflict")} ${getActionLabel(conflict)}`
        );
        return;
      }
    }

    if (recordingAction() === action) {
      setRecordingAction(null);
    }
    setErrorMessage(null);
    setSettingValue("keybindings", {
      ...current,
      [action]: def.defaultAccelerator,
    });
  };

  const resetAllBindings = () => {
    stopRecording();
    setSettingValue("keybindings", getDefaultKeybindings());
  };

  return (
    <div class="flex flex-col gap-3 py-1">
      <div class="flex items-start justify-between gap-3">
        <p class="text-sm text-altus-300 leading-snug">
          {t("keyboardShortcutsDescription")}
        </p>
        <button
          type="button"
          class="shrink-0 px-2.5 py-1 text-xs border border-altus-500 bg-altus-700/70 enabled:hover:bg-altus-600 disabled:opacity-50 disabled:cursor-not-allowed rounded outline-hidden focus:border-brand-400"
          disabled={isAllDefault()}
          onClick={resetAllBindings}
        >
          {t("resetAllShortcuts")}
        </button>
      </div>

      <Show when={errorMessage()}>
        {(message) => (
          <div
            role="alert"
            class="px-2.5 py-1.5 text-xs text-amber-200 bg-amber-500/15 border border-amber-500/40 rounded"
          >
            {message()}
          </div>
        )}
      </Show>

      <div class="flex flex-col gap-4">
        <For each={CATEGORIES}>
          {(category) => {
            const items = KEYBINDING_DEFINITIONS.filter(
              (def) => def.category === category.id
            );
            return (
              <div class="flex flex-col gap-1.5">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-altus-400">
                  {t(category.labelKey)}
                </h3>
                <div class="divide-y divide-altus-600/70 border border-altus-600/80 rounded">
                  <For each={items}>
                    {(def) => {
                      const label = () => t(def.labelKey).replace(/&/g, "");
                      const currentAccelerator = () => keybindings()[def.id];
                      const isRecording = () => recordingAction() === def.id;
                      const isDefault = () =>
                        currentAccelerator() === def.defaultAccelerator;
                      const displayValue = () => {
                        if (isRecording()) return t("pressShortcut");
                        const formatted = formatAcceleratorForDisplay(
                          currentAccelerator(),
                          window.platform
                        );
                        return formatted || t("unbound");
                      };

                      return (
                        <div class="flex items-center justify-between gap-2 px-3 py-2">
                          <span class="text-sm text-altus-100">{label()}</span>
                          <div class="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`${label()}: ${displayValue()}`}
                              aria-pressed={isRecording()}
                              class="min-w-[9.5rem] px-2.5 py-1 text-xs font-mono text-center rounded border outline-hidden transition-colors"
                              classList={{
                                "border-brand-400 bg-brand-600/25 text-brand-200":
                                  isRecording(),
                                "border-altus-500 bg-altus-700/70 hover:bg-altus-600 text-altus-100 focus:border-brand-400":
                                  !isRecording() && !!currentAccelerator(),
                                "border-altus-600 bg-altus-900/60 hover:bg-altus-700/60 text-altus-400 italic focus:border-brand-400":
                                  !isRecording() && !currentAccelerator(),
                              }}
                              onClick={() => {
                                if (isRecording()) {
                                  stopRecording();
                                } else {
                                  setErrorMessage(null);
                                  setRecordingAction(def.id);
                                }
                              }}
                            >
                              {displayValue()}
                            </button>
                            <button
                              type="button"
                              aria-label={`${t("clearShortcut")} ${label()}`}
                              title={t("clearShortcut")}
                              class="px-2 py-1 text-xs border border-altus-600 bg-altus-700/50 enabled:hover:bg-altus-600 disabled:opacity-40 disabled:cursor-not-allowed rounded outline-hidden focus:border-brand-400"
                              disabled={!currentAccelerator()}
                              onClick={() => clearBinding(def.id)}
                            >
                              {t("clearShortcut")}
                            </button>
                            <button
                              type="button"
                              aria-label={`${t("resetShortcut")} ${label()}`}
                              title={t("resetShortcut")}
                              class="px-2 py-1 text-xs border border-altus-600 bg-altus-700/50 enabled:hover:bg-altus-600 disabled:opacity-40 disabled:cursor-not-allowed rounded outline-hidden focus:border-brand-400"
                              disabled={isDefault()}
                              onClick={() => resetBinding(def.id)}
                            >
                              {t("resetShortcut")}
                            </button>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </div>
            );
          }}
        </For>
      </div>
    </div>
  );
};

export default KeyboardShortcutsSettings;
