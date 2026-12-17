import { decodeEntities } from './decodeEntities';

describe('decodeEntities', () => {
  it('troca as entidades numéricas e com nome', () => {
    expect(
      decodeEntities('I&#39;m &amp; &quot;ok&quot; &#x2019; &lt;b&gt;'),
    ).toBe('I\'m & "ok" ’ <b>');
  });

  it('deixa o que não conhece', () => {
    expect(decodeEntities('&foo; & 5 &#0;')).toBe('&foo; & 5 &#0;');
  });
});
