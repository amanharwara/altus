import { For, Show, createSignal, useContext } from "solid-js";
import { I18NContext } from "../i18n/solid";
import { getSettingValue, setSettingValue } from "../stores/settings/solid";

type IconSetting = "customTrayIcon" | "customTrayNotificationIcon";

export default function TrayIconSettings() {
  const { t } = useContext(I18NContext);
  const [choosing, setChoosing] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  const icons: { key: IconSetting; fallback: string }[] = [
    { key: "customTrayIcon", fallback: window.platform === "win32" ? "icon.png" : "tray.png" },
    ...(window.platform === "darwin" ? [] : [
      { key: "customTrayNotificationIcon" as const, fallback: "tray-notification.png" },
    ]),
  ];

  async function choose(key: IconSetting) {
    setChoosing(true);
    setFailed(false);
    try {
      const result = await window.electronSettingsStore.chooseTrayIcon();
      if (result && "dataUrl" in result) setSettingValue(key, result.dataUrl);
      else if (result) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setChoosing(false);
    }
  }

  return (
    <div class="mt-3 space-y-2">
      <p class="text-sm text-altus-300">{t("customTrayIconDescription")}</p>
      <For each={icons}>{(icon) => (
        <fieldset class="border border-altus-600 rounded px-2.5 pb-2.5">
          <legend class="px-1 text-sm">{t(icon.key)}</legend>
          <div class="flex items-center gap-2">
            <img
              src={getSettingValue(icon.key) || `./assets/icons/${icon.fallback}`}
              alt={t(icon.key)}
              class="w-8 h-8 object-contain rounded bg-altus-700 p-1"
            />
            <button
              type="button"
              disabled={choosing()}
              aria-label={`${t("chooseTrayIcon")}: ${t(icon.key)}`}
              onClick={() => void choose(icon.key)}
              class="text-sm px-2 py-1 bg-altus-700 hover:bg-altus-600 rounded outline-hidden focus-visible:ring-1 focus-visible:ring-altus-300 disabled:opacity-50"
            >{t("chooseTrayIcon")}</button>
            <button
              type="button"
              disabled={choosing() || !getSettingValue(icon.key)}
              aria-label={`${t("resetTrayIcon")}: ${t(icon.key)}`}
              onClick={() => { setFailed(false); setSettingValue(icon.key, ""); }}
              class="text-sm px-2 py-1 bg-altus-700 hover:bg-altus-600 rounded outline-hidden focus-visible:ring-1 focus-visible:ring-altus-300 disabled:opacity-50"
            >{t("resetTrayIcon")}</button>
          </div>
        </fieldset>
      )}</For>
      <Show when={failed()}>
        <p role="alert" class="text-sm text-red-400">{t("trayIconImportError")}</p>
      </Show>
    </div>
  );
}
