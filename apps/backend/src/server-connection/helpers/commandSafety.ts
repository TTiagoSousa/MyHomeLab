/**
 * Só para o registo: se um comando apenas lê (logs, estado, configs) ou se altera.
 * Não decide nada — todos correm; o que se pode fazer está nas regras (documentos).
 * Na dúvida, é write: a lista de leitura é fechada.
 */
export type CommandClass = 'read' | 'write';

const SAFE_FILTERS = new Set([
  'grep',
  'egrep',
  'head',
  'tail',
  'wc',
  'sort',
  'uniq',
  'cut',
  'tr',
  'column',
  'cat',
]);

/** Os pedidos ao agente da VM ("qm guest cmd <vmid> <pedido>") que só leem. */
const GUEST_AGENT_READS = new Set([
  'info',
  'ping',
  'network-get-interfaces',
  'get-osinfo',
  'get-host-name',
  'get-fsinfo',
  'get-time',
  'get-timezone',
  'get-users',
  'get-vcpus',
  'get-memory-blocks',
  'get-memory-block-info',
]);

/** Os comandos do occ do Nextcloud ("php …/occ status") que só leem. */
const OCC_READS: Record<string, (args: string[]) => boolean> = {
  status: () => true,
  check: () => true,
  'app:list': () => true,
  'app:update': (args) => args.includes('--showonly'),
  'update:check': () => true,
  'db:schema:check': () => true,
  'log:file': (args) => args.every((arg) => arg.startsWith('--output')),
  'maintenance:mode': (args) => args.length === 0,
};

/** Só mostrar a versão ("forgejo --version", "/usr/sbin/nginx -V"). */
const VERSION_FLAGS = new Set(['--version', '-V']);

/** Um guião do sed que só imprime linhas: "18,80p", "$p", "5p". */
const SED_PRINT = /^(\d+|\$)(,(\d+|\$))?p$/;

type ArgsCheck = (args: string[]) => boolean;

const any: ArgsCheck = () => true;
const first =
  (...allowed: string[]): ArgsCheck =>
  (args) =>
    args.length > 0 && allowed.includes(args[0]);

/** Uma flag curta, sozinha ou junta com outras ("-K", "-tnK"). */
const hasShortFlag = (args: string[], flag: string): boolean =>
  args.some((arg) => /^-[a-zA-Z]+$/.test(arg) && arg.includes(flag));

/**
 * Uma flag longa, também abreviada (o getopt aceita "--outp" por "--output") ou com o
 * valor colado ("--output=/x").
 */
const hasLongFlag = (args: string[], flag: string): boolean =>
  args.some((arg) => {
    if (!arg.startsWith('--')) return false;
    const name = arg.split('=')[0];
    return name.length > 2 && (flag.startsWith(name) || name.startsWith(flag));
  });

/**
 * Sem estas flags: as curtas em qualquer grupo ("-uo", "-o/etc/x" — o valor pode vir
 * colado), as longas também abreviadas.
 */
const withoutFlags =
  (short: string, long: string[] = []): ArgsCheck =>
  (args) =>
    !args.some(
      (arg) =>
        /^-[^-]/.test(arg) &&
        [...short].some((letter) => arg.slice(1).includes(letter)),
    ) && !long.some((flag) => hasLongFlag(args, flag));

/** Só estas flags, e o resto são caminhos ou nomes ("fdisk -l /dev/sdd"). */
const onlyFlags =
  (...flags: string[]): ArgsCheck =>
  (args) =>
    args.every((arg) => !arg.startsWith('-') || flags.includes(arg));

/** As flags do curl que só mudam como se pede ou mostra (nunca enviam nem gravam). */
const CURL_FLAGS = new Set([
  '--silent',
  '--show-error',
  '--insecure',
  '--head',
  '--location',
  '--fail',
  '--include',
  '--verbose',
]);

/**
 * As flags do curl que levam um valor a seguir (um cabeçalho, um tempo). O -w fica de
 * fora: o "%output{/x}" do formato grava num ficheiro.
 */
const CURL_VALUE_FLAGS = new Set([
  '-H',
  '--header',
  '-m',
  '--max-time',
  '--connect-timeout',
]);

/** As flags do hostname que só mostram (sem nome nem --file, que mudam o nome). */
const HOSTNAME_FLAGS = new Set([
  '-a',
  '--alias',
  '-A',
  '--all-fqdns',
  '-d',
  '--domain',
  '-f',
  '--fqdn',
  '--long',
  '-i',
  '--ip-address',
  '-I',
  '--all-ip-addresses',
  '-s',
  '--short',
  '-y',
  '--yp',
  '--nis',
]);

