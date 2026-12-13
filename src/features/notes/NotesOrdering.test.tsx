import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { folderBuilder, noteBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');

const rect = (left: number) =>
  ({
    left,
    right: left + 200,
    top: 0,
    bottom: 300,
    x: left,
    y: 0,
    width: 200,
    height: 300,
    toJSON: () => ({}),
  }) as DOMRect;

/** jsdom has no layout: lay the cards out in one row, 220px apart. */
function layOutCardsInARow() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName !== 'ARTICLE') return rect(0);
    return rect([...(this.parentElement?.children ?? [])].indexOf(this) * 220);
  });
}

const press = (code: string) => fireEvent.keyDown(document, { code, key: code });

afterEach(() => vi.restoreAllMocks());

describe('manual order', () => {
  it('moves a card with the keyboard and tells the core its new neighbours', async () => {
    layOutCardsInARow();
    const [a, b, c] = ['Alpha', 'Beta', 'Gamma'].map((name) => noteBuilder({ name }));
    installFakeCore({ entities: [a!, b!, c!] });
    await renderWithProviders('/campaign/notes');

    const grip = await screen.findByRole('button', { name: 'Reorder Alpha' });
    grip.focus();
    fireEvent.keyDown(grip, { code: 'Space', key: ' ' });
    // dnd-kit announces the first collision once it has measured the cards.
    await waitFor(() => expect(document.body).toHaveTextContent('Alpha is over Alpha.'));
    press('ArrowRight');
    await waitFor(() => expect(document.body).toHaveTextContent('Alpha is over Beta.'));
    press('Space');

    await waitFor(() =>
      expect(commands.moveEntity).toHaveBeenCalledWith(a!.id, null, b!.id, c!.id),
    );
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('article')
          .map((el) => el.querySelector('button.line-clamp-2')?.textContent),
      ).toEqual(['Beta', 'Alpha', 'Gamma']),
    );
  });

  it('hides the grips when cards of different folders are mixed', async () => {
    const folder = folderBuilder({ name: 'Lore' });
    installFakeCore({
      folders: [folder],
      entities: [
        noteBuilder({ name: 'Alpha' }),
        noteBuilder({ name: 'Beta', folderId: folder.id }),
      ],
    });
    await renderWithProviders('/campaign/notes');

    await screen.findByRole('button', { name: 'Alpha' });

    expect(screen.queryByRole('button', { name: /^Reorder/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Manual order')).not.toBeInTheDocument();
  });
});

describe('virtualization', () => {
  it('renders far fewer cards than the 250 in the section', async () => {
    // jsdom has no layout: give the scroll area a 1000x600 viewport and rows 300px tall.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    installFakeCore({
      entities: Array.from({ length: 250 }, (_, i) => noteBuilder({ name: `Note ${i}` })),
    });
    await renderWithProviders('/campaign/notes');

    await screen.findByText('250 total');

    const rendered = screen.getAllByRole('article').length;
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(40);
  });

  it('renders every card at the 200 card limit', async () => {
    installFakeCore({
      entities: Array.from({ length: 200 }, (_, i) => noteBuilder({ name: `Note ${i}` })),
    });
    await renderWithProviders('/campaign/notes');

    await screen.findByText('200 total');

    expect(screen.getAllByRole('article')).toHaveLength(200);
  });
});
