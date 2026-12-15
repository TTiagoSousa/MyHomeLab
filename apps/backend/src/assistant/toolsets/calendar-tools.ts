import { CALENDAR_EVENT_COLOR_KEYS } from '@myhomelab/shared';
import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import {
  calendarCalendars,
  calendarCreate,
  calendarCreateCalendar,
  calendarDelete,
  calendarEvents,
  calendarFree,
  calendarTags,
  calendarUpdate,
  CalendarEventInput,
} from '../tools/manageCalendar';

const WHEN_PROPERTIES = {
  date: {
    type: 'string',
    description: 'O dia, AAAA-MM-DD (hora de Portugal).',
  },
  time: {
    type: 'string',
    description: 'A hora de início, HH:MM. Sem hora = dia inteiro.',
  },
  end_date: {
    type: 'string',
    description: 'O último dia (dia inteiro) ou o dia do fim, AAAA-MM-DD.',
  },
  end_time: {
    type: 'string',
    description: 'A hora do fim, HH:MM (omissão: 1 h depois).',
  },
  all_day: { type: 'boolean', description: 'true para dia inteiro.' },
  location: { type: 'string', description: 'O local.' },
  notes: { type: 'string', description: 'Notas.' },
  repeat: {
    type: 'string',
    description:
      'Repetição: diario, semanal, mensal, anual, nao (tira), ou uma RRULE (FREQ=WEEKLY;BYDAY=MO,WE).',
  },
  repeat_days: {
    type: 'array',
    items: { type: 'string', enum: ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] },
    description: 'No semanal, os dias.',
  },
  repeat_until: {
    type: 'string',
    description: 'Repete até este dia, AAAA-MM-DD.',
  },
  repeat_count: {
    type: 'integer',
    description: 'Repete este número de vezes.',
  },
  reminders: {
    type: 'array',
    items: { type: 'integer' },
    description:
      'Lembretes, minutos antes do início (até 5; 0 = na hora; [] tira todos).',
  },
  links: {
    type: 'array',
    items: { type: 'string' },
    description: 'Onde se trata (caminhos do site ou URLs).',
  },
  tags: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Etiquetas (até 20; substituem as que há). Usa as que já existem (calendar_tags) antes de inventar.',
  },
  color: {
    type: ['string', 'null'],
    enum: [...CALENDAR_EVENT_COLOR_KEYS, null],
    description: 'A cor do evento (null = a do calendário).',
  },
  tentative: { type: 'boolean', description: 'true = provisório.' },
  free: {
    type: 'boolean',
    description: 'true = aparece como livre (não ocupa a agenda).',
  },
  visibility: {
    type: 'string',
    enum: ['DEFAULT', 'PUBLIC', 'PRIVATE', 'CONFIDENTIAL'],
    description: 'Quem vê os pormenores nos calendários partilhados.',
  },
  attendees: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        email: { type: 'string' },
        name: { type: 'string' },
        optional: { type: 'boolean' },
      },
      required: ['email'],
    },
    description: 'Os convidados (substituem os que há).',
  },
  meet: {
    type: 'boolean',
    description:
      'Pede um Google Meet (só nos calendários sincronizados com o Google; o link aparece depois da sincronização).',
  },
  notify_guests: {
    type: 'boolean',
    description:
      'Manda os convites/atualizações por email aos convidados. Só quando ele pediu explicitamente para os avisar.',
  },
} as const;

const EVENT_SCHEMA = {
  type: 'string' as const,
  description: 'O id devolvido por calendar_events (ou o título).',
};

