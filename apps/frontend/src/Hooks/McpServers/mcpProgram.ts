export const splitCommandLine = (line: string): string[] => {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  let started = false;
  for (const char of line.trim()) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) parts.push(current);
      current = '';
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (started) parts.push(current);
  return parts;
};

export const joinCommandLine = (command: string, args: string[]) =>
  [command, ...args].map((part) => (part === '' || /[\s"']/.test(part) ? `"${part.replace(/"/g, '')}"` : part)).join(' ');

export const parseEnvLines = (text: string): Record<string, string> | null => {
  const env: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at <= 0) return null;
    const name = line.slice(0, at).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return null;
    env[name] = line.slice(at + 1).trim();
  }
  return env;
};