/** O date só a mostrar: formato, UTC, outra data ou a de um ficheiro. Sem -s nem posicionais. */
function dateOnlyShows(args: string[]): boolean {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg.startsWith('+')) continue;
    if (['-u', '--utc', '--universal', '-R', '--rfc-email'].includes(arg)) {
      continue;
    }
    if (/^-I[a-z]*$/.test(arg) || /^--(iso-8601|rfc-3339)(=|$)/.test(arg)) {
      continue;
    }
    if (/^--(date|reference)=/.test(arg)) continue;
    if (['-d', '--date', '-r', '--reference'].includes(arg)) {
      index++;
      continue;
    }
    return false;
  }
  return true;
}

/** As flags do smartctl que só leem; -d e -l levam valor. O resto (-t, -s, -o, -S…) muda o disco. */
const SMARTCTL_FLAGS = new Set([
  '-a',
  '--all',
  '-x',
  '--xall',
  '-H',
  '--health',
  '-i',
  '--info',
  '-A',
  '--attributes',
  '-c',
  '--capabilities',
  '-j',
  '--json',
  '--scan',
  '--scan-open',
]);

function smartctlOnlyReads(args: string[]): boolean {
  let shows = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!arg.startsWith('-')) continue;
    if (SMARTCTL_FLAGS.has(arg)) {
      shows = true;
      continue;
    }
    if (['-d', '-l'].includes(arg)) {
      index++;
      continue;
    }
    if (/^--(device|log)=/.test(arg)) continue;
    return false;
  }
  return shows;
}

/**
 * As flags do "docker exec" (as que levam valor saltam-no); outra flag qualquer ⇒ null,
 * para o contentor e o comando nunca ficarem trocados.
 */
const DOCKER_EXEC_VALUE_FLAGS = new Set([
  '-w',
  '--workdir',
  '-u',
  '--user',
  '-e',
  '--env',
  '--env-file',
  '--detach-keys',
]);

function dockerExecCommand(args: string[]): string[] | null {
  let index = 0;
  while (index < args.length && args[index].startsWith('-')) {
    const arg = args[index];
    if (DOCKER_EXEC_VALUE_FLAGS.has(arg)) {
      index += 2;
      continue;
    }
    if (
      /^-[it]+$/.test(arg) ||
      ['--interactive', '--tty'].includes(arg) ||
      /^--(workdir|user|env|env-file)=/.test(arg)
    ) {
      index += 1;
      continue;
    }
    return null;
  }
  const rest = args.slice(index + 1);
  return index < args.length && rest.length ? rest : null;
}

