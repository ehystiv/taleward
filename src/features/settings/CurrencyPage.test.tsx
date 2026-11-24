import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { useToastStore } from '../../components/toast-store';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithQuery } from '../../test/renderWithQuery';
import { CurrencyPage } from './CurrencyPage';

vi.mock('../../bindings');

async function renderPage() {
  installFakeCore();
  renderWithQuery(<CurrencyPage />);
  return screen.findByLabelText('Currency label');
}

const save = () => screen.getByRole('button', { name: 'Save' });

describe('CurrencyPage', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('saves the typed label, trimmed', async () => {
    const field = await renderPage();

    fireEvent.change(field, { target: { value: '  crowns ' } });
    fireEvent.click(save());

    await waitFor(() => expect(commands.setCurrency).toHaveBeenCalledWith('crowns'));
  });

  it('blocks Save when the label is empty', async () => {
    const field = await renderPage();

    fireEvent.change(field, { target: { value: '   ' } });

    expect(save()).toBeDisabled();
  });

  it('shows the core error as a toast', async () => {
    const field = await renderPage();
    vi.mocked(commands.setCurrency).mockRejectedValue({ kind: 'InvalidInput', detail: 'bad' });

    fireEvent.change(field, { target: { value: 'cr' } });
    fireEvent.click(save());

    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    expect(useToastStore.getState().toasts[0]?.tone).toBe('error');
  });
});
