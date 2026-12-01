import { isValidDice } from './dice';

describe('isValidDice', () => {
  it.each([
    ['2d6+3', true],
    ['d20', true],
    ['1d8 + 2d6 - 1', true],
    ['4', true],
    ['2d', false],
    ['abc', false],
    ['2d6+', false],
    ['', false],
  ])('%j is %s', (text, valid) => {
    expect(isValidDice(text)).toBe(valid);
  });
});
