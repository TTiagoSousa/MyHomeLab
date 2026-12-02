import {
  chosenOption,
  cleanQuestionOptions,
  markChosen,
} from './questionOptions';

describe('cleanQuestionOptions', () => {
  it('sem opções, sem botões', () => {
    expect(cleanQuestionOptions(undefined)).toEqual({ options: null });
    expect(cleanQuestionOptions([])).toEqual({ options: null });
  });

  it('dá as letras por ordem e limpa o resto', () => {
    expect(
      cleanQuestionOptions([
        { label: ' Instalar a 26.3.77.6 ', action: 'reply', recommended: true },
        { label: 'Instalar a 26.11.7.10', action: 'install' },
        { label: 'Cancelar', action: 'outra' },
      ]),
    ).toEqual({
      options: [
        {
          key: 'A',
          label: 'Instalar a 26.3.77.6',
          action: 'reply',
          recommended: true,
        },
        {
          key: 'B',
          label: 'Instalar a 26.11.7.10',
          action: 'install',
          recommended: false,
        },
        { key: 'C', label: 'Cancelar', action: 'reply', recommended: false },
      ],
    });
  });

  it('recusa o que não se pode mostrar', () => {
    expect(
      cleanQuestionOptions([{ label: 'Só uma', action: 'reply' }]),
    ).toHaveProperty('error');
    expect(
      cleanQuestionOptions([
        { label: 'A', action: 'reply', recommended: true },
        { label: 'B', action: 'reply', recommended: true },
      ]),
    ).toHaveProperty('error');
    expect(
      cleanQuestionOptions([
        { label: 'A', action: 'install' },
        { label: 'B', action: 'install' },
      ]),
    ).toHaveProperty('error');
    expect(
      cleanQuestionOptions([{ label: '' }, { label: 'B' }]),
    ).toHaveProperty('error');
  });
});

describe('chosenOption', () => {
  const options = [
    { key: 'A', label: 'Instalar', action: 'install', recommended: true },
    { key: 'B', label: 'Cancelar', action: 'reply', recommended: false },
  ];

  it('lê a letra do comentário', () => {
    expect(chosenOption('A) Instalar', options)?.action).toBe('install');
    expect(chosenOption('B) Cancelar', options)?.key).toBe('B');
  });

  it('um comentário normal não é um botão', () => {
    expect(chosenOption('A ver se dá', options)).toBeNull();
    expect(chosenOption('C) Outra', options)).toBeNull();
    expect(chosenOption('A) Instalar', null)).toBeNull();
  });
});

describe('letras e escolha', () => {
  it('tira a letra que o agente pôs no texto', () => {
    const cleaned = cleanQuestionOptions([
      { label: 'A) Instalar a 26.3.77.6', action: 'reply' },
      { label: '(B) Estudar', action: 'reply' },
      { label: 'C - Cancelar', action: 'reply' },
      { label: 'Atualizar já', action: 'reply' },
    ]);
    expect(
      'options' in cleaned && cleaned.options?.map((o) => o.label),
    ).toEqual(['Instalar a 26.3.77.6', 'Estudar', 'Cancelar', 'Atualizar já']);
  });

  it('marca a escolhida', () => {
    const options = [
      { key: 'A', label: 'X', action: 'reply' as const, recommended: true },
      { key: 'B', label: 'Y', action: 'reply' as const, recommended: false },
    ];
    expect(markChosen(options, options[1]).map((o) => o.chosen)).toEqual([
      false,
      true,
    ]);
  });
});
