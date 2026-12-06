import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { chooseOption } from '../test/chooseOption';
import { Select } from './Select';

const options = [
  { value: '', label: 'No folder' },
  { value: 'f1', label: 'Rumours' },
];

function Harness({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <Select
      aria-label="Folder"
      value={value}
      options={options}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe('Select', () => {
  it('shows the label of the current value, including the empty one', () => {
    render(<Harness onChange={vi.fn()} />);

    expect(screen.getByLabelText('Folder')).toHaveTextContent('No folder');
  });

  it('reports the chosen option value', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await chooseOption(screen.getByLabelText('Folder'), 'Rumours');

    expect(onChange).toHaveBeenLastCalledWith('f1');
  });

  it('reports the empty option as an empty string', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await chooseOption(screen.getByLabelText('Folder'), 'Rumours');

    await chooseOption(screen.getByLabelText('Folder'), 'No folder');

    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('closes on Escape without changing the value', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.keyDown(screen.getByLabelText('Folder'), { key: 'Enter' });
    fireEvent.keyDown(await screen.findByRole('listbox'), { key: 'Escape' });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
