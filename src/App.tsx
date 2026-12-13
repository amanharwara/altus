import {
  For,
  type Component,
  createEffect,
  createSignal,
  createResource,
  onCleanup,
} from "solid-js";
import {
  getActiveWebviewElement,
  stableTabArray,
  tabStore,
} from "./stores/tabs/solid";
import WebView from "./components/WebView";
import TabsList from "./components/TabsList";
import SettingsDialog from "./components/SettingsDialog";
import { twJoin } from "tailwind-merge";
import {
  getSettingValue,
  syncSettingFromMain,
} from "./stores/settings/solid";
import CustomTitlebar from "./components/CustomTitlebar";
import { I18NProvider } from "./i18n/solid";
import ThemeManagerDialog from "./components/ThemeManagerDialog";
import ScriptsManagerDialog from "./components/ScriptsManagerDialog";
import { runScriptInTab, scriptStore } from "./stores/scripts/solid";
import { previewAppTheme, themeStore } from "./stores/themes/solid";
import {
  DEFAULT_APP_THEME,
  buildCustomAppThemeCSS,
  isBuiltInAppTheme,
  resolveAppThemeId,
} from "./stores/themes/common";

const App: Component = () => {
  const [isSettingsOpen, setIsSettingsOpen] = createSignal(false);
  const [isThemeManagerOpen, setIsThemeManagerOpen] = createSignal(false);
  const [isScriptsManagerOpen, setIsScriptsManagerOpen] = createSignal(false);
  const [menu, { refetch: refetchAppMenu }] = createResource(window.getAppMenu);

  const handlers = new Set<() => void>();
  onCleanup(() => {
    for (const cleanup of handlers) {
      cleanup();
    }
  });
  handlers.add(
    window.electronIPCHandlers.onOpenSettings(() => {
      setIsSettingsOpen(true);
    })
  );
  handlers.add(
    window.electronIPCHandlers.onOpenThemeManager(() => {
      setIsThemeManagerOpen(true);
    })
  );
  handlers.add(
    window.electronIPCHandlers.onAppThemeChanged((appTheme) => {
      syncSettingFromMain("appTheme", appTheme);
    })
  );
  handlers.add(
    window.electronIPCHandlers.onTranslucentUIChanged((enabled) => {
      syncSettingFromMain("translucentUI", enabled);
    })
  );
  handlers.add(
    window.electronIPCHandlers.onOpenScriptsManager(() => {
      setIsScriptsManagerOpen(true);
    })
  );
  handlers.add(
    window.electronIPCHandlers.onRunScript((scriptId) => {
      const script = scriptStore.scripts.find((s) => s.id === scriptId);
      if (script) {
        runScriptInTab(script);
      }
    })
  );
  handlers.add(
    window.electronIPCHandlers.onReloadCustomTitleBar(refetchAppMenu)
  );
  handlers.add(
    window.electronIPCHandlers.onOpenWhatsappLink((url) => {
      const activeWebview = getActiveWebviewElement();
      if (activeWebview) activeWebview.src = url;
    })
  );

  const colorSchemeMedia =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
  const [prefersDark, setPrefersDark] = createSignal(
    colorSchemeMedia ? colorSchemeMedia.matches : true
  );
  if (colorSchemeMedia) {
    const handleColorSchemeChange = (event: MediaQueryListEvent) => {
      setPrefersDark(event.matches);
    };
    colorSchemeMedia.addEventListener("change", handleColorSchemeChange);
    onCleanup(() => {
      colorSchemeMedia.removeEventListener("change", handleColorSchemeChange);
    });
  }

  createEffect(() => {
    const preview = previewAppTheme();
    const resolvedAppThemeId = resolveAppThemeId(
      getSettingValue("appTheme"),
      prefersDark(),
      {
        light: getSettingValue("systemLightAppTheme"),
        dark: getSettingValue("systemDarkAppTheme"),
      }
    );
    const customAppTheme =
      preview ??
      (themeStore.appThemes ?? []).find(
        (theme) => theme.id === resolvedAppThemeId
      );
    const styleId = "altus-app-theme-style";
    const existingStyle = document.getElementById(styleId);

    if (customAppTheme) {
      document.documentElement.dataset.appTheme = "custom";
      const css = buildCustomAppThemeCSS(customAppTheme);
      if (existingStyle) {
        existingStyle.textContent = css;
      } else {
        const styleEl = document.createElement("style");
        styleEl.id = styleId;
        styleEl.textContent = css;
        document.head.appendChild(styleEl);
      }
    } else {
      document.documentElement.dataset.appTheme = isBuiltInAppTheme(
        resolvedAppThemeId
      )
        ? resolvedAppThemeId
        : DEFAULT_APP_THEME;
      existingStyle?.remove();
    }
  });

  createEffect(() => {
    document.documentElement.dataset.translucentUi = getSettingValue(
      "translucentUI"
    )
      ? "true"
      : "false";
  });

  let whatsappLinksReady = false;
  createEffect(() => {
    // Tab hydration can finish after the application shell mounts.
    if (whatsappLinksReady || !getActiveWebviewElement()) return;
    whatsappLinksReady = true;
    window.electronIPCHandlers.whatsappLinksReady();
  });

  return (
    <I18NProvider>
      <div class="flex flex-col h-full">
        {getSettingValue("customTitlebar") && window.platform !== "darwin" && (
          <CustomTitlebar menu={menu} />
        )}
        <div
          class={twJoin(
            "h-full flex overflow-hidden",
            getSettingValue("tabBarPosition") === "top"
              ? "flex-col"
              : "flex-col-reverse"
          )}
        >
          <TabsList />
          <For each={stableTabArray()}>
            {(tab) => (
              <div
                role="tabpanel"
                id={`tabpanel-${tab.id}`}
                class={twJoin(
                  "min-h-0 grow text-altus-fg",
                  tabStore.selectedTabId !== tab.id && "hidden"
                )}
              >
                <WebView tab={tab} />
              </div>
            )}
          </For>
        </div>
        <SettingsDialog isOpen={isSettingsOpen} setIsOpen={setIsSettingsOpen} />
        <ThemeManagerDialog
          isOpen={isThemeManagerOpen}
          setIsOpen={setIsThemeManagerOpen}
        />
        <ScriptsManagerDialog
          isOpen={isScriptsManagerOpen}
          setIsOpen={setIsScriptsManagerOpen}
        />
      </div>
    </I18NProvider>
  );
};

export default App;
