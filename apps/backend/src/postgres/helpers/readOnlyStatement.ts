/**
 * O que o postgres_query aceita. A transação READ ONLY trava as escritas em tabelas,
 * mas não o resto: COPY … TO PROGRAM corre programas no servidor, e há funções que
 * matam ligações, leem ficheiros do disco, mudam o papel (set_config('role', …)) ou
 * falam com outras bases (dblink). Uma consulta de leitura começa por
 * SELECT/WITH/VALUES/TABLE/EXPLAIN/SHOW e não chama nenhuma dessas funções, nem com o
 * nome entre aspas ("pg_read_file"(…)); as que correm SQL escrito num texto
 * (query_to_xml('select …')) também não. Um EXPLAIN ANALYZE corre a instrução, por isso
 * também não.
 * Isto é a segunda barreira: a primeira é o papel pg_read_all_data (readOnlyQuery).
 */
const READ_START = /^\s*(select|with|values|table|explain|show)\b/i;

const DANGEROUS =
  /\b(pg_terminate_backend|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile\w*|pg_promote|pg_read_file|pg_read_binary_file|pg_ls_\w+|pg_stat_file|pg_file_\w+|pg_logdir_ls|lo_import|lo_export|lo_\w*write\w*|lo_unlink|dblink\w*|set_config|pg_sleep\w*|pg_advisory\w*|pg_switch_wal|pg_create_\w+|pg_drop_\w+|pg_replication_\w+|pg_log_backend_memory_contexts|txid_current|nextval|setval|\w+_to_xml\w*|\w+_to_xmlschema)\s*\(/i;

/**
 * Lê o SQL como o Postgres: comentários (os /* *\/ podem estar uns dentro dos outros),
 * texto entre plicas (com '' e, nos E'…', a barra invertida), $tag$…$tag$ e nomes entre
 * aspas. Devolve o SQL sem comentários, com o texto entre plicas vazio e os nomes sem
 * aspas; null quando não fecha ou usa U& (escapes unicode escondiam o nome).
 */
function lex(sql: string): string | null {
  let code = '';
  let index = 0;
  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];
    if (char === '-' && next === '-') {
      const end = sql.indexOf('\n', index);
      index = end < 0 ? sql.length : end;
      code += ' ';
      continue;
    }
    if (char === '/' && next === '*') {
      let depth = 1;
      index += 2;
      while (index < sql.length && depth > 0) {
        if (sql[index] === '/' && sql[index + 1] === '*') {
          depth++;
          index += 2;
        } else if (sql[index] === '*' && sql[index + 1] === '/') {
          depth--;
          index += 2;
        } else index++;
      }
      if (depth > 0) return null;
      code += ' ';
      continue;
    }
    if ((char === 'u' || char === 'U') && next === '&') return null;
    if (char === "'") {
      const escapes = /[eE]$/.test(code) && !/\w[eE]$/.test(code);
      index++;
      for (;;) {
        if (index >= sql.length) return null;
        const current = sql[index];
        if (escapes && current === '\\') {
          index += 2;
          continue;
        }
        if (current === "'") {
          if (sql[index + 1] === "'") {
            index += 2;
            continue;
          }
          index++;
          break;
        }
        index++;
      }
      code += "''";
      continue;
    }
    if (char === '$') {
      const tag = /^\$(\w*)\$/.exec(sql.slice(index));
      if (tag && !/\w$/.test(code)) {
        const close = sql.indexOf(tag[0], index + tag[0].length);
        if (close < 0) return null;
        code += "''";
        index = close + tag[0].length;
        continue;
      }
    }
    if (char === '"') {
      let name = '';
      index++;
      for (;;) {
        if (index >= sql.length) return null;
        if (sql[index] === '"') {
          if (sql[index + 1] === '"') {
            name += '"';
            index += 2;
            continue;
          }
          index++;
          break;
        }
        name += sql[index];
        index++;
      }
      code += name;
      continue;
    }
    code += char;
    index++;
  }
  return code;
}

/** O motivo da recusa (vai para o modelo), ou null se for uma leitura. */
export function readOnlyStatementProblem(sql: string): string | null {
  const lexed = lex(sql);
  if (lexed === null) {
    return 'Não percebi a consulta (aspas ou comentários por fechar, ou U&"…"): escreve-a de forma simples.';
  }
  const text = lexed.trim().replace(/;+\s*$/, '');
  if (!READ_START.test(text)) {
    return 'O postgres_query só aceita leituras (SELECT, WITH, VALUES, TABLE, EXPLAIN, SHOW). Para o resto usa postgres_execute.';
  }
  if (/;\s*\S/.test(text)) return 'Uma instrução de cada vez.';
  if (/^\s*explain\b[^;]*\banaly[sz]e\b/i.test(text)) {
    return 'EXPLAIN ANALYZE corre a instrução: no postgres_query só EXPLAIN (sem ANALYZE).';
  }
  if (/\bcopy\b/i.test(text) || /\bprogram\b/i.test(text)) {
    return 'COPY não é uma leitura: usa postgres_execute (e só quando ele pedir).';
  }
  const call = DANGEROUS.exec(text);
  if (call) {
    return `${call[1]}() não é uma leitura: usa postgres_execute (e só quando ele pedir).`;
  }
  return null;
}
