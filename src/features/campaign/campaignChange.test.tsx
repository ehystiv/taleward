import { I18nProvider } from '@lingui/react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { i18n } from '../../app/i18n';
import { campaignFixture } from '../../test/fixtures';
import { pasteText } from '../../test/editor';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { BattleNotes } from '../maps/combat/BattleNotes';
import { useCloseCampaign, useOpenCampaign } from './api';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => {}) }));

const pad = () => screen.getByRole('textbox', { name: 'Scratchpad' });
const closeButton = () => screen.getByRole('button', { name: 'Switch campaign' });
const order = (fn: unknown) => vi.mocked(fn as () => void).mock.invocationCallOrder;

/** What the start page does for the GM: opens another campaign with the same query client. */
function OpenAgain() {
  const open = useOpenCampaign();
  return <button onClick={() => open.mutate('/campaigns/b')}>Open B</button>;
}

function mountAlongside(queryClient: QueryClient, ui: React.ReactNode) {
  render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </I18nProvider>,
  );
}

async function renderIdea(tab: 'Scratchpad' | 'Guided path' = 'Scratchpad') {
  const core = installFakeCore();
  vi.mocked(commands.closeCampaign).mockResolvedValue(null);
  vi.mocked(commands.openCampaign).mockResolvedValue({ ...campaignFixture, id: 'b' });
  const view = await renderWithProviders('/campaign/idea');
  if (tab === 'Guided path') {
    fireEvent.mouseDown(await screen.findByRole('tab', { name: tab }));
    await screen.findByRole('list', { name: 'Steps' });
  } else {
    await screen.findByRole('textbox', { name: 'Scratchpad' });
  }
  vi.useFakeTimers({ shouldAdvanceTime: true });
  return { core, ...view, queryClient: view.router.options.context.queryClient };
}

/** Closes campaign A, then opens an empty campaign B on the same page. */
async function switchToEmptyCampaign(
  core: Awaited<ReturnType<typeof renderIdea>>['core'],
  view: Awaited<ReturnType<typeof renderIdea>>,
) {
  fireEvent.click(closeButton());
  await waitFor(() => expect(commands.closeCampaign).toHaveBeenCalled());
  core.scratchpad = null;
  core.guided = installFakeCore().guided;
  mountAlongside(view.queryClient, <OpenAgain />);
  fireEvent.click(screen.getByRole('button', { name: 'Open B' }));
  await waitFor(() => expect(commands.openCampaign).toHaveBeenCalled());
  await act(() => view.router.navigate({ to: '/campaign/idea' }));
}

describe('leaving a campaign', () => {
  afterEach(() => vi.useRealTimers());

  it('saves the pending scratchpad text before closing the core', async () => {
    await renderIdea();
    pasteText(pad(), 'Pending words');

    fireEvent.click(closeButton());

    await waitFor(() => expect(commands.closeCampaign).toHaveBeenCalled());
    expect(order(commands.setScratchpad)[0]).toBeLessThan(order(commands.closeCampaign)[0]!);
  });

  it('waits for a save in flight and the newer text behind it', async () => {
    await renderIdea();
    let finishFirst = () => {};
    vi.mocked(commands.setScratchpad).mockImplementationOnce(
      () => new Promise((resolve) => (finishFirst = () => resolve(null))),
    );
    pasteText(pad(), 'First');
    act(() => vi.advanceTimersByTime(600));
    await waitFor(() => expect(commands.setScratchpad).toHaveBeenCalledTimes(1));
    pasteText(pad(), ' and newer');

    fireEvent.click(closeButton());
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(commands.closeCampaign).not.toHaveBeenCalled();
    finishFirst();

    await waitFor(() => expect(commands.closeCampaign).toHaveBeenCalled());
    expect(commands.setScratchpad).toHaveBeenCalledTimes(2);
    expect(order(commands.setScratchpad)[1]).toBeLessThan(order(commands.closeCampaign)[0]!);
  });

  it('saves the pending guided step before closing the core', async () => {
    await renderIdea('Guided path');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Gullhaven' } });

    fireEvent.click(closeButton());

    await waitFor(() => expect(commands.closeCampaign).toHaveBeenCalled());
    expect(order(commands.saveGuidedStep)[0]).toBeLessThan(order(commands.closeCampaign)[0]!);
  });

  it('stays open and keeps the text when a save fails', async () => {
    await renderIdea();
    vi.mocked(commands.setScratchpad).mockRejectedValue({ kind: 'Io', detail: 'disk full' });
    pasteText(pad(), 'Precious words');

    fireEvent.click(closeButton());

    expect(await screen.findByText('Something went wrong: disk full')).toBeInTheDocument();
    await waitFor(() => expect(pad()).toHaveTextContent('Precious words'));
    expect(commands.closeCampaign).not.toHaveBeenCalled();
  });
});

