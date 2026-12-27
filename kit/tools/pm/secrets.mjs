// Finds what must never be written in an inventory file: public IP addresses, e-mails, tokens, passwords.

const IPV4 = /(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)/g;
const IPV6 = /(?<![\w:.])[0-9a-f:]{3,}(?![\w:.])/gi;
const GROUPS = /^[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}$/i;
const PATTERNS = [
  ['an e-mail address', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/],
  ['a Tailscale key (tskey-)', /tskey-/],
  ['a GitHub token (ghp_)', /ghp_/],
  ['a GitHub token (github_pat_)', /github_pat_/],
  ['an API key (sk-)', /(?<![A-Za-z0-9])sk-(?:ant-)?[A-Za-z0-9_-]{6,}/],
  ['a private key block', /-----BEGIN/],
  ['a password, token or secret with a value', /\b(?:password|passwd|token|secret)\b["']?[ \t]*[:=][ \t]*\S/i],
];

/** True for an address that is not public (private, loopback, Tailscale, link-local, unspecified). */
export function isNonPublicIpv4([a, b]) {
  return a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
}

function publicIpv4(line) {
  for (const m of line.matchAll(IPV4)) {
    const octets = m.slice(1).map(Number);
    if (octets.every((n) => n <= 255) && !isNonPublicIpv4(octets)) return m[0];
  }
  return null;
}

/** A global unicast IPv6 address (2000::/3); `::` or 8 groups, so that a time like 12:30:45 never matches. */
function globalIpv6(line) {
  for (const m of line.matchAll(IPV6)) {
    const text = m[0];
    if (!GROUPS.test(text)) continue;
    if (!text.includes('::') && text.split(':').length !== 8) continue;
    const first = parseInt(text.split(':')[0] || '0', 16);
    if (first >= 0x2000 && first <= 0x3fff) return text;
  }
  return null;
}

/** Returns [{ line, what }] for every forbidden thing in `text` (line numbers start at 1). */
export function findSecrets(text) {
  const found = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const ip = publicIpv4(line) ?? globalIpv6(line);
    if (ip) found.push({ line: i + 1, what: `public IP address ${ip}` });
    for (const [what, re] of PATTERNS) if (re.test(line)) found.push({ line: i + 1, what });
  });
  return found;
}
