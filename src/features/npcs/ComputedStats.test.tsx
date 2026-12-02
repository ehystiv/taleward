import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { computedField, fieldBuilder, groupedSystemBuilder, npcBuilder } from '../../test/builders';
import { installFakeCore, type PreviewStats } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const system = groupedSystemBuilder(
  [],
  [
    fieldBuilder('brawn', { label: 'Brawn' }),
    computedField('bonus', 'brawn - 10', { label: 'Bonus' }),
  ],
);

/** The core evaluates `brawn - 10`, ignores a stored bonus and leaves it out when brawn is missing. */
const previewStats: PreviewStats = (_fields, values) => {
  const inputs = { ...values };
  delete inputs.bonus;
  return {
    values: 'brawn' in inputs ? { ...inputs, bonus: Number(inputs.brawn) - 10 } : inputs,
    problems: {},
  };
};

async function openForm(stats: Record<string, number> = { brawn: 18 }) {
  installFakeCore({
    system,
    previewStats,
    entities: [npcBuilder({}, { stats })],
  });
  await renderWithProviders('/campaign/npcs');
  await screen.findByRole('heading', { name: 'NPCs' });
  fireEvent.click(screen.getByRole('button', { name: 'Edit Sera Vantolle' }));
  return screen.findByRole('dialog', { name: 'Edit NPC' });
}

describe('npc form: computed fields', () => {
  it('shows a computed field as a value, not as an input', async () => {
    await openForm();

    const computed = await screen.findByLabelText('Bonus, computed');

    expect(computed.tagName).not.toBe('INPUT');
    expect(screen.queryByRole('textbox', { name: /^Bonus/ })).not.toBeInTheDocument();
    await waitFor(() => expect(computed).toHaveTextContent('8'));
  });

  it('updates the value after typing in a field it depends on', async () => {
    await openForm();
    await screen.findByLabelText('Bonus, computed');

    fireEvent.change(screen.getByLabelText(/^Brawn/), { target: { value: '14' } });

    await waitFor(() => expect(screen.getByLabelText('Bonus, computed')).toHaveTextContent('4'));
  });

  it('shows no value when an input is cleared', async () => {
    await openForm({ brawn: 18, bonus: 8 });
    const computed = await screen.findByLabelText('Bonus, computed');
    await waitFor(() => expect(computed).toHaveTextContent('8'));

    fireEvent.change(screen.getByLabelText(/^Brawn/), { target: { value: '' } });

    await waitFor(() =>
      expect(screen.getByLabelText('Bonus, computed')).not.toHaveTextContent('8'),
    );
  });

  it('does not send computed keys when saving', async () => {
    await openForm();
    await screen.findByLabelText('Bonus, computed');
    fireEvent.change(screen.getByLabelText(/^Brawn/), { target: { value: '14' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    const data = vi.mocked(commands.updateEntity).mock.lastCall![1].data as {
      stats: Record<string, unknown>;
    };
    expect(data.stats).toEqual({ brawn: 14 });
  });

  it('marks the value busy while the core is asked again', async () => {
    await openForm();
    const computed = await screen.findByLabelText('Bonus, computed');
    await waitFor(() => expect(computed).toHaveAttribute('aria-busy', 'false'));

    fireEvent.change(screen.getByLabelText(/^Brawn/), { target: { value: '14' } });

    expect(computed).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(computed).toHaveAttribute('aria-busy', 'false'));
  });

  it('links the value to its formula hint and does not announce every change', async () => {
    await openForm();

    const computed = await screen.findByLabelText('Bonus, computed');

    expect(computed).toHaveAttribute('aria-live', 'off');
    const hint = screen.getByText('= brawn - 10');
    expect(computed.getAttribute('aria-describedby')).toBe(hint.id);
  });
});