/** Os comandos que só leem, e com que argumentos. */
const READ_COMMANDS: Record<string, ArgsCheck> = {
  cat: any,
  ls: any,
  ll: any,
  // tree -o <ficheiro> escreve a árvore num ficheiro.
  tree: (args) =>
    !hasShortFlag(args, 'o') && !args.some((arg) => arg.startsWith('--output')),
  stat: any,
  // file -C compila o ficheiro de magia (escreve um .mgc).
  file: withoutFlags('C', ['--compile']),
  readlink: any,
  realpath: any,
  head: any,
  tail: withoutFlags('fF', ['--follow']),
  grep: any,
  egrep: any,
  wc: any,
  sort: withoutFlags('o', ['--output', '--compress-program']),
  // uniq <entrada> <saída> escreve o resultado num ficheiro.
  uniq: (args) => args.filter((arg) => !arg.startsWith('-')).length <= 1,
  cut: any,
  column: any,
  // Por prefixo: -fprint0, -fprintf e -fls também escrevem ficheiros.
  find: (args) =>
    !args.some((arg) =>
      ['-delete', '-exec', '-ok', '-fprint', '-fls'].some((word) =>
        arg.startsWith(word),
      ),
    ),
  df: any,
  du: any,
  free: any,
  uptime: any,
  uname: any,
  hostname: (args) => args.every((arg) => HOSTNAME_FLAGS.has(arg)),
  hostnamectl: (args) => args.length === 0 || args[0] === 'status',
  whoami: any,
  id: any,
  date: dateOnlyShows,
  ps: any,
  top: (args) => args.some((arg) => arg.startsWith('-b') || arg === '-bn1'),
  lscpu: any,
  lsblk: any,
  blkid: any,
  lspci: any,
  lsusb: any,
  lsof: any,
  sensors: any,
  findmnt: any,
  mount: (args) => args.length === 0 || args.every((arg) => arg === '-l'),
  dmesg: withoutFlags('cCnDE', [
    '--clear',
    '--read-clear',
    '--console-level',
    '--console-off',
    '--console-on',
  ]),
  last: any,
  w: any,
  who: any,
  env: (args) => args.length === 0,
  printenv: any,
  getent: any,
  which: any,
  whereis: any,
  // "ip netns exec" corre outro comando; "-batch" lê comandos de um ficheiro.
  ip: (args) =>
    !args.some(
      (arg) =>
        [
          'add',
          'del',
          'delete',
          'change',
          'replace',
          'set',
          'flush',
          'append',
          'exec',
          'attach',
          'save',
          'restore',
        ].includes(arg) ||
        (/^-{1,2}b/.test(arg) && !/^-{1,2}br(i(e(f)?)?)?$/.test(arg)) ||
        /^-{1,2}force$/.test(arg),
    ),
  // ss -K fecha as ligações que mostra.
  ss: withoutFlags('KDN', ['--kill', '--diag', '--net']),
  netstat: any,
  ping: (args) => args.includes('-c'),
  dig: any,
  nslookup: any,
  systemctl: first(
    'status',
    'list-units',
    'list-unit-files',
    'list-timers',
    'is-active',
    'is-enabled',
    'is-failed',
    'show',
    'cat',
    '--failed',
  ),
  journalctl: withoutFlags('f', [
    '--vacuum-size',
    '--vacuum-time',
    '--vacuum-files',
    '--rotate',
    '--flush',
    '--sync',
    '--relinquish-var',
    '--smart-relinquish-var',
    '--setup-keys',
    '--update-catalog',
    '--follow',
  ]),
  crontab: (args) => args.length === 1 && args[0] === '-l',
  pveversion: any,
  pvesh: first('get', 'ls'),
  pvesm: first('status', 'list', 'path'),
  pvecm: first('status', 'nodes'),
  'ha-manager': first('status', 'config'),
  pct: first('list', 'config', 'status', 'df', 'pending', 'listsnapshot'),
  qm: (args) =>
    first(
      'list',
      'config',
      'status',
      'pending',
      'listsnapshot',
      'showcmd',
    )(args) ||
    (args[0] === 'guest' &&
      args[1] === 'cmd' &&
      GUEST_AGENT_READS.has(args[3] ?? '')),
  // zpool events -c apaga os eventos.
  zpool: (args) =>
    first('status', 'list', 'iostat', 'get', 'history')(args) ||
    (args[0] === 'events' && !hasShortFlag(args, 'c')),
  lvs: any,
  vgs: any,
  pvs: any,
  lvdisplay: any,
  vgdisplay: any,
  pvdisplay: any,
  pveam: first('list', 'available'),
  fdisk: (args) => args.includes('-l') && onlyFlags('-l')(args),
  sfdisk: (args) =>
    ['-l', '--list', '-d', '--dump'].includes(args[0] ?? '') &&
    onlyFlags('-l', '--list', '-d', '--dump')(args),
  sgdisk: (args) =>
    args.some((arg) => ['-p', '--print'].includes(arg)) &&
    onlyFlags('-p', '--print')(args),
  parted: (args) =>
    (args.includes('-l') && onlyFlags('-l', '-s', '-m')(args)) ||
    (args[args.length - 1] === 'print' && onlyFlags('-s', '-m')(args)),
  ntfsls: any,
  ntfsinfo: any,
  hdparm: (args) =>
    args.some((arg) => arg.startsWith('-')) &&
    onlyFlags('-I', '-i', '-C')(args),
  udevadm: first('info'),
  blockdev: (args) =>
    args.every(
      (arg) =>
        !arg.startsWith('-') || arg.startsWith('--get') || arg === '--report',
    ),
  // passwd -S e chage -l só mostram o estado da conta; o resto muda a palavra-passe.
  passwd: (args) => args[0] === '-S' || args[0] === '--status',
  chage: (args) => args[0] === '-l' || args[0] === '--list',
  // curl só a pedir (GET/HEAD): sem enviar dados, sem outro método nem gravar ficheiros.
  curl: (args) => {
    for (let index = 0; index < args.length; index++) {
      const arg = args[index];
      if (!arg.startsWith('-')) continue;
      if (/^-[skILfvSi]+$/.test(arg) || CURL_FLAGS.has(arg)) continue;
      if (CURL_VALUE_FLAGS.has(arg)) {
        index++;
        continue;
      }
      if (
        (arg === '-X' || arg === '--request') &&
        /^(GET|HEAD)$/i.test(args[index + 1] ?? '')
      ) {
        index++;
        continue;
      }
      return false;
    }
    return true;
  },
  // postconf -e / -X / -# mudam o main.cf; "nome=valor" também.
  postconf: (args) =>
    onlyFlags('-n', '-d', '-h')(args) && !args.some((arg) => arg.includes('=')),
  'proxmox-backup-manager': (args) =>
    args[0] === 'versions' ||
    args[1] === 'list' ||
    (args[0] === 'cert' && args[1] === 'info'),
  zfs: first('list', 'get'),
  smartctl: smartctlOnlyReads,
  apt: first('list', 'policy', 'show', 'search', 'depends', 'rdepends'),
  'apt-cache': any,
  'dpkg-query': any,
  dpkg: first('-l', '-L', '-s', '--list', '--listfiles', '--status', '-S'),
  docker: (args) =>
    first(
      'ps',
      'logs',
      'inspect',
      'images',
      'version',
      'info',
      'top',
      'port',
      'diff',
    )(args) ||
    (args[0] === 'stats' && args.includes('--no-stream')) ||
    (args[0] === 'compose' &&
      ['ls', 'ps', 'logs', 'config', 'images', 'top'].includes(
        args[1] ?? '',
      )) ||
    (['network', 'volume', 'container', 'image'].includes(args[0] ?? '') &&
      ['ls', 'inspect', 'list'].includes(args[1] ?? '')),
  sed: (args) =>
    args[0] === '-n' &&
    SED_PRINT.test(args[1] ?? '') &&
    args.slice(2).every((arg) => !arg.startsWith('-')),
  nginx: (args) =>
    args.length === 1 && ['-t', '-T', '-v', '-V'].includes(args[0]),
};

