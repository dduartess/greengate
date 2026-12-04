import type { Provider } from "@greengate/core";
import { claudeProvider } from "./claude";
import { codexProvider } from "./codex";
import { fakeProvider } from "./fake";

export { claudeProvider, codexProvider, fakeProvider };

export const providers: readonly Provider[] = [codexProvider, claudeProvider, fakeProvider];

export function findProvider(id: string): Provider | undefined {
  return providers.find((provider) => provider.id === id);
}
