export const SHOWCASE_CLI_FLAGS = ["--showcase", "--showcase-mode"] as const;

export function isShowcaseModeArgv(argv: readonly string[]): boolean {
  return argv.some((arg) =>
    SHOWCASE_CLI_FLAGS.includes(arg as (typeof SHOWCASE_CLI_FLAGS)[number])
  );
}
