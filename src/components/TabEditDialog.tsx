import { Dialog, RadioGroup, TextField } from "@kobalte/core";
import {
  Accessor,
  Component,
  For,
  Setter,
  Show,
  createMemo,
  createSignal,
  useContext,
} from "solid-js";
import { Tab } from "../stores/tabs/common";
import CloseIcon from "../icons/CloseIcon";
import { themeStore } from "../stores/themes/solid";
import {
  setTabScriptOverride,
  updateAndSyncTabStore,
} from "../stores/tabs/solid";
import { scriptStore } from "../stores/scripts/solid";
import {
  type TabScriptOverride,
  getTabScriptOverride,
} from "../stores/scripts/common";
import { RUN_AT_LABEL_KEYS } from "./ScriptsManagerDialog";
import { StyledSwitch } from "./StyledSwitch";
import StyledSelect from "./StyledSelect";
import { I18NContext } from "../i18n/solid";
import { ColorPickerButton } from "./ColorPickerButton";

const TabEditDialog: Component<{
  tabToEdit: Accessor<Tab>;
  setTabToEdit: Setter<Tab | null>;
}> = (props) => {
  const { t } = useContext(I18NContext);

  const availableThemes = createMemo(() => {
    return themeStore.themes;
  });

  const theme = createMemo(() =>
    availableThemes().find(
      (theme) => theme.id === props.tabToEdit().config.theme
    )
  );

  const [hasColor, setHasColor] = createSignal(
    !!props.tabToEdit().config.color
  );
  const [color, setColor] = createSignal(props.tabToEdit().config.color);

  function onColorChange(value: string) {
    setColor(value);
    updateAndSyncTabStore(
      "tabs",
      (t) => t.id === props.tabToEdit().id,
      "config",
      "color",
      value
    );
  }

  return (
    <Dialog.Portal>
      <Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
      <div class="fixed inset-0 z-50 flex items-center justify-center">
        <Dialog.Content
          class="flex flex-col z-50 surface-translucent text-altus-fg border rounded border-altus-500 shadow-xl min-w-[24rem] px-3.5 pt-3 pb-2 max-w-[min(calc(100vw_-_1rem),32rem)] max-h-[75vh] overflow-hidden"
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
          <div class="flex items-center justify-between shrink-0">
            <Dialog.Title class="font-semibold">{t("Edit tab")}</Dialog.Title>
            <Dialog.CloseButton class="p-1 bg-altus-700/70 hover:bg-altus-600 rounded outline-hidden border border-transparent focus:border-brand-400">
              <CloseIcon class="w-4 h-4" />
            </Dialog.CloseButton>
          </div>
          <Dialog.Description class="pt-0.5 overflow-y-auto min-h-0 grow pr-1">
            <TextField.Root
              class="flex flex-col gap-1.5 py-2"
              defaultValue={props.tabToEdit().name}
              onChange={(value) => {
                updateAndSyncTabStore(
                  "tabs",
                  (t) => t.id === props.tabToEdit().id,
                  "name",
                  value
                );
              }}
            >
              <TextField.Label class="text-[0.95rem] leading-none">
                {t("Name")}
              </TextField.Label>
              <TextField.Input
                class="text-sm py-1.5 px-2.5 bg-altus-700/70 border rounded border-altus-500 outline-hidden focus:border-brand-400"
                spellcheck={false}
              />
            </TextField.Root>
            <StyledSelect
              multiple={false}
              options={availableThemes()}
              optionValue="id"
              optionTextValue="name"
              label={t("Theme")}
              placeholder={t("selectTheme")}
              value={theme()}
              onChange={(theme) => {
                if (!theme) return;
                updateAndSyncTabStore(
                  "tabs",
                  (t) => t.id === props.tabToEdit().id,
                  "config",
                  "theme",
                  theme.id
                );
              }}
              rootClass="flex flex-col gap-1.5 py-2"
              valueRender={(state) => state.selectedOption().name}
              itemLabelRender={(item) => item.rawValue.name}
            />
            <div class="py-2">
              <StyledSwitch
                checked={props.tabToEdit().config.notifications}
                onChange={(value) => {
                  updateAndSyncTabStore(
                    "tabs",
                    (t) => t.id === props.tabToEdit().id,
                    "config",
                    "notifications",
                    value
                  );
                }}
              >
                {t("Notifications")}
              </StyledSwitch>
            </div>
            <div class="py-2">
              <StyledSwitch
                checked={props.tabToEdit().config.media}
                onChange={(value) => {
                  updateAndSyncTabStore(
                    "tabs",
                    (t) => t.id === props.tabToEdit().id,
                    "config",
                    "media",
                    value
                  );
                }}
              >
                {t("Microphone and Camera")}
              </StyledSwitch>
            </div>
            <div class="py-2">
              <StyledSwitch
                checked={props.tabToEdit().config.sound}
                onChange={(value) => {
                  updateAndSyncTabStore(
                    "tabs",
                    (t) => t.id === props.tabToEdit().id,
                    "config",
                    "sound",
                    value
                  );
                }}
              >
                {t("Sound")}
              </StyledSwitch>
            </div>
            <div class="py-2">
              <StyledSwitch
                checked={props.tabToEdit().config.spellChecker}
                onChange={(value) => {
                  updateAndSyncTabStore(
                    "tabs",
                    (t) => t.id === props.tabToEdit().id,
                    "config",
                    "spellChecker",
                    value
                  );
                }}
              >
                {t("Spellcheck")}
              </StyledSwitch>
            </div>
            <div class="py-2">
              <StyledSwitch
                checked={hasColor()}
                onChange={(hasColor) => {
                  setHasColor(hasColor);
                  if (hasColor) {
                    updateAndSyncTabStore(
                      "tabs",
                      (t) => t.id === props.tabToEdit().id,
                      "config",
                      "color",
                      color() ? color() : null
                    );
                  } else {
                    setColor(props.tabToEdit().config.color);
                    updateAndSyncTabStore(
                      "tabs",
                      (t) => t.id === props.tabToEdit().id,
                      "config",
                      "color",
                      null
                    );
                  }
                }}
              >
                {t("Use custom tab color")}
              </StyledSwitch>
              {hasColor() && (
                <div class="flex items-center gap-1.5 mt-2">
                  <TextField.Root
                    class="flex flex-col gap-1.5 grow"
                    value={color() || ""}
                    onChange={onColorChange}
                  >
                    <TextField.Label class="text-[0.95rem] leading-none sr-only">
                      {t("Color")}
                    </TextField.Label>
                    <TextField.Input
                      class="text-sm py-1.5 px-2.5 bg-altus-700/70 border rounded border-altus-500 outline-hidden focus:border-brand-400"
                      spellcheck={false}
                    />
                  </TextField.Root>
                  <ColorPickerButton
                    value={color() || ""}
                    onChange={onColorChange}
                  />
                </div>
              )}
            </div>
            <div class="border-t border-altus-600 mt-2 pt-3 pb-1">
              <div class="text-[0.95rem] font-semibold leading-none">
                {t("Scripts")}
              </div>
              <div class="text-xs text-altus-400 mt-1 mb-2">
                {t("tabScriptsDescription")}
              </div>
              <Show
                when={scriptStore.scripts.length > 0}
                fallback={
                  <div class="text-xs text-altus-400 py-1">
                    {t("noScriptsConfigured")}
                  </div>
                }
              >
                <div class="divide-y divide-altus-600/70">
                  <For each={scriptStore.scripts}>
                    {(script) => {
                      const override = () =>
                        getTabScriptOverride(props.tabToEdit(), script.id);
                      return (
                        <RadioGroup.Root
                          class="flex items-center justify-between gap-3 py-2"
                          value={override()}
                          onChange={(value) => {
                            setTabScriptOverride(
                              props.tabToEdit().id,
                              script.id,
                              value as TabScriptOverride
                            );
                          }}
                        >
                          <div class="min-w-0">
                            <RadioGroup.Label class="text-sm block truncate">
                              {script.name}
                            </RadioGroup.Label>
                            <div class="text-xs text-altus-400">
                              {t(RUN_AT_LABEL_KEYS[script.runAt])} ·{" "}
                              {script.enabled
                                ? t("scriptDefaultOn")
                                : t("scriptDefaultOff")}
                            </div>
                          </div>
                          <div class="flex divide-x divide-altus-500 rounded border border-altus-500 select-none shrink-0">
                            <RadioGroup.Item
                              value="default"
                              class="flex text-xs ui-checked:bg-brand-600 ui-checked:text-white [&:has(:focus-visible)]:outline [&:has(:focus-visible)]:outline-brand-400 rounded-bl rounded-tl"
                            >
                              <RadioGroup.ItemInput />
                              <RadioGroup.ItemLabel class="px-2 py-1 text-center cursor-pointer">
                                {t("scriptOverrideDefault")}
                              </RadioGroup.ItemLabel>
                            </RadioGroup.Item>
                            <RadioGroup.Item
                              value="enabled"
                              class="flex text-xs ui-checked:bg-emerald-800/80 ui-checked:text-white [&:has(:focus-visible)]:outline [&:has(:focus-visible)]:outline-brand-400"
                            >
                              <RadioGroup.ItemInput />
                              <RadioGroup.ItemLabel class="px-2 py-1 text-center cursor-pointer">
                                {t("scriptOverrideEnabled")}
                              </RadioGroup.ItemLabel>
                            </RadioGroup.Item>
                            <RadioGroup.Item
                              value="disabled"
                              class="flex text-xs ui-checked:bg-amber-800/80 ui-checked:text-white [&:has(:focus-visible)]:outline [&:has(:focus-visible)]:outline-brand-400 rounded-br rounded-tr"
                            >
                              <RadioGroup.ItemInput />
                              <RadioGroup.ItemLabel class="px-2 py-1 text-center cursor-pointer">
                                {t("scriptOverrideDisabled")}
                              </RadioGroup.ItemLabel>
                            </RadioGroup.Item>
                          </div>
                        </RadioGroup.Root>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </div>
          </Dialog.Description>
        </Dialog.Content>
      </div>
    </Dialog.Portal>
  );
};

export default TabEditDialog;
