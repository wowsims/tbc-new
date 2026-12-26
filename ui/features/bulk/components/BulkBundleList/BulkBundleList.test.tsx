import i18n from '@i18n/config';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { BulkBundleList } from './BulkBundleList';

beforeAll(() => {
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('BulkBundleList', () => {
	it('shows a problem under its row, unticked and untickable, and offers Fix only when fixable', () => {
		const onEdit = vi.fn();
		const onCheckedChange = vi.fn();
		render(
			<BulkBundleList
				current={{ label: 'Current bundle', checked: true, onCheckedChange: vi.fn() }}
				rows={[
					{ key: '1', label: 'Orc Arms', checked: true, problem: { text: 'Missing: Talents "Arms 31/20"', tone: 'danger', fixable: true } },
					{
						key: '2',
						label: 'Arms Sweeping',
						checked: true,
						problem: { text: 'Not available right now: Gear set "Pre-BiS (Prot)"', tone: 'muted' },
					},
				]}
				onCheckedChange={onCheckedChange}
				onEdit={onEdit}
				onDelete={vi.fn()}
				onMove={vi.fn()}
				testIds={{ list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' }}
			/>,
		);

		const box = screen.getByRole('checkbox', { name: 'Orc Arms' });
		expect(box.getAttribute('aria-disabled')).toBe('true');
		expect(box.getAttribute('aria-checked')).toBe('false');
		const description = box
			.getAttribute('aria-describedby')!
			.split(' ')
			.map(id => document.getElementById(id)!.textContent)
			.join(' ');
		expect(description).toContain('Missing: Talents "Arms 31/20"');

		fireEvent.click(box);
		expect(onCheckedChange).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole('button', { name: 'Fix Orc Arms' }));
		expect(onEdit).toHaveBeenCalledTimes(1);
		expect(onEdit).toHaveBeenCalledWith('1');
		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit Orc Arms' }));
		expect(screen.queryByRole('button', { name: 'Fix Arms Sweeping' })).toBeNull();
	});

	const renderThree = () => {
		const onMove = vi.fn();
		render(
			<BulkBundleList
				current={{ label: 'Current bundle', checked: true, onCheckedChange: vi.fn() }}
				rows={['a', 'b', 'c'].map(key => ({ key, label: key.toUpperCase(), checked: true }))}
				onCheckedChange={vi.fn()}
				onEdit={vi.fn()}
				onDelete={vi.fn()}
				onMove={onMove}
				testIds={{ list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' }}
			/>,
		);
		return onMove;
	};
	const handle = (label: string) => screen.getByRole('button', { name: `Move ${label}` });

	it('moves a row up and down with the arrow keys on its handle, and not past either end', () => {
		const onMove = renderThree();

		fireEvent.keyDown(handle('B'), { key: 'ArrowUp' });
		fireEvent.keyDown(handle('B'), { key: 'ArrowDown' });
		fireEvent.keyDown(handle('A'), { key: 'ArrowUp' });
		fireEvent.keyDown(handle('C'), { key: 'ArrowDown' });
		fireEvent.keyDown(screen.getByRole('button', { name: 'Edit B' }), { key: 'ArrowUp' });

		expect(onMove.mock.calls).toEqual([
			['b', 0],
			['b', 3],
		]);
	});

	it('moves a row dragged by its handle to where it is dropped', () => {
		const onMove = renderThree();
		const items = screen.getAllByTestId('bulk-bundle');
		items.forEach((item, index) => vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, index * 20, 20, 20)));

		fireEvent.mouseDown(handle('C'));
		fireEvent.dragStart(items[2], { dataTransfer: new DataTransfer() });
		const drop = createEvent.drop(items[0], { dataTransfer: new DataTransfer() });
		Object.defineProperty(drop, 'clientY', { value: 5 });
		fireEvent(items[0], drop);

		expect(onMove).toHaveBeenCalledWith('c', 0);
	});

	it('lists a named bundle’s three settings picks on their own lines', async () => {
		render(
			<BulkBundleList
				current={{ label: 'Current bundle', checked: true, onCheckedChange: vi.fn() }}
				rows={[
					{
						key: '0',
						label: 'Arms raid',
						checked: true,
						parts: {
							gear: 'Pre-BiS',
							talents: 'Arms',
							rotation: 'Arms APL',
							character: 'Raid night',
							consumables: 'Current settings',
							buffs: 'Full raid',
						},
					},
				]}
				onCheckedChange={vi.fn()}
				onEdit={vi.fn()}
				onDelete={vi.fn()}
				onMove={vi.fn()}
				testIds={{ list: 'bulk-bundles', row: 'bulk-bundle', current: 'bulk-bundle-current' }}
			/>,
		);

		const box = screen.getByRole('checkbox', { name: 'Arms raid' });
		expect(document.getElementById(box.getAttribute('aria-describedby')!)!.textContent).toBe(
			'Gear: Pre-BiS, Talents: Arms, Rotation: Arms APL, Character: Raid night, Consumables: Current settings, Buffs & Debuffs: Full raid',
		);
		fireEvent.mouseEnter(screen.getByText('Arms raid'));
		const tooltip = await screen.findByRole('tooltip');
		expect(tooltip.textContent).toBe('Gear:Pre-BiSTalents:ArmsRotation:Arms APLCharacter:Raid nightConsumables:Current settingsBuffs & Debuffs:Full raid');
	});
});
