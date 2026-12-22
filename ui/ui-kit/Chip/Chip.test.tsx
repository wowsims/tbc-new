import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Chip } from './Chip';

const TEST_IDS = { testId: 'chip', nameTestId: 'chip-name', deleteTestId: 'chip-delete' };

describe('Chip', () => {
	it('renders the label', () => {
		const { getByTestId } = render(<Chip {...TEST_IDS} label="Loadout 1" />);
		expect(getByTestId('chip-name').textContent).toBe('Loadout 1');
	});

	it('sets data-active when active', () => {
		const { getByTestId, rerender } = render(<Chip {...TEST_IDS} label="Loadout 1" active={false} />);
		expect(getByTestId('chip').hasAttribute('data-active')).toBe(false);

		rerender(<Chip {...TEST_IDS} label="Loadout 1" active />);
		expect(getByTestId('chip').getAttribute('data-active')).toBe('');
	});

	it('sets data-disabled when disabled', () => {
		const { getByTestId } = render(<Chip {...TEST_IDS} label="Loadout 1" disabled />);
		expect(getByTestId('chip').getAttribute('data-disabled')).toBe('');
	});

	it('calls onSelect when the name is clicked', () => {
		const onSelect = vi.fn();
		const { getByTestId } = render(<Chip {...TEST_IDS} label="Loadout 1" onSelect={onSelect} />);
		fireEvent.click(getByTestId('chip-name'));
		expect(onSelect).toHaveBeenCalledTimes(1);
	});

	it('omits the delete trigger when onDelete is not given', () => {
		const { queryByTestId } = render(<Chip {...TEST_IDS} label="Loadout 1" />);
		expect(queryByTestId('chip-delete')).toBeNull();
	});

	it('does not call onDelete until the confirm popover is confirmed', () => {
		const onDelete = vi.fn();
		const { getByTestId } = render(<Chip {...TEST_IDS} label="Loadout 1" onDelete={onDelete} deleteConfirmLabel="Delete" />);
		fireEvent.click(getByTestId('chip-delete'));
		expect(onDelete).not.toHaveBeenCalled();

		const [, confirm] = document.querySelectorAll<HTMLButtonElement>('[data-testid="sim-confirm-popover-actions"] button');
		fireEvent.click(confirm);
		expect(onDelete).toHaveBeenCalledTimes(1);
	});

	it('calls onDelete immediately when confirmDelete is false', () => {
		const onDelete = vi.fn();
		const { getByTestId } = render(<Chip {...TEST_IDS} label="Loadout 1" onDelete={onDelete} confirmDelete={false} />);
		fireEvent.click(getByTestId('chip-delete'));
		expect(onDelete).toHaveBeenCalledTimes(1);
	});
});
