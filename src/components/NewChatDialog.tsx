import { Dialog, TextField } from "@kobalte/core";
import CloseIcon from "../icons/CloseIcon";
import { createSignal, useContext } from "solid-js";
import { getActiveWebviewElement } from "../stores/tabs/solid";
import { I18NContext } from "../i18n/solid";

function buildNewChatUrl(phoneNumber: string): string | null {
  const normalized = phoneNumber
    .trim()
    .replace(/^\+/, "")
    .replace(/[\s\-().]+/g, "");
  if (!normalized) return null;
  const url = new URL("https://web.whatsapp.com/send/");
  url.searchParams.set("phone", normalized);
  return url.toString();
}

const NewChatDialog = (props: { close: () => void }) => {
  const { t } = useContext(I18NContext);
  const [phoneNumber, setPhoneNumber] = createSignal("");

  return (
    <Dialog.Portal>
      <Dialog.Overlay class="fixed inset-0 z-50 bg-black/40" />
      <div class="fixed inset-0 z-50 flex items-center justify-center">
        <Dialog.Content
          class="z-50 surface-translucent text-altus-fg border rounded border-altus-500 shadow-xl min-w-[20rem] px-3.5 pt-3 pb-2 max-w-[min(calc(100vw_-_1rem),32rem)]"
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
          <div class="flex items-center justify-between">
            <Dialog.Title class="font-semibold">
              {t("Start &New Chat").replace("&", "")}
            </Dialog.Title>
            <Dialog.CloseButton class="p-1 bg-altus-700/70 hover:bg-altus-600 rounded outline-hidden border border-transparent focus:border-brand-400">
              <CloseIcon class="w-4 h-4" />
            </Dialog.CloseButton>
          </div>
          <Dialog.Description class="pt-0.5 pb-2">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const url = buildNewChatUrl(phoneNumber());
                if (!url) return;
                const activeWebview = getActiveWebviewElement();
                if (!activeWebview) return;
                activeWebview.src = url;
                props.close();
              }}
            >
              <TextField.Root
                class="flex flex-col gap-1.5 py-2"
                value={phoneNumber()}
                onChange={setPhoneNumber}
              >
                <TextField.Label class="text-[0.95rem] leading-none">
                  {t("Phone number")}:
                </TextField.Label>
                <TextField.Input
                  class="text-sm py-1.5 px-2.5 bg-altus-700/70 border rounded border-altus-500 outline-hidden focus:border-brand-400"
                  spellcheck={false}
                  ref={(element) => {
                    setTimeout(() => {
                      element.focus();
                    }, 5);
                  }}
                />
              </TextField.Root>
              <button
                type="submit"
                class="mt-1 text-sm text-white py-1.5 px-2.5 bg-brand-600 border rounded border-brand-500 outline-hidden focus:border-brand-300 select-none hover:bg-brand-500 focus:bg-brand-500 active:bg-brand-600/85"
              >
                {t("Start chat")}
              </button>
            </form>
          </Dialog.Description>
        </Dialog.Content>
      </div>
    </Dialog.Portal>
  );
};

export default NewChatDialog;
