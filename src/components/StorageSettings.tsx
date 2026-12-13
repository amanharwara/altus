import { createEffect, createSignal, For, on, Show, useContext } from "solid-js";
import type { StorageStats } from "../storage";
import { I18NContext } from "../i18n/solid";

function formatBytes(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${bytes.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export default function StorageSettings(props: { active: boolean }) {
  const { t } = useContext(I18NContext);
  const [stats, setStats] = createSignal<StorageStats>();
  const [busy, setBusy] = createSignal(false);
  const [status, setStatus] = createSignal("");

  async function run(action: "stats" | "clearCache" | "reset") {
    if (busy()) return;
    setBusy(true);
    setStatus("");
    try {
      if (action === "reset") {
        await window.altusStorage.reset();
        return;
      }
      if (action === "clearCache") await window.altusStorage.clearCache();
      setStats(await window.altusStorage.stats());
      if (action === "clearCache") setStatus("cacheCleared");
    } catch {
      setStatus("storageError");
    } finally {
      setBusy(false);
    }
  }

  // Keep the previous table and scroll position while refreshing on return.
  createEffect(on(() => props.active, (active) => {
    if (active) void run("stats");
  }));

  return (
    <div class="flex flex-col gap-4 py-1 text-sm">
      <section>
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-altus-300">
            {t("storage")}
          </h3>
          <button
            class="rounded bg-altus-700/70 hover:bg-altus-600 px-2.5 py-1 text-xs text-altus-300 disabled:opacity-50"
            disabled={busy()}
            onClick={() => run("stats")}
          >
            {t("refreshStorage")}
          </button>
        </div>
        <div class="rounded border border-altus-500 bg-altus-700/20 px-3">
          <Show when={stats()} fallback={
            <div class="py-3">{busy() ? t("measuringStorage") : "—"}</div>
          }>
            {(values) => (
              <table class="w-full table-fixed text-right tabular-nums" aria-label={t("storage")}>
                <tbody>
                  <tr class="border-b border-altus-600 font-semibold">
                    <th scope="row" class="text-left font-semibold pt-3 pb-2">{t("profileSize")}</th>
                    <td class="w-24 pt-3 pb-2">{formatBytes(values().profileBytes)}</td>
                  </tr>
                  <tr>
                    <th scope="row" class="text-left font-normal text-altus-300 pt-2">
                      {t("whatsappSessions")}
                    </th>
                    <td class="pt-2">
                      {formatBytes(values().sessions.reduce((sum, row) => sum + row.bytes, 0))}
                    </td>
                  </tr>
                  <For each={values().sessions}>
                    {(row) => (
                      <tr class="text-xs text-altus-300">
                        <th scope="row" class="text-left font-normal">
                          <div class="flex gap-1 border-l border-altus-600 pl-3 py-0.5">
                            <span class="truncate" title={row.name ?? undefined}>
                              {row.name ?? t("otherSessions")}
                            </span>
                            <Show when={row.closed}>
                              <span class="shrink-0">({t("closedTab")})</span>
                            </Show>
                          </div>
                        </th>
                        <td>{formatBytes(row.bytes)}</td>
                      </tr>
                    )}
                  </For>
                  <tr>
                    <th scope="row" class="text-left font-normal text-altus-300 pt-1">{t("storageCache")}</th>
                    <td class="pt-1">{formatBytes(values().cacheBytes)}</td>
                  </tr>
                  <tr>
                    <th scope="row" class="text-left font-normal text-altus-300 pt-1 pb-3">{t("appData")}</th>
                    <td class="pt-1 pb-3">{formatBytes(values().appBytes)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          </Show>
          <div class="flex items-center justify-between gap-4 border-t border-altus-600 py-3">
            <div>
              <h4 class="font-semibold">{t("clearCache")}</h4>
              <p class="text-altus-300 text-xs mt-0.5 max-w-[36ch]">{t("clearCacheDescription")}</p>
            </div>
            <button
              class="shrink-0 rounded border border-altus-500 bg-altus-700/70 hover:bg-altus-600 px-3 py-1.5 font-medium disabled:opacity-50"
              disabled={busy()}
              onClick={() => run("clearCache")}
            >
              {t("clearCache")}
            </button>
          </div>
          <div role="status" class="text-xs pb-3 empty:hidden">{status() && t(status())}</div>
        </div>
      </section>
      <section class="border-t border-altus-600 pt-4">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-red-500 mb-2">{t("dangerZone")}</h3>
        <div class="flex items-center justify-between gap-4 rounded border border-red-600/50 bg-red-600/10 p-3">
          <div>
            <h4 class="text-base font-semibold">{t("resetAltus")}</h4>
            <p class="text-altus-300 mt-1 max-w-[38ch]">{t("resetAltusSummary")}</p>
          </div>
          <button
            class="shrink-0 rounded bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 font-medium disabled:opacity-50"
            disabled={busy()}
            onClick={() => run("reset")}
          >
            {t("resetAltus")}
          </button>
        </div>
      </section>
    </div>
  );
}
