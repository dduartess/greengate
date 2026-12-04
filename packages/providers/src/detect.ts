import { spawnSync } from "node:child_process";
import type { ProviderDetection } from "@greengate/core";

/**
 * Detects a binary on PATH and its version. Login is not tested at this stage:
 * reliably verifying CLI authentication requires the full adapter.
 */
export function detectBinary(bin: string): ProviderDetection {
  const which = spawnSync("which", [bin], { encoding: "utf8" });
  if (which.status !== 0) {
    return { installed: false, authenticated: null, detail: `${bin} not found in PATH` };
  }

  const version = spawnSync(bin, ["--version"], { encoding: "utf8" });
  const text = (version.stdout || version.stderr || "").trim().split("\n")[0];
  return {
    installed: true,
    authenticated: null,
    version: text || undefined,
    detail: "login not verified at this stage",
  };
}
