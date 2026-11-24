import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { pasteText } from '../../test/editor';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const pad = () => screen.getByRole('textbox', { name: 'Scratchpad' });
const status = () => within(screen.getByRole('tabpanel')).getByRole('status');
const write = (text: string) => pasteText(pad(), text);
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

async function renderPad() {
  const core = installFakeCore();
  const view = await renderWithProviders('/campaign/idea');
  await screen.findByRole('textbox', { name: 'Scratchpad' });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return { core, ...view };
}

describe('scratchpad', () => {
  afterEach(() => vi.useRealTimers());

  it('saves once, after typing pauses', async () => {
    await renderPad();

    write('The tide stopped.');
    write(' Nobody asks.');
    expect(commands.setScratchpad).not.toHaveBeenCalled();
    wait(600);

    await waitFor(() => expect(commands.setScratchpad).toHaveBeenCalledTimes(1));
    expect(status()).toHaveTextContent('Saved');
  });

  it('saves pending text when the tab changes', async () => {
    await renderPad();

    write('Quick note');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Guided path' }));

    await waitFor(() => expect(commands.setScratchpad).toHaveBeenCalledTimes(1));
  });

  it('keeps the text after a failed save and retries on the next edit', async () => {
    const { core } = await renderPad();
    vi.mocked(commands.setScratchpad).mockRejectedValueOnce({ kind: 'Io', detail: 'disk full' });

    write('First line.');
    wait(600);
    expect(await screen.findByText('Something went wrong: disk full')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Not saved');
    expect(pad()).toHaveTextContent('First line.');

    write(' Second line.');
    wait(600);

    await waitFor(() => expect(status()).toHaveTextContent('Saved'));
    expect(JSON.stringify(core.scratchpad)).toContain('Second line.');
  });

  it('does not replace the text being typed when the pad is refetched', async () => {
    const { router } = await renderPad();

    write('Typed locally');
    await router.options.context.queryClient.invalidateQueries({ queryKey: ['scratchpad'] });

    expect(pad()).toHaveTextContent('Typed locally');
  });
});
