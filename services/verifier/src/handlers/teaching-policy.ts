// Closed teaching grammars only. Never execute or source submitted text.
function activeLines(text: string) {
  return text.split('\n').map(s => s.trim().replace(/[ \t]+/g, ' '))
    .filter(s => s && !s.startsWith('#'));
}

export function sshSettings(text: string, expected: readonly string[]): boolean {
  // One global scope. Exclude Match/Include and reject every duplicate,
  // including a later override written with different casing or '='.
  const requiredSettings = new Map(expected.map(line => {
    const boundary = line.indexOf(' ');
    return [line.slice(0, boundary).toLowerCase(), line.slice(boundary + 1)];
  }));
  const seen = new Set<string>();
  for (const line of activeLines(text)) {
    const parts = /^([a-zA-Z0-9]+)(?: ?= ?| )([^ #]+(?: [^ #]+)*)(?: #.*)?$/.exec(line);
    if (!parts) return false;
    const key = parts[1]!.toLowerCase();
    if (seen.has(key) || ['match', 'include'].includes(key) || requiredSettings.get(key) !== parts[2]) return false;
    seen.add(key);
  }
  return seen.size === requiredSettings.size;
}

export function restartGrant(text: string): boolean {
  // In sudoers, #include is active. Do not strip it as a comment.
  if (text.includes('\\') || text.includes('\0')) return false;
  const lines = text.split('\n').map(s => s.trim()).filter(s => s && !/^#(?: |$)/.test(s));
  if (lines.length !== 1) return false;
  const rule = lines[0]!.replace(/[ \t]+/g, ' ');
  return /^webapp ALL ?= ?\( ?root(?: ?: ?root)? ?\) ?NOPASSWD ?: ?\/usr\/bin\/systemctl restart webapp\.service$/.test(rule);
}

export function outboundPolicy(text: string, required: readonly string[]): boolean {
  const lines = activeLines(text);
  if (lines.length !== required.length || new Set(lines).size !== lines.length ||
      required.some(rule => !lines.includes(rule)) || lines.at(-1) !== 'DENY all * *') return false;
  const rules = lines.map(line => line.split(' '));
  function decision(protocol: string, destination: string, port: string) {
    return rules.find(([, proto, host, service]) =>
      (proto === 'all' || protocol === proto) && (host === '*' || destination === host) &&
      (service === '*' || port === service))?.[0];
  }
  return decision('tcp', '203.0.113.212', '443') === 'DENY' &&
    decision('tcp', '192.0.2.10', '443') === 'ALLOW' &&
    decision('tcp', '192.0.2.10', '22') === 'ALLOW' &&
    decision('udp', '192.0.2.10', '53') === 'ALLOW' &&
    decision('tcp', '192.0.2.10', '25') === 'DENY';
}

/** Structural checks only. A reviewer must evaluate citations and reasoning. */
export function reportSections(
  text: string, headings: readonly string[], keys: readonly string[],
  citations?: { heading: string; ids: readonly string[] },
) {
  const rows = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  let start = 0;
  const seen = new Set<string>();
  while (start < rows.length && !headings.includes(rows[start]!)) {
    const row = rows[start++]!;
    const key = row.split('=', 1)[0]!.trim();
    if (!keys.includes(key) || seen.has(key)) return false;
    seen.add(key);
  }
  if (seen.size !== keys.length) return false;
  for (const title of headings) {
    if (rows[start++] !== title) return false;
    const lines: string[] = [];
    while (start < rows.length && !headings.includes(rows[start]!)) {
      const row = rows[start++]!;
      if (/^[a-zA-Z_]+\s*=/.test(row)) return false;
      lines.push(row);
    }
    const narrative = lines.join(' ');
    if (narrative.length < 25) return false;
    if (citations?.heading === title) {
      const tokens = new Set(narrative.split(/[^\p{L}\p{N}_]+/u));
      if (!citations.ids.every(id => tokens.has(id))) return false;
    }
  }
  return start === rows.length;
}
