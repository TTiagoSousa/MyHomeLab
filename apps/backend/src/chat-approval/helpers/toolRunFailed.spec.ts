import { toolRunFailed } from './toolRunFailed';

describe('toolRunFailed', () => {
  it('takes only the fixed failure form as a failure', () => {
    expect(toolRunFailed('Não deu: o servidor não respondeu')).toBe(true);
    expect(toolRunFailed('Não há nada a apagar: já estava limpo.')).toBe(false);
    expect(toolRunFailed('Apagado. Não deu para ver o tamanho.')).toBe(false);
  });
});
