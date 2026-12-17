/** "Ana Silva <ana@example.com>" → o nome e o endereço (sem nome: o endereço nos dois). */
export function parseAddress(value: string): { name: string; email: string } {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  if (match) {
    const email = match[2].trim();
    return { name: match[1].trim() || email, email };
  }
  const email = value.trim();
  return { name: email, email };
}
