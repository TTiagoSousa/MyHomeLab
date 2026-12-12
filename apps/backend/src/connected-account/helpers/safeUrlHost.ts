/** O anfitrião de um endereço guardado; um endereço que não se lê fica como está (não deita a lista abaixo). */
export function safeUrlHost(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
