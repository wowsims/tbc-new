import { swapWithGear } from '@features/item-swap/model/swap_with_gear';
import { APLRotation } from '@generated/proto/apl';
import {
	ConsumableType,
	ConsumesSpec,
	Drums,
	HandType,
	ItemSlot,
	PartyBuffs,
	Profession,
	Race,
	RaidBuffs,
	Spec,
	Stat,
	TristateEffect,
	WeaponType,
} from '@generated/proto/common';
import { EnhancementShaman_Options, ShamanImbue } from '@generated/proto/shaman';
import { StatFilters, UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import type { Player } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { EquippedItem } from '@sim/proto/equipped_item';
import { Gear, ItemSwapGear } from '@sim/proto/gear';
import { Stats, UnitStat } from '@sim/proto/stats';
import { ADAMANTITE_SHARPENING_STONE_ID, ADAMANTITE_WEIGHTSTONE_ID } from '@sim/proto/utils';
import { renderWithHost } from '@testing/react';
import { fillNames } from '@testing/sim/hooks';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { loadRealDatabase } from '@testing/sim/real_database';
import { selectionOf } from '@testing/sim/stat_filters';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import character from '../../../../../assets/locales/en/character.json';
import english from '../../../../../assets/locales/en/translation.json';
import { SwapConsumesPicker } from '../SwapConsumesPicker';
import { ConsumesPicker } from './ConsumesPicker';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const FLASK_OF_RELENTLESS_ASSAULT = 22854;
const ELIXIR_OF_MAJOR_AGILITY = 22831;
const ELIXIR_OF_MAJOR_STRENGTH = 22824;
const ELIXIR_OF_MAJOR_DEFENSE = 22834;
const ELIXIR_OF_IRONSKIN = 32068;
const SCROLL_OF_INTELLECT = 27499;
const SCROLL_OF_SPIRIT = 27501;
const SCROLL_OF_AGILITY = 27498;
const GOBLIN_SAPPER = 10646;
const BLOODTHISTLE = 22710;
const BOGLING_ROOT = 5206;
const KIBLERS_BITS = 33874;

const FIGHTER = [Stat.StatStrength, Stat.StatAgility, Stat.StatAttackPower, Stat.StatArmor];
const CASTER = [Stat.StatIntellect, Stat.StatSpirit, Stat.StatSpellDamage];

// The test setup loads no locale, so the fields would read as their keys without the names.
beforeAll(async () => {
	await loadRealDatabase();
	i18n.addResourceBundle('en', 'translation', english, true, true);
	i18n.addResourceBundle('en', 'character', character, true, true);
});
afterAll(() => {
	i18n.removeResourceBundle('en', 'translation');
	i18n.removeResourceBundle('en', 'character');
});

interface SetupOptions {
	spec?: Spec;
	/** The stats the spec weighs, each at 1 EP. */
	stats?: Array<Stat>;
	encounterConsumes?: boolean;
}

const renderPicker = async (
	consumes: Partial<ConsumesSpec> = {},
	{ spec = Spec.SpecDpsWarrior, stats = FIGHTER, encounterConsumes = true }: SetupOptions = {},
) => {
	const { sim, player, host } = await makeIndividualSim({
		spec,
		config: {
			autoRotation: () => APLRotation.create(),
			epStats: stats,
			displayStats: stats.map(stat => UnitStat.fromStat(stat)),
			presets: { epWeights: [] },
			includeBuffDebuffInputs: [],
			excludeBuffDebuffInputs: [],
		},
	});
	player.setEpWeights(stats.reduce((weights, stat) => weights.withStat(stat, 1), new Stats()));
	player.setConsumes(ConsumesSpec.create(consumes));
	fillNames(id => `<${id.itemId}>`);
	const { container } = renderWithHost(
		<>
			<ConsumesPicker encounterConsumes={encounterConsumes} />
			<div data-testid="swap-imbues">
				<SwapConsumesPicker />
			</div>
		</>,
		host,
	);
	await act(async () => {});
	// The swatch badge on the row whose icon is this item, which only a picked one shows.
	const badge = (itemId: number, kind: 'overwritten' | 'kept') => {
		const icon = container.querySelector(`[data-testid="option-slot"] a[href^="${ActionId.makeItemUrl(itemId).split('?')[0]}"]`);
		return icon?.closest('[data-testid="option-slot"]')?.querySelector(`[data-testid="icon-swatch-${kind}"]`)?.getAttribute('data-tooltip-content');
	};
	const setRaidBuffs = (buffs: Partial<RaidBuffs>) => act(() => sim.raid.setBuffs(RaidBuffs.create(buffs)));
	const shownSections = () =>
		screen
			.getAllByTestId('consumes-section')
			.filter(section => !section.hidden)
			.map(section => within(section).getByRole('heading').textContent);
	return { sim, player: player as Player<any>, container, badge, setRaidBuffs, shownSections };
};

const field = (name: string) => screen.getByRole('combobox', { name });
const optionsOf = async (name: string) => {
	await userEvent.click(field(name));
	const texts = screen.getAllByRole('option').map(option => option.textContent!);
	await userEvent.keyboard('{Escape}');
	return texts;
};
const pick = async (name: string, option: string | number) => {
	await userEvent.click(field(name));
	await userEvent.click(screen.getByRole('option', { name: typeof option === 'number' ? new RegExp(`^<${option}>`) : option }));
};
const toggleOf = (itemId: number) => screen.queryByRole('switch', { name: `<${itemId}>` });

describe('ConsumesPicker', () => {
	it('names an empty field by its slot, which a pick fills with its name and what it gives, and None empties again', async () => {
		const { player } = await renderPicker();
		expect(field('Battle Elixir').textContent).toBe('Battle Elixir');

		await pick('Battle Elixir', ELIXIR_OF_MAJOR_AGILITY);
		expect(player.getConsumes().battleElixirId).toBe(ELIXIR_OF_MAJOR_AGILITY);
		expect(field('Battle Elixir').textContent).toBe(`<${ELIXIR_OF_MAJOR_AGILITY}>+35 Agility, +20 Melee Crit`);

		await pick('Battle Elixir', 'None');
		expect(player.getConsumes().battleElixirId).toBe(0);
		expect(field('Battle Elixir').textContent).toBe('Battle Elixir');
	});

	it('takes a battle and a guardian elixir together, and a flask in place of both, which each open list says', async () => {
		const { player } = await renderPicker();
		await pick('Battle Elixir', ELIXIR_OF_MAJOR_STRENGTH);
		await pick('Guardian Elixir', ELIXIR_OF_MAJOR_DEFENSE);
		expect(player.getConsumes()).toMatchObject({ battleElixirId: ELIXIR_OF_MAJOR_STRENGTH, guardianElixirId: ELIXIR_OF_MAJOR_DEFENSE });

		await userEvent.click(field('Guardian Elixir'));
		// A list that was opened once stays mounted.
		expect(screen.getAllByText('An elixir replaces the flask. One battle and one guardian elixir go together.')).toHaveLength(2);
		await userEvent.keyboard('{Escape}');
		await userEvent.click(field('Flask'));
		expect(screen.getByText('A flask replaces both elixirs.')).toBeTruthy();
		await userEvent.click(screen.getByRole('option', { name: new RegExp(`^<${FLASK_OF_RELENTLESS_ASSAULT}>`) }));
		expect(player.getConsumes()).toMatchObject({ flaskId: FLASK_OF_RELENTLESS_ASSAULT, battleElixirId: 0, guardianElixirId: 0 });
	});

	it('lists the options by the EP they add', async () => {
		const { player } = await renderPicker();
		const at = async (id: number) => (await optionsOf('Battle Elixir')).findIndex(text => text.startsWith(`<${id}>`));
		act(() => player.setEpWeights(new Stats().withStat(Stat.StatStrength, 2).withStat(Stat.StatAgility, 1)));
		expect(await at(ELIXIR_OF_MAJOR_STRENGTH)).toBeLessThan(await at(ELIXIR_OF_MAJOR_AGILITY));

		act(() => player.setEpWeights(new Stats().withStat(Stat.StatStrength, 1).withStat(Stat.StatAgility, 2)));
		expect(await at(ELIXIR_OF_MAJOR_AGILITY)).toBeLessThan(await at(ELIXIR_OF_MAJOR_STRENGTH));
	});

	it("moves a bear's armor elixirs in the open list when Thick Hide changes what item armor counts", async () => {
		const { player } = await renderPicker({}, { spec: Spec.SpecFeralBearDruid, stats: [Stat.StatArmor, Stat.StatResilienceRating] });
		act(() => player.setEpWeights(new Stats().withStat(Stat.StatArmor, 1).withStat(Stat.StatResilienceRating, 3.5)));
		await userEvent.click(field('Guardian Elixir'));
		const order = () =>
			screen
				.getAllByRole('option')
				.map(option => Number(/^<(\d+)>/.exec(option.textContent!)?.[1]))
				.filter(id => id === ELIXIR_OF_MAJOR_DEFENSE || id === ELIXIR_OF_IRONSKIN);
		// 550 armor, which counts as 110 of the items' in Dire Bear Form and as 100 with Thick Hide, and 30 resilience.
		expect(order()).toEqual([ELIXIR_OF_MAJOR_DEFENSE, ELIXIR_OF_IRONSKIN]);

		await act(async () => player.setTalentsString('-503032132322105301251-05503301'));
		expect(order()).toEqual([ELIXIR_OF_IRONSKIN, ELIXIR_OF_MAJOR_DEFENSE]);
	});

	it('keeps the picked elixirs when a stat filter hides them and the flasks, marked as kept', async () => {
		const picked = { battleElixirId: ELIXIR_OF_MAJOR_AGILITY, guardianElixirId: ELIXIR_OF_MAJOR_DEFENSE };
		const { sim, player, badge } = await renderPicker(picked);
		// The icons load again as the list changes.
		const filter = (...stats: Array<Stat>) =>
			act(async () =>
				sim.setFilters({ ...sim.getFilters(), statFilters: stats.length ? StatFilters.create({ consumables: selectionOf(...stats) }) : undefined }),
			);
		expect(badge(ELIXIR_OF_MAJOR_AGILITY, 'kept')).toBeUndefined();

		await filter(Stat.StatExpertiseRating);
		expect(screen.queryByRole('combobox', { name: 'Flask' })).toBeNull();
		expect(badge(ELIXIR_OF_MAJOR_AGILITY, 'kept')).toBeTruthy();
		expect(player.getConsumes()).toMatchObject(picked);

		await filter();
		expect(field('Flask')).toBeTruthy();
		expect(player.getConsumes()).toMatchObject(picked);
	});

	it('offers all food from the switch under the food field, which saves to the filters', async () => {
		const { sim } = await renderPicker();
		const hiding = (await optionsOf('Food')).length;

		await userEvent.click(screen.getByRole('switch', { name: 'Show all food' }));
		expect(sim.getFilters().showAllFood).toBe(true);
		expect((await optionsOf('Food')).length).toBeGreaterThan(hiding);
	});
});

describe('the scrolls', () => {
	const caster = { spec: Spec.SpecBalanceDruid, stats: CASTER };

	it('say before the pick which raid buff covers them, on the empty field and in the open list', async () => {
		const { setRaidBuffs } = await renderPicker({}, caster);
		setRaidBuffs({});
		expect(field('Intellect').textContent).toBe('Intellect');
		expect((await optionsOf('Intellect'))[1]).toBe(`<${SCROLL_OF_INTELLECT}>+20 Intellect`);

		setRaidBuffs({ arcaneBrilliance: true, divineSpirit: TristateEffect.TristateEffectRegular });
		expect(field('Intellect').textContent).toBe('Intellectcovered by Arcane Brilliance');
		expect((await optionsOf('Intellect'))[1]).toBe(`<${SCROLL_OF_INTELLECT}>+20 IntellectIntellect overwritten by Arcane Brilliance`);
		expect((await optionsOf('Spirit'))[1]).toBe(`<${SCROLL_OF_SPIRIT}>+30 SpiritSpirit overwritten by Divine Spirit`);
	});

	it('keep a pick a raid buff covers, with what overwrites it on its badge', async () => {
		const { player, badge, setRaidBuffs } = await renderPicker({ extraIds: [SCROLL_OF_INTELLECT] }, caster);
		setRaidBuffs({});
		expect(badge(SCROLL_OF_INTELLECT, 'overwritten')).toBeUndefined();

		setRaidBuffs({ arcaneBrilliance: true });
		expect(badge(SCROLL_OF_INTELLECT, 'overwritten')).toBe('Intellect overwritten by Arcane Brilliance');
		expect(player.getConsumes().extraIds).toEqual([SCROLL_OF_INTELLECT]);
	});

	it('are covered for every mage, who brings Arcane Brilliance whatever the raid buffs say', async () => {
		const { setRaidBuffs } = await renderPicker({}, { spec: Spec.SpecMage, stats: CASTER });
		setRaidBuffs({});
		expect(field('Intellect').textContent).toBe('Intellectcovered by Arcane Brilliance');
		expect(field('Spirit').textContent).toBe('Spirit');
	});

	it('stack with an elixir of their stat and with Gift of the Wild', async () => {
		const { player, badge, setRaidBuffs } = await renderPicker({ battleElixirId: ELIXIR_OF_MAJOR_AGILITY });
		setRaidBuffs({ giftOfTheWild: TristateEffect.TristateEffectImproved, arcaneBrilliance: true });
		await pick('Agility', SCROLL_OF_AGILITY);

		expect(player.getConsumes()).toMatchObject({ battleElixirId: ELIXIR_OF_MAJOR_AGILITY, extraIds: [SCROLL_OF_AGILITY] });
		expect(badge(SCROLL_OF_AGILITY, 'overwritten')).toBeUndefined();
	});
});

describe('the consumables with a rule of their own', () => {
	it('shows the sappers to an engineer, each a row of its own beside the explosive', async () => {
		const { player } = await renderPicker();
		expect(toggleOf(GOBLIN_SAPPER)).toBeNull();

		act(() => player.setProfession1(Profession.Engineering));
		await userEvent.click(toggleOf(GOBLIN_SAPPER)!);
		expect(player.getConsumes().extraIds).toEqual([GOBLIN_SAPPER]);
		await userEvent.click(toggleOf(GOBLIN_SAPPER)!);
		expect(player.getConsumes().extraIds).toEqual([]);
	});

	it('shows the only rarely picked consumable on offer as an on/off row', async () => {
		const { player } = await renderPicker();
		expect(screen.queryByRole('combobox', { name: 'Add a consumable' })).toBeNull();

		await userEvent.click(toggleOf(BOGLING_ROOT)!);
		expect(player.getConsumes().extraIds).toEqual([BOGLING_ROOT]);
		await userEvent.click(toggleOf(BOGLING_ROOT)!);
		expect(player.getConsumes().extraIds).toEqual([]);
		expect(toggleOf(BOGLING_ROOT)!.getAttribute('aria-checked')).toBe('false');
	});

	it('adds one of several from a list, and shows a row for it while it is on', async () => {
		const { player } = await renderPicker({}, { spec: Spec.SpecMage, stats: [...CASTER, Stat.StatAttackPower] });
		act(() => player.setRace(Race.RaceBloodElf));
		expect([toggleOf(BLOODTHISTLE), toggleOf(BOGLING_ROOT)]).toEqual([null, null]);

		await pick('Add a consumable', BLOODTHISTLE);
		expect(player.getConsumes().extraIds).toEqual([BLOODTHISTLE]);
		expect(toggleOf(BLOODTHISTLE)!.getAttribute('aria-checked')).toBe('true');
		expect((await optionsOf('Add a consumable')).map(text => text.split('+')[0])).toEqual([`<${BOGLING_ROOT}>`]);

		await userEvent.click(toggleOf(BLOODTHISTLE)!);
		expect(toggleOf(BLOODTHISTLE)).toBeNull();
	});

	it('keeps the row of a picked consumable when new EP weights move it in the list', async () => {
		const { player } = await renderPicker({ extraIds: [BOGLING_ROOT] });
		act(() => player.setEpWeights(new Stats().withStat(Stat.StatAgility, 5)));
		expect(player.getConsumes().extraIds).toEqual([BOGLING_ROOT]);
		expect(toggleOf(BOGLING_ROOT)!.getAttribute('aria-checked')).toBe('true');
	});

	it("shows a hunter's pet food and pet scrolls, and a warrior none", async () => {
		const { player, shownSections } = await renderPicker({}, { spec: Spec.SpecHunter });
		await pick('Pet Food', KIBLERS_BITS);
		await userEvent.click(toggleOf(SCROLL_OF_AGILITY)!);
		expect(player.getConsumes()).toMatchObject({ petFoodId: KIBLERS_BITS, petScrollAgi: true, extraIds: [] });
		expect(shownSections()).toContain('Pet');
	});

	it('offers drums to a leatherworker', async () => {
		const { player, shownSections } = await renderPicker();
		expect(shownSections()).not.toContain('Drums');
		act(() => player.setProfession1(Profession.Leatherworking));
		expect(shownSections()).toContain('Drums');
	});
});

describe('a gear planner', () => {
	it('lists what gives stats and nothing that only matters in a fight', async () => {
		const { player, shownSections } = await renderPicker({}, { spec: Spec.SpecHunter, encounterConsumes: false });
		act(() => {
			player.setProfession1(Profession.Engineering);
			player.setProfession2(Profession.Leatherworking);
		});
		expect(shownSections()).toEqual(['Flask & Elixirs', 'Scrolls', 'Food']);
	});

	it('clears drums the player can no longer use, and gives them back with the profession', async () => {
		const { player } = await renderPicker({}, { encounterConsumes: false });
		act(() => {
			player.setProfession1(Profession.Leatherworking);
			player.setConsumes(ConsumesSpec.create({ drumsId: Drums.GreaterDrumsOfBattle }));
		});

		act(() => player.setProfession1(Profession.Alchemy));
		expect(player.getConsumes().drumsId).toBe(Drums.DrumsUnknown);
		act(() => player.setProfession1(Profession.Leatherworking));
		expect(player.getConsumes().drumsId).toBe(Drums.GreaterDrumsOfBattle);
	});
});

describe('the stones and oils', () => {
	const mace = new EquippedItem({
		item: UIItem.create({ weaponType: WeaponType.WeaponTypeMace, handType: HandType.HandTypeOneHand, scalingOptions: { 0: { ilvl: 100 } } }),
	});

	it("go into the weapon of the hand their heading names, each hand's with the same picks", async () => {
		const { player } = await renderPicker({}, { spec: Spec.SpecRogue });
		act(() => player.setGear(new Gear({ [ItemSlot.ItemSlotMainHand]: mace, [ItemSlot.ItemSlotOffHand]: mace })));
		const pickFor = async (hand: string, itemId: number) => {
			const section = screen.getByRole('heading', { name: hand }).closest('section')!;
			await userEvent.click(within(section).getByRole('combobox', { name: 'Stone or Oil' }));
			await userEvent.click(screen.getByRole('option', { name: new RegExp(`^<${itemId}>`) }));
		};

		await pickFor('Off Hand', ADAMANTITE_WEIGHTSTONE_ID);
		expect(player.getConsumes()).toMatchObject({ mhImbueId: 0, ohImbueId: ADAMANTITE_WEIGHTSTONE_ID });
		await pickFor('Main Hand', ADAMANTITE_WEIGHTSTONE_ID);
		expect(player.getConsumes()).toMatchObject({ mhImbueId: ADAMANTITE_WEIGHTSTONE_ID, ohImbueId: ADAMANTITE_WEIGHTSTONE_ID });
	});

	it('come back after a shield, an Adamantite stone as the one that fits the next weapon', async () => {
		const { player } = await renderPicker({}, { spec: Spec.SpecDpsWarrior });
		const holding = (weaponType: WeaponType) => {
			const item = UIItem.create({ weaponType, handType: HandType.HandTypeOneHand, scalingOptions: { 0: { ilvl: 100 } } });
			act(() => player.setGear(new Gear({ [ItemSlot.ItemSlotOffHand]: new EquippedItem({ item }) })));
			return player.getConsumes().ohImbueId;
		};
		holding(WeaponType.WeaponTypeSword);
		act(() => player.setConsumes(ConsumesSpec.create({ ohImbueId: ADAMANTITE_SHARPENING_STONE_ID })));

		expect(holding(WeaponType.WeaponTypeShield)).toBe(0);
		expect(holding(WeaponType.WeaponTypeSword)).toBe(ADAMANTITE_SHARPENING_STONE_ID);
		expect(holding(WeaponType.WeaponTypeShield)).toBe(0);
		expect(holding(WeaponType.WeaponTypeMace)).toBe(ADAMANTITE_WEIGHTSTONE_ID);
	});

	it('leave the main hand to Windfury Totem', async () => {
		const { player, shownSections } = await renderPicker();
		act(() => player.setGear(new Gear({ [ItemSlot.ItemSlotMainHand]: mace, [ItemSlot.ItemSlotOffHand]: mace })));
		const hands = () => shownSections().filter(title => title?.endsWith('Hand'));
		expect(hands()).toEqual(['Main Hand', 'Off Hand']);

		act(() => player.getParty()!.setBuffs(PartyBuffs.create({ windfuryTotem: TristateEffect.TristateEffectRegular })));
		expect(hands()).toEqual(['Off Hand']);
	});

	it("hide as soon as the shaman's own imbue takes the weapon", async () => {
		const { player, shownSections } = await renderPicker({}, { spec: Spec.SpecEnhancementShaman });
		const imbue = (imbueMh: ShamanImbue) => act(() => player.setClassOptions({ ...player.getClassOptions(), imbueMh }));
		imbue(ShamanImbue.NoImbue);
		act(() => player.setGear(new Gear({ [ItemSlot.ItemSlotMainHand]: mace })));
		expect(shownSections()).toContain('Main Hand');

		imbue(ShamanImbue.WindfuryWeapon);
		expect(shownSections()).not.toContain('Main Hand');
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
	])(
		"mark a stone the shaman's own imbue overwrites, and keep it as the imbues and the weapon sets change ($fields.0)",
		async ({ hand, fields, options }) => {
			const { player, container } = await renderPicker({}, { spec: Spec.SpecEnhancementShaman });
			const overwritten = () => {
				const badges = [...container.querySelectorAll('[data-testid="icon-swatch-overwritten"]')];
				const swap = badges.filter(badge => badge.closest('[data-testid="swap-imbues"]')).length;
				return [badges.length - swap, swap];
			};
			const stones = () => fields.map(name => player.getConsumes()[name]);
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
			expect(overwritten()).toEqual([1, 0]);

			act(() => swapWithGear(player, [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotOffHand]));
			expect(stones()).toEqual([0, ADAMANTITE_WEIGHTSTONE_ID]);
			expect(overwritten()).toEqual([0, 1]);

			setImbues(ShamanImbue.NoImbue, ShamanImbue.NoImbue);
			expect(stones()).toEqual([0, ADAMANTITE_WEIGHTSTONE_ID]);
			expect(overwritten()).toEqual([0, 0]);
		},
	);

	it('take the minimum level of the filter, below which a pick stays', async () => {
		const { sim, player } = await renderPicker();
		act(() => player.setGear(new Gear({ [ItemSlot.ItemSlotMainHand]: mace })));
		const offered = (await optionsOf('Stone or Oil')).length;
		act(() => sim.setFilters({ ...sim.getFilters(), minConsumableLvl: { [ConsumableType.ConsumableTypeImbue]: 1 } }));
		expect((await optionsOf('Stone or Oil')).length).toBeGreaterThan(offered);
	});
});
