import RestoreIcon from "../icons/RestoreIcon";
import MinimizeIcon from "../icons/MinimizeIcon";
import CloseIcon from "../icons/CloseIcon";
import {
  Component,
  For,
  Match,
  Resource,
  Show,
  Switch,
  createSignal,
  onCleanup,
} from "solid-js";
import { CloneableMenu } from "../main";
import { Menubar } from "@kobalte/core";
import { ChevronRightIcon } from "../icons/ChevronRightIcon";
import MaximizeIcon from "../icons/MaximizeIcon";
import RadioBoxMarked from "../icons/RadioBoxMarked";
import RadioBoxBlank from "../icons/RadioBoxBlank";
import CheckIcon from "../icons/CheckIcon";

const MenuItem: Component<{
  item: CloneableMenu[number];
}> = (props) => {
  return (
    <Switch>
      <Match when={props.item.type === "normal"}>
        <Menubar.Item
          onSelect={() =>
            window.clickMenuItem(
              props.item.id || props.item.commandId.toString()
            )
          }
          class="flex items-center justify-between w-full py-1.5 px-4 hover:bg-altus-700/70 focus:bg-brand-600/40 select-none outline-hidden"
        >
          <span class="mr-8">{props.item.label.replace(/&/g, "")}</span>
          <Show when={props.item.accelerator}>
            <span class="ml-auto text-altus-300">{props.item.accelerator}</span>
          </Show>
        </Menubar.Item>
      </Match>
      <Match when={props.item.type === "radio"}>
        <Menubar.Item
          onSelect={() =>
            window.clickMenuItem(
              props.item.id || props.item.commandId.toString()
            )
          }
          class="flex items-center w-full py-1.5 px-3 hover:bg-altus-700/70 focus:bg-brand-600/40 select-none outline-hidden"
        >
          {props.item.checked ? (
            <RadioBoxMarked class="w-4 h-4 mr-2.5 text-brand-400" />
          ) : (
            <RadioBoxBlank class="w-4 h-4 mr-2.5 text-altus-400" />
          )}
          <span class="mr-8 text-left">
            {props.item.label.replace(/&/g, "")}
          </span>
          <Show when={props.item.accelerator}>
            <span class="ml-auto text-altus-300">{props.item.accelerator}</span>
          </Show>
        </Menubar.Item>
      </Match>
      <Match when={props.item.type === "checkbox"}>
        <Menubar.Item
          onSelect={() =>
            window.clickMenuItem(
              props.item.id || props.item.commandId.toString()
            )
          }
          class="flex items-center w-full py-1.5 px-3 hover:bg-altus-700/70 focus:bg-brand-600/40 select-none outline-hidden"
        >
          <span class="w-4 h-4 mr-2.5 flex items-center justify-center">
            <Show when={props.item.checked}>
              <CheckIcon class="w-4 h-4 text-brand-400" />
            </Show>
          </span>
          <span class="mr-8 text-left">
            {props.item.label.replace(/&/g, "")}
          </span>
          <Show when={props.item.accelerator}>
            <span class="ml-auto text-altus-300">{props.item.accelerator}</span>
          </Show>
        </Menubar.Item>
      </Match>
      <Match when={props.item.type === "separator"}>
        <Menubar.Separator class="my-1.5 h-px border-t border-altus-600/70" />
      </Match>
      <Match when={props.item.type === "submenu"}>
        <Menubar.Sub>
          <Menubar.SubTrigger class="flex items-center justify-between w-full py-1.5 px-4 hover:bg-altus-700/70 focus:bg-brand-600/40 select-none outline-hidden">
            <span class="mr-8">{props.item.label.replace(/&/g, "")}</span>
            <Show when={props.item.accelerator}>
              <span class="ml-auto text-altus-300">
                {props.item.accelerator}
              </span>
            </Show>
            <ChevronRightIcon class="w-4 h-4" />
          </Menubar.SubTrigger>
          <Menubar.Portal>
            <Menubar.SubContent
              data-custom-titlebar-menu
              class="z-[100] text-[13px] py-1 surface-translucent text-altus-fg border border-altus-600 rounded shadow-lg outline-hidden"
            >
              <For each={props.item.submenu}>
                {(submenuItem) => <MenuItem item={submenuItem} />}
              </For>
            </Menubar.SubContent>
          </Menubar.Portal>
        </Menubar.Sub>
      </Match>
    </Switch>
  );
};