/** O Calendário do utilizador (página Calendário): calendários, eventos, repetições e lembretes. */
export function buildCalendarTools(context: AgentContext): AgentTool[] {
  return [
    {
      name: 'calendar_list',
      description:
        'Os calendários da página Calendário, com quantos eventos tem cada um e se estão sincronizados.',
      inputSchema: { type: 'object', properties: {} },
      handler: () => calendarCalendars(context),
    },
    {
      name: 'calendar_events',
      description:
        'Os eventos do Calendário num intervalo (as séries já repetidas), por ordem: título, quando, calendário, local, repetição e id. ' +
        'Por omissão de hoje até daqui a 7 dias — para "o que tenho hoje/esta semana".',
      inputSchema: {
        type: 'object',
        properties: {
          from: {
            type: 'string',
            description: 'O primeiro dia, AAAA-MM-DD (omissão: hoje).',
          },
          days: {
            type: 'integer',
            description: 'Quantos dias (omissão 7, máximo 400).',
          },
          calendar: {
            type: 'string',
            description: 'Só este calendário (nome ou parte dele).',
          },
          search: {
            type: 'string',
            description:
              'Procura no título, nas notas, no local e nas etiquetas.',
          },
          tag: { type: 'string', description: 'Só os com esta etiqueta.' },
        },
      },
      handler: (input: {
        from?: string;
        days?: number;
        calendar?: string;
        search?: string;
        tag?: string;
      }) => calendarEvents(context, input),
    },
    {
      name: 'calendar_tags',
      description: 'As etiquetas usadas nos eventos, com quantos tem cada uma.',
      inputSchema: { type: 'object', properties: {} },
      handler: () => calendarTags(context),
    },
    {
      name: 'calendar_free',
      description:
        'As horas livres (sem eventos que ocupem) para marcar algo: blocos com pelo menos `minutes` seguidos, dentro do horário de cada dia. Usa antes de propor uma hora.',
      inputSchema: {
        type: 'object',
        properties: {
          from: {
            type: 'string',
            description: 'O primeiro dia, AAAA-MM-DD (omissão: hoje).',
          },
          days: {
            type: 'integer',
            description: 'Quantos dias (omissão 5, máximo 31).',
          },
          minutes: {
            type: 'integer',
            description: 'Duração mínima em minutos (omissão 60).',
          },
          day_start: {
            type: 'integer',
            description: 'A hora a partir da qual conta (omissão 9).',
          },
          day_end: {
            type: 'integer',
            description: 'A hora até à qual conta (omissão 19).',
          },
        },
      },
      handler: (input: {
        from?: string;
        days?: number;
        minutes?: number;
        day_start?: number;
        day_end?: number;
      }) => calendarFree(context, input),
    },
    {
      name: 'calendar_create',
      description:
        'Cria um evento no Calendário (o calendário cria-se se não existir). Vê antes com calendar_events se já existe. ' +
        'Sem hora é de dia inteiro; com repeat repete-se. Se o calendário está sincronizado, aparece também no Google/Nextcloud.',
      inputSchema: {
        type: 'object',
        properties: {
          calendar: {
            type: 'string',
            description: 'Nome do calendário (ex.: Pessoal).',
          },
          title: { type: 'string', description: 'O título.' },
          ...WHEN_PROPERTIES,
        },
        required: ['calendar', 'title', 'date'],
      },
      handler: (
        input: CalendarEventInput & {
          calendar: string;
          title: string;
          date: string;
        },
      ) => calendarCreate(context, input),
    },
    {
      name: 'calendar_update',
      description:
        'Muda um evento do Calendário: só o que passares. Numa série, com occurrence_date muda só esse dia (o resto da série fica); sem ele muda a série toda — e mudar a data ou a repetição repõe os dias apagados e as ocorrências mudadas.',
      inputSchema: {
        type: 'object',
        properties: {
          event: EVENT_SCHEMA,
          calendar: {
            type: 'string',
            description: 'Passa para este calendário.',
          },
          title: { type: 'string' },
          occurrence_date: {
            type: 'string',
            description:
              'Numa série: o dia da ocorrência a mudar, AAAA-MM-DD (só essa).',
          },
          occurrence_time: {
            type: 'string',
            description:
              'A hora dessa ocorrência, HH:MM (omissão: a da série).',
          },
          ...WHEN_PROPERTIES,
        },
        required: ['event'],
      },
      handler: (
        input: CalendarEventInput & {
          event: string;
          occurrence_date?: string;
          occurrence_time?: string;
        },
      ) => calendarUpdate(context, input),
    },
    {
      name: 'calendar_delete',
      description:
        'Apaga um evento do Calendário. Numa série, com occurrence_date apaga só esse dia; sem ele apaga a série toda.',
      inputSchema: {
        type: 'object',
        properties: {
          event: EVENT_SCHEMA,
          occurrence_date: {
            type: 'string',
            description: 'O dia da ocorrência a apagar, AAAA-MM-DD.',
          },
          occurrence_time: {
            type: 'string',
            description:
              'A hora dessa ocorrência, HH:MM (omissão: a da série).',
          },
        },
        required: ['event'],
      },
      handler: (input: {
        event: string;
        occurrence_date?: string;
        occurrence_time?: string;
      }) => calendarDelete(context, input),
    },
    {
      name: 'calendar_create_calendar',
      description:
        'Cria um calendário (ou um sub-calendário de outro, com parent).',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          parent: { type: 'string', description: 'O calendário-mãe (nome).' },
          color: { type: 'string', description: 'Cor, ex.: #3b82f6.' },
        },
        required: ['name'],
      },
      handler: (input: { name: string; parent?: string; color?: string }) =>
        calendarCreateCalendar(context, input),
    },
  ];
}
