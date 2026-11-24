import { historyShortcut } from './historyShortcut';

const press = (init: KeyboardEventInit, target: HTMLElement = document.body) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, ...init });
  Object.defineProperty(event, 'target', { value: target });
  return historyShortcut(event);
};

const inside = (tag: string, attributes: Record<string, string> = {}) => {
  const element = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  document.body.append(element);
  return element;
};

afterEach(() => document.body.replaceChildren());

describe('historyShortcut', () => {
  it.each([
    ['Ctrl+Z', { key: 'z', ctrlKey: true }, 'undo'],
    ['Cmd+Z', { key: 'z', metaKey: true }, 'undo'],
    ['Ctrl+Shift+Z', { key: 'Z', ctrlKey: true, shiftKey: true }, 'redo'],
    ['Cmd+Shift+Z', { key: 'Z', metaKey: true, shiftKey: true }, 'redo'],
    ['Ctrl+Y', { key: 'y', ctrlKey: true }, 'redo'],
  ])('%s asks for %s', (_name, init, expected) => {
    expect(press(init)).toBe(expected);
  });

  it.each([
    ['Z alone', { key: 'z' }],
    ['Ctrl+Alt+Z', { key: 'z', ctrlKey: true, altKey: true }],
    ['Ctrl+Shift+Y', { key: 'y', ctrlKey: true, shiftKey: true }],
    ['Cmd+Y', { key: 'y', metaKey: true }],
    ['Ctrl+X', { key: 'x', ctrlKey: true }],
  ])('ignores %s', (_name, init) => {
    expect(press(init)).toBeNull();
  });

  it.each([
    ['input', 'input', {}],
    ['textarea', 'textarea', {}],
    ['select', 'select', {}],
    ['editable text', 'div', { contenteditable: 'true' }],
  ])('leaves the key to a focused %s', (_name, tag, attributes) => {
    expect(press({ key: 'z', ctrlKey: true }, inside(tag, attributes))).toBeNull();
  });

  it.each(['range', 'checkbox', 'radio'])('works with the focus on a %s input', (type) => {
    expect(press({ key: 'z', ctrlKey: true }, inside('input', { type }))).toBe('undo');
  });

  it('works while only a map tool panel is open', () => {
    const wrapper = inside('div', { 'data-radix-popper-content-wrapper': '' });
    const panel = inside('div', { role: 'dialog', 'data-tool-panel': '' });
    wrapper.append(panel);

    expect(press({ key: 'z', ctrlKey: true })).toBe('undo');
  });

  it('works from a read-only editable region', () => {
    const target = inside('div', { contenteditable: 'false' });

    expect(press({ key: 'z', ctrlKey: true }, target)).toBe('undo');
  });

  it.each([
    ['dialog', { role: 'dialog' }],
    ['alert dialog', { role: 'alertdialog' }],
    ['menu', { role: 'menu' }],
    ['popover', { 'data-radix-popper-content-wrapper': '' }],
  ])('does nothing while a %s is open', (_name, attributes) => {
    inside('div', attributes);

    expect(press({ key: 'z', ctrlKey: true })).toBeNull();
  });
});
