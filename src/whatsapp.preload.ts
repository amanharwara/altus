import { ipcRenderer, webFrame } from "electron";
import {
  buildWhatsAppThemeColorsCSS,
  normalizeHexColor,
} from "./stores/themes/whatsapp-colors";
import type { Theme } from "./stores/themes/common";
import {
  type UserScript,
  wrapScriptForExecution,
} from "./stores/scripts/common";
import { formatSelectedText } from "./utils/webview/formatSelectedText";
import {
  createShowcaseMode,
  type ShowcaseController,
} from "./utils/webview/showcaseMode";
import { getLuminance } from "color2k";

const WHATSAPP_READY_SELECTOR =
  '#side, #pane-side, [data-testid="chat-list"]';

function getPreloadTabId(): string | undefined {
  if (typeof process === "undefined" || !Array.isArray(process.argv)) {
    return undefined;
  }
  const arg = process.argv.find((value) => value.startsWith("--altus-tab-id="));
  return arg ? arg.slice("--altus-tab-id=".length) : undefined;
}

function executeUserScript(
  script: Pick<UserScript, "id" | "name" | "code">,
  userGesture = false
) {
  if (!script.code.trim()) return;
  const wrapped = wrapScriptForExecution(script);
  void webFrame.executeJavaScript(wrapped, userGesture).catch((error) => {
    console.error(`[Altus Script: ${script.name}]`, error);
  });
}

function runWhenWhatsAppReady(scripts: UserScript[]) {
  if (scripts.length === 0) return;
  let hasRun = false;

  const tryRun = () => {
    if (hasRun) return true;
    if (!document.querySelector(WHATSAPP_READY_SELECTOR)) return false;
    hasRun = true;
    for (const script of scripts) {
      executeUserScript(script);
    }
    return true;
  };

  const startObserving = () => {
    if (tryRun()) return;
    const root = document.documentElement ?? document.body;
    if (!root) return;
    const observer = new MutationObserver(() => {
      if (tryRun()) {
        observer.disconnect();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
  };

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", startObserving, { once: true });
  } else {
    startObserving();
  }
}

function scheduleAutoScripts() {
  if (window !== window.top) return;

  let scripts: UserScript[] = [];
  try {
    const result = ipcRenderer.sendSync(
      "get-tab-scripts-sync",
      getPreloadTabId()
    );
    if (Array.isArray(result)) {
      scripts = result;
    }
  } catch (error) {
    console.error("[Altus Scripts] Failed to load scripts for tab", error);
    return;
  }

  const documentStartScripts = scripts.filter(
    (script) => script.runAt === "document-start"
  );
  const domReadyScripts = scripts.filter(
    (script) => script.runAt === "dom-ready"
  );
  const pageLoadScripts = scripts.filter(
    (script) => script.runAt === "page-load"
  );
  const whatsappReadyScripts = scripts.filter(
    (script) => script.runAt === "whatsapp-ready"
  );

  for (const script of documentStartScripts) {
    executeUserScript(script);
  }

  if (domReadyScripts.length > 0) {
    const runDomReady = () => {
      for (const script of domReadyScripts) {
        executeUserScript(script);
      }
    };
    if (document.readyState === "loading") {
      window.addEventListener("DOMContentLoaded", runDomReady, { once: true });
    } else {
      runDomReady();
    }
  }

  if (pageLoadScripts.length > 0) {
    const runPageLoad = () => {
      for (const script of pageLoadScripts) {
        executeUserScript(script);
      }
    };
    if (document.readyState === "complete") {
      runPageLoad();
    } else {
      window.addEventListener("load", runPageLoad, { once: true });
    }
  }

  runWhenWhatsAppReady(whatsappReadyScripts);
}

scheduleAutoScripts();

let titleElement: HTMLTitleElement;
let showcaseMode: ShowcaseController | null = null;
let initialShowcaseMode = false;

if (import.meta.env.DEV) {
  const controller = createShowcaseMode(document, window);
  showcaseMode = controller;

  const isShowcaseModeRequested = (): boolean => {
    try {
      return Boolean(ipcRenderer.sendSync("is-showcase-mode"));
    } catch {
      return false;
    }
  };

  initialShowcaseMode = isShowcaseModeRequested();

  const startShowcaseModeWhenReady = () => {
    if (document.documentElement) {
      controller.start();
    } else {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          controller.start();
        },
        { once: true }
      );
    }
  };

  if (initialShowcaseMode) {
    startShowcaseModeWhenReady();
  }

  ipcRenderer.on("set-showcase-mode", (_event, enabled: boolean) => {
    void webFrame
      .executeJavaScript(
        `window.__altusShowcaseMode = ${JSON.stringify(Boolean(enabled))};`
      )
      .catch(() => {});
    if (enabled) {
      startShowcaseModeWhenReady();
    } else {
      controller.stop();
    }
  });
}

