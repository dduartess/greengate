import { providers } from "@greengate/providers";
import { Command } from "commander";

interface DoctorOptions {
  json?: boolean;
}

export const doctorCommand = new Command("doctor")
  .description("Mostra quais provedores estão prontos nesta máquina")
  .option("--json", "saída em JSON")
  .action(async (options: DoctorOptions) => {
    const results = await Promise.all(
      providers.map(async (provider) => ({
        id: provider.id,
        capabilities: [...provider.capabilities],
        ...(await provider.detect()),
      })),
    );

    if (options.json) {
      console.log(JSON.stringify(results, null, 2));
      return;
    }

    console.log("GreenGate doctor\n");
    for (const result of results) {
      const installed = result.installed ? "instalado" : "ausente";
      const auth =
        result.authenticated === null
          ? "login não verificado"
          : result.authenticated
            ? "autenticado"
            : "não autenticado";
      const version = result.version ? `  ${result.version}` : "";
      console.log(`  ${result.id.padEnd(10)} ${installed.padEnd(9)} ${auth}${version}`);
    }

    if (!results.some((result) => result.installed)) process.exitCode = 1;
  });
