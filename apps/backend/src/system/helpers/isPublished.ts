const CHECK_TIMEOUT_MS = 5_000;
const MISSING_TTL_MS = 10 * 60_000;

// Um APK publicado não desaparece: fica em cache para sempre. Um que falta volta a
// ser procurado passados 10 minutos (a release pode sair entretanto).
const published = new Set<string>();
const missingAt = new Map<string, number>();

/**
 * Se um ficheiro de uma release já existe (HEAD, a seguir os redirects). A release
 * do site pode estar instalada antes de o APK ser publicado: sem isto a app recebia
 * um link que dá 404. Sem rede responde que não.
 */
export async function isPublished(url: string): Promise<boolean> {
  if (published.has(url)) return true;
  const checked = missingAt.get(url);
  if (checked && Date.now() - checked < MISSING_TTL_MS) return false;
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (response.ok) {
      published.add(url);
      missingAt.delete(url);
      return true;
    }
  } catch {
    // sem rede ou demorou: conta como ainda não publicado
  }
  missingAt.set(url, Date.now());
  return false;
}