window.onload = () => {
  titleElement = document.querySelector("title") as HTMLTitleElement;

  // Reset initial theme
  document.body.querySelectorAll("script").forEach((script) => {
    if (script.innerHTML.includes("systemThemeDark")) {
      script.remove();
    }
  });
  document.body.className = "web";

  document.body.addEventListener("keydown", (event) => {
    if (!event.ctrlKey) return;

    switch (event.key) {
      case "=":
      case "+":
        ipcRenderer.send("zoom", "in");
        break;
      case "-":
        ipcRenderer.send("zoom", "out");
        break;
      case "0":
        ipcRenderer.send("zoom", "reset");
        break;
      case "b":
        formatSelectedText("*");
        break;
      case "i":
        formatSelectedText("_");
        break;
      case "s":
        formatSelectedText("~");
        break;
      case "m":
        formatSelectedText("```");
        break;
      default:
        break;
    }
  });

  document.body.addEventListener("click", (event) => {
    if (!(event.target instanceof HTMLAnchorElement)) return;
    console.log(event.target);
    if (
      event.target.tagName === "A" &&
      event.target.getAttribute("target") === "_blank"
    ) {
      const url = new URL(event.target.href);
      if (url.hostname === "wa.me" || url.hostname === "api.whatsapp.com") {
        // WhatsApp automatically opens the correct chat for "click to chat" links.
        return;
      }
      ipcRenderer.send("open-link", event.target.href);
    }
  });

  registerTitleElementObserver();
  if (import.meta.env.DEV && showcaseMode?.isActive()) {
    showcaseMode.runOnce();
  }
};

function getMessageCountFromTitle(title: string) {
  const title_regex = /([0-9]+)/;
  const exec = title_regex.exec(title);
  if (!exec) return 0;

  return parseInt(exec[0], 10);
}

function registerTitleElementObserver() {
  new MutationObserver(function () {
    const title = titleElement.textContent;
    if (!title) return;

    try {
      const messageCount = getMessageCountFromTitle(title);
      const tabId = document.body.dataset.tabId;

      ipcRenderer.send("message-count", {
        messageCount,
        tabId,
      });
    } catch (error) {
      console.error(error);
    }
  }).observe(titleElement, {
    subtree: true,
    childList: true,
    characterData: true,
  });
}

const WA_THEME_KEY = "theme";
const WA_SYSTEM_THEME_MODE_KEY = "system-theme-mode";

/**
 * WhatsApp Web no longer picks its colours from a `dark` class on <body>.
 * It follows its own preference (Settings > Chats > Theme), persisted in
 * localStorage as `theme` ("light" | "dark") and `system-theme-mode`
 * (anything but `false` = follow `prefers-color-scheme`, which in Electron
 * mirrors the OS setting). Write exactly what the in-app setting writes so
 * the chosen Altus theme sticks across WhatsApp updates and restarts.
 */
