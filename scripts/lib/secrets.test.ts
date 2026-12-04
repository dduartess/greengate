import { describe, expect, test } from "bun:test";
import { scanText } from "./secrets";

describe("scanText", () => {
  test("encontra token do GitHub", () => {
    const text = `const token = "ghp_${"a".repeat(36)}";`;
    const findings = scanText("scripts/example.ts", text);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.rule).toBe("github-token");
  });

  test("encontra chave privada", () => {
    const text = `-----BEGIN ${"PRIVATE"} KEY-----`;
    const findings = scanText("example.pem", text);
    expect(findings.map((finding) => finding.rule)).toContain("private-key");
  });

  test("ignora placeholder declarado", () => {
    const text = `API_KEY=example-${"a".repeat(32)}`;
    expect(scanText("example.ts", text)).toHaveLength(0);
  });

  test("não acusa texto comum", () => {
    expect(scanText("README.md", "token de API fica no cofre.")).toHaveLength(0);
  });
});
