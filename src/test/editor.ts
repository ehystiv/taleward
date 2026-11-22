import { fireEvent, screen } from '@testing-library/react';

/** The description editor of an open form. */
export const descriptionEditor = () => screen.getByRole('textbox', { name: 'Description' });

/** jsdom cannot type into contenteditable; a plain-text paste goes through the editor instead. */
export function pasteText(target: HTMLElement, text: string) {
  target.focus();
  fireEvent.paste(target, {
    clipboardData: {
      getData: (type: string) => (type === 'text/plain' ? text : ''),
      types: ['text/plain'],
      files: [],
      items: [],
    },
  });
}