function applyWhatsAppTheme(theme: "light" | "dark") {
  const snapshot = () =>
    [
      localStorage.getItem(WA_THEME_KEY),
      localStorage.getItem(WA_SYSTEM_THEME_MODE_KEY),
    ].join("|");

  const before = snapshot();
  localStorage.setItem(WA_THEME_KEY, JSON.stringify(theme));
  localStorage.setItem(WA_SYSTEM_THEME_MODE_KEY, JSON.stringify(false));

  // WhatsApp reads these preferences once during startup, so a change only
  // becomes visible after a reload. Guard against reloading more than once
  // per page load in case WhatsApp rewrites the values.
  const reloadGuard = "altus-theme-reloaded";
  if (before === snapshot()) {
    sessionStorage.removeItem(reloadGuard);
  } else if (!sessionStorage.getItem(reloadGuard)) {
    sessionStorage.setItem(reloadGuard, "1");
    window.location.reload();
  }
}

function setThemeCSS(css: string) {
  const existingStyle = document.getElementById("altus-style");
  if (existingStyle) {
    existingStyle.innerHTML = css;
  } else {
    const styleElement = document.createElement("style");
    styleElement.id = "altus-style";
    styleElement.innerHTML = css;
    document.head.appendChild(styleElement);
  }
}

function setThemeColors(colors: NonNullable<Theme["colors"]>) {
  document.body.classList.add("custom");

  const normalizedBg = normalizeHexColor(colors.bg) ?? colors.bg;
  const bgLuminance = getLuminance(normalizedBg);
  if (bgLuminance < 0.25) {
    document.body.classList.add("dark");
    applyWhatsAppTheme("dark");
  } else {
    document.body.classList.remove("dark");
    applyWhatsAppTheme("light");
  }

  setThemeCSS(buildWhatsAppThemeColorsCSS(colors));
}

ipcRenderer.on("set-theme", (event, theme: Theme) => {
  document.body.classList.remove("custom");

  if (theme.id === "dark") {
    document.body.classList.add("dark");
    applyWhatsAppTheme("dark");
  } else if (theme.id === "default") {
    document.body.classList.remove("dark");
    applyWhatsAppTheme("light");
  }

  if (theme.css) {
    setThemeCSS(theme.css);
  } else if (theme.colors) {
    setThemeColors(theme.colors);
  } else {
    setThemeCSS("");
  }
});

// Page world is isolated from this preload: wrap Notification there and relay clicks via a DOM event.
if (import.meta.env.DEV) {
  void webFrame.executeJavaScript(`
    (() => {
      window.__altusShowcaseMode = ${JSON.stringify(initialShowcaseMode)};
      const Native = window.Notification;
      window.Notification = class extends Native {
        constructor(title, options) {
          const showcaseActive = Boolean(window.__altusShowcaseMode);
          const safeTitle = showcaseActive ? "New Message" : title;
          const safeOptions = showcaseActive && options
            ? { ...options, body: "You have a new message", icon: undefined }
            : options;
          super(safeTitle, safeOptions);
          this.addEventListener("click", () =>
            window.dispatchEvent(new CustomEvent("altus-notification-click")));
        }
      };
    })();
  `);
} else {
  void webFrame.executeJavaScript(`
    (() => {
      const Native = window.Notification;
      window.Notification = class extends Native {
        constructor(title, options) {
          super(title, options);
          this.addEventListener("click", () =>
            window.dispatchEvent(new CustomEvent("altus-notification-click")));
        }
      };
    })();
  `);
}

window.addEventListener(
  "pointerdown",
  () => {
    ipcRenderer.sendToHost("webview-pointerdown");
  },
  true
);

window.addEventListener("altus-notification-click", () => {
  ipcRenderer.send("notification-click", document.body.dataset.tabId);
});

ipcRenderer.on("format-text", (e, wrapper) => {
  formatSelectedText(wrapper);
});

ipcRenderer.on(
  "run-script",
  (_event, script: Pick<UserScript, "id" | "name" | "code">) => {
    if (!script || typeof script.code !== "string") return;
    executeUserScript(script, true);
  }
);

ipcRenderer.on("set-id", (e, id) => {
  if (!document.body.dataset.tabId) {
    // send back initial message count
    ipcRenderer.send("message-count", {
      messageCount: getMessageCountFromTitle(
        titleElement.textContent as string
      ),
      tabId: id,
    });
  }

  document.body.dataset.tabId = id;
});
