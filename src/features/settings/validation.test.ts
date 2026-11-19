import { isValidSystemId, validateFields, type DraftField } from './validation';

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
