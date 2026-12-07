import { spawn } from "node:child_process";

export interface ProcessInput {
  bin: string;
  args: readonly string[];
  cwd: string;
  stdin?: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface ProcessResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

const MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

export function runProcess(input: ProcessInput): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(input.bin, input.args, { cwd: input.cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let bytes = 0;
    let settled = false;

    const finish = (error?: Error, result?: ProcessResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      input.signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(result as ProcessResult);
    };

    const kill = (error: Error) => {
      child.kill("SIGKILL");
      finish(error);
    };

    const collect = (chunk: Buffer, target: "stdout" | "stderr") => {
      bytes += chunk.length;
      if (bytes > MAX_OUTPUT_BYTES) {
        kill(new Error(`${input.bin} produced more than 10 MB of output`));
        return;
      }
      if (target === "stdout") stdout += chunk.toString();
      else stderr += chunk.toString();
    };

    const timer = setTimeout(
      () => kill(new Error(`${input.bin} timed out after ${Math.round(input.timeoutMs / 1000)}s`)),
      input.timeoutMs,
    );
    const abort = () => kill(new Error(`${input.bin} aborted`));
    input.signal?.addEventListener("abort", abort, { once: true });

    child.stdout.on("data", (chunk: Buffer) => collect(chunk, "stdout"));
    child.stderr.on("data", (chunk: Buffer) => collect(chunk, "stderr"));
    child.on("error", (error) => finish(error));
    child.on("close", (code) => finish(undefined, { stdout, stderr, code }));

    child.stdin.on("error", () => {
      // A provider that exits before reading stdin is reported by the exit code below.
    });
    child.stdin.end(input.stdin ?? "");
  });
}
