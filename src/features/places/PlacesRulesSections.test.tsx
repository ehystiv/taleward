import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { placeBuilder, ruleBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const cases = [
  {
    type: 'place',
    path: '/campaign/places',
    heading: 'Places',
    singular: 'place',
    build: placeBuilder,
    data: { type: 'place', place_kind: 'standard' },
  },
  {
    type: 'rule',
    path: '/campaign/rules',
    heading: 'Rules',
    singular: 'rule',
    build: ruleBuilder,
    data: { type: 'rule' },
  },
] as const;

describe.each(cases)(
  '$type section',
  ({ type: entityType, path, heading, singular, build, data }) => {
    async function render(entities: ReturnType<typeof build>[] = []) {
      installFakeCore({ entities });
      await renderWithProviders(path);
      await screen.findByRole('heading', { name: heading });
    }

    it('creates an entry with the fixed data', async () => {
      await render();

      click(`New ${singular}`);
      type(/^Name/, 'Fresh entry');
      click('Save');

      expect(await screen.findByRole('button', { name: 'Fresh entry' })).toBeInTheDocument();
      expect(commands.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({ type: entityType, name: 'Fresh entry', data }),
      );
    });

    it('edits an entry and keeps its data', async () => {
      const entry = build({ name: 'Old name' });
      await render([entry]);

      click('Edit Old name');
      await screen.findByLabelText(/^Name/);
      type(/^Name/, 'New name');
      click('Save');

      expect(await screen.findByRole('button', { name: 'New name' })).toBeInTheDocument();
      expect(commands.updateEntity).toHaveBeenCalledWith(
        entry.id,
        expect.objectContaining({ name: 'New name', data }),
      );
    });

    it('duplicates an entry', async () => {
      await render([build({ name: 'Original' })]);

      click('Duplicate Original');

      expect(await screen.findByRole('button', { name: 'Original (copy)' })).toBeInTheDocument();
    });

    it('moves an entry to the Trash', async () => {
      await render([build({ name: 'Doomed' })]);

      click('Delete Doomed');

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Doomed' })).not.toBeInTheDocument(),
      );
      expect(commands.trashEntity).toHaveBeenCalled();
    });
  },
);

describe('rule card', () => {
  it('shows the first line of the text as meta', async () => {
    installFakeCore({
      entities: [
        ruleBuilder({
          name: 'Flanking',
          body: {
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'Flank for advantage.' }] },
              { type: 'paragraph', content: [{ type: 'text', text: 'Second line.' }] },
            ],
          },
        }),
      ],
    });
    await renderWithProviders('/campaign/rules');

    expect(await screen.findByText('Flank for advantage.')).toBeInTheDocument();
    expect(screen.queryByText(/Second line/)).not.toBeInTheDocument();
  });
});
