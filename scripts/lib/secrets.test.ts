import { describe, expect, test } from "bun:test";
import { scanText } from "./secrets";

describe("scanText", () => {
  test("finds a GitHub token", () => {
    const text = `const token = "ghp_${"a".repeat(36)}";`;
    const findings = scanText("scripts/example.ts", text);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.rule).toBe("github-token");
  });

  test("finds a private key", () => {
    const text = `-----BEGIN ${"PRIVATE"} KEY-----`;
    const findings = scanText("example.pem", text);
    expect(findings.map((finding) => finding.rule)).toContain("private-key");
  });

  test("ignores a declared placeholder", () => {
    const text = `API_KEY=example-${"a".repeat(32)}`;
    expect(scanText("example.ts", text)).toHaveLength(0);
  });

  test("does not flag ordinary text", () => {
    expect(scanText("README.md", "the API token lives in the vault.")).toHaveLength(0);
  });
});
