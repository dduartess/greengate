import { providers } from "@greengate/providers";
import { Command } from "commander";

interface DoctorOptions {
  json?: boolean;
}

export const doctorCommand = new Command("doctor")
  .description("Shows which providers are ready on this machine")
  .option("--json", "JSON output")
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
      const installed = result.installed ? "installed" : "missing";
      const auth =
        result.authenticated === null
          ? "login not verified"
          : result.authenticated
            ? "authenticated"
            : "not authenticated";
      const version = result.version ? `  ${result.version}` : "";
      console.log(`  ${result.id.padEnd(10)} ${installed.padEnd(9)} ${auth}${version}`);
    }

    if (!results.some((result) => result.installed)) process.exitCode = 1;
  });
