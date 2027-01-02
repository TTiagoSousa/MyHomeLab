import { healthUpcoming } from './healthUpcoming';

const NOW = new Date('2027-01-10T10:00:00Z');

describe('healthUpcoming — boletim e exames', () => {
  it('só as doses marcadas (PLANNED) com data recomendada contam como próximas', () => {
    const items = healthUpcoming(
      {
        appointments: [],
        lenses: [],
        vaccines: [
          {
            id: 'a',
            name: 'Tétano',
            status: 'PLANNED',
            dueDate: new Date('2027-02-01'),
          },
          {
            id: 'b',
            name: 'Gripe',
            status: 'TAKEN',
            dueDate: new Date('2027-02-01'),
          },
          { id: 'c', name: 'HPV', status: 'PLANNED', dueDate: null },
        ],
      },
      NOW,
    );
    expect(items.map((item) => item.id)).toEqual(['a']);
    expect(items[0]).toMatchObject({ kind: 'VACCINE', date: '2027-02-01' });
  });

  it('um exame marcado aparece com a hora; um pedido, não', () => {
    const items = healthUpcoming(
      {
        appointments: [],
        lenses: [],
        vaccines: [],
        exams: [
          {
            id: 'x',
            title: 'RX joelho',
            status: 'SCHEDULED',
            scheduledAt: new Date('2027-01-12T09:30:00Z'),
          },
          { id: 'y', title: 'Eco', status: 'REQUESTED', scheduledAt: null },
        ],
      },
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'EXAM',
      id: 'x',
      date: '2027-01-12',
    });
  });
});
