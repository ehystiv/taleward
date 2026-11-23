import {
  isValidSystemId,
  slugify,
  validateConditions,
  validateFields,
  type DraftCondition,
  type DraftField,
} from './validation';

const field = (uid: string, key: string, role: DraftField['role'] = ''): DraftField => ({
  uid,
  key,
  label: key,
  type: 'number',
  role,
  group: '',
});

describe('validateFields', () => {
  it.each([
    ['valid fields', [field('1', 'hp', 'hp'), field('2', 'init', 'initiative')], undefined],
    ['empty key', [field('1', '')], 'emptyKey'],
    ['bad key', [field('1', 'a-b')], 'badKey'],
    ['duplicate key', [field('1', 'a'), field('1b', 'a')], 'duplicateKey'],
    ['duplicate role', [field('1', 'a', 'hp'), field('1b', 'b', 'hp')], 'duplicateRole'],
  ])('%s', (_name, fields, problem) => {
    const result = validateFields(fields);

    expect([...result.fields.values()][0]).toBe(problem);
    expect(result.blocked).toBe(problem !== undefined);
  });

  it('blocks a system without fields', () => {
    expect(validateFields([])).toMatchObject({ noFields: true, blocked: true });
  });
});

describe('isValidSystemId', () => {
  it.each([
    ['dnd5e', true],
    ['my_system-2', true],
    ['', false],
    ['has space', false],
    ['a.b', false],
  ])('%s -> %s', (id, valid) => {
    expect(isValidSystemId(id)).toBe(valid);
  });
});

const condition = (uid: string, key: string, label = 'Label'): DraftCondition => ({
  uid,
  key,
  label,
  color: 'amber',
  keyTouched: true,
});

describe('validateConditions', () => {
  it.each([
    ['valid', [condition('1', 'stunned'), condition('2', 'out-of_2')], undefined],
    ['empty label', [condition('1', 'a', '  ')], 'emptyLabel'],
    ['empty key', [condition('1', '')], 'emptyKey'],
    ['uppercase key', [condition('1', 'Stunned')], 'badKey'],
    ['custom prefix', [condition('1', 'custom:x')], 'badKey'],
    ['duplicate key', [condition('1', 'a'), condition('2', 'a')], 'duplicateKey'],
  ])('%s', (_name, conditions, problem) => {
    expect([...validateConditions(conditions).values()][0]).toBe(problem);
  });
});

describe('slugify', () => {
  it.each([
    ['Out of Breath!', 'out_of_breath'],
    ['  Café ', 'caf'],
    ['!!!', ''],
  ])('%s becomes %s', (text, expected) => {
    expect(slugify(text)).toBe(expected);
  });
});