const CustomTitlebar: Component<{
  menu: Resource<CloneableMenu>;
}> = (props) => {
  const [maximized, setMaximized] = createSignal(false);
  const [blurred, setBlurred] = createSignal(false);
  const [openMenu, setOpenMenu] = createSignal<string | null>(null);

  const closeOpenMenu = () => setOpenMenu(null);
  window.addEventListener("altus-close-titlebar-menu", closeOpenMenu);
  window.addEventListener("blur", closeOpenMenu);
  onCleanup(() => {
    window.removeEventListener("altus-close-titlebar-menu", closeOpenMenu);
    window.removeEventListener("blur", closeOpenMenu);
  });

  window.windowActions.isMaximized().then(setMaximized).catch(console.error);
  window.windowActions.isBlurred().then(setBlurred).catch(console.error);

  window.windowActions.onBlurred(() => {
    setBlurred(true);
    closeOpenMenu();
  });
  window.windowActions.onFocused(() => setBlurred(false));

  const toggleMaximize = async () => {
    if (maximized()) {
      await window.windowActions.restore();
    } else {
      await window.windowActions.maximize();
    }
    const isMaximized = await window.windowActions.isMaximized();
    setMaximized(isMaximized);
  };

  return (
    <div
      data-custom-titlebar
      classList={{
        "flex h-8 relative w-full bg-altus-900 border-b border-altus-700/60 text-altus-fg text-[13px] [-webkit-app-region:drag] select-none isolate z-[100] pointer-events-auto":
          true,
        "opacity-75": blurred(),
      }}
    >
      <div class="p-1.5 mx-0.5 flex items-center shrink-0">
        <img src="./assets/icons/icon.png" alt="Altus" class="w-5 h-5" />
      </div>
      <Show when={props.menu()}>
        <Menubar.Menubar
          data-custom-titlebar-menu
          value={openMenu()}
          onValueChange={(value) => setOpenMenu(value ?? null)}
          class="flex select-none [-webkit-app-region:no-drag]"
        >
          <For each={props.menu()}>
            {(menuItem) => (
              <Show when={menuItem.type === "submenu"}>
                <Menubar.Menu>
                  <Menubar.Trigger class="flex items-center px-2 h-full cursor-default hover:bg-altus-700/60 focus:bg-altus-700 outline-hidden ui-expanded:bg-altus-700">
                    {menuItem.label.replace(/&/g, "")}
                  </Menubar.Trigger>
                  <Menubar.Portal>
                    <Menubar.Content
                      data-custom-titlebar-menu
                      class="z-[100] text-[13px] py-1 surface-translucent text-altus-fg border border-altus-600 rounded shadow-lg outline-hidden"
                    >
                      <For each={menuItem.submenu}>
                        {(submenuItem) => <MenuItem item={submenuItem} />}
                      </For>
                    </Menubar.Content>
                  </Menubar.Portal>
                </Menubar.Menu>
              </Show>
            )}
          </For>
        </Menubar.Menubar>
      </Show>
      <div class="grow flex items-center justify-center pl-4">Altus</div>
      <div class="grid grid-cols-[repeat(3,46px)] h-full [-webkit-app-region:no-drag] ml-auto">
        <button
          onClick={window.windowActions.minimize}
          class="flex items-center justify-center hover:bg-altus-700/70 focus:bg-altus-700 outline-hidden"
        >
          <MinimizeIcon class="h-4 w-4" />
        </button>
        <button
          onClick={toggleMaximize}
          class="flex items-center justify-center hover:bg-altus-700/70 focus:bg-altus-700 outline-hidden"
        >
          {maximized() ? (
            <RestoreIcon class="h-4 w-4" />
          ) : (
            <MaximizeIcon class="h-4 w-4" />
          )}
        </button>
        <button
          onClick={window.windowActions.close}
          class="flex items-center justify-center hover:bg-red-600/80 hover:text-white focus:bg-red-600 focus:text-white outline-hidden"
        >
          <CloseIcon class="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default CustomTitlebar;
