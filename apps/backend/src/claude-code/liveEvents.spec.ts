import { liveEventsOf, resultText } from './liveEvents';

describe('liveEventsOf', () => {
  it('lê o começo e os pedaços do texto', () => {
    expect(
      liveEventsOf({
        type: 'stream_event',
        event: { type: 'content_block_start', content_block: { type: 'text' } },
      }),
    ).toEqual([{ type: 'text_start' }]);
    expect(
      liveEventsOf({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'Olá' },
        },
      }),
    ).toEqual([{ type: 'text', delta: 'Olá' }]);
  });

  it('ignora os pedaços do pensamento e das ferramentas', () => {
    expect(
      liveEventsOf({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'input_json_delta' },
        },
      }),
    ).toEqual([]);
  });

  it('lê o resultado de uma ferramenta', () => {
    expect(
      liveEventsOf({
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 't1',
              content: [{ type: 'text', text: 'B' }],
              is_error: false,
            },
          ],
        },
      }),
    ).toEqual([{ type: 'tool_result', id: 't1', output: 'B', isError: false }]);
  });

  it('lê o eco de uma mensagem dele', () => {
    expect(
      liveEventsOf({
        type: 'user',
        isReplay: true,
        message: { content: 'para já' },
      }),
    ).toEqual([{ type: 'user_seen', text: 'para já' }]);
  });
});

describe('resultText', () => {
  it('junta os blocos de texto', () => {
    expect(
      resultText([
        { type: 'text', text: 'a' },
        { type: 'image' },
        { type: 'text', text: 'b' },
      ]),
    ).toBe('a\n[imagem]\nb');
  });
});
