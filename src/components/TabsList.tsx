import { ContextMenu, Dialog } from "@kobalte/core";
import {
  Accessor,
  Component,
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from "solid-js";
import {
  addTab,
  getActiveWebviewElement,
  moveTabToIndex,
  removeTab,
  restoreTab,
  setTabActive,
  tabStore,
} from "../stores/tabs/solid";
import { Tab, getDefaultTab } from "../stores/tabs/common";
import CloseIcon from "../icons/CloseIcon";
import SettingsIcon from "../icons/SettingsIcon";
import { ChevronRightIcon } from "../icons/ChevronRightIcon";
import TabEditDialog from "./TabEditDialog";
import { twJoin } from "tailwind-merge";
import { getSettingValue } from "../stores/settings/solid";
import { runScriptInTab, scriptStore } from "../stores/scripts/solid";
import { canManuallyRunScriptInTab } from "../stores/scripts/common";
import NewChatDialog from "./NewChatDialog";
import { I18NContext } from "../i18n/solid";
import type { WebviewTag } from "electron";

interface TabComponentProps {
  tab: Tab;
  index: Accessor<number>;
  setTabToEdit: (tab: Tab | null) => void;
  removeTab: (tab: Tab) => void;
}

const [draggedTab, setDraggedTab] = createSignal<{
  id: string;
  index: number;
}>();

const TabComponent: Component<TabComponentProps> = (props) => {
  const { t } = useContext(I18NContext);
  const [messageCount, setMessageCount] = createSignal(0);
  let isOpeningSettings = false;

  const cleanupListener = window.electronIPCHandlers.onMessageCount(
    ({ messageCount, tabId }) => {
      if (tabId === props.tab.id) {
        setMessageCount(messageCount);
      }
    }
  );
  onCleanup(cleanupListener);

  const [willDrop, setWillDrop] = createSignal<"before" | "after" | false>(
    false
  );
  createEffect(() => {
    if (!draggedTab()) {
      setWillDrop(false);
    }
  });
  const [isDragging, setIsDragging] = createSignal(false);
  const isSelected = () => props.tab.id === tabStore.selectedTabId;
  const manualScriptsForTab = createMemo(() =>
    scriptStore.scripts.filter((script) =>
      canManuallyRunScriptInTab(script, props.tab)
    )
  );

  let tab: HTMLDivElement | undefined;

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        role="tab"
        ref={tab}
        id={props.tab.id}
        aria-controls={`tabpanel-${props.tab.id}`}
        aria-selected={isSelected() ? "true" : "false"}
        class="group flex min-h-9 shrink-0 items-center gap-1.5 bg-zinc-800 px-3 py-1.5 text-white text-sm leading-4 ui-selected:bg-zinc-700 hover:bg-zinc-600 select-none"
        classList={{
          "opacity-50": isDragging(),
          "border-l-2 border-blue-500": willDrop() === "before",
          "border-r-2 border-blue-500": willDrop() === "after",
        }}
        style={
          props.tab.config.color
            ? {
                background: props.tab.config.color,
              }
            : {}
        }
        onClick={() => setTabActive(props.tab.id)}
        data-selected={isSelected() ? "" : undefined}
        draggable={true}
        onDragStart={(event: DragEvent) => {
          if (!event.dataTransfer) return;
          setDraggedTab({
            id: props.tab.id,
            index: props.index(),
          });
          event.dataTransfer.dropEffect = "move";
          setIsDragging(true);
        }}
        onDragEnd={() => {
          setIsDragging(false);
          setDraggedTab(undefined);
          setTabActive(props.tab.id);
        }}
        onDragEnter={() => {
          const _draggedTab = draggedTab();
          if (!_draggedTab) return;
          const currentIndex = props.index();
          const draggedTabIndex = _draggedTab.index;
          if (currentIndex > draggedTabIndex) setWillDrop("after");
          else if (currentIndex < draggedTabIndex) setWillDrop("before");
          else setWillDrop(false);
        }}
        onDragLeave={(event: DragEvent) => {
          if (draggedTab()?.id === props.tab.id) return;
          if (
            event.relatedTarget instanceof Node &&
            tab?.contains(event.relatedTarget)
          )
            return;
          setWillDrop(false);
        }}
      >
        {!!messageCount() && (
          <div class="flex items-center justify-center leading-none w-[4ch] h-5 bg-red-600 text-white rounded-full text-[length:0.65rem] mr-0.5">
            {messageCount() > 99 ? "99+" : messageCount()}
          </div>
        )}
        <span>{props.tab.name}</span>
        <Show when={getSettingValue("tabButtons")}>
          <button
            aria-label={t("Tab settings")}
            class="flex items-center justify-center ml-0.5 w-6 h-6 hover:bg-zinc-800/50 rounded group-data-[selected]:hover:bg-zinc-800/50"
            onClick={() => {
              props.setTabToEdit(props.tab);
            }}
          >
            <SettingsIcon class="w-4 h-4" />
          </button>
          <button
            aria-label={t("Close tab")}
            class="flex items-center justify-center w-6 h-6 hover:bg-zinc-800/50 rounded group-data-[selected]:hover:bg-zinc-800/50"
            onClick={() => {
              props.removeTab(props.tab);
            }}
          >
            <CloseIcon class="w-5 h-5" />
          </button>
        </Show>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          class="z-50 min-w-40 py-1 bg-zinc-800 text-white text-sm border border-zinc-600 rounded shadow-lg outline-hidden"
          onCloseAutoFocus={(event) => {
            // Keep focus in the settings dialog when it opens from the menu.
            if (isOpeningSettings) event.preventDefault();
            isOpeningSettings = false;
          }}
        >
          <ContextMenu.Item
            class="px-3 py-1.5 focus:bg-zinc-600 select-none outline-hidden"
            onSelect={() => {
              isOpeningSettings = true;
              props.setTabToEdit(props.tab);
            }}
          >
            {t("Tab settings")}
          </ContextMenu.Item>
          <ContextMenu.Item
            class="px-3 py-1.5 focus:bg-zinc-600 select-none outline-hidden"
            onSelect={() => {
              const webview = document.getElementById(
                `webview-${props.tab.id}`
              ) as WebviewTag | null;
              webview?.reload();
            }}
          >
            {t("Refresh tab")}
          </ContextMenu.Item>
          <Show when={manualScriptsForTab().length > 0}>
            <ContextMenu.Sub>
              <ContextMenu.SubTrigger class="flex items-center justify-between px-3 py-1.5 focus:bg-zinc-600 select-none outline-hidden">
                <span>{t("Run script")}</span>
                <ChevronRightIcon class="w-4 h-4 ml-2" />
              </ContextMenu.SubTrigger>
              <ContextMenu.Portal>
                <ContextMenu.SubContent class="z-50 min-w-40 py-1 bg-zinc-800 text-white text-sm border border-zinc-600 rounded shadow-lg outline-hidden">
                  <For each={manualScriptsForTab()}>
                    {(script) => (
                      <ContextMenu.Item
                        class="px-3 py-1.5 focus:bg-zinc-600 select-none outline-hidden"
                        onSelect={() => runScriptInTab(script, props.tab.id)}
                      >
                        {script.name}
                      </ContextMenu.Item>
                    )}
                  </For>
                </ContextMenu.SubContent>
              </ContextMenu.Portal>
            </ContextMenu.Sub>
          </Show>
          <ContextMenu.Item
            class="px-3 py-1.5 focus:bg-zinc-600 select-none outline-hidden"
            onSelect={() => props.removeTab(props.tab)}
          >
            {t("Close tab")}
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
};

const TabsList: Component = () => {
  const [tabToEdit, setTabToEdit] = createSignal<Tab | null>(null);
  const canShowTabEditDialog = () => tabToEdit() !== null;

  const [canShowNewChatDialog, setShowNewChatDialog] = createSignal(false);

  const addNewTab = () => {
    addTab(getDefaultTab());
  };

  const removeTabWithPrompt = async (tab: Tab) => {
    const requiresPrompt = getSettingValue("tabClosePrompt");
    if (!requiresPrompt) {
      removeTab(tab);
      return;
    }
    const result = await window.showMessageBox({
      type: "question",
      buttons: ["OK", "Cancel"],
      title: "Close Tab",
      message: "Are you sure you want to close the tab?",
    });
    if (result.response === 0) {
      removeTab(tab);
    }
  };

  const handlers = new Set<() => void>();
  onCleanup(() => {
    for (const cleanup of handlers) {
      cleanup();
    }
  });

  handlers.add(
    window.electronIPCHandlers.onNotificationClick((tabId) => {
      if (tabStore.tabs.some((tab) => tab.id === tabId)) setTabActive(tabId);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onNextTab(() => {
      const activeTabIndex = tabStore.tabs.findIndex(
        (tab) => tab.id === tabStore.selectedTabId
      );
      if (activeTabIndex === -1) return;
      const nextIndex = activeTabIndex + 1;
      if (nextIndex >= tabStore.tabs.length) {
        setTabActive(tabStore.tabs[0].id);
        return;
      }
      setTabActive(tabStore.tabs[nextIndex].id);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onPreviousTab(() => {
      const activeTabIndex = tabStore.tabs.findIndex(
        (tab) => tab.id === tabStore.selectedTabId
      );
      if (activeTabIndex === -1) return;
      const previousIndex = activeTabIndex - 1;
      if (previousIndex < 0) {
        setTabActive(tabStore.tabs[tabStore.tabs.length - 1].id);
        return;
      }
      setTabActive(tabStore.tabs[previousIndex].id);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onFirstTab(() => {
      const firstTab = tabStore.tabs[0];
      if (!firstTab) return;
      setTabActive(firstTab.id);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onLastTab(() => {
      const lastTab = tabStore.tabs[tabStore.tabs.length - 1];
      if (!lastTab) return;
      setTabActive(lastTab.id);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onOpenTabDevTools(() => {
      const activeWebview = getActiveWebviewElement();
      if (!activeWebview) return;
      activeWebview.openDevTools();
    })
  );

  handlers.add(
    window.electronIPCHandlers.onEditActiveTab(() => {
      const activeTab = tabStore.tabs.find(
        (tab) => tab.id === tabStore.selectedTabId
      );
      if (!activeTab) return;
      setTabToEdit(activeTab);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onCloseActiveTab(() => {
      const activeTab = tabStore.tabs.find(
        (tab) => tab.id === tabStore.selectedTabId
      );
      if (!activeTab) return;
      removeTabWithPrompt(activeTab);
    })
  );

  handlers.add(
    window.electronIPCHandlers.onAddNewTab(() => {
      addNewTab();
    })
  );

  handlers.add(
    window.electronIPCHandlers.onRestoreTab(() => {
      restoreTab();
    })
  );

  handlers.add(
    window.electronIPCHandlers.onNewChat(() => {
      setShowNewChatDialog(true);
    })
  );

  return (
    <>
      <div
        class={twJoin(
          "bg-zinc-800 divide-x divide-zinc-700/20 w-full",
          getSettingValue("tabBar") ? "flex" : "hidden"
        )}
      >
        <div
          role="tablist"
          class="tabs-list flex overflow-x-auto"
          onDragEnter={(event) => {
            if (!event.dataTransfer) return;
            const isDraggingTab = !!draggedTab;
            if (isDraggingTab) event.preventDefault();
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer) return;
            const isDraggingTab = !!draggedTab;
            if (isDraggingTab) event.preventDefault();
          }}
          onDrop={(event) => {
            const droppedOnTab = event.target.closest('[role="tab"]');
            if (!droppedOnTab) return;
            const _draggedTab = draggedTab();
            if (!_draggedTab) return;
            const draggedTabID = _draggedTab.id;
            const droppedOnTabID = droppedOnTab.id;
            if (draggedTabID === droppedOnTabID) {
              return;
            }
            const tabs = tabStore.tabs;
            const draggedTabIndex = tabs.findIndex(
              (t) => t.id === draggedTabID
            );
            const droppedOnTabIndex = tabs.findIndex(
              (t) => t.id === droppedOnTabID
            );
            moveTabToIndex(draggedTabIndex, droppedOnTabIndex);
            event.preventDefault();
          }}
        >
          <For each={tabStore.tabs}>
            {(tab, index) => (
              <TabComponent
                tab={tab}
                index={index}
                setTabToEdit={setTabToEdit}
                removeTab={removeTabWithPrompt}
              />
            )}
          </For>
        </div>
        <button
          class="group flex items-center gap-2.5 bg-zinc-800 px-3 py-2 text-white text-sm leading-4 ui-selected:bg-zinc-700 hover:bg-zinc-600 select-none"
          onClick={addNewTab}
        >
          <div class="sr-only">Add new tab</div>
          <CloseIcon class="w-4 h-4 rotate-45" />
        </button>
      </div>
      <Dialog.Root
        open={canShowTabEditDialog()}
        onOpenChange={(open) => {
          if (!open) {
            setTabToEdit(null);
          }
        }}
      >
        <Show when={tabToEdit()}>
          {(tabToEdit) => (
            <TabEditDialog tabToEdit={tabToEdit} setTabToEdit={setTabToEdit} />
          )}
        </Show>
      </Dialog.Root>
      <Dialog.Root
        open={canShowNewChatDialog()}
        onOpenChange={setShowNewChatDialog}
      >
        <Show when={canShowNewChatDialog()}>
          <NewChatDialog
            close={() => {
              setShowNewChatDialog(false);
            }}
          />
        </Show>
      </Dialog.Root>
    </>
  );
};

export default TabsList;
