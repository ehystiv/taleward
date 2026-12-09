import { fireEvent, screen, waitFor } from '@testing-library/react';

/** Opens a themed select from the keyboard and picks an option by its visible label. */
export async function chooseOption(trigger: HTMLElement, name: string | RegExp) {
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name }));
}

/** Opens a themed select, reads the visible option labels, then closes it again. */
export async function optionLabels(trigger: HTMLElement) {
  fireEvent.keyDown(trigger, { key: 'Enter' });
  const labels = (await screen.findAllByRole('option')).map((o) => o.textContent);
  fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  return labels;
}
