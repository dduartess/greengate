import { spawnSync } from "node:child_process";
import type { ProviderDetection } from "@greengate/core";

/**
 * Detecta um binário no PATH e a versão. O login não é testado neste estágio:
 * verificar autenticação de CLI de forma confiável exige o adapter completo.
 */
export function detectBinary(bin: string): ProviderDetection {
  const which = spawnSync("which", [bin], { encoding: "utf8" });
  if (which.status !== 0) {
    return { installed: false, authenticated: null, detail: `${bin} não encontrado no PATH` };
  }

  const version = spawnSync(bin, ["--version"], { encoding: "utf8" });
  const text = (version.stdout || version.stderr || "").trim().split("\n")[0];
  return {
    installed: true,
    authenticated: null,
    version: text || undefined,
    detail: "login não verificado neste estágio",
  };
}