/** Separa um comando em palavras, respeitando aspas simples e duplas. */
function tokenize(command: string): string[] | null {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let has = false;
  for (const char of command) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      has = true;
    } else if (/\s/.test(char)) {
      if (has || current) tokens.push(current);
      current = '';
      has = false;
    } else {
      current += char;
      has = true;
    }
  }
  if (quote) return null;
  if (has || current) tokens.push(current);
  return tokens;
}

/** Um pedaço de pipeline só de leitura: o comando e os argumentos estão na lista. */
function isReadSegment(tokens: string[], filter: boolean): boolean {
  if (!tokens.length) return false;
  const [name, ...args] = tokens[0] === 'sudo' ? tokens.slice(1) : tokens;
  if (!name) return false;
  if (filter && !SAFE_FILTERS.has(name)) return false;

  // "pct exec 105 -- comando" e "docker exec x comando": vale o comando de dentro.
  if (name === 'pct' && args[0] === 'exec') {
    const inner = args.indexOf('--');
    return inner > 0 && isReadSegment(args.slice(inner + 1), false);
  }
  // "qm guest exec 101 --timeout 60 -- comando" e "runuser -u www-data -- comando": idem.
  if (
    (name === 'qm' && args[0] === 'guest' && args[1] === 'exec') ||
    name === 'runuser'
  ) {
    const inner = args.indexOf('--');
    return inner > 0 && isReadSegment(args.slice(inner + 1), false);
  }
  if (name === 'php' && args[0]?.endsWith('/occ')) {
    const check = OCC_READS[args[1] ?? ''];
    return Boolean(check?.(args.slice(2)));
  }
  if (name === 'docker' && args[0] === 'exec') {
    const inner = dockerExecCommand(args.slice(1));
    return inner !== null && isReadSegment(inner, false);
  }
  if (args.length === 1 && VERSION_FLAGS.has(args[0])) return true;
  const check = READ_COMMANDS[name];
  return Boolean(check?.(args));
}

/**
 * Os pedaços de um pipeline, separados pelos "|" fora de aspas, ou null quando há
 * redireções, encadeamentos ou substituições. Dentro de aspas simples nada conta;
 * dentro de aspas duplas só a substituição ($( e `), que o shell executa na mesma.
 */
function splitPipeline(command: string): string[] | null {
  const segments: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < command.length; index++) {
    const char = command[index];
    const next = command[index + 1];
    if (quote === "'") {
      if (char === "'") quote = null;
    } else if (quote === '"') {
      if (char === '"') quote = null;
      else if (char === '`' || (char === '$' && next === '(')) return null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (/[;&`<>\n]/.test(char) || (char === '$' && next === '(')) {
      return null;
    } else if (char === '|') {
      if (next === '|') return null;
      segments.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  segments.push(current);
  return segments;
}

export function classifyCommand(command: string): CommandClass {
  const trimmed = command.trim();
  if (!trimmed) return 'write';
  // Uma barra invertida escapa aspas e separadores ("\";rm …): o que parecia estar
  // entre aspas corria à parte. Na dúvida, é write.
  if (trimmed.includes('\\')) return 'write';

  // Redireções, encadeamentos e substituições fazem de tudo um "write".
  const cleaned = trimmed
    .replace(/\s2>&1\b/g, ' ')
    .replace(/\s2>\/dev\/null\b/g, ' ');
  const segments = splitPipeline(cleaned);
  if (!segments) return 'write';

  const read = segments.every((segment, index) => {
    const tokens = tokenize(segment.trim());
    return tokens !== null && isReadSegment(tokens, index > 0);
  });
  return read ? 'read' : 'write';
}
