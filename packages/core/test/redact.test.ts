import { describe, expect, test } from "bun:test";
import { redactSecrets } from "../src/redact";

describe("redactSecrets", () => {
  test("redacts a private key block", () => {
    const input = [
      ["-----BEGIN", "RSA", "PRIVATE KEY-----"].join(" "),
      "abc",
      ["-----END", "RSA", "PRIVATE KEY-----"].join(" "),
    ].join("\n");
    expect(redactSecrets(input)).toBe("[REDACTED PRIVATE KEY]");
  });

  test("redacts assigned credentials and known token prefixes", () => {
    const input = [
      "API_KEY=supersecret123",
      "PASSWORD: hunter2hunter2",
      "Authorization: Bearer abc.def.ghi",
      "token ghp_abcdefghijklmnopqrstuvwxyz0123",
      `key ${["sk-", "abcdefghijklmnopqrstuvwx"].join("")}`,
    ].join("\n");
    const output = redactSecrets(input);
    expect(output).not.toContain("supersecret123");
    expect(output).not.toContain("hunter2hunter2");
    expect(output).not.toContain("abc.def.ghi");
    expect(output).not.toContain("ghp_");
    expect(output).not.toContain("sk-");
  });

  test("leaves ordinary code alone", () => {
    const input = "const apiKey = getKey();\nconst token = request.headers.authorization;";
    expect(redactSecrets(input)).toBe(input);
  });
});
