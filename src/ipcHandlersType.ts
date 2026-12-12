import type { AppThemeId } from "./stores/themes/common";

export type ElectronIPCHandlers = {
  onOpenSettings: (callback: () => void) => () => void;
  onEditActiveTab: (callback: () => void) => () => void;
  onCloseActiveTab: (callback: () => void) => () => void;
  onOpenTabDevTools: (callback: () => void) => () => void;
  onAddNewTab: (callback: () => void) => () => void;
  onRestoreTab: (callback: () => void) => () => void;
  onNextTab: (callback: () => void) => () => void;
  onPreviousTab: (callback: () => void) => () => void;
  onFirstTab: (callback: () => void) => () => void;
  onLastTab: (callback: () => void) => () => void;
  onOpenWhatsappLink: (callback: (url: string) => void) => () => void;
  whatsappLinksReady: () => void;
  onReloadCustomTitleBar: (callback: () => void) => () => void;
  onReloadTranslations: (callback: () => void) => () => void;
  onNewChat: (callback: () => void) => () => void;
  onOpenThemeManager: (callback: () => void) => () => void;
  onAppThemeChanged: (callback: (appTheme: AppThemeId) => void) => () => void;
  onTranslucentUIChanged: (callback: (enabled: boolean) => void) => () => void;
  onOpenScriptsManager: (callback: () => void) => () => void;
  onRunScript: (callback: (scriptId: string) => void) => () => void;
  onNotificationClick: (callback: (tabId: string) => void) => () => void;
  onMessageCount: (
    callback: (detail: { messageCount: number; tabId: string }) => void
  ) => () => void;
};
