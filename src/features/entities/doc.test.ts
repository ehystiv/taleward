import type { Doc } from '../../bindings';
import { docToText } from './doc';

describe('docToText', () => {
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
