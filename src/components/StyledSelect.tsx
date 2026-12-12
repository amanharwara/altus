import { Select } from "@kobalte/core";
import { JSX } from "solid-js";
import CheckIcon from "../icons/CheckIcon";
import CaretSortIcon from "../icons/CaretSortIcon";
import { twMerge } from "tailwind-merge";

type Props<Option> = Select.SelectRootProps<Option> & {
  label: JSX.Element;
  valueRender: Select.SelectValueProps<Option>["children"];
  itemLabelRender: (
    item: Select.SelectRootItemComponentProps<Option>["item"]
  ) => JSX.Element;
  rootClass?: string;
  triggerClass?: string;
  triggerAriaLabel?: string;
};

function StyledSelect<Option>(props: Props<Option>) {
  return (
    <Select.Root
      {...props}
      class={twMerge("flex gap-1.5", props.rootClass)}
      itemComponent={(itemProps) => (
        <Select.Item
          item={itemProps.item}
          class="flex items-center justify-between outline-hidden border border-transparent focus:border-brand-400 focus:bg-altus-600/70 rounded py-1.5 px-2 ui-selected:bg-brand-600/35"
        >
          <Select.ItemLabel>
            {props.itemLabelRender(itemProps.item)}
          </Select.ItemLabel>
          <Select.ItemIndicator>
            <CheckIcon class="w-4 h-4" />
          </Select.ItemIndicator>
        </Select.Item>
      )}
    >
      <Select.Label class="text-[0.95rem] leading-none">
        {props.label}
      </Select.Label>
      <Select.Trigger
        class={twMerge(
          "flex items-center justify-between text-sm text-left py-1.5 px-2.5 bg-altus-700/70 border rounded border-altus-500 outline-hidden focus:border-brand-400",
          props.triggerClass
        )}
        aria-label={props.triggerAriaLabel}
      >
        <Select.Value<Option> children={props.valueRender} />
        <Select.Icon>
          <CaretSortIcon class="w-4 h-4" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content class="z-50 text-sm text-left py-1 px-1 surface-translucent-elevated border rounded border-altus-500 text-altus-fg shadow-lg">
          <Select.Listbox class="space-y-0.5" />
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export default StyledSelect;
