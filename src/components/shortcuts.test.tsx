import { fireEvent, screen, waitFor } from '@testing-library/react';
import { noteBuilder } from '../test/builders';
import { installFakeCore } from '../test/fakeCore';
import { renderWithProviders } from '../test/renderWithProviders';

vi.mock('../bindings');

const keyDown = (init: KeyboardEventInit, target: Element = document.body) =>
  fireEvent.keyDown(target, init);

async function renderNotes() {
  installFakeCore({ entities: [noteBuilder({ name: 'Smuggler tunnels' })] });
  const view = await renderWithProviders('/campaign/notes');
  await screen.findByRole('button', { name: 'Smuggler tunnels' });
  return view;
}

describe('section navigation', () => {
  it.each([
    ['Digit1', '/campaign'],
    ['Digit2', '/campaign/quests'],
    ['Digit4', '/campaign/npcs'],
    ['Digit0', '/campaign/rules'],
  ])('Ctrl+%s opens %s', async (code, path) => {
    const { router } = await renderNotes();

    keyDown({ code, key: 'x', ctrlKey: true });

    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  });

  it.each([
    ['without Ctrl', { code: 'Digit1' }],
    ['with Ctrl+Shift', { code: 'Digit1', ctrlKey: true, shiftKey: true }],
    ['with Ctrl+Alt', { code: 'Digit1', ctrlKey: true, altKey: true }],
    ['repeated', { code: 'Digit1', ctrlKey: true, repeat: true }],
  ])('does nothing %s', async (_name, init) => {
    const { router } = await renderNotes();
    const navigate = vi.spyOn(router, 'navigate');

    keyDown(init);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('does nothing while typing', async () => {
    const { router } = await renderNotes();
    const navigate = vi.spyOn(router, 'navigate');

    keyDown({ code: 'Digit1', ctrlKey: true }, screen.getByRole('searchbox'));

    expect(navigate).not.toHaveBeenCalled();
  });

  it('does nothing while a dialog is open', async () => {
    const { router } = await renderNotes();
    fireEvent.click(screen.getByRole('button', { name: 'New note' }));
    await screen.findByRole('dialog');
    const navigate = vi.spyOn(router, 'navigate');

    keyDown({ code: 'Digit1', ctrlKey: true });

    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('section keys', () => {
  it('N opens the new entry form', async () => {
    await renderNotes();

    keyDown({ key: 'n' });

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('/ focuses the section search', async () => {
    await renderNotes();

    const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(event.defaultPrevented).toBe(true);
  });

  it.each([
    ['with Ctrl', { key: 'n', ctrlKey: true }],
    ['with Alt', { key: 'n', altKey: true }],
    ['repeated', { key: 'n', repeat: true }],
  ])('N %s does nothing', async (_name, init) => {
    await renderNotes();

    keyDown(init);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('N typed in the search field does nothing', async () => {
    await renderNotes();

    keyDown({ key: 'n' }, screen.getByRole('searchbox'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('N does nothing while another dialog is open', async () => {
    await renderNotes();
    fireEvent.click(screen.getByRole('button', { name: 'Smuggler tunnels' }));
    await screen.findByRole('dialog');

    keyDown({ key: 'n' });

    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('N does nothing on a screen without the new entry button', async () => {
    installFakeCore();
    await renderWithProviders('/campaign');
    await screen.findByRole('navigation', { name: 'Sections' });

    keyDown({ key: 'n' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
