// ============================================================
// AI Context Bridge — Secret Detector
// Flags potential secrets/credentials before export
// ============================================================

const SECRET_PATTERNS = [
  { name: 'AWS Access Key', regex: /(?:A3T[A-Z0-9]|AKIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}/ },
  { name: 'OpenAI API Key', regex: /sk-[a-zA-Z0-9]{48}/ },
  { name: 'Anthropic API Key', regex: /sk-ant-api03-[a-zA-Z0-9_-]{90,100}/ },
  { name: 'GitHub Token', regex: /(?:ghp|gho|ghu|ghs|ghr)_[a-zA-Z0-9]{36}/ },
  { name: 'Stripe Secret Key', regex: /(?:sk|rk)_(?:test|live)_[a-zA-Z0-9]{24}/ },
  { name: 'Generic Bearer Token', regex: /Bearer\s+[a-zA-Z0-9\-\._~\+\/]+=*/i },
  { name: 'Database Connection String', regex: /(?:postgres|mysql|mongodb(?:\+srv)?):\/\/[^:\/]+:[^@\/]+@[^:\/]+(?::\d+)?\/.+/i },
  { name: 'Private Key', regex: /-----BEGIN (?:RSA|OPENSSH|DSA|EC|PGP) PRIVATE KEY-----/ }
];

export interface SecretMatch {
  type: string;
  match: string;
  redacted: string;
}

export function detectSecrets(text: string): SecretMatch[] {
  const matches: SecretMatch[] = [];
  
  for (const pattern of SECRET_PATTERNS) {
    let match;
    const globalRegex = new RegExp(pattern.regex.source, pattern.regex.flags.includes('g') ? pattern.regex.flags : pattern.regex.flags + 'g');
    
    while ((match = globalRegex.exec(text)) !== null) {
      matches.push({
        type: pattern.name,
        match: match[0]!,
        redacted: `[REDACTED_${pattern.name.toUpperCase().replace(/\s+/g, '_')}]`
      });
    }
  }
  
  return matches;
}

export function redactSecrets(text: string, matches: SecretMatch[]): string {
  let redactedText = text;
  for (const match of matches) {
    // Basic string replacement. For more robust replacement, we'd use index tracking.
    redactedText = redactedText.split(match.match).join(match.redacted);
  }
  return redactedText;
}
