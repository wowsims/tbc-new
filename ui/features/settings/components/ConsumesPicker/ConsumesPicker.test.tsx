import { swapWithGear } from '@features/item-swap/model/swap_with_gear';
import { ConsumableType, ConsumesSpec, ItemSlot, Spec, Stat, WeaponType } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { EnhancementShaman_Options, ShamanImbue } from '@generated/proto/shaman';
import { StatFilters, UIDatabase, UIItem } from '@generated/proto/ui';
import type { Player } from '@sim/player/player';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear, ItemSwapGear } from '@sim/proto/gear';
import { ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { renderWithHost } from '@testing/react';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { selectionOf } from '@testing/sim/stat_filters';
import { act, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { SwapConsumesPicker } from '../SwapConsumesPicker';
import { ConsumesPicker } from './ConsumesPicker';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const consumable = (id: number, type: ConsumableType, stat: Stat) =>
	Consumable.create({ id, name: `Consumable ${id}`, type, lvl: 60, stats: Object.assign(new Array<number>(42).fill(0), { [stat]: 35 }) });

const FLASK = consumable(22854, ConsumableType.ConsumableTypeFlask, Stat.StatAttackPower);
const BATTLE_ELIXIR = consumable(22831, ConsumableType.ConsumableTypeBattleElixir, Stat.StatAgility);
const GUARDIAN_ELIXIR = consumable(9088, ConsumableType.ConsumableTypeGuardianElixir, Stat.StatArmor);

// What the picker reads of Adamantite Weightstone 28421.
const WEIGHTSTONE = Consumable.create({
	id: ADAMANTITE_WEIGHTSTONE_ID,
	type: ConsumableType.ConsumableTypeImbue,
	lvl: 60,
	weaponSubclassMask: 9264,
	temporaryEnchant: { weaponDamage: 12 },
});

beforeAll(() => serveDatabase(UIDatabase.create({ consumables: [FLASK, BATTLE_ELIXIR, GUARDIAN_ELIXIR, WEIGHTSTONE] })));

const setup = async (consumes: Partial<ConsumesSpec>, spec = Spec.SpecDpsWarrior) => {
	const config = {
		epStats: [Stat.StatAttackPower, Stat.StatAgility, Stat.StatArmor],
		displayStats: [],
		includeBuffDebuffInputs: [],
		excludeBuffDebuffInputs: [],
	};
	const { sim, player, host } = await makeIndividualSim({
		spec,
		config: { autoRotation: () => ({}), presets: { epWeights: [] }, ...config },
	});
	player.setConsumes(ConsumesSpec.create(consumes));
	const pickers = (
		<>
			<ConsumesPicker />
			<div data-testid="consumes-swap-imbue">
				<SwapConsumesPicker />
			</div>
		</>
	);
	const { queryByTestId } = renderWithHost(pickers, host as unknown as Record<string, unknown>);
	const overwritten = (testId: string) => within(queryByTestId(testId)!).queryAllByTestId('icon-swatch-overwritten').length;
	const filter = (...stats: Array<Stat>) =>
		act(() => sim.setFilters({ ...sim.getFilters(), statFilters: stats.length ? StatFilters.create({ consumables: selectionOf(...stats) }) : undefined }));
	return {
		player: player as Player<any>,
		filter,
		overwritten: () => [overwritten('consumes-imbue'), overwritten('consumes-swap-imbue')],
		flaskShown: () => queryByTestId('consumes-flasks') !== null,
		imbueHidden: () => queryByTestId('consumes-imbue')!.closest('[data-testid="consumes-row"]')!.hasAttribute('hidden'),
	};
};

describe('ConsumesPicker', () => {
	it('keeps the picked elixirs when a stat filter hides the flasks and when it shows them again', async () => {
		const picked = { battleElixirId: BATTLE_ELIXIR.id, guardianElixirId: GUARDIAN_ELIXIR.id };
		const { player, filter, flaskShown } = await setup(picked);
		expect(flaskShown()).toBe(true);

		filter(Stat.StatAgility);
		expect(flaskShown()).toBe(false);
		expect(player.getConsumes()).toMatchObject(picked);

		filter();
		expect(flaskShown()).toBe(true);
		expect(player.getConsumes()).toMatchObject(picked);
	});

	it("hides the stones as soon as the shaman's own imbue takes the weapon", async () => {
		const { player, imbueHidden } = await setup({}, Spec.SpecEnhancementShaman);
		const mace = new EquippedItem({ item: UIItem.create({ weaponType: WeaponType.WeaponTypeMace, scalingOptions: { 0: { ilvl: 100 } } }) });
		const imbue = (imbueMh: ShamanImbue) => act(() => player.setClassOptions({ ...player.getClassOptions(), imbueMh }));
		imbue(ShamanImbue.NoImbue);
		act(() => player.setGear(new Gear({ [ItemSlot.ItemSlotMainHand]: mace })));
		expect(imbueHidden()).toBe(false);

		imbue(ShamanImbue.WindfuryWeapon);
		expect(imbueHidden()).toBe(true);
	});

	it.each([
		{
			hand: ItemSlot.ItemSlotMainHand,
			fields: ['mhImbueId', 'swapMhImbueId'] as const,
			options: (imbueMh: ShamanImbue, imbueMhSwap: ShamanImbue) => ({ classOptions: { imbueMh, imbueMhSwap } }),
		},
		{
			hand: ItemSlot.ItemSlotOffHand,
			fields: ['ohImbueId', 'swapOhImbueId'] as const,
			options: (imbueOh: ShamanImbue, imbueOhSwap: ShamanImbue) => ({ classOptions: {}, imbueOh, imbueOhSwap }),
		},
	])("keeps a stone in view under the shaman's own imbue, marked as overwritten, and Swap moves both: $fields", async ({ hand, fields, options }) => {
		const { player, imbueHidden, overwritten } = await setup({}, Spec.SpecEnhancementShaman);
		const mace = new EquippedItem({ item: UIItem.create({ weaponType: WeaponType.WeaponTypeMace, scalingOptions: { 0: { ilvl: 100 } } }) });
		const stones = () => fields.map(field => player.getConsumes()[field]);
		const setImbues = (worn: ShamanImbue, swapped: ShamanImbue) =>
			act(() => player.setSpecOptions(EnhancementShaman_Options.create(options(worn, swapped))));
		setImbues(ShamanImbue.NoImbue, ShamanImbue.NoImbue);
		act(() => {
			player.setGear(new Gear({ [hand]: mace }));
			player.itemSwapSettings.setItemSwapSettings(true, new ItemSwapGear({ [hand]: mace }));
			player.setConsumes(ConsumesSpec.create({ [fields[0]]: ADAMANTITE_WEIGHTSTONE_ID }));
		});
		await act(async () => {});
		expect(overwritten()).toEqual([0, 0]);

		setImbues(ShamanImbue.WindfuryWeapon, ShamanImbue.NoImbue);
		expect(imbueHidden()).toBe(false);
		expect(overwritten()).toEqual([1, 0]);

		act(() => swapWithGear(player, [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand]));
		expect(stones()).toEqual([0, ADAMANTITE_WEIGHTSTONE_ID]);
		expect(overwritten()).toEqual([0, 1]);

		setImbues(ShamanImbue.NoImbue, ShamanImbue.NoImbue);
		expect(stones()).toEqual([0, ADAMANTITE_WEIGHTSTONE_ID]);
		expect(overwritten()).toEqual([0, 0]);
	});
});
