/** Everything the CLI touches outside itself. Tests pass their own */
export interface CliIO {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  env: Record<string, string | undefined>;
  cwd: string;
  /** Whether stdout is a terminal (JSON is printed when it is not) */
  stdoutIsTTY: boolean;
  fetch: typeof fetch;
  readStdin: () => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  /** Home directory (for ~/.config/knit) */
  homeDir: string;
}
