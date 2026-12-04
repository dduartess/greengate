export interface SecretFinding {
  path: string;
  line: number;
  rule: string;
  preview: string;
}

interface Rule {
  name: string;
  pattern: RegExp;
}

const RULES: readonly Rule[] = [
  { name: "github-token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "github-pat", pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: "aws-access-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "private-key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "anthropic-key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: "openai-key", pattern: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { name: "google-api-key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
];

const ALLOW = /(example|placeholder|dummy|fake|xxxx|changeme|your[_-]?)/i;

export function scanText(path: string, text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = text.split("\n");

  lines.forEach((line, index) => {
    if (ALLOW.test(line)) return;
    for (const rule of RULES) {
      if (rule.pattern.test(line)) {
        findings.push({
          path,
          line: index + 1,
          rule: rule.name,
          preview: line.trim().slice(0, 80),
        });
      }
    }
  });

  return findings;
}
