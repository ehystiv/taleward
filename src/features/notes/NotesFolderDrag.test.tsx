import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { folderBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');

afterEach(() => vi.restoreAllMocks());

/** jsdom has no layout: stack the folder tree's rows 40px apart, in document order. */
function layOutTreeRows() {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const item = this.closest('[role=tree] > li');
    const row = item ? [...(item.parentElement?.children ?? [])].indexOf(item) : 0;
    const top = row * 40;
    return {
      left: 0,
      right: 200,
      top,
      bottom: top + 30,
      x: 0,
      y: top,
      width: 200,
      height: 30,
      toJSON: () => ({}),
    } as DOMRect;
  });
}

const press = (code: string) => fireEvent.keyDown(document, { code, key: code });

/** Picks the folder up with the keyboard, steps `direction` until it is over `target`, and drops it. */
async function dragFolder(name: string, direction: 'ArrowUp' | 'ArrowDown', target: string) {
  const grip = await screen.findByRole('button', { name: `Move folder ${name}` });
  grip.focus();
  fireEvent.keyDown(grip, { code: 'Space', key: ' ' });
  // dnd-kit announces the first collision once it has measured the drop zones.
  await waitFor(() => expect(document.body).toHaveTextContent(`${name} is over`));
  for (
    let step = 0;
    step < 8 && !document.body.textContent?.includes(`${name} is over ${target}.`);
    step++
  ) {
    press(direction);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await waitFor(() => expect(document.body).toHaveTextContent(`${name} is over ${target}.`));
  press('Space');
}

async function renderFolders(extra: ReturnType<typeof folderBuilder>[] = []) {
  layOutTreeRows();
  const [a, b, c] = ['A', 'B', 'C'].map((name, i) => folderBuilder({ id: name, name, sort: i }));
  installFakeCore({ folders: [a!, b!, c!, ...extra] });
  await renderWithProviders('/campaign/notes');
  await screen.findByRole('treeitem', { name: /^C/ });
}

describe('folder drag and drop', () => {
  it('nests a folder by dropping it on another folder', async () => {
    await renderFolders();

    await dragFolder('B', 'ArrowUp', 'A');

    await waitFor(() => expect(commands.moveFolder).toHaveBeenCalledWith('B', 'A', null, null));
  });

  it('reorders a folder by dropping it between two others', async () => {
    await renderFolders();

    await dragFolder('C', 'ArrowUp', 'before A');

    await waitFor(() => expect(commands.moveFolder).toHaveBeenCalledWith('C', null, null, 'A'));
  });

  it('shows the core error when a folder is dropped into its own subfolder', async () => {
    await renderFolders([folderBuilder({ id: 'A1', name: 'A1', parentId: 'A', sort: 0 })]);
    fireEvent.click(screen.getByRole('button', { name: 'Expand A' }));

    await dragFolder('A', 'ArrowDown', 'A › A1');

    expect(await screen.findByText(/Some values are not valid: cycle/)).toBeInTheDocument();
  });
});
