import { Dialog, RadioGroup, Tabs, TextField } from "@kobalte/core";
import {
  Accessor,
  Component,
  For,
  JSX,
  Match,
  Setter,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from "solid-js";
import { I18NContext } from "../i18n/solid";
import CloseIcon from "../icons/CloseIcon";
import CheckIcon from "../icons/CheckIcon";
import {
  removeAppTheme,
  removeTheme,
  setPreviewAppTheme,
  themeStore,
  upsertAppTheme,
  upsertTheme,
} from "../stores/themes/solid";
import { EditIcon } from "../icons/EditIcon";
import { DeleteIcon } from "../icons/DeleteIcon";
import {
  ALTUS_WHATSAPP_THEME_COLORS,
  APP_THEMES,
  type CustomAppTheme,
  DEFAULT_APP_THEME,
  DEFAULT_SYSTEM_DARK_APP_THEME,
  DEFAULT_SYSTEM_LIGHT_APP_THEME,
  type Theme,
  type ThemeColors,
  deriveAppThemeVariables,
  isBuiltInWhatsAppTheme,
} from "../stores/themes/common";
import { getSettingValue, setSettingValue } from "../stores/settings/solid";
import StyledSelect from "./StyledSelect";
import StyledTextField from "./StyledTextField";
import { StyledSwitch } from "./StyledSwitch";
import { nanoid } from "nanoid";

const whatsappThemePresets: Record<string, ThemeColors> = {
  altus: { ...ALTUS_WHATSAPP_THEME_COLORS },
  dark: { bg: "#1f232a", fg: "#eeeeee", ac: "#7289da" },
  darkMint: { bg: "#10151E", fg: "#eeeeee", ac: "#40C486" },
  purplish: { bg: "#15192E", fg: "#eeeeee", ac: "#125DBF" },
  coffee: { bg: "#100d11", fg: "#eeeeee", ac: "#c7a589" },
};

const appThemePresets: Record<string, ThemeColors> = {
  ...Object.fromEntries(
    APP_THEMES.filter((theme): theme is typeof theme & { colors: ThemeColors } =>
      Boolean(theme.colors)
    ).map((theme) => [theme.id, theme.colors])
  ),
  midnightMint: { bg: "#0c1418", fg: "#eefaf5", ac: "#10b981" },
  espresso: { bg: "#140f0d", fg: "#f5ede8", ac: "#c78b5e" },
};

function capitalizeFirstLetter(string: string) {
  return string.charAt(0).toUpperCase() + string.slice(1);
}

function preventTitlebarOutsideClose(event: CustomEvent) {
  if (
    (event.target as HTMLElement).closest(
      "[data-custom-titlebar],[data-custom-titlebar-menu]"
    )
  ) {
    event.preventDefault();
  }
}

function getWhatsAppPreviewColors(
  theme: Theme
): { bg: string; surface: string; fg: string; ac: string } | null {
  if (theme.colors) {
    return {
      bg: theme.colors.bg,
      surface: `color-mix(in srgb, ${theme.colors.bg}, ${theme.colors.fg} 12%)`,
      fg: theme.colors.fg,
      ac: theme.colors.ac,
    };
  }
  if (theme.id === "default") {
    return { bg: "#efeae2", surface: "#ffffff", fg: "#111b21", ac: "#00a884" };
  }
  if (theme.id === "dark") {
    return { bg: "#0b141a", surface: "#202c33", fg: "#e9edef", ac: "#00a884" };
  }
  return null;
}

const CssThumbnailFallback: Component = () => (
  <div
    aria-hidden="true"
    class="w-14 h-10 rounded-md border border-altus-500/80 bg-altus-900/80 flex items-center justify-center text-[10px] font-mono font-semibold text-altus-300 shrink-0"
  >
    CSS
  </div>
);

const WhatsAppThemeThumbnail: Component<{ theme: Theme }> = (props) => {
  const preview = createMemo(() => getWhatsAppPreviewColors(props.theme));

  return (
    <Show when={preview()} fallback={<CssThumbnailFallback />}>
      {(colors) => (
        <div
          aria-hidden="true"
          class="w-14 h-10 rounded-md border border-altus-500/80 overflow-hidden flex flex-col justify-between p-1.5 shrink-0 shadow-xs"
          style={{ "background-color": colors().bg }}
        >
          <div class="flex items-center justify-between gap-1">
            <span
              class="h-1.5 w-6 rounded-full opacity-75"
              style={{ "background-color": colors().surface }}
            />
            <span
              class="h-1.5 w-1.5 rounded-full"
              style={{ "background-color": colors().ac }}
            />
          </div>
          <div class="flex flex-col gap-1">
            <span
              class="h-1.5 w-7 rounded-sm"
              style={{ "background-color": colors().surface }}
            />
            <span
              class="h-1.5 w-6 rounded-sm self-end"
              style={{ "background-color": colors().ac }}
            />
          </div>
        </div>
      )}
    </Show>
  );
};

const SystemThemeThumbnail: Component = () => (
  <div
    aria-hidden="true"
    class="w-14 h-10 rounded-md border border-altus-500/80 overflow-hidden grid grid-cols-2 shrink-0 shadow-xs"
  >
    <div class="bg-[#0c0b1d] p-1 flex flex-col justify-between border-r border-[#31305c]">
      <span class="h-1 w-3 rounded-xs bg-[#0365db]" />
      <div class="rounded-xs bg-[#121126] border border-[#31305c] p-0.5 flex flex-col gap-0.5">
        <span class="h-1 w-3 rounded-full bg-white/80" />
        <span class="h-1 w-2 rounded-xs bg-[#0365db] self-end" />
      </div>
    </div>
    <div class="bg-[#f1f5f9] p-1 flex flex-col justify-between">
      <span class="h-1 w-3 rounded-xs bg-[#0365db]" />
      <div class="rounded-xs bg-white border border-[#cbd5e1] p-0.5 flex flex-col gap-0.5">
        <span class="h-1 w-3 rounded-full bg-[#1b173e]/80" />
        <span class="h-1 w-2 rounded-xs bg-[#0365db] self-end" />
      </div>
    </div>
  </div>
);

const AppThemeThumbnail: Component<{
  colors?: ThemeColors;
  isSystem?: boolean;
}> = (props) => {
  const vars = createMemo(() =>
    props.colors ? deriveAppThemeVariables(props.colors) : null
  );

  return (
    <Show when={!props.isSystem} fallback={<SystemThemeThumbnail />}>
      <Show when={vars()} fallback={<CssThumbnailFallback />}>
      {(palette) => (
        <div
          aria-hidden="true"
          class="w-14 h-10 rounded-md border overflow-hidden flex flex-col shrink-0 shadow-xs"
          style={{
            "background-color": palette()["--color-altus-950"],
            "border-color": palette()["--color-altus-500"],
          }}
        >
          <div
            class="h-2.5 flex items-center gap-0.5 px-1 border-b"
            style={{
              "background-color": palette()["--color-altus-900"],
              "border-color": palette()["--color-altus-600"],
            }}
          >
            <span
              class="h-1 w-3 rounded-xs"
              style={{ "background-color": palette()["--color-brand-600"] }}
            />
            <span
              class="h-1 w-2.5 rounded-xs opacity-60"
              style={{ "background-color": palette()["--color-altus-300"] }}
            />
          </div>
          <div class="grow p-1 flex items-center justify-center">
            <div
              class="w-full h-full rounded-xs border p-1 flex flex-col justify-between"
              style={{
                "background-color": palette()["--color-altus-800"],
                "border-color": palette()["--color-altus-500"],
              }}
            >
              <span
                class="h-1 w-5 rounded-full opacity-80"
                style={{ "background-color": palette()["--color-altus-fg"] }}
              />
              <span
                class="h-1.5 w-4 rounded-xs self-end"
                style={{ "background-color": palette()["--color-brand-600"] }}
              />
            </div>
          </div>
        </div>
      )}
      </Show>
    </Show>
  );
};

const WhatsAppThemePreview: Component<{ colors: ThemeColors }> = (props) => (
  <div
    aria-hidden="true"
    class="rounded-lg border border-altus-500/80 p-2.5 flex flex-col gap-1.5"
    style={{
      "background-color": props.colors.bg,
      color: props.colors.fg,
    }}
  >
    <div
      class="self-start rounded-md px-2.5 py-1 text-[11px]"
      style={{
        "background-color": `color-mix(in srgb, ${props.colors.bg}, ${props.colors.fg} 12%)`,
      }}
    >
      Hey! How does this look?
    </div>
    <div
      class="self-end rounded-md px-2.5 py-1 text-[11px] flex items-center gap-1.5"
      style={{
        "background-color": `color-mix(in srgb, ${props.colors.bg}, ${props.colors.fg} 18%)`,
      }}
    >
      <span>Looks great</span>
      <span class="text-[10px] font-bold" style={{ color: props.colors.ac }}>
        ✓✓
      </span>
    </div>
  </div>
);

const ColorFieldRow: Component<{
  label: string;
  value: string;
  onChange: (value: string) => void;
}> = (props) => (
  <div class="flex items-end gap-2.5">
    <StyledTextField
      class="grow py-0"
      value={props.value}
      onChange={props.onChange}
      label={props.label}
    />
    <label
      class="w-9 h-[2.15rem] shrink-0 border rounded-md border-altus-500 hover:border-brand-400 focus-within:border-brand-400 relative cursor-pointer shadow-xs transition-colors"
      style={{ "background-color": props.value }}
    >
      <span class="sr-only">{props.label}</span>
      <input
        type="color"
        class="sr-only top-0 left-0"
        value={props.value}
        onInput={(event) => props.onChange(event.currentTarget.value)}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      />
    </label>
  </div>
);

const ThemeCardActions: Component<{
  editLabel: string;
  deleteLabel: string;
  onEdit: () => void;
  onDelete: () => void;
}> = (props) => (
  <div class="flex items-center gap-1.5 shrink-0">
    <button
      type="button"
      class="flex items-center justify-center w-7 h-7 border border-altus-600 bg-altus-800/70 hover:bg-altus-600 rounded-md focus:bg-altus-600 focus:border-brand-400 outline-hidden transition-colors"
      onClick={props.onEdit}
    >
      <span class="sr-only">{props.editLabel}</span>
      <EditIcon class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      class="flex items-center justify-center w-7 h-7 border border-altus-600 bg-altus-800/70 hover:bg-red-600/80 hover:border-red-600 hover:text-white rounded-md focus:border-brand-400 outline-hidden transition-colors"
      onClick={props.onDelete}
    >
      <span class="sr-only">{props.deleteLabel}</span>
      <DeleteIcon class="w-3.5 h-3.5" />
    </button>
  </div>
);

const AppThemeCard: Component<{
  name: string;
  subtitle: string;
  colors?: ThemeColors;
  isSystem?: boolean;
  selected: boolean;
  onSelect: () => void;
  actions?: JSX.Element;
}> = (props) => (
  <div
    class="flex items-center gap-2 px-3 py-2.5 rounded-lg border transition-colors shrink-0"
    classList={{
      "border-brand-400 bg-brand-600/20": props.selected,
      "border-altus-600/80 bg-altus-700/40 hover:bg-altus-700/70":
        !props.selected,
    }}
  >
    <button
      type="button"
      role="radio"
      aria-checked={props.selected}
      onClick={props.onSelect}
      class="flex items-center gap-3 grow min-w-0 text-left outline-hidden"
    >
      <AppThemeThumbnail colors={props.colors} isSystem={props.isSystem} />
      <div class="min-w-0 grow">
        <div class="flex items-center gap-2">
          <span class="text-sm font-medium truncate">{props.name}</span>
          <Show when={props.selected}>
            <span class="inline-flex items-center justify-center w-4 h-4 rounded-full bg-brand-600 text-white shrink-0">
              <CheckIcon class="w-3 h-3" />
            </span>
          </Show>
        </div>
        <div class="text-xs text-altus-300 leading-snug mt-0.5">
          {props.subtitle}
        </div>
      </div>
    </button>
    {props.actions}
  </div>
);

type EditableThemeData = {
  id: string;
  name: string;
  colors?: ThemeColors;
  css?: string;
};

const ThemeEditorDialog: Component<{
  initialTheme?: EditableThemeData;
  title: string;
  submitLabel: string;
  presets: Record<string, ThemeColors>;
  defaultPreset: string;
  cssPlaceholder?: string;
  renderPreview?: (colors: ThemeColors, name: string) => JSX.Element;
  onLivePreviewChange?: (theme: EditableThemeData | null) => void;
  onSave: (theme: EditableThemeData) => void;
  setIsOpen: Setter<boolean>;
}> = (props) => {
  const { t } = useContext(I18NContext);

  const [name, setName] = createSignal(props.initialTheme?.name ?? "");
  let nameInputGroup: HTMLDivElement | undefined;

  const [type, setType] = createSignal<"simple" | "css">(
    props.initialTheme?.css && !props.initialTheme.colors ? "css" : "simple"
  );
  const [preset, setPreset] = createSignal<string | undefined>(undefined);
  const [colors, setColors] = createSignal<ThemeColors | undefined>(
    props.initialTheme?.colors ?? undefined
  );
  const [css, setCSS] = createSignal(props.initialTheme?.css ?? "");
  const [livePreview, setLivePreview] = createSignal(false);

  createEffect(() => {
    if (type() === "css") {
      setColors(undefined);
      setPreset(undefined);
      return;
    }

    const selectedPreset = preset();
    if (selectedPreset && props.presets[selectedPreset]) {
      setColors({ ...props.presets[selectedPreset] });
    } else if (props.initialTheme?.colors) {
      setColors({ ...props.initialTheme.colors });
    } else {
      setColors({ ...props.presets[props.defaultPreset] });
    }
  });

  createEffect(() => {
    const notify = props.onLivePreviewChange;
    if (!notify) return;
    if (!livePreview()) {
      notify(null);
      return;
    }
    notify({
      id: props.initialTheme?.id ?? "preview",
      name: name().trim(),
      colors: type() === "simple" ? colors() : undefined,
      css: type() === "css" ? css() : undefined,
    });
  });

  onCleanup(() => {
    props.onLivePreviewChange?.(null);
  });

  const handleSave = () => {
    const trimmedName = name().trim();
    if (!trimmedName) {
      nameInputGroup?.getElementsByTagName("input")[0]?.focus();
      return;
    }

    props.onSave({
      id: props.initialTheme?.id ?? nanoid(),
      name: trimmedName,
      colors: type() === "simple" ? colors() : undefined,
      css: type() === "css" ? css() : undefined,
    });
    props.setIsOpen(false);
  };

  return (
    <Dialog.Root open onOpenChange={props.setIsOpen}>
      <Dialog.Portal>
        <Dialog.Overlay class="fixed inset-0 z-50 bg-black/45" />
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
          <Dialog.Content
            class="flex flex-col z-50 surface-translucent text-altus-fg border rounded-lg border-altus-500 shadow-2xl w-[min(calc(100vw_-_2rem),29rem)] max-h-[82vh] px-5 pt-4 pb-3.5 overflow-hidden"
            onPointerDownOutside={preventTitlebarOutsideClose}
          >
            <div class="flex items-center justify-between mb-3 shrink-0">
              <Dialog.Title class="text-base font-semibold tracking-tight">
                {props.title}
              </Dialog.Title>
              <Dialog.CloseButton class="p-1.5 bg-altus-700/70 hover:bg-altus-600 rounded-md outline-hidden border border-transparent focus:border-brand-400 transition-colors">
                <CloseIcon class="w-4 h-4" />
              </Dialog.CloseButton>
            </div>
            <Dialog.Description class="flex flex-col min-h-0 grow overflow-hidden">
              <div class="overflow-y-auto min-h-0 grow pr-1 space-y-3">
                <StyledTextField
                  class="py-0"
                  value={name()}
                  onChange={setName}
                  label={t("Name")}
                  ref={nameInputGroup}
                />
                <RadioGroup.Root
                  class="flex flex-col gap-1.5"
                  value={type()}
                  onChange={setType}
                >
                  <RadioGroup.Label class="text-[0.95rem] leading-none">
                    {t("Type")}
                  </RadioGroup.Label>
                  <div class="grid grid-cols-2 p-1 gap-1 rounded-lg bg-altus-900/60 border border-altus-600/80 select-none">
                    <RadioGroup.Item
                      value="simple"
                      class="flex text-sm rounded-md text-altus-300 hover:text-altus-fg ui-checked:bg-brand-600 ui-checked:text-white ui-checked:font-medium [&:has(:focus-visible)]:outline [&:has(:focus-visible)]:outline-brand-400 transition-colors cursor-pointer"
                    >
                      <RadioGroup.ItemInput />
                      <RadioGroup.ItemLabel class="px-2.5 py-1.5 grow text-center cursor-pointer">
                        {t("chooseColors")}
                      </RadioGroup.ItemLabel>
                    </RadioGroup.Item>
                    <RadioGroup.Item
                      value="css"
                      class="flex text-sm rounded-md text-altus-300 hover:text-altus-fg ui-checked:bg-brand-600 ui-checked:text-white ui-checked:font-medium [&:has(:focus-visible)]:outline [&:has(:focus-visible)]:outline-brand-400 transition-colors cursor-pointer"
                    >
                      <RadioGroup.ItemInput />
                      <RadioGroup.ItemLabel class="px-2.5 py-1.5 grow text-center cursor-pointer">
                        {t("useCSS")}
                      </RadioGroup.ItemLabel>
                    </RadioGroup.Item>
                  </div>
                </RadioGroup.Root>
                <Switch>
                  <Match when={type() === "simple"}>
                    <StyledSelect
                      rootClass="flex-col"
                      multiple={false}
                      options={Object.keys(props.presets)}
                      label={t("Preset")}
                      placeholder={t("selectPreset")}
                      value={preset()}
                      onChange={setPreset}
                      valueRender={(state) =>
                        capitalizeFirstLetter(state.selectedOption())
                      }
                      itemLabelRender={(item) =>
                        capitalizeFirstLetter(item.rawValue)
                      }
                    />
                    <Show when={colors()}>
                      {(currentColors) => (
                        <>
                          <Show when={props.renderPreview}>
                            {(renderPreview) => (
                              <div class="flex flex-col gap-1.5">
                                <span class="text-xs font-medium text-altus-300">
                                  {t("livePreview")}
                                </span>
                                {renderPreview()(currentColors(), name().trim())}
                              </div>
                            )}
                          </Show>
                          <div class="space-y-2.5">
                            <ColorFieldRow
                              label={t("bgColor")}
                              value={currentColors().bg}
                              onChange={(value) =>
                                setColors({ ...currentColors(), bg: value })
                              }
                            />
                            <ColorFieldRow
                              label={t("fgColor")}
                              value={currentColors().fg}
                              onChange={(value) =>
                                setColors({ ...currentColors(), fg: value })
                              }
                            />
                            <ColorFieldRow
                              label={t("acColor")}
                              value={currentColors().ac}
                              onChange={(value) =>
                                setColors({ ...currentColors(), ac: value })
                              }
                            />
                          </div>
                        </>
                      )}
                    </Show>
                  </Match>
                  <Match when={type() === "css"}>
                    <TextField.Root value={css()} onChange={setCSS}>
                      <TextField.Label class="sr-only">CSS</TextField.Label>
                      <TextField.TextArea
                        class="text-xs py-2.5 px-3 bg-altus-900/70 border rounded-md font-mono border-altus-500 outline-hidden focus:border-brand-400 w-full min-h-[12rem]"
                        placeholder={props.cssPlaceholder}
                        autoResize
                      />
                    </TextField.Root>
                  </Match>
                </Switch>
              </div>
              <div class="border-t border-altus-600/70 mt-3 pt-3 flex items-center justify-between gap-3 shrink-0">
                <Show when={props.onLivePreviewChange} fallback={<div />}>
                  <StyledSwitch
                    checked={livePreview()}
                    onChange={setLivePreview}
                    class="gap-2.5"
                  >
                    <span class="text-sm font-medium">
                      {t("livePreviewToggle")}
                    </span>
                  </StyledSwitch>
                </Show>
                <button
                  onClick={handleSave}
                  class="flex items-center gap-2 justify-center px-4 py-1.5 text-sm font-medium text-white border border-brand-500 bg-brand-600 enabled:hover:bg-brand-500 disabled:cursor-not-allowed disabled:opacity-50 rounded-md focus:bg-brand-500 focus:border-brand-300 outline-hidden transition-colors"
                  disabled={!name().trim()}
                >
                  {props.submitLabel}
                </button>
              </div>
            </Dialog.Description>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

const ThemeManagerDialog: Component<{
  isOpen: Accessor<boolean>;
  setIsOpen: (value: boolean) => void;
}> = (props) => {
  const { t } = useContext(I18NContext);
  const [activeTab, setActiveTab] = createSignal<"whatsapp" | "app">(
    "whatsapp"
  );
  const [isThemeDialogOpen, setIsThemeDialogOpen] = createSignal(false);
  const [editingTheme, setEditingTheme] = createSignal<Theme | undefined>(
    undefined
  );
  const [isAppThemeDialogOpen, setIsAppThemeDialogOpen] = createSignal(false);
  const [editingAppTheme, setEditingAppTheme] = createSignal<
    CustomAppTheme | undefined
  >(undefined);

  const concreteAppThemeOptions = createMemo(() => [
    ...APP_THEMES.filter((theme) => theme.id !== "system").map((theme) => ({
      id: theme.id as string,
      label: t(theme.nameKey),
    })),
    ...(themeStore.appThemes ?? []).map((theme) => ({
      id: theme.id,
      label: theme.name,
    })),
  ]);

  return (
    <>
      <Dialog.Root
        open={props.isOpen()}
        onOpenChange={(open) => {
          if (!open) {
            setActiveTab("whatsapp");
          }
          props.setIsOpen(open);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay class="fixed inset-0 z-50 bg-black/45" />
          <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
            <Dialog.Content
              class="flex flex-col z-50 surface-translucent text-altus-fg border rounded-lg border-altus-500 shadow-2xl w-[min(calc(100vw_-_2rem),34rem)] h-[min(calc(100vh_-_4rem),34rem)] px-5 pt-4 pb-3.5 overflow-hidden"
              onPointerDownOutside={preventTitlebarOutsideClose}
            >
              <div class="flex items-center justify-between mb-3 shrink-0">
                <Dialog.Title class="text-base font-semibold tracking-tight">
                  {t("Theme Manager")}
                </Dialog.Title>
                <Dialog.CloseButton class="p-1.5 bg-altus-700/70 hover:bg-altus-600 rounded-md outline-hidden border border-transparent focus:border-brand-400 transition-colors">
                  <CloseIcon class="w-4 h-4" />
                </Dialog.CloseButton>
              </div>
              <Dialog.Description class="flex flex-col min-h-0 grow overflow-hidden">
                <Tabs.Root
                  value={activeTab()}
                  onChange={(value) => setActiveTab(value as "whatsapp" | "app")}
                  class="flex flex-col min-h-0 grow overflow-hidden"
                >
                  <Tabs.List class="grid grid-cols-2 p-1 gap-1 rounded-lg bg-altus-900/60 border border-altus-600/80 mb-3 shrink-0">
                    <Tabs.Trigger
                      value="whatsapp"
                      class="px-3 py-1.5 text-sm rounded-md outline-hidden text-altus-300 hover:text-altus-fg ui-selected:bg-brand-600 ui-selected:text-white ui-selected:font-medium focus-visible:ring-1 focus-visible:ring-brand-400 transition-colors"
                    >
                      {t("whatsappThemes")}
                    </Tabs.Trigger>
                    <Tabs.Trigger
                      value="app"
                      class="px-3 py-1.5 text-sm rounded-md outline-hidden text-altus-300 hover:text-altus-fg ui-selected:bg-brand-600 ui-selected:text-white ui-selected:font-medium focus-visible:ring-1 focus-visible:ring-brand-400 transition-colors"
                    >
                      {t("appThemes")}
                    </Tabs.Trigger>
                  </Tabs.List>

                  <Tabs.Content
                    value="whatsapp"
                    class="flex flex-col min-h-0 grow overflow-hidden"
                  >
                    <p class="text-xs text-altus-300 leading-relaxed mb-3 shrink-0">
                      {t("whatsappThemesDescription")}
                    </p>
                    <div class="flex flex-col gap-2 overflow-y-auto min-h-0 grow pr-1">
                      <For each={themeStore.themes}>
                        {(theme) => {
                          const isBuiltIn = () =>
                            isBuiltInWhatsAppTheme(theme.id);
                          return (
                            <div class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-altus-600/80 bg-altus-700/40 hover:bg-altus-700/65 transition-colors shrink-0">
                              <WhatsAppThemeThumbnail theme={theme} />
                              <div class="mr-auto min-w-0">
                                <div class="text-sm font-medium truncate">
                                  {theme.name}
                                </div>
                                <div class="text-xs text-altus-300 leading-snug mt-0.5">
                                  {isBuiltIn()
                                    ? t("builtInTheme")
                                    : theme.colors
                                      ? t("customAppThemeColors")
                                      : t("customAppThemeCSS")}
                                </div>
                              </div>
                              <Show when={!isBuiltIn()}>
                                <ThemeCardActions
                                  editLabel={t("editTheme")}
                                  deleteLabel={t("deleteTheme")}
                                  onEdit={() => {
                                    setEditingTheme(theme);
                                    setIsThemeDialogOpen(true);
                                  }}
                                  onDelete={() => {
                                    if (confirm(t("deleteThemeConfirm"))) {
                                      removeTheme(theme);
                                    }
                                  }}
                                />
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                    <div class="border-t border-altus-600/70 mt-3 pt-3 flex items-center justify-between gap-3 shrink-0">
                      <button
                        type="button"
                        class="px-3.5 py-1.5 text-sm font-medium text-white border border-brand-500 bg-brand-600 hover:bg-brand-500 rounded-md focus:bg-brand-500 focus:border-brand-300 outline-hidden transition-colors"
                        onClick={() => {
                          setEditingTheme(undefined);
                          setIsThemeDialogOpen(true);
                        }}
                      >
                        {t("addTheme")}
                      </button>
                      <Show
                        when={themeStore.themes.some(
                          (theme) =>
                            !isBuiltInWhatsAppTheme(theme.id) && !!theme.colors
                        )}
                      >
                        <button
                          type="button"
                          class="px-3 py-1.5 text-sm border border-altus-500 bg-altus-700/70 hover:bg-altus-600 rounded-md focus:bg-altus-600 focus:border-brand-400 outline-hidden transition-colors"
                        >
                          {t("updateThemes")}
                        </button>
                      </Show>
                    </div>
                  </Tabs.Content>

                  <Tabs.Content
                    value="app"
                    class="flex flex-col min-h-0 grow overflow-hidden"
                  >
                    <p class="text-xs text-altus-300 leading-relaxed mb-3 shrink-0">
                      {t("appThemeDescription")}
                    </p>
                    <div
                      role="radiogroup"
                      aria-label={t("appTheme")}
                      class="flex flex-col gap-2 overflow-y-auto min-h-0 grow pr-1"
                    >
                      <For each={APP_THEMES}>
                        {(appTheme) => (
                          <>
                            <AppThemeCard
                              name={t(appTheme.nameKey)}
                              subtitle={t(appTheme.descriptionKey)}
                              colors={appTheme.colors}
                              isSystem={appTheme.id === "system"}
                              selected={
                                getSettingValue("appTheme") === appTheme.id
                              }
                              onSelect={() =>
                                setSettingValue("appTheme", appTheme.id)
                              }
                            />
                            <Show
                              when={
                                appTheme.id === "system" &&
                                getSettingValue("appTheme") === "system"
                              }
                            >
                              <div class="grid grid-cols-2 gap-2.5 px-3 py-2.5 rounded-lg border border-altus-600/80 bg-altus-900/40 shrink-0">
                                <StyledSelect
                                  rootClass="flex-col"
                                  multiple={false}
                                  label={
                                    <span class="text-xs font-medium text-altus-300">
                                      {t("systemLightAppTheme")}
                                    </span>
                                  }
                                  options={concreteAppThemeOptions()}
                                  optionValue="id"
                                  optionTextValue="label"
                                  value={
                                    concreteAppThemeOptions().find(
                                      (option) =>
                                        option.id ===
                                        getSettingValue("systemLightAppTheme")
                                    ) ?? concreteAppThemeOptions()[0]
                                  }
                                  onChange={(option) => {
                                    if (!option) return;
                                    setSettingValue(
                                      "systemLightAppTheme",
                                      option.id
                                    );
                                  }}
                                  valueRender={(state) =>
                                    state.selectedOption().label
                                  }
                                  itemLabelRender={(item) =>
                                    item.rawValue.label
                                  }
                                />
                                <StyledSelect
                                  rootClass="flex-col"
                                  multiple={false}
                                  label={
                                    <span class="text-xs font-medium text-altus-300">
                                      {t("systemDarkAppTheme")}
                                    </span>
                                  }
                                  options={concreteAppThemeOptions()}
                                  optionValue="id"
                                  optionTextValue="label"
                                  value={
                                    concreteAppThemeOptions().find(
                                      (option) =>
                                        option.id ===
                                        getSettingValue("systemDarkAppTheme")
                                    ) ?? concreteAppThemeOptions()[0]
                                  }
                                  onChange={(option) => {
                                    if (!option) return;
                                    setSettingValue(
                                      "systemDarkAppTheme",
                                      option.id
                                    );
                                  }}
                                  valueRender={(state) =>
                                    state.selectedOption().label
                                  }
                                  itemLabelRender={(item) =>
                                    item.rawValue.label
                                  }
                                />
                              </div>
                            </Show>
                          </>
                        )}
                      </For>
                      <For each={themeStore.appThemes ?? []}>
                        {(customTheme) => (
                          <AppThemeCard
                            name={customTheme.name}
                            subtitle={
                              customTheme.colors
                                ? t("customAppThemeColors")
                                : t("customAppThemeCSS")
                            }
                            colors={customTheme.colors}
                            selected={
                              getSettingValue("appTheme") === customTheme.id
                            }
                            onSelect={() =>
                              setSettingValue("appTheme", customTheme.id)
                            }
                            actions={
                              <ThemeCardActions
                                editLabel={t("editAppTheme")}
                                deleteLabel={t("deleteAppTheme")}
                                onEdit={() => {
                                  setEditingAppTheme(customTheme);
                                  setIsAppThemeDialogOpen(true);
                                }}
                                onDelete={() => {
                                  if (confirm(t("deleteAppThemeConfirm"))) {
                                    if (
                                      getSettingValue("appTheme") ===
                                      customTheme.id
                                    ) {
                                      setSettingValue(
                                        "appTheme",
                                        DEFAULT_APP_THEME
                                      );
                                    }
                                    if (
                                      getSettingValue("systemLightAppTheme") ===
                                      customTheme.id
                                    ) {
                                      setSettingValue(
                                        "systemLightAppTheme",
                                        DEFAULT_SYSTEM_LIGHT_APP_THEME
                                      );
                                    }
                                    if (
                                      getSettingValue("systemDarkAppTheme") ===
                                      customTheme.id
                                    ) {
                                      setSettingValue(
                                        "systemDarkAppTheme",
                                        DEFAULT_SYSTEM_DARK_APP_THEME
                                      );
                                    }
                                    removeAppTheme(customTheme);
                                  }
                                }}
                              />
                            }
                          />
                        )}
                      </For>
                    </div>
                    <div class="rounded-lg border border-altus-600/70 bg-altus-700/35 px-3 py-2.5 mt-3 shrink-0">
                      <StyledSwitch
                        checked={getSettingValue("translucentUI")}
                        onChange={(checked) =>
                          setSettingValue("translucentUI", checked)
                        }
                        class="items-center"
                      >
                        <div class="flex flex-col gap-0.5">
                          <div class="text-sm font-medium leading-none">
                            {t("translucentUI")}
                          </div>
                          <div class="text-xs text-altus-300 leading-snug max-w-[38ch]">
                            {t("translucentUIDescription")}
                          </div>
                        </div>
                      </StyledSwitch>
                    </div>
                    <div class="border-t border-altus-600/70 mt-3 pt-3 flex items-center justify-between gap-3 shrink-0">
                      <button
                        type="button"
                        class="px-3.5 py-1.5 text-sm font-medium text-white border border-brand-500 bg-brand-600 hover:bg-brand-500 rounded-md focus:bg-brand-500 focus:border-brand-300 outline-hidden transition-colors"
                        onClick={() => {
                          setEditingAppTheme(undefined);
                          setIsAppThemeDialogOpen(true);
                        }}
                      >
                        {t("addAppTheme")}
                      </button>
                    </div>
                  </Tabs.Content>
                </Tabs.Root>
              </Dialog.Description>
            </Dialog.Content>
          </div>
        </Dialog.Portal>
      </Dialog.Root>
      <Show when={isThemeDialogOpen()}>
        <ThemeEditorDialog
          initialTheme={editingTheme()}
          title={editingTheme() ? t("editTheme") : t("addTheme")}
          submitLabel={editingTheme() ? t("saveTheme") : t("addTheme")}
          presets={whatsappThemePresets}
          defaultPreset="dark"
          renderPreview={(colors) => <WhatsAppThemePreview colors={colors} />}
          onSave={(theme) => upsertTheme(theme)}
          setIsOpen={setIsThemeDialogOpen}
        />
      </Show>
      <Show when={isAppThemeDialogOpen()}>
        <ThemeEditorDialog
          initialTheme={editingAppTheme()}
          title={editingAppTheme() ? t("editAppTheme") : t("addAppTheme")}
          submitLabel={editingAppTheme() ? t("saveAppTheme") : t("addAppTheme")}
          presets={appThemePresets}
          defaultPreset="altus"
          cssPlaceholder={`:root {\n  --color-altus-900: #0c0b1d;\n  --color-altus-800: #121126;\n  --color-brand-600: #0365db;\n}`}
          onLivePreviewChange={setPreviewAppTheme}
          onSave={(appTheme) => {
            const isNew = !editingAppTheme();
            upsertAppTheme(appTheme);
            if (isNew) {
              setSettingValue("appTheme", appTheme.id);
            }
          }}
          setIsOpen={setIsAppThemeDialogOpen}
        />
      </Show>
    </>
  );
};

export default ThemeManagerDialog;
