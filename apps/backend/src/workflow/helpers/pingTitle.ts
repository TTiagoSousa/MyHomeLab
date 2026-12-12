/** O que um título do passo "Ping" pode levar: {serviço}, {servidor}, {url}, {erro}, {vmid}. */
export interface PingTitleValues {
  service: string;
  server: string;
  url: string;
  error: string;
  vmid: number | null;
}

/** O título por omissão: "Nextcloud em baixo · Homelab" (sem servidor, só "… em baixo"). */
export const DEFAULT_PING_TITLE = '{serviço} em baixo · {servidor}';

const PLACEHOLDERS: Record<string, (values: PingTitleValues) => string> = {
  servico: (values) => values.service,
  service: (values) => values.service,
  servidor: (values) => values.server,
  server: (values) => values.server,
  url: (values) => values.url,
  erro: (values) => values.error,
  error: (values) => values.error,
  vmid: (values) => (values.vmid === null ? '' : String(values.vmid)),
  ct: (values) => (values.vmid === null ? '' : String(values.vmid)),
};

const plain = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Troca os {marcadores} (com ou sem acentos) pelos valores do serviço. Os que ficam vazios
 * levam com eles o separador que os precede ("· {servidor}" sem servidor desaparece).
 */
export function pingTitle(template: string, values: PingTitleValues): string {
  const text = template.trim() || DEFAULT_PING_TITLE;
  return text
    .replace(/\s*([·\-–—|,:])?\s*\{([^{}]+)\}/g, (match, separator, name) => {
      const fill = PLACEHOLDERS[plain(String(name).trim())];
      if (!fill) return match;
      const value = fill(values);
      if (!value) return '';
      const lead = match.match(/^\s*/)?.[0] ?? '';
      return separator ? ` ${String(separator)} ${value}` : `${lead}${value}`;
    })
    .replace(/\s+/g, ' ')
    .trim();
}
