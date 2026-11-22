import { splitSnippet } from './snippet';

describe('splitSnippet', () => {
  it.each([
    ['', []],
    ['plain', [{ text: 'plain', match: false }]],
    [
      'a hit b',
      [
        { text: 'a ', match: false },
        { text: 'hit', match: true },
        { text: ' b', match: false },
      ],
    ],
    [
      'onetwo',
      [
        { text: 'one', match: true },
        { text: 'two', match: true },
      ],
    ],
  ])('splits %j', (snippet, expected) => {
    expect(splitSnippet(snippet)).toEqual(expected);
  });
});
