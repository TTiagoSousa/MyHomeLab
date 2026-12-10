import { trustIntent } from './trustIntent';

describe('trustIntent', () => {
  it.each([
    'faz tudo',
    'POdes fazer tudo',
    'entao faz tudo',
    'Podes fazer as coisas, escusas de aprovação',
    'faz sem perguntar',
    'não me perguntes, avança',
    'aprovo tudo',
    'go ahead and do everything',
  ])('"%s" dá carta branca', (message) => {
    expect(trustIntent(message)).toBe(true);
  });

  it.each([
    '',
    'aprovo o cartão do CT 129',
    'faz tudo mas pergunta antes de apagar',
    'faz tudo menos o backup',
    'só faz tudo depois de eu ver',
    'tem algum front end o pbs?',
    `faz tudo ${'e mais '.repeat(40)}`,
  ])('"%s" não dá', (message) => {
    expect(trustIntent(message)).toBe(false);
  });
});
