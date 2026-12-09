import { ComponentProps } from "solid-js";

export function PlayIcon(props: ComponentProps<"svg">) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" {...props}>
      <path fill="currentColor" d="M8 5.14v14l11-7l-11-7Z" />
    </svg>
  );
}
