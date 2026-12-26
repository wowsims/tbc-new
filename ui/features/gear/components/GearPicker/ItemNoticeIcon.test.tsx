import { Spec } from '@generated/proto/common';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { fakeHost } from '@testing/sim/fake_host';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ITEM_NOTICES } from '../../item_notices';
import { ItemNoticeIcon } from './ItemNoticeIcon';

const SPEC_SPECIFIC_ITEM = 90101;
const NOTICED_ITEM = 90102;
const MISSING_ENCHANT = 90104;

vi.mock('@sim/constants/missing_effects_auto_gen', async importOriginal => ({
	...(await importOriginal<typeof import('@sim/constants/missing_effects_auto_gen')>()),
	MISSING_ENCHANT_EFFECTS: new Map([[90104, ['Enchants a weapon to chill the target.']]]),
}));

const mount = (itemId: number, additionalNotice?: ReactNode, spec: Spec = Spec.SpecUnknown, enchantId?: number) => {
	const host = fakeHost({ player: { getSpec: () => spec } });
	return render(
		<SimHostProvider host={host}>
			<ItemNoticeIcon itemId={itemId} enchantId={enchantId} additionalNotice={additionalNotice} />
		</SimHostProvider>,
	);
};

const open = () => fireEvent.mouseEnter(screen.getByRole('button'));

describe('ItemNoticeIcon', () => {
	beforeEach(() => ITEM_NOTICES.set(NOTICED_ITEM, { [Spec.SpecUnknown]: <p>Item notice</p> }));

	afterEach(() => {
		ITEM_NOTICES.delete(SPEC_SPECIFIC_ITEM);
		ITEM_NOTICES.delete(NOTICED_ITEM);
	});

	it('renders nothing for an item with no notice', () => {
		const { container } = mount(1);
		expect(container.firstChild).toBeNull();
	});

	it('shows the item notice behind the warning icon', async () => {
		mount(NOTICED_ITEM);

		expect(screen.getByRole('button').dataset.level).toBe('warning');
		open();
		expect(await screen.findByText('Item notice')).toBeTruthy();
	});

	it('shows an additional notice for an item that has none of its own', async () => {
		mount(1, <p>Please select a random suffix</p>);

		open();
		expect(await screen.findByText('Please select a random suffix')).toBeTruthy();
	});

	it('shows the item notice and the additional notice together, in that order', async () => {
		mount(NOTICED_ITEM, <p>Please select a random suffix</p>);

		open();
		const suffix = await screen.findByText('Please select a random suffix');
		const paragraphs = [...suffix.parentElement!.children].map(child => child.textContent);
		expect(paragraphs).toEqual(['Item notice', 'Please select a random suffix']);
	});

	it('shows additional info behind the info icon, and the warning icon once the item has a notice', async () => {
		const host = fakeHost({ player: { getSpec: () => Spec.SpecUnknown } });
		const { rerender } = render(
			<SimHostProvider host={host}>
				<ItemNoticeIcon itemId={1} additionalInfo={<p>Equipped with its best suffix</p>} />
			</SimHostProvider>,
		);

		expect(screen.getByRole('button').dataset.level).toBe('info');
		open();
		expect(await screen.findByText('Equipped with its best suffix')).toBeTruthy();

		rerender(
			<SimHostProvider host={host}>
				<ItemNoticeIcon itemId={NOTICED_ITEM} additionalInfo={<p>Equipped with its best suffix</p>} />
			</SimHostProvider>,
		);
		expect(screen.getByRole('button').dataset.level).toBe('warning');
	});

	it('shows the notice of an enchant whose effect is missing, on an item that has none of its own', async () => {
		mount(1, undefined, Spec.SpecUnknown, MISSING_ENCHANT);

		expect(screen.getByRole('button').dataset.level).toBe('warning');
		open();
		expect(await screen.findByText('gear_tab.item_notices.missing_effect.enchant_listed')).toBeTruthy();
		expect(await screen.findByText(/chill the target/)).toBeTruthy();
	});

	it('renders nothing for an enchant whose effect is modelled', () => {
		const { container } = mount(1, undefined, Spec.SpecUnknown, 34);
		expect(container.firstChild).toBeNull();
	});

	it('prefers the player’s spec notice over the generic one', async () => {
		ITEM_NOTICES.set(SPEC_SPECIFIC_ITEM, {
			[Spec.SpecUnknown]: <p>Generic notice</p>,
			[Spec.SpecDpsWarrior]: <p>Dps notice</p>,
		});
		mount(SPEC_SPECIFIC_ITEM, undefined, Spec.SpecDpsWarrior);

		open();
		expect(await screen.findByText('Dps notice')).toBeTruthy();
		expect(screen.queryByText('Generic notice')).toBeNull();
	});
});
