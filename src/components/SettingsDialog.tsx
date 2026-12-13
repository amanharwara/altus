import { AlertDialog, Dialog, Tabs, TextField } from "@kobalte/core";
import {
  Accessor,
  Component,
  Setter,
  Show,
  createMemo,
  createSignal,
  useContext,
} from "solid-js";
import CloseIcon from "../icons/CloseIcon";
import { getSettingValue, setSettingValue } from "../stores/settings/solid";
import { StyledSwitch } from "./StyledSwitch";
import StyledSelect from "./StyledSelect";
import { I18NContext } from "../i18n/solid";
import KeyboardShortcutsSettings from "./KeyboardShortcutsSettings";
import { APP_THEMES, type AppThemeId } from "../stores/themes/common";
import { themeStore } from "../stores/themes/solid";

const SettingsDialog: Component<{
  isOpen: Accessor<boolean>;
  setIsOpen: Setter<boolean>;
}> = (props) => {
  const { t } = useContext(I18NContext);
  const [activePage, setActivePage] = createSignal<"general" | "keybindings">(
    "general"
  );
  const [isRecordingShortcut, setIsRecordingShortcut] = createSignal(false);
  const [showResetConfirm, setShowResetConfirm] = createSignal(false);
  const [isResetting, setIsResetting] = createSignal(false);
  const [resetError, setResetError] = createSignal<string | null>(null);

  const handleResetAltus = async () => {
    if (isResetting()) return;
    setIsResetting(true);
    setResetError(null);
    try {
      await window.resetAltus();
    } catch (error) {
      console.error("Failed to reset Altus:", error);
      setIsResetting(false);
      setResetError(t("resetAltusFailed"));
    }
  };

  const appThemeOptions = createMemo(() => [
    ...APP_THEMES.map((theme) => ({
      id: theme.id as AppThemeId,
      label: t(theme.nameKey),
    })),
    ...(themeStore.appThemes ?? []).map((theme) => ({
      id: theme.id as AppThemeId,
      label: theme.name,
    })),
  ]);
  const concreteAppThemeOptions = createMemo(() =>
    appThemeOptions().filter((option) => option.id !== "system")
  );

  return (
    <Dialog.Root
      open={props.isOpen()}
      onOpenChange={(open) => {
        if (!open) {
          if (isResetting()) return;
          setIsRecordingShortcut(false);
          setShowResetConfirm(false);
          setResetError(null);
          setActivePage("general");
        }
        props.setIsOpen(open);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
        <div class="fixed inset-0 z-50 flex items-center justify-center">
          <Dialog.Content
            class="flex flex-col z-50 surface-translucent text-altus-fg border rounded border-altus-500 shadow-xl min-w-[34rem] px-3.5 pt-3 pb-2 max-w-[min(calc(100vw_-_1rem),38rem)] max-h-[75vh] overflow-hidden"
            onEscapeKeyDown={(event) => {
              if (isRecordingShortcut()) {
                event.preventDefault();
              }
            }}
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
              <Dialog.Title class="font-semibold">{t("Settings")}</Dialog.Title>
              <Dialog.CloseButton class="p-1 bg-altus-700/70 hover:bg-altus-600 rounded outline-hidden border border-transparent focus:border-brand-400">
                <CloseIcon class="w-4 h-4" />
              </Dialog.CloseButton>
            </div>
            <Dialog.Description class="flex flex-col min-h-0 grow overflow-hidden">
              <Tabs.Root
                value={activePage()}
                onChange={(value) => {
                  setIsRecordingShortcut(false);
                  setActivePage(value as "general" | "keybindings");
                }}
                class="flex flex-col min-h-0 grow overflow-hidden"
              >
                <Tabs.List class="flex gap-1 border-b border-altus-600 pb-2 mb-2 shrink-0">
                  <Tabs.Trigger
                    value="general"
                    class="px-3 py-1.5 text-sm rounded outline-hidden text-altus-300 hover:bg-altus-700/70 hover:text-altus-fg ui-selected:bg-brand-600 ui-selected:text-white ui-selected:font-medium focus-visible:ring-1 focus-visible:ring-brand-400"
                  >
                    {t("generalSettings")}
                  </Tabs.Trigger>
                  <Tabs.Trigger
                    value="keybindings"
                    class="px-3 py-1.5 text-sm rounded outline-hidden text-altus-300 hover:bg-altus-700/70 hover:text-altus-fg ui-selected:bg-brand-600 ui-selected:text-white ui-selected:font-medium focus-visible:ring-1 focus-visible:ring-brand-400"
                  >
                    {t("keyboardShortcuts")}
                  </Tabs.Trigger>
                </Tabs.List>
                <Tabs.Content
                  value="general"
                  class="overflow-y-auto min-h-0 grow pr-1"
                >
              <div class="py-2.5">
                <StyledSelect
                  rootClass="items-start justify-between"
                  triggerClass="min-w-[15ch]"
                  multiple={false}
                  label={
                    <div class="flex flex-col gap-1.5">
                      <div class="font-semibold">{t("appTheme")}</div>
                      <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                        {t("appThemeDescription")}
                      </div>
                    </div>
                  }
                  options={appThemeOptions()}
                  optionValue="id"
                  optionTextValue="label"
                  value={
                    appThemeOptions().find(
                      (theme) => theme.id === getSettingValue("appTheme")
                    ) ?? appThemeOptions()[0]
                  }
                  onChange={(theme) => {
                    if (!theme) return;
                    setSettingValue("appTheme", theme.id);
                  }}
                  valueRender={(state) => state.selectedOption().label}
                  itemLabelRender={(item) => item.rawValue.label}
                />
              </div>
              <Show when={getSettingValue("appTheme") === "system"}>
                <div class="py-2.5">
                  <StyledSelect
                    rootClass="items-start justify-between"
                    triggerClass="min-w-[15ch]"
                    multiple={false}
                    label={
                      <div class="flex flex-col gap-1.5">
                        <div class="font-semibold">
                          {t("systemLightAppTheme")}
                        </div>
                        <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                          {t("systemLightAppThemeDescription")}
                        </div>
                      </div>
                    }
                    options={concreteAppThemeOptions()}
                    optionValue="id"
                    optionTextValue="label"
                    value={
                      concreteAppThemeOptions().find(
                        (theme) =>
                          theme.id === getSettingValue("systemLightAppTheme")
                      ) ?? concreteAppThemeOptions()[0]
                    }
                    onChange={(theme) => {
                      if (!theme) return;
                      setSettingValue("systemLightAppTheme", theme.id);
                    }}
                    valueRender={(state) => state.selectedOption().label}
                    itemLabelRender={(item) => item.rawValue.label}
                  />
                </div>
                <div class="py-2.5">
                  <StyledSelect
                    rootClass="items-start justify-between"
                    triggerClass="min-w-[15ch]"
                    multiple={false}
                    label={
                      <div class="flex flex-col gap-1.5">
                        <div class="font-semibold">
                          {t("systemDarkAppTheme")}
                        </div>
                        <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                          {t("systemDarkAppThemeDescription")}
                        </div>
                      </div>
                    }
                    options={concreteAppThemeOptions()}
                    optionValue="id"
                    optionTextValue="label"
                    value={
                      concreteAppThemeOptions().find(
                        (theme) =>
                          theme.id === getSettingValue("systemDarkAppTheme")
                      ) ?? concreteAppThemeOptions()[0]
                    }
                    onChange={(theme) => {
                      if (!theme) return;
                      setSettingValue("systemDarkAppTheme", theme.id);
                    }}
                    valueRender={(state) => state.selectedOption().label}
                    itemLabelRender={(item) => item.rawValue.label}
                  />
                </div>
              </Show>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("translucentUI")}
                  onChange={(checked) =>
                    setSettingValue("translucentUI", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("translucentUI")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("translucentUIDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("trayIcon")}
                  onChange={(checked) => setSettingValue("trayIcon", checked)}
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("trayIcon")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("trayIconDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("registerProtocol")}
                  onChange={(checked) => setSettingValue("registerProtocol", checked)}
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("registerProtocol")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("registerProtocolDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("tabBar")}
                  onChange={(checked) => setSettingValue("tabBar", checked)}
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("showTabBar")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("showTabBarDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("tabButtons")}
                  onChange={(checked) => setSettingValue("tabButtons", checked)}
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("showTabButtons")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("showTabButtonsDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("exitPrompt")}
                  onChange={(checked) => setSettingValue("exitPrompt", checked)}
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("exitPrompt")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("exitPromptDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("closeToTray")}
                  onChange={(checked) =>
                    setSettingValue("closeToTray", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("closeToTray")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("closeToTrayDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSelect
                  rootClass="items-start justify-between"
                  triggerClass="min-w-[15ch]"
                  multiple={false}
                  label={
                    <div class="flex flex-col gap-1.5">
                      <div class="font-semibold">{t("tabBarPosition")}</div>
                      <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                        {t("tabBarPositionDescription")}
                      </div>
                    </div>
                  }
                  options={["top", "bottom"]}
                  value={getSettingValue("tabBarPosition")}
                  onChange={(position) => {
                    setSettingValue(
                      "tabBarPosition",
                      position as "top" | "bottom"
                    );
                  }}
                  valueRender={(state) => state.selectedOption()}
                  itemLabelRender={(item) => item.rawValue}
                />
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("tabClosePrompt")}
                  onChange={(checked) =>
                    setSettingValue("tabClosePrompt", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("promptWhenClosingTab")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("promptWhenClosingTabDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("autoLaunch")}
                  onChange={(checked) => setSettingValue("autoLaunch", checked)}
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("autoLaunch")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("autoLaunchDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("launchMinimized")}
                  onChange={(checked) =>
                    setSettingValue("launchMinimized", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("launchMinimized")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("launchMinimizedDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("rememberWindowSize")}
                  onChange={(checked) =>
                    setSettingValue("rememberWindowSize", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("rememberWindowSize")}</div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("rememberWindowSizeDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("rememberWindowPosition")}
                  onChange={(checked) =>
                    setSettingValue("rememberWindowPosition", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">
                      {t("rememberWindowPosition")}
                    </div>
                    <div class="text-altus-300 max-w-[30ch] leading-snug text-sm">
                      {t("rememberWindowPositionDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  defaultChecked={getSettingValue("customTitlebar")}
                  onChange={(checked) =>
                    window.electronSettingsStore.setSetting(
                      "customTitlebar",
                      checked
                    )
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("customTitlebar")}</div>
                    <div class="text-altus-300 max-w-[40ch] leading-snug text-sm">
                      {t("customTitlebarDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("autoHideMenuBar")}
                  onChange={(checked) =>
                    setSettingValue("autoHideMenuBar", checked)
                  }
                  class="items-start"
                  disabled={!!getSettingValue("customTitlebar")}
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("autoHideMenuBar")}</div>
                    <div class="text-altus-300 max-w-[40ch] leading-snug text-sm">
                      {t("autoHideMenuBarDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <StyledSwitch
                  checked={getSettingValue("showSaveDialog")}
                  onChange={(checked) =>
                    setSettingValue("showSaveDialog", checked)
                  }
                  class="items-start"
                >
                  <div class="flex flex-col gap-1.5">
                    <div class="font-semibold">{t("showSaveDialog")}</div>
                    <div class="text-altus-300 max-w-[40ch] leading-snug text-sm">
                      {t("showSaveDialogDescription")}
                    </div>
                  </div>
                </StyledSwitch>
              </div>
              <div class="py-2.5">
                <TextField.Root
                  class="flex gap-4 items-start"
                  value={getSettingValue("defaultDownloadDir")}
                  onChange={(value) =>
                    setSettingValue("defaultDownloadDir", value)
                  }
                >
                  <TextField.Label class="text-[0.95rem] leading-none">
                    <div class="flex flex-col gap-1.5">
                      <div class="font-semibold">{t("defaultDownloadDir")}</div>
                      <div class="text-altus-300 max-w-[40ch] leading-snug text-sm">
                        {t("defaultDownloadDirDescription")}
                      </div>
                    </div>
                  </TextField.Label>
                  <TextField.Input
                    class="text-sm py-1.5 px-2.5 bg-altus-700/70 border rounded border-altus-500 outline-hidden focus:border-brand-400"
                    spellcheck={false}
                  />
                </TextField.Root>
              </div>
              <section
                aria-labelledby="settings-danger-zone-heading"
                class="mt-4 pt-4 pb-2 border-t border-altus-600"
              >
                <h3
                  id="settings-danger-zone-heading"
                  class="text-xs font-semibold text-red-500 uppercase tracking-wider mb-2"
                >
                  {t("dangerZone")}
                </h3>
                <div class="rounded border border-red-500/40 bg-red-500/10 p-3 flex items-center justify-between gap-4">
                  <div class="flex flex-col gap-1">
                    <div class="font-semibold text-altus-fg">{t("resetAltus")}</div>
                    <div class="text-altus-300 max-w-[36ch] leading-snug text-sm">
                      {t("resetAltusDescription")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setResetError(null);
                      setShowResetConfirm(true);
                    }}
                    disabled={isResetting()}
                    class="shrink-0 px-3 py-1.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded outline-hidden border border-transparent focus:border-red-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t("resetAltus")}
                  </button>
                </div>
              </section>
                </Tabs.Content>
                <Tabs.Content
                  value="keybindings"
                  class="overflow-y-auto min-h-0 grow pr-1"
                >
                  <KeyboardShortcutsSettings
                    onRecordingChange={setIsRecordingShortcut}
                  />
                </Tabs.Content>
              </Tabs.Root>
            </Dialog.Description>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
      <AlertDialog.Root
        open={showResetConfirm()}
        onOpenChange={(open) => {
          if (isResetting()) return;
          setShowResetConfirm(open);
          if (!open) setResetError(null);
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay class="fixed inset-0 z-50 bg-black/50" />
          <div class="fixed inset-0 z-50 flex items-center justify-center">
            <AlertDialog.Content class="flex flex-col z-50 surface-translucent text-altus-fg border rounded border-red-500/50 min-w-[24rem] max-w-[min(calc(100vw_-_2rem),28rem)] p-4 shadow-xl">
              <AlertDialog.Title class="font-semibold text-base text-altus-fg">
                {t("resetAltusConfirmTitle")}
              </AlertDialog.Title>
              <AlertDialog.Description class="text-sm text-altus-300 leading-relaxed mt-2">
                {t("resetAltusConfirmDescription")}
              </AlertDialog.Description>
              <Show when={resetError()}>
                {(message) => (
                  <p role="alert" class="text-sm text-red-500 mt-2">
                    {message()}
                  </p>
                )}
              </Show>
              <div class="flex items-center justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => {
                    if (isResetting()) return;
                    setShowResetConfirm(false);
                    setResetError(null);
                  }}
                  disabled={isResetting()}
                  class="px-3 py-1.5 text-sm font-medium text-altus-fg bg-altus-700/70 hover:bg-altus-600 rounded outline-hidden border border-transparent focus:border-brand-400 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t("Cancel")}
                </button>
                <button
                  type="button"
                  onClick={handleResetAltus}
                  disabled={isResetting()}
                  class="px-3 py-1.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded outline-hidden border border-transparent focus:border-red-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isResetting()
                    ? t("resettingAltus")
                    : t("resetAltusConfirmAction")}
                </button>
              </div>
            </AlertDialog.Content>
          </div>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </Dialog.Root>
  );
};

export default SettingsDialog;
