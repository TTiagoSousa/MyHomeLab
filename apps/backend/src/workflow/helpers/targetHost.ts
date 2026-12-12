/**
 * O host de um alvo, em minúsculas e sem porta: "https://a.b:8443/x" → "a.b",
 * "1.1.1.1:53" → "1.1.1.1", "[::1]:53" → "::1", "192.168.1.10" → "192.168.1.10".
 */
export function targetHost(address: string): string {
  const value = address.trim();
  if (/^[a-z][\w+.-]*:\/\//i.test(value)) {
    try {
      return new URL(value).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    } catch {
      return value.toLowerCase();
    }
  }
  const bracketed = value.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) return bracketed[1].toLowerCase();
  // IPv6 sem parênteses retos: não há porta para tirar.
  if ((value.match(/:/g) ?? []).length > 1) return value.toLowerCase();
  return value.replace(/:\d+$/, '').toLowerCase();
}
