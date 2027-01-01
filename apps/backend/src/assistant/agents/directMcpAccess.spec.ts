import { AppAccessLevel } from 'src/generated/prisma/client/client';
import {
  directAllowedTools,
  directMcpMode,
  isDestructiveMcpTool,
} from './directMcpAccess';
import { GOOGLE_MCP_APPS } from 'src/connected-account/google/googleMcp.client';

const tools = [
  { name: 'list_trips', read: true },
  { name: 'update_trip', read: false },
  { name: 'delete_trip', read: false },
  { name: 'get_env_values', read: true },
];
const isRead = (tool: { name: string; read: boolean }) => tool.read;

describe('os MCP diretos', () => {
  it('as permissões dele mandam: sem leitura não liga, sem escrita só lê', () => {
    const { WRITE, READ, NONE } = AppAccessLevel;
    expect(directMcpMode('trek', [], WRITE, true)).toBe('write');
    expect(directMcpMode('trek', ['trek.read'], WRITE, true)).toBe('none');
    expect(directMcpMode('trek', ['trek.write'], WRITE, true)).toBe('read');
    expect(directMcpMode('trek', [], READ, true)).toBe('read');
    expect(directMcpMode('trek', [], WRITE, false)).toBe('read');
    expect(directMcpMode('trek', [], NONE, true)).toBe('none');
  });

  it('lista explícita, nunca *, e nunca apagar', () => {
    const write = directAllowedTools('trek', tools, 'write', isRead);
    expect(write).toEqual([
      'mcp__trek__list_trips',
      'mcp__trek__update_trip',
      'mcp__trek__get_env_values',
    ]);
    expect(write.some((tool) => tool.includes('*'))).toBe(false);
    expect(directAllowedTools('trek', tools, 'read', isRead)).toEqual([
      'mcp__trek__list_trips',
      'mcp__trek__get_env_values',
    ]);
    expect(
      directAllowedTools(
        'coolify',
        tools,
        'write',
        isRead,
        new Set(['get_env_values']),
      ),
    ).not.toContain('mcp__coolify__get_env_values');
    expect(directAllowedTools('trek', tools, 'none', isRead)).toEqual([]);
  });

  it('com "Pode apagar" entram as de apagar, mas só no modo de escrita', () => {
    const none = new Set<string>();
    expect(
      directAllowedTools('gcp', tools, 'write', isRead, none, true),
    ).toContain('mcp__gcp__delete_trip');
    expect(
      directAllowedTools('gcp', tools, 'read', isRead, none, true),
    ).not.toContain('mcp__gcp__delete_trip');
  });

  it('enviar, reencaminhar, responder, lixo e apagar contam como destrutivas', () => {
    for (const name of [
      'send_message',
      'forward',
      'reply',
      'trash_thread',
      'delete_draft',
      'restore_backup',
    ]) {
      expect(isDestructiveMcpTool(name)).toBe(true);
    }
    expect(isDestructiveMcpTool('create_draft')).toBe(false);
  });

  it('também em camelCase, com hífenes ou pontos', () => {
    for (const name of [
      'deleteTrip',
      'send-email',
      'Trips.Remove',
      'HTTPDelete',
      'cancelBooking',
      'bookHotel',
    ]) {
      expect(isDestructiveMcpTool(name)).toBe(true);
    }
    for (const name of ['searchFlights', 'getTrip', 'list-hotels']) {
      expect(isDestructiveMcpTool(name)).toBe(false);
    }
  });

  it('o Gmail não deixa enviar nem apagar, e o Drive, o Sheets e o Docs só leem', () => {
    const gmail = GOOGLE_MCP_APPS.GMAIL!.servers[0];
    for (const tool of [...gmail.readTools, ...gmail.writeTools]) {
      expect(isDestructiveMcpTool(tool)).toBe(false);
    }
    for (const server of GOOGLE_MCP_APPS.GOOGLE_DRIVE!.servers) {
      expect(server.writeTools).toEqual([]);
    }
  });
});
