import { fireEvent, screen } from '@testing-library/react';

/** Opens a themed select from the keyboard and picks an option by its visible label. */
export async function chooseOption(trigger: HTMLElement, name: string | RegExp) {
  fireEvent.keyDown(trigger, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('option', { name }));
}
