import { OpenSelectorModalContext } from '@features/gear/hooks/useSelectorModal';
import { APLRotation } from '@generated/proto/apl';
import { Class, ConsumableType, ConsumesSpec, ItemSlot, Spec, Stat } from '@generated/proto/common';
import { Consumable, SimEnchant } from '@generated/proto/db';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import type { InputConfig } from '@sim/spec_config';
import { renderWithHost } from '@testing/react';
import { fillNames } from '@testing/sim/hooks';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { MACE, swapSet, SWORD, weaponsDatabase } from '@testing/sim/weapons';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import english from '../../../../../assets/locales/en/translation.json';
import { OtherSettings } from './OtherSettings';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

// The stones and the poison the tests pick, with what the pickers read of each.
const imbue = (id: number, options: Partial<Consumable>) => Consumable.create({ id, type: ConsumableType.ConsumableTypeImbue, lvl: 60, ...options });
const INSTANT_POISON_ID = 21927;
const IMBUES = [
	imbue(ADAMANTITE_SHARPENING_STONE_ID, { weaponSubclassMask: 33219, temporaryEnchant: SimEnchant.create({ weaponDamage: 12 }) }),
	imbue(ADAMANTITE_WEIGHTSTONE_ID, { weaponSubclassMask: 9264, temporaryEnchant: SimEnchant.create({ weaponDamage: 12 }) }),
	imbue(INSTANT_POISON_ID, { classAllowlist: [Class.ClassRogue] }),
];
const NAMES = new Map([
	[23529, 'Adamantite Sharpening Stone'],
	[28421, 'Adamantite Weightstone'],
	[INSTANT_POISON_ID, 'Instant Poison'],
]);

const SPEC = {
	autoRotation: () => APLRotation.create(),
	epStats: [Stat.StatAttackPower],
	displayStats: [],
	includeBuffDebuffInputs: [],
	excludeBuffDebuffInputs: [],
	presets: { epWeights: [] },
};
const HANDS = [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand];
const MAIN_HAND = 'Main Hand: Stones & Oils';
const OFF_HAND = 'Off Hand: Stones & Oils';

const renderSettings = async (
	weapons: Parameters<typeof swapSet>[0],
	{
		consumes = {},
		spec = Spec.SpecDpsWarrior,
		inputs = [],
	}: { consumes?: Partial<ConsumesSpec>; spec?: Spec; inputs?: Array<InputConfig<Player<any>>> } = {},
) => {
	const { player, host } = await makeIndividualSim({ spec, config: SPEC });
	player.itemSwapSettings.setGear(player.sim.db.lookupItemSwap(swapSet(weapons)));
	player.itemSwapSettings.setEnableItemSwap(true);
	player.setConsumes(ConsumesSpec.create(consumes));
	fillNames(id => NAMES.get(id.itemId) ?? String(id.itemId));
	renderWithHost(
		<OpenSelectorModalContext value={vi.fn()}>
			<OtherSettings inputs={inputs} itemSlots={HANDS} />
		</OpenSelectorModalContext>,
		host,
	);
	// The gear icons' names settle in a promise.
	await act(async () => {});
	return player;
};

const fields = () => screen.queryAllByRole('combobox').map(field => field.getAttribute('aria-label'));

const pick = async (field: string, option: string) => {
	await userEvent.click(screen.getByRole('combobox', { name: field }));
	// An option's name is the stone's, then what it gives.
	const offered = screen.getAllByRole('option').map(element => element.textContent!.split('+')[0]);
	await userEvent.click(screen.getByRole('option', { name: new RegExp(`^${option}`) }));
	return offered;
};

// The test setup loads no locale, so the fields would read as their keys without the names.
beforeAll(() => {
	serveDatabase({ ...weaponsDatabase(), consumables: IMBUES });
	i18n.addResourceBundle('en', 'translation', english, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
});

describe('OtherSettings swap imbues', () => {
	it("stores each hand's pick for that hand, and None clears it", async () => {
		const player = await renderSettings({ mainHand: SWORD, offHand: MACE });

		const forTheSword = await pick(MAIN_HAND, 'Adamantite Sharpening Stone');
		expect(forTheSword).not.toContain('Adamantite Weightstone');
		const forTheMace = await pick(OFF_HAND, 'Adamantite Weightstone');
		expect(forTheMace).not.toContain('Adamantite Sharpening Stone');
		const stones = { swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID, swapOhImbueId: ADAMANTITE_WEIGHTSTONE_ID };
		expect(player.getConsumes()).toMatchObject({ mhImbueId: 0, ...stones });

		await pick(MAIN_HAND, 'None');
		expect(player.getConsumes()).toMatchObject({ ...stones, swapMhImbueId: 0 });
	});

	it("offers a rogue's poisons beside the stones", async () => {
		await renderSettings({ mainHand: SWORD }, { spec: Spec.SpecRogue });
		expect(await pick(MAIN_HAND, 'Instant Poison')).toContain('Adamantite Sharpening Stone');
	});

	it('shows no field for a hand with no swap weapon', async () => {
		await renderSettings({ mainHand: SWORD });
		expect(fields()).toEqual([MAIN_HAND]);
	});

	it('takes the picks out while item swapping is off and gives them back once it is on', async () => {
		const player = await renderSettings({ mainHand: SWORD }, { consumes: { swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID } });

		await userEvent.click(screen.getByRole('checkbox', { name: 'Enable Item Swapping' }));
		expect(fields()).toEqual([]);
		expect(player.getConsumes().swapMhImbueId).toBe(0);

		await userEvent.click(screen.getByRole('checkbox', { name: 'Enable Item Swapping' }));
		expect(fields()).toEqual([MAIN_HAND]);
		expect(player.getConsumes().swapMhImbueId).toBe(ADAMANTITE_SHARPENING_STONE_ID);
	});
});
