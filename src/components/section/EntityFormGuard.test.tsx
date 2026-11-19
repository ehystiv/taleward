import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

async function openDirtyForm() {
  installFakeCore();
  const { router } = await renderWithProviders('/campaign/notes');
  await screen.findByRole('heading', { name: 'Notes' });
  fireEvent.click(screen.getByRole('button', { name: 'New note' }));
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Half written' } });
  fireEvent.click(screen.getByRole('link', { name: /Places/, hidden: true }));
  const dialog = await screen.findByRole('alertdialog');
  return { router, dialog };
}

describe('unsaved form navigation guard', () => {
  it('stays on the form when the user keeps editing', async () => {
    const { router, dialog } = await openDirtyForm();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText(/^Name/)).toHaveValue('Half written');
    expect(router.state.location.pathname).toBe('/campaign/notes');
  });

  it('navigates away when the user discards', async () => {
    const { router, dialog } = await openDirtyForm();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/places'));
  });
});
