import { Dialog, TextField } from "@kobalte/core";
import {
  Accessor,
  Component,
  For,
  Setter,
  Show,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from "solid-js";
import { nanoid } from "nanoid";
import { I18NContext } from "../i18n/solid";
import CloseIcon from "../icons/CloseIcon";
import { EditIcon } from "../icons/EditIcon";
import { DeleteIcon } from "../icons/DeleteIcon";
import { PlayIcon } from "../icons/PlayIcon";
import CheckIcon from "../icons/CheckIcon";
import StyledSelect from "./StyledSelect";
import StyledTextField from "./StyledTextField";
import { StyledSwitch } from "./StyledSwitch";
import {
  SCRIPT_RUN_AT_OPTIONS,
  type ScriptRunAt,
  type UserScript,
  canManuallyRunScriptInTab,
  getTabScriptOverride,
} from "../stores/scripts/common";
import {
  removeScript,
  runScriptInTab,
  scriptStore,
  toggleScriptEnabled,
  upsertScript,
} from "../stores/scripts/solid";
import { tabStore } from "../stores/tabs/solid";

export const RUN_AT_LABEL_KEYS: Record<ScriptRunAt, string> = {
  "document-start": "scriptRunAtDocumentStart",
  "dom-ready": "scriptRunAtDomReady",
  "page-load": "scriptRunAtPageLoad",
  "whatsapp-ready": "scriptRunAtWhatsappReady",
  never: "scriptRunAtNever",
};

const RUN_AT_DESCRIPTION_KEYS: Record<ScriptRunAt, string> = {
  "document-start": "scriptRunAtDocumentStartDescription",
  "dom-ready": "scriptRunAtDomReadyDescription",
  "page-load": "scriptRunAtPageLoadDescription",
  "whatsapp-ready": "scriptRunAtWhatsappReadyDescription",
  never: "scriptRunAtNeverDescription",
};

const ScriptEditorDialog: Component<{
  script?: UserScript;
  setIsOpen: Setter<boolean>;
}> = (props) => {
  const { t } = useContext(I18NContext);

  const [name, setName] = createSignal(props.script?.name ?? "");
  const [runAt, setRunAt] = createSignal<ScriptRunAt>(
    props.script?.runAt ?? "page-load"
  );
  const [enabled, setEnabled] = createSignal(props.script?.enabled ?? true);
  const [allowManualRun, setAllowManualRun] = createSignal(
    props.script?.allowManualRun ?? true
  );
  const [code, setCode] = createSignal(props.script?.code ?? "");

  let nameInputGroup: HTMLDivElement | undefined;

  const saveScript = () => {
    const trimmedName = name().trim();
    if (!trimmedName) {
      nameInputGroup?.getElementsByTagName("input")[0]?.focus();
      return;
    }

    const script: UserScript = {
      id: props.script?.id ?? nanoid(),
      name: trimmedName,
      code: code(),
      enabled: enabled(),
      runAt: runAt(),
      allowManualRun: allowManualRun(),
    };

    upsertScript(script);
    props.setIsOpen(false);
  };

  return (
    <Dialog.Root open onOpenChange={props.setIsOpen}>
      <Dialog.Portal>
        <Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
        <div class="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content
            class="flex flex-col z-50 surface-translucent text-altus-fg border rounded border-altus-500 shadow-xl w-[min(calc(100vw_-_1rem),32rem)] px-3.5 pt-3 pb-2 max-h-[80vh] overflow-hidden"
            onPointerDownOutside={(event) => {
              if (
                (event.target as HTMLElement).closest(
                  "[data-custom-titlebar],[data-custom-titlebar-menu]"
                )
              ) {
                event.preventDefault();
              }
            }}
          >
            <div class="flex items-center justify-between mb-1">
              <Dialog.Title class="font-semibold">
                {props.script ? t("editScript") : t("addScript")}
              </Dialog.Title>
              <Dialog.CloseButton class="p-1 bg-altus-700/70 hover:bg-altus-600 rounded outline-hidden border border-transparent focus:border-brand-400">
                <CloseIcon class="w-4 h-4" />
              </Dialog.CloseButton>
            </div>
            <Dialog.Description class="flex flex-col min-h-0 grow overflow-hidden">
              <div class="overflow-y-auto min-h-0 grow pr-1">
                <StyledTextField
                  value={name()}
                  onChange={setName}
                  label={t("Name")}
                  ref={nameInputGroup}
                />
                <div class="py-2">
                  <StyledSelect
                    rootClass="flex-col"
                    multiple={false}
                    options={[...SCRIPT_RUN_AT_OPTIONS]}
                    label={t("scriptRunAt")}
                    value={runAt()}
                    onChange={(value) => {
                      if (value) setRunAt(value);
                    }}
                    valueRender={(state) =>
                      t(RUN_AT_LABEL_KEYS[state.selectedOption()])
                    }
                    itemLabelRender={(item) =>
                      t(RUN_AT_LABEL_KEYS[item.rawValue])
                    }
                  />
                  <p class="text-altus-400 text-xs leading-snug mt-1.5 min-h-[2.25rem]">
                    {t(RUN_AT_DESCRIPTION_KEYS[runAt()])}
                  </p>
                </div>
                <div class="py-2">
                  <StyledSwitch
                    checked={enabled()}
                    onChange={setEnabled}
                    class="items-start"
                  >
                    <div class="flex flex-col gap-1">
                      <div class="text-[0.95rem] leading-none">
                        {t("scriptEnabledByDefault")}
                      </div>
                      <div class="text-altus-400 text-xs leading-snug max-w-[38ch]">
                        {t("scriptEnabledByDefaultDescription")}
                      </div>
                    </div>
                  </StyledSwitch>
                </div>
                <div class="py-2">
                  <StyledSwitch
                    checked={allowManualRun()}
                    onChange={setAllowManualRun}
                    class="items-start"
                  >
                    <div class="flex flex-col gap-1">
                      <div class="text-[0.95rem] leading-none">
                        {t("allowManualRun")}
                      </div>
                      <div class="text-altus-400 text-xs leading-snug max-w-[38ch]">
                        {t("allowManualRunDescription")}
                      </div>
                    </div>
                  </StyledSwitch>
                </div>
                <TextField.Root
                  class="flex flex-col gap-1.5 py-2"
                  value={code()}
                  onChange={setCode}
                >
                  <TextField.Label class="text-[0.95rem] leading-none">
                    {t("scriptCode")}
                  </TextField.Label>
                  <TextField.TextArea
                    class="text-sm py-2 px-2.5 bg-altus-700/70 border rounded font-mono border-altus-500 outline-hidden focus:border-brand-400 w-full min-h-[11rem]"
                    spellcheck={false}
                    placeholder='// Runs inside WhatsApp Web&#10;console.log("Hello from Altus");'
                  />
                </TextField.Root>
              </div>
              <button
                onClick={saveScript}
                class="flex items-center gap-2 justify-center px-3 py-1.5 my-2 text-sm text-white border border-brand-500 bg-brand-600 enabled:hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-60 rounded focus:bg-brand-500 focus:border-brand-300 outline-hidden shrink-0"
                disabled={!name().trim()}
              >
                {props.script ? t("saveScript") : t("addScript")}
              </button>
            </Dialog.Description>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

const ScriptsManagerDialog: Component<{
  isOpen: Accessor<boolean>;
  setIsOpen: (value: boolean) => void;
}> = (props) => {
  const { t } = useContext(I18NContext);
  const [isEditorOpen, setIsEditorOpen] = createSignal(false);
  const [editingScript, setEditingScript] = createSignal<
    UserScript | undefined
  >(undefined);
  const [recentlyRunId, setRecentlyRunId] = createSignal<string | null>(null);
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

  onCleanup(() => {
    if (feedbackTimer) clearTimeout(feedbackTimer);
  });

  const activeTab = createMemo(() =>
    tabStore.tabs.find((tab) => tab.id === tabStore.selectedTabId)
  );

  const handleManualRun = (script: UserScript) => {
    const ran = runScriptInTab(script);
    if (ran) {
      setRecentlyRunId(script.id);
      if (feedbackTimer) clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => {
        setRecentlyRunId(null);
      }, 1500);
    }
  };

  return (
    <>
      <Dialog.Root open={props.isOpen()} onOpenChange={props.setIsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
          <div class="fixed inset-0 z-50 flex items-center justify-center">
            <Dialog.Content
              class="flex flex-col z-50 surface-translucent text-altus-fg border rounded border-altus-500 shadow-xl w-[min(calc(100vw_-_1rem),32rem)] px-3.5 pt-3 pb-2 max-h-[75vh] overflow-hidden"
              onPointerDownOutside={(event) => {
                if (
                  (event.target as HTMLElement).closest(
                    "[data-custom-titlebar],[data-custom-titlebar-menu]"
                  )
                ) {
                  event.preventDefault();
                }
              }}
            >
              <div class="flex items-center justify-between mb-2">
                <Dialog.Title class="font-semibold">
                  {t("Scripts Manager")}
                </Dialog.Title>
                <Dialog.CloseButton class="p-1 bg-altus-700/70 hover:bg-altus-600 rounded outline-hidden border border-transparent focus:border-brand-400">
                  <CloseIcon class="w-4 h-4" />
                </Dialog.CloseButton>
              </div>
              <Dialog.Description class="flex flex-col min-h-0 grow overflow-hidden">
                <div class="overflow-y-auto min-h-0 grow divide-y divide-altus-600/70">
                  <Show
                    when={scriptStore.scripts.length > 0}
                    fallback={
                      <p class="py-4 text-sm text-altus-400">
                        {t("noScriptsYet")}
                      </p>
                    }
                  >
                    <For each={scriptStore.scripts}>
                      {(script) => {
                        const tabOverride = () =>
                          getTabScriptOverride(activeTab(), script.id);
                        const canRunNow = () =>
                          canManuallyRunScriptInTab(script, activeTab());

                        return (
                          <div class="flex items-center py-2.5 gap-2.5">
                            <div class="mr-auto min-w-0">
                              <div class="text-sm font-medium truncate">
                                {script.name}
                              </div>
                              <div class="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-altus-400">
                                <span>{t(RUN_AT_LABEL_KEYS[script.runAt])}</span>
                                <Show when={script.allowManualRun}>
                                  <span class="px-1.5 py-0.5 rounded bg-brand-600/30 text-brand-200">
                                    {t("manualRunBadge")}
                                  </span>
                                </Show>
                                <Show when={tabOverride() !== "default"}>
                                  <span
                                    class={
                                      tabOverride() === "enabled"
                                        ? "px-1.5 py-0.5 rounded bg-emerald-900/60 text-emerald-200"
                                        : "px-1.5 py-0.5 rounded bg-amber-900/60 text-amber-200"
                                    }
                                  >
                                    {tabOverride() === "enabled"
                                      ? t("tabOverrideEnabled")
                                      : t("tabOverrideDisabled")}
                                  </span>
                                </Show>
                              </div>
                            </div>
                            <StyledSwitch
                              checked={script.enabled}
                              onChange={(checked) =>
                                toggleScriptEnabled(script.id, checked)
                              }
                            >
                              <span class="sr-only">
                                {t("enableScript")} {script.name}
                              </span>
                            </StyledSwitch>
                            <Show when={script.allowManualRun}>
                              <button
                                class="flex items-center justify-center w-6 h-6 border border-altus-600 bg-altus-700/70 enabled:hover:bg-altus-600 disabled:opacity-40 disabled:cursor-not-allowed rounded focus:bg-altus-600 focus:border-brand-400 outline-hidden shrink-0"
                                disabled={!canRunNow()}
                                title={
                                  canRunNow()
                                    ? t("runScriptInActiveTab")
                                    : t("scriptDisabledForActiveTab")
                                }
                                onClick={() => handleManualRun(script)}
                              >
                                <span class="sr-only">
                                  {t("runScript")} {script.name}
                                </span>
                                <Show
                                  when={recentlyRunId() === script.id}
                                  fallback={<PlayIcon class="w-3.5 h-3.5" />}
                                >
                                  <CheckIcon class="w-3.5 h-3.5 text-emerald-400" />
                                </Show>
                              </button>
                            </Show>
                            <button
                              class="flex items-center justify-center w-6 h-6 border border-altus-600 bg-altus-700/70 hover:bg-altus-600 rounded focus:bg-altus-600 focus:border-brand-400 outline-hidden shrink-0"
                              onClick={() => {
                                setEditingScript(script);
                                setIsEditorOpen(true);
                              }}
                            >
                              <span class="sr-only">
                                {t("editScript")} {script.name}
                              </span>
                              <EditIcon class="w-3 h-3" />
                            </button>
                            <button
                              class="flex items-center justify-center w-6 h-6 border border-altus-600 bg-altus-700/70 hover:bg-altus-600 rounded focus:bg-altus-600 focus:border-brand-400 outline-hidden shrink-0"
                              onClick={() => {
                                if (confirm(t("deleteScriptConfirm"))) {
                                  removeScript(script);
                                }
                              }}
                            >
                              <span class="sr-only">
                                {t("deleteScript")} {script.name}
                              </span>
                              <DeleteIcon class="w-3 h-3" />
                            </button>
                          </div>
                        );
                      }}
                    </For>
                  </Show>
                </div>
                <div class="flex items-center gap-3 shrink-0">
                  <button
                    class="px-3 py-1.5 my-2 text-sm text-white border border-brand-500 bg-brand-600 hover:bg-brand-500 rounded focus:bg-brand-500 focus:border-brand-300 outline-hidden"
                    onClick={() => {
                      setEditingScript(undefined);
                      setIsEditorOpen(true);
                    }}
                  >
                    {t("addScript")}
                  </button>
                </div>
              </Dialog.Description>
            </Dialog.Content>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
      <Show when={isEditorOpen()}>
        <ScriptEditorDialog
          script={editingScript()}
          setIsOpen={setIsEditorOpen}
        />
      </Show>
    </>
  );
};

export default ScriptsManagerDialog;
