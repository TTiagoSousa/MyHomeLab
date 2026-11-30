import { notesPart } from './releaseNotes';

describe('as notas de uma release, por partes', () => {
  it('uma release curta vem inteira', () => {
    expect(notesPart('## 5.2.1\nCorrige o mapa.', '5.2.1', 1)).toBe(
      '## 5.2.1\nCorrige o mapa.',
    );
  });

  it('uma release longa diz como se lê o resto, até ao fim', () => {
    const text = 'a'.repeat(30_000) + 'b'.repeat(30_000) + 'c'.repeat(100);
    const first = notesPart(text, '5.2.0', 1);
    expect(first).toContain('version "5.2.0" e part 2, de 3');
    expect(notesPart(text, '5.2.0', 2)).toContain('part 3, de 3');
    const last = notesPart(text, '5.2.0', 3);
    expect(last).toBe('c'.repeat(100));
    expect(notesPart(text, '5.2.0', 4)).toMatch(/só tem 3 parte/);
  });
});
