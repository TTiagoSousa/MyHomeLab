/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call */
/**
 * Uma base em memória com o que o motor e o serviço dos workflows usam do Prisma (só para
 * os testes): procurar com igualdade, `in`, `not`, `lte`, `gte`, `NOT`, mudar com `increment`,
 * os passos de cada execução (`include`/`select` de `steps`) e transações.
 */
type Row = Record<string, any>;

let clock = Date.parse('2026-12-04T10:00:00Z');
const tick = () => new Date((clock += 1000));

const matchValue = (value: any, condition: any): boolean => {
  if (
    condition !== null &&
    typeof condition === 'object' &&
    !(condition instanceof Date) &&
    !Array.isArray(condition)
  ) {
    if ('in' in condition && !condition.in.includes(value)) return false;
    if ('not' in condition) {
      if (
        condition.not === null
          ? value === null || value === undefined
          : value === condition.not
      )
        return false;
    }
    if ('lte' in condition && !(value && value <= condition.lte)) return false;
    if ('gte' in condition && !(value && value >= condition.gte)) return false;
    if ('equals' in condition && value !== condition.equals) return false;
    return true;
  }
  if (condition === null) return value === null || value === undefined;
  if (condition instanceof Date)
    return value?.getTime?.() === condition.getTime();
  return value === condition;
};

const matches = (row: Row, where: Row = {}): boolean =>
  Object.entries(where).every(([key, condition]) => {
    if (key === 'NOT') return !matches(row, condition);
    if (key === 'OR') return condition.some((item: Row) => matches(row, item));
    return matchValue(row[key], condition);
  });

const apply = (row: Row, data: Row) => {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in value)
      row[key] = (row[key] ?? 0) + value.increment;
    else row[key] = value;
  }
  return row;
};

export function fakePrisma() {
  const db = {
    workflows: [] as Row[],
    runs: [] as Row[],
    steps: [] as Row[],
  };
  let ids = 0;
  const id = (prefix: string) => `${prefix}${(ids += 1)}`;

  const stepsOf = (runId: string, spec: any) => {
    const where = spec && typeof spec === 'object' ? spec.where : undefined;
    return db.steps
      .filter((step) => step.runId === runId && matches(step, where))
      .sort((a, b) => a.startedAt - b.startedAt);
  };
  const shapeRun = (run: Row, args: Row = {}) => {
    const extra = args.include ?? args.select ?? {};
    const out: Row = { ...run };
    if (extra.workflow)
      out.workflow = db.workflows.find((item) => item.id === run.workflowId);
    if (extra.steps) out.steps = stepsOf(run.id, extra.steps);
    return out;
  };

  const workflowRun = {
    findUnique: async ({ where, ...args }: Row) => {
      const run = db.runs.find((item) => item.id === where.id);
      return run ? shapeRun(run, args) : null;
    },
    findFirst: async ({ where, ...args }: Row) => {
      const run = db.runs.find((item) => matches(item, where));
      return run ? shapeRun(run, args) : null;
    },
    findMany: async ({ where, take, ...args }: Row = {}) =>
      db.runs
        .filter((item) => matches(item, where))
        .slice(0, take ?? undefined)
        .map((run) => shapeRun(run, args)),
    count: async ({ where }: Row) =>
      db.runs.filter((item) => matches(item, where)).length,
    aggregate: async ({ where }: Row) => {
      const found = db.runs.filter((item) => matches(item, where));
      const sum = (key: string) =>
        found.reduce((total, item) => total + (item[key] ?? 0), 0);
      return {
        _sum: { tokensIn: sum('tokensIn'), tokensOut: sum('tokensOut') },
      };
    },
    create: async ({ data }: Row) => {
      const run = {
        id: id('run'),
        status: 'QUEUED',
        pending: [],
        seed: null,
        parentRunId: null,
        waitUntil: null,
        error: null,
        tokensIn: 0,
        tokensOut: 0,
        startedAt: tick(),
        finishedAt: null,
        ...data,
      };
      db.runs.push(run);
      return run;
    },
    createMany: async ({ data }: Row) => {
      for (const item of data) await workflowRun.create({ data: item });
      return { count: data.length };
    },
    update: async ({ where, data }: Row) =>
      apply(
        db.runs.find((item) => item.id === where.id)!,
        data,
      ),
    updateMany: async ({ where, data }: Row) => {
      const found = db.runs.filter((item) => matches(item, where));
      found.forEach((row) => apply(row, data));
      return { count: found.length };
    },
  };

  const workflowRunStep = {
    findMany: async ({ where }: Row = {}) =>
      db.steps
        .filter((item) => matches(item, where))
        .sort((a, b) => a.startedAt - b.startedAt),
    findFirst: async ({ where }: Row) =>
      db.steps.find((item) => matches(item, where)) ?? null,
    count: async ({ where }: Row) =>
      db.steps.filter((item) => matches(item, where)).length,
    create: async ({ data }: Row) => {
      const step = {
        id: id('step'),
        status: 'RUNNING',
        port: null,
        output: null,
        summary: null,
        error: null,
        attempt: 1,
        waitUntil: null,
        tokensIn: 0,
        tokensOut: 0,
        startedAt: tick(),
        finishedAt: null,
        ...data,
      };
      db.steps.push(step);
      return step;
    },
    update: async ({ where, data }: Row) =>
      apply(
        db.steps.find((item) => item.id === where.id)!,
        data,
      ),
    updateMany: async ({ where, data }: Row) => {
      const found = db.steps.filter((item) => matches(item, where));
      found.forEach((row) => apply(row, data));
      return { count: found.length };
    },
  };

  const workflow = {
    findFirst: async ({ where }: Row) =>
      db.workflows.find((item) => matches(item, where)) ?? null,
    findUnique: async ({ where }: Row) =>
      db.workflows.find((item) => item.id === where.id) ?? null,
    findMany: async ({ where }: Row = {}) =>
      db.workflows.filter((item) => matches(item, where)),
    update: async ({ where, data }: Row) =>
      apply(
        db.workflows.find((item) => item.id === where.id)!,
        data,
      ),
  };

  const client: any = {
    db,
    workflowRun,
    workflowRunStep,
    workflow,
    $transaction: async (work: any) =>
      Array.isArray(work) ? Promise.all(work) : work(client),
  };
  return client;
}
