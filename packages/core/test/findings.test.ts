import { describe, expect, test } from "bun:test";
import { FindingsError, parseFindings } from "../src/findings";

const FINDING = {
  severity: "important",
  title: "Null dereference",
  body: "The new field is read before the guard.",
  file: "src/a.ts",
  line: 12,
  side: "RIGHT",
  evidence: { kind: "diff", snippet: "const name = user.name;" },
  confidence: 0.8,
};

describe("parseFindings", () => {
  test("parses a valid answer and assigns lens ids", () => {
    const findings = parseFindings(JSON.stringify({ findings: [FINDING] }), "correctness");
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      id: "correctness-001",
      lens: "correctness",
      status: "unconfirmed",
      file: "src/a.ts",
      line: 12,
    });
  });

  test("accepts fenced JSON", () => {
    const raw = `\`\`\`json\n${JSON.stringify({ findings: [FINDING] })}\n\`\`\``;
    expect(parseFindings(raw, "correctness")).toHaveLength(1);
  });

  test("accepts an empty list", () => {
    expect(parseFindings('{"findings":[]}', "correctness")).toEqual([]);
  });

  test("rejects a contract violation with the field name", () => {
    const invalid = { ...FINDING, line: 0 };
    expect(() => parseFindings(JSON.stringify({ findings: [invalid] }), "correctness")).toThrow(
      /findings\[0\]\.line/,
    );
  });

  test("rejects an answer without the findings array", () => {
    expect(() => parseFindings('{"ok":true}', "correctness")).toThrow(FindingsError);
  });
});
