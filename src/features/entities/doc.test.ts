import type { Doc } from '../../bindings';
import { docToText, textToDoc } from './doc';

describe('textToDoc', () => {
  it('makes one paragraph per line, keeping empty lines', () => {
    expect(textToDoc('First\n\nThird')).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Third' }] },
      ],
    });
  });

  it('accepts Windows line endings', () => {
    expect(docToText(textToDoc('a\r\nb'))).toBe('a\nb');
  });
});

describe('docToText', () => {
  it.each(['', 'one line', 'one\ntwo\nthree', 'a\n\nb\n'])('round-trips %j', (text) => {
    expect(docToText(textToDoc(text))).toBe(text);
  });

  it.each<[string, Doc | null | undefined, string]>([
    ['a missing document', null, ''],
    ['an undefined document', undefined, ''],
    [
      'nested blocks and hard breaks',
      {
        type: 'doc',
        content: [
          { type: 'heading', content: [{ type: 'text', text: 'Title' }] },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'a' },
              { type: 'hardBreak' },
              { type: 'text', text: 'b' },
            ],
          },
        ],
      },
      'Title\na\nb',
    ],
  ])('reads %s', (_name, doc, expected) => {
    expect(docToText(doc)).toBe(expected);
  });
});
