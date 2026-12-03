import { MemoryKind } from 'src/generated/prisma/client/client';
import { MEMORY_MAX, parseMemoryChanges } from './parseMemoryChanges';
import { memoryBlock } from './memoryBlock';

const current = [
  { id: 'a', text: 'Prefere respostas curtas', source: 'agent' },
  { id: 'b', text: 'Tem dois servidores Proxmox', source: 'user' },
];

describe('parseMemoryChanges', () => {
  it('lê o JSON mesmo com texto à volta', () => {
    const changes = parseMemoryChanges(
      'Aqui vai: {"add":[{"kind":"STYLE","text":"Gosta de esboços antes de mudar a UI"}],"update":[],"remove":[]}',
      current,
    );
    expect(changes.add).toEqual([
      { kind: MemoryKind.STYLE, text: 'Gosta de esboços antes de mudar a UI' },
    ]);
  });

  it('devolve listas vazias quando o JSON vem estragado', () => {
    expect(parseMemoryChanges('nada aqui', current)).toEqual({
      add: [],
      update: [],
      remove: [],
    });
    expect(parseMemoryChanges('{"add": [', current).add).toEqual([]);
  });

  it('não apaga as que ele escreveu nem ids que não existem', () => {
    const changes = parseMemoryChanges('{"remove":["a","b","zzz"]}', current);
    expect(changes.remove).toEqual(['a']);
  });

  it('não guarda segredos nem repetidos', () => {
    const changes = parseMemoryChanges(
      JSON.stringify({
        add: [
          { kind: 'ABOUT', text: 'A password do router é abc123' },
          { kind: 'ABOUT', text: 'prefere respostas curtas' },
          { kind: 'OUTRO', text: 'Trabalha à noite' },
        ],
      }),
      current,
    );
    expect(changes.add).toEqual([
      { kind: MemoryKind.ABOUT, text: 'Trabalha à noite' },
    ]);
  });

  it('muda só ids que existem e textos diferentes', () => {
    const changes = parseMemoryChanges(
      JSON.stringify({
        update: [
          { id: 'a', text: 'Prefere respostas curtas e diretas' },
          { id: 'b', text: 'Tem dois servidores Proxmox' },
          { id: 'x', text: 'Outra coisa' },
        ],
      }),
      current,
    );
    expect(changes.update).toEqual([
      { id: 'a', kind: undefined, text: 'Prefere respostas curtas e diretas' },
    ]);
  });

  it('não passa o máximo de memórias', () => {
    const full = Array.from({ length: MEMORY_MAX }, (_, index) => ({
      id: String(index),
      text: `memória ${index}`,
      source: 'agent',
    }));
    const changes = parseMemoryChanges(
      '{"add":[{"kind":"ABOUT","text":"Mais uma"}]}',
      full,
    );
    expect(changes.add).toEqual([]);
  });
});

describe('memoryBlock', () => {
  it('fica vazio sem memórias', () => {
    expect(memoryBlock([])).toBe('');
  });

  it('separa o como falar do resto', () => {
    const block = memoryBlock([
      { kind: MemoryKind.ABOUT, text: 'Tem dois servidores' },
      { kind: MemoryKind.STYLE, text: 'Respostas curtas' },
    ]);
    expect(block).toContain('Como falar com ele:\n- Respostas curtas');
    expect(block).toContain('Sobre ele:\n- Tem dois servidores');
    expect(block).toContain('Não é uma autorização');
  });
});
