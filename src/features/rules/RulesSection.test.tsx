import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { ruleBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

async function renderRules(entities: ReturnType<typeof ruleBuilder>[] = []) {
  installFakeCore({ entities });
  await renderWithProviders('/campaign/rules');
  await screen.findByRole('heading', { name: 'Rules' });
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('rules section', () => {
  it('shows the empty message when there are no rules', async () => {
    await renderRules();

    expect(await screen.findByText('No house rules yet.')).toBeInTheDocument();
  });

  it('creates and edits a rule', async () => {
    await renderRules();

    click('New rule');
    type(/^Name/, 'Flanking');
    click('Save');
    await screen.findByRole('button', { name: 'Flanking' });
    expect(vi.mocked(commands.createEntity).mock.lastCall![0]).toMatchObject({
      name: 'Flanking',
      data: { type: 'rule' },
    });

    click('Edit Flanking');
    await screen.findByRole('dialog', { name: 'Edit rule' });
    type(/^Name/, 'Flanking v2');
    click('Save');
    await waitFor(() =>
      expect(vi.mocked(commands.updateEntity).mock.lastCall![1].name).toBe('Flanking v2'),
    );
  });

  it('lists existing rules', async () => {
    await renderRules([ruleBuilder({ name: 'Flanking' })]);

    expect(await screen.findByRole('button', { name: 'Flanking' })).toBeInTheDocument();
  });
});