function CampaignControls() {
  const close = useCloseCampaign();
  const open = useOpenCampaign();
  return (
    <>
      <button onClick={() => close.mutate()}>Close now</button>
      <button onClick={() => open.mutate('/campaigns/b')}>Open now</button>
    </>
  );
}

describe('campaign changes behind a battle notes save', () => {
  it.each([
    ['Close now', 'closeCampaign'],
    ['Open now', 'openCampaign'],
  ] as const)('%s waits for the save in flight', async (button, command) => {
    const core = installFakeCore({ battleNotes: { m1: '' } });
    vi.mocked(commands.closeCampaign).mockResolvedValue(null);
    vi.mocked(commands.openCampaign).mockResolvedValue(campaignFixture);
    let finishSave = () => {};
    vi.mocked(commands.setBattleNotes).mockImplementationOnce(
      (mapId, text) =>
        new Promise((resolve) => {
          finishSave = () => {
            core.battleNotes[mapId] = text;
            resolve(null);
          };
        }),
    );
    const view = await renderWithProviders('/campaign');
    const { queryClient } = view.router.options.context;
    const notes = render(
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>
          <BattleNotes mapId="m1" textareaRef={null} />
        </QueryClientProvider>
      </I18nProvider>,
    );
    mountAlongside(queryClient, <CampaignControls />);
    fireEvent.change(await screen.findByLabelText('Battle notes'), { target: { value: 'Run' } });
    notes.unmount();
    await waitFor(() => expect(commands.setBattleNotes).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: button }));
    // Both the save and the campaign change are pending: the second waits in the scope.
    await waitFor(() => expect(queryClient.isMutating()).toBe(2));
    expect(commands[command]).not.toHaveBeenCalled();
    finishSave();

    await waitFor(() => expect(commands[command]).toHaveBeenCalled());
    expect(core.battleNotes.m1).toBe('Run');
  });
});

describe('opening another campaign', () => {
  afterEach(() => vi.useRealTimers());

  it('does not show or save the previous scratchpad', async () => {
    const view = await renderIdea();
    pasteText(pad(), 'Alpha secrets');
    await switchToEmptyCampaign(view.core, view);

    await waitFor(() => expect(pad()).toBeInTheDocument());
    expect(pad()).not.toHaveTextContent('Alpha');
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(view.core.scratchpad).toBeNull();
  });

  it('does not show or save the previous guided step', async () => {
    const view = await renderIdea('Guided path');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Alpha town' } });
    await switchToEmptyCampaign(view.core, view);
    fireEvent.mouseDown(await screen.findByRole('tab', { name: 'Guided path' }));

    expect(await screen.findByLabelText('Name')).toHaveValue('');
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(vi.mocked(commands.saveGuidedStep).mock.calls.at(-1)?.[0]).toMatchObject({
      name: 'Alpha town',
    });
    expect(view.core.guided[0]).toMatchObject({ name: '' });
  });

  it('keeps app-wide queries and drops campaign ones', async () => {
    const view = await renderIdea();
    view.queryClient.setQueryData(['systems'], ['kept']);
    view.queryClient.setQueryData(['system', 'generic'], 'kept');
    view.queryClient.setQueryData(['entities', 'note'], ['dropped']);
    fireEvent.click(closeButton());
    await waitFor(() => expect(commands.closeCampaign).toHaveBeenCalled());
    mountAlongside(view.queryClient, <OpenAgain />);

    fireEvent.click(screen.getByRole('button', { name: 'Open B' }));

    await waitFor(() =>
      expect(view.queryClient.getQueryData(['entities', 'note'])).toBeUndefined(),
    );
    expect(view.queryClient.getQueryData(['systems'])).toEqual(['kept']);
    expect(view.queryClient.getQueryData(['system', 'generic'])).toBe('kept');
  });
});
