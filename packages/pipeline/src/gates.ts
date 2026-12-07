import { spawn } from "node:child_process";
import { type GateResult, redactSecrets } from "@greengate/core";

export interface GateSignal {
  name: string;
  ok: boolean;
  exitCode: number | null;
  output: string;
}

export interface GatesResult {
  gates: GateResult[];
  signals: GateSignal[];
}

const MAX_OUTPUT = 20_000;
const MAX_SIGNAL = 2_000;

interface ProcessResult {
  code: number | null;
  output: string;
  timedOut: boolean;
}

function execute(command: string, cwd: string, timeoutMs: number): Promise<ProcessResult> {
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", command], { cwd, env: process.env });
    let output = "";
    let settled = false;

    const finish = (code: number | null, timedOut = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, output: redactSecrets(output), timedOut });
    };
    const collect = (chunk: Buffer) => {
      if (output.length < MAX_OUTPUT) output += chunk.toString();
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(null, true);
    }, timeoutMs);

    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("error", () => finish(null));
    child.on("close", (code) => finish(code));
    child.stdin.end();
  });
}

/** Runs configured gates sequentially and returns what the verdict and the pack need. */
export async function runGates(
  gates: Readonly<Record<string, string>> | undefined,
  cwd: string,
  timeoutMs = 10 * 60_000,
): Promise<GatesResult> {
  const results: GateResult[] = [];
  const signals: GateSignal[] = [];

  for (const [name, command] of Object.entries(gates ?? {})) {
    const result = await execute(command, cwd, timeoutMs);
    const ok = result.code === 0 && !result.timedOut;
    const detail = result.timedOut
      ? `timed out after ${Math.round(timeoutMs / 1000)}s`
      : `exit ${result.code}`;
    results.push({ name, ok, detail });
    signals.push({
      name,
      ok,
      exitCode: result.code,
      output: result.output.slice(-MAX_SIGNAL).trim(),
    });
  }

  return { gates: results, signals };
}
