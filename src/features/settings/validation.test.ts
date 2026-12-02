import {
  isValidSystemId,
  slugify,
  validateConditions,
  validateFields,
  validateGroups,
  type DraftCondition,
  type DraftField,
  type DraftGroup,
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

// Draft inputs are text: min/max/default are what the user typed, a bool default is 'true' or 'false'.
const structured = (changes: Partial<DraftField>): DraftField => ({
  ...field('f1', 'brawn'),
  default: '',
  min: '',
  max: '',
  help: '',
  ...changes,
});

const group = (uid: string, label: string): DraftGroup => ({ uid, id: uid, label });

describe('validateGroups', () => {
  it.each([
    ['distinct labels', [group('a', 'Abilities'), group('b', 'Saves')], false],
    ['blank label', [group('a', '  ')], true],
    ['same label', [group('a', 'Saves'), group('b', 'Saves')], true],
    ['same label in another case', [group('a', 'Saves'), group('b', ' saves ')], true],
  ])('%s', (_name, groups, flagged) => {
    const problems = validateGroups(groups);

    expect(problems.has(groups.at(-1)!.uid)).toBe(flagged);
    expect(problems.has(groups[0]!.uid)).toBe(groups[0]!.label.trim() === '');
  });
});

describe('validateFields: structure of format v3', () => {
  const groups = [group('abilities', 'Abilities')];

  it.each([
    ['a field in no group', { group: '' }, false],
    ['a field in an existing group', { group: 'abilities' }, false],
    ['a field in a missing group', { group: 'saves' }, true],
    ['min and max on a number', { min: '1', max: '30' }, false],
    ['min and max on a modifier', { type: 'modifier', min: '-5', max: '10' }, false],
    ['only min', { min: '1' }, false],
    ['min equal to max', { min: '5', max: '5' }, false],
    ['a max beyond i32', { max: '2147483648' }, true],
    ['a min beyond i32', { min: '-2147483649' }, true],
    ['a max on the i32 bound', { max: '2147483647' }, false],
    ['min above max', { min: '20', max: '5' }, true],
    ['min on text', { type: 'text', min: '1' }, true],
    ['max on dice', { type: 'dice', max: '9' }, true],
    ['min on bool', { type: 'bool', min: '1' }, true],
    ['a number default', { default: '10' }, false],
    ['a number default that is not whole', { default: '1.5' }, true],
    ['a number default that is text', { default: 'strong' }, true],
    ['a number default below min', { min: '5', default: '4' }, true],
    ['a number default above max', { max: '30', default: '31' }, true],
    ['a number default on the bound', { min: '1', max: '30', default: '30' }, false],
    ['a modifier default', { type: 'modifier', default: '+2' }, false],
    ['a modifier default that is text', { type: 'modifier', default: 'two' }, true],
    ['a text default', { type: 'text', default: 'Common' }, false],
    ['a dice default', { type: 'dice', default: '2d6+3' }, false],
    ['a dice default that is not dice', { type: 'dice', default: '2 dice' }, true],
    ['a bool default', { type: 'bool', default: 'true' }, false],
    ['a bool default that is text', { type: 'bool', default: 'yes' }, true],
  ] as [string, Partial<DraftField>, boolean][])('%s', (_name, changes, flagged) => {
    const result = validateFields([structured(changes)], groups);

    expect(result.fields.has('f1')).toBe(flagged);
    expect(result.blocked).toBe(flagged);
  });
});

describe('validateFields: formulas', () => {
  it.each([
    ['a formula on a number', { formula: 'a + 1' }, false],
    ['a formula on a modifier', { type: 'modifier', formula: 'a + 1' }, false],
    ['a formula on text', { type: 'text', formula: 'a + 1' }, true],
    ['a formula on dice', { type: 'dice', formula: 'a + 1' }, true],
    ['a formula on a bool', { type: 'bool', formula: 'a + 1' }, true],
    ['a formula with a default', { formula: 'a + 1', default: '3' }, true],
    ['a formula with a min', { formula: 'a + 1', min: '1' }, true],
    ['a formula with a max', { formula: 'a + 1', max: '9' }, true],
    ['an empty formula with a default', { formula: '', default: '3' }, false],
  ] as [string, Partial<DraftField>, boolean][])('%s', (_name, changes, flagged) => {
    const result = validateFields([structured(changes)]);

    expect(result.fields.has('f1')).toBe(flagged);
    expect(result.blocked).toBe(flagged);
  });
});
