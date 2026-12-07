const RULES: readonly [RegExp, string][] = [
  [
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    "[REDACTED PRIVATE KEY]",
  ],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, "[REDACTED GITHUB TOKEN]"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, "[REDACTED GITHUB TOKEN]"],
  [/\bsk-ant-[A-Za-z0-9_-]{20,}\b/g, "[REDACTED ANTHROPIC KEY]"],
  [/\bsk-[A-Za-z0-9]{20,}\b/g, "[REDACTED API KEY]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED AWS KEY]"],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, "[REDACTED SLACK TOKEN]"],
  [/(\bAuthorization\s*:\s*Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]"],
  [
    /(\b(?:API[_-]?KEY|SECRET(?:_KEY)?|TOKEN|PASSWORD|PASSWD)\s*[:=]\s*)(["']?)([^\s"'\\]{8,})\2/g,
    "$1$2[REDACTED]$2",
  ],
];

/** Removes common credentials before repository content reaches a model. */
export function redactSecrets(text: string): string {
  let result = text;
  for (const [pattern, replacement] of RULES) {
    result = result.replace(pattern, replacement);
  }
  return result;
}
