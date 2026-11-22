import { questBuilder } from '../../test/builders';
import { parseXp, progressOf, questDataOf } from './questData';

describe('parseXp', () => {
  it.each([
    ['', true, null],
    ['  ', true, null],
    ['450', true, 450],
    [' 0 ', true, 0],
    ['-1', false, null],
    ['1.5', false, null],
    ['abc', false, null],
  ])('reads "%s" as ok=%s value=%s', (text, ok, value) => {
    expect(parseXp(text)).toEqual({ ok, value });
  });
});

describe('progressOf', () => {
  it('counts the done objectives out of all of them', () => {
    const { data } = questBuilder({
      objectives: [
        { id: 'a', text: 'A', done: true },
        { id: 'b', text: 'B', done: false },
      ],
    });

    expect(progressOf(questDataOf(data))).toEqual({ done: 1, total: 2 });
  });
});
