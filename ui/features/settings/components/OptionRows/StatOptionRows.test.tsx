import {
	BattleShout,
	BUFFS_CONFIG,
	CurseOfRecklessness,
	DEBUFFS_CONFIG,
	DemoralizingShout,
	FaerieFire,
	FireResistanceAura,
	FireResistanceTotem,
	GraceOfAirTotem,
	LeaderOfThePack,
	ManaTideTotem,
	PARTY_BUFFS_CONFIG,
	ShadowPriestDPS,
	SunderArmor,
} from '@features/settings/model/buffs_debuffs';
import { isMultiIconOption, relevantStatOptions, statOptionGroup } from '@features/settings/model/stat_options';
import { APLRotation } from '@generated/proto/apl';
import { Debuffs, IndividualBuffs, PartyBuffs, RaidBuffs, Stat, TristateEffect } from '@generated/proto/common';
import { UnitStat } from '@sim/proto/stats';
import { renderWithHost } from '@testing/react';
import { fillNames } from '@testing/sim/hooks';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { StatOptionRows } from './StatOptionRows';
import { ToggleRow } from './ToggleRow';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const SPEC = {
	autoRotation: () => APLRotation.create(),
	epStats: [Stat.StatAttackPower],
	displayStats: [UnitStat.fromStat(Stat.StatAttackPower)],
	presets: { epWeights: [] },
};
const { TristateEffectMissing, TristateEffectRegular, TristateEffectImproved } = TristateEffect;

const OPTIONS = [...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG, ...DEBUFFS_CONFIG];
const optionOf = (config: object) => OPTIONS.filter(option => option.config === config);
const groupWith = (config: object) => OPTIONS.filter(option => isMultiIconOption(option) && option.config.inputs.some(input => input === config));
const optionNames = async () => (await screen.findAllByRole('option')).map(option => option.textContent);

beforeAll(() => serveDatabase());

describe('StatOptionRows', () => {
	// In grids of their own the two would stand further apart than their rows.
	it('lays the single buffs and the groups out in one grid', async () => {
		const { host } = await makeIndividualSim({ config: SPEC });
		const options = [{ stats: [], config: ManaTideTotem }, ...groupWith(DemoralizingShout)];
		renderWithHost(<StatOptionRows options={options} />, host);

		const grid = (await screen.findByRole('switch')).closest('.grid');
		expect(grid).not.toBeNull();
		expect(screen.getByRole('combobox').closest('.grid')).toBe(grid);
	});

	// Demoralizing Shout and Demoralizing Roar share one category in the sim, so only the strongest applies.
	it('offers a group whose debuffs do not stack as one list, and a pick turns the others off', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		player.getRaid()!.setDebuffs(Debuffs.create({ demoralizingShout: TristateEffectImproved }));
		fillNames();
		renderWithHost(<StatOptionRows options={groupWith(DemoralizingShout)} />, host);

		expect(screen.queryByRole('switch')).toBeNull();
		await userEvent.click(await screen.findByRole('combobox'));
		await userEvent.click(await screen.findByRole('option', { name: 'Demoralizing Roar' }));

		const { demoralizingShout, demoralizingRoar } = player.getRaid()!.getDebuffs();
		expect([demoralizingShout, demoralizingRoar]).toEqual([TristateEffectMissing, TristateEffectRegular]);
	});

	it('names every buff of a group that is on, and picking the first leaves it alone', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		player.getParty()!.setBuffs(PartyBuffs.create({ fireResistanceAura: true, fireResistanceTotem: true }));
		fillNames();
		renderWithHost(<StatOptionRows options={groupWith(FireResistanceAura)} />, host);

		const list = await screen.findByRole('combobox');
		await waitFor(() => expect(list.textContent).toBe('Fire Resistance Aura, Fire Resistance Totem'));
		await userEvent.click(list);
		await userEvent.click(await screen.findByRole('option', { name: 'Fire Resistance Aura' }));
		const { fireResistanceAura, fireResistanceTotem } = player.getParty()!.getBuffs();
		expect([fireResistanceAura, fireResistanceTotem]).toEqual([true, false]);
		expect(screen.getByRole('combobox').textContent).toBe('Fire Resistance Aura');
	});

	it("says a group's note under its options", async () => {
		const { host } = await makeIndividualSim({ config: SPEC });
		fillNames();
		const note = 'Only the stronger one applies.';
		const group = statOptionGroup(
			'Armor',
			[
				{ config: FaerieFire, stats: [] },
				{ config: SunderArmor, stats: [] },
			],
			note,
		);
		renderWithHost(<StatOptionRows options={[group]} />, host);
		expect(screen.queryByText(note)).toBeNull();

		await userEvent.click(await screen.findByRole('combobox', { name: 'Armor' }));
		expect(await screen.findByText(note)).toBeDefined();
		expect(await optionNames()).not.toContain(note);
	});

	it('follows a loaded build that swaps one of several debuffs that are on', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		raid.setDebuffs(Debuffs.create({ faerieFire: TristateEffectRegular, curseOfRecklessness: true }));
		fillNames();
		const inputs = [FaerieFire, CurseOfRecklessness, SunderArmor];
		renderWithHost(<StatOptionRows options={[{ stats: [], config: { label: 'Armor', inputs } }]} />, host);
		await waitFor(() => expect(screen.getByRole('combobox').textContent).toBe('Faerie Fire, Curse of Recklessness'));

		act(() => raid.setDebuffs(Debuffs.create({ faerieFire: TristateEffectRegular, sunderArmor: true })));
		expect(screen.getByRole('combobox').textContent).toBe('Faerie Fire, Sunder Armor');
	});

	it('shows a group the stat filters hide once a loaded build picks one of its debuffs', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		player.getRaid()!.setDebuffs(Debuffs.create());
		fillNames();
		const hidden = relevantStatOptions(groupWith(DemoralizingShout), { includeBuffDebuffInputs: [], excludeBuffDebuffInputs: [] }, new Set());
		renderWithHost(<StatOptionRows options={hidden} />, host);
		expect(screen.queryByRole('combobox')).toBeNull();

		act(() => player.getRaid()!.setDebuffs(Debuffs.create({ demoralizingShout: TristateEffectRegular })));
		await waitFor(() => expect(screen.getByRole('combobox').textContent).toBe('Demoralizing Shout'));
	});

	it('gives a group its pick back when its inputs show again', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		raid.setBuffs(RaidBuffs.create());
		raid.setDebuffs(Debuffs.create({ sunderArmor: true }));
		// Arcane Brilliance stands in for a condition that hides the group's only input.
		const input = { ...SunderArmor, storeField: ['raid:debuffs', 'raid:buffs'] as const, showWhen: () => !raid.getBuffs().arcaneBrilliance };
		renderWithHost(<StatOptionRows options={[{ stats: [], config: { label: 'Armor', inputs: [input] } }]} />, host);

		act(() => raid.setBuffs(RaidBuffs.create({ arcaneBrilliance: true })));
		expect(raid.getDebuffs().sunderArmor).toBe(false);
		act(() => raid.setBuffs(RaidBuffs.create()));
		expect(raid.getDebuffs().sunderArmor).toBe(true);
	});

	// Demoralizing Shout's second level adds Improved Demoralizing Shout (spell 12879).
	it("offers each talent rank of a grouped debuff as an option, which sets the rank and turns the group's other debuff off", async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		raid.setDebuffs(Debuffs.create({ demoralizingRoar: TristateEffectRegular }));
		fillNames();
		renderWithHost(<StatOptionRows options={groupWith(DemoralizingShout)} />, host);

		await userEvent.click(await screen.findByRole('combobox'));
		await userEvent.click(await screen.findByRole('option', { name: /Spell 12879/ }));
		expect([raid.getDebuffs().demoralizingShout, raid.getDebuffs().demoralizingRoar]).toEqual([TristateEffectImproved, TristateEffectMissing]);

		await userEvent.click(screen.getByRole('combobox'));
		await userEvent.click(await screen.findByRole('option', { name: 'Demoralizing Shout' }));
		expect(raid.getDebuffs().demoralizingShout).toBe(TristateEffectRegular);
	});

	// Battle Shout keeps its fourth level, Solarian's Sapphire (item 30446), in a field of its own.
	it('offers a buff that a talent and an item improve as three levels', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const party = player.getParty()!;
		party.setBuffs(PartyBuffs.create());
		fillNames();
		renderWithHost(<StatOptionRows options={optionOf(BattleShout)} />, host);
		const pick = async (name: string | RegExp) => {
			await userEvent.click(await screen.findByRole('combobox', { name: 'Battle Shout' }));
			await userEvent.click(await screen.findByRole('option', { name }));
			return [party.getBuffs().battleShout, party.getBuffs().bsSolarianSapphire];
		};

		expect(await pick(/Spell 12861.*Item 30446/)).toEqual([TristateEffectImproved, true]);
		expect(await pick(/Spell 12861$/)).toEqual([TristateEffectImproved, false]);
		expect(await pick('Battle Shout')).toEqual([TristateEffectRegular, false]);
		expect(await pick('settings_tab.rows.none')).toEqual([TristateEffectMissing, false]);
	});

	// Mana Tide Totems counts the totems, up to 4, and has no improving talents.
	it('shows a capped count as one, which counts up to its cap', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		fillNames();
		renderWithHost(<ToggleRow player={player} config={ManaTideTotem} />, host);

		expect(screen.queryByRole('combobox')).toBeNull();
		await userEvent.click(await screen.findByRole('switch'));
		const more = screen.getByRole('button', { name: 'settings_tab.rows.more' });
		for (let count = 1; count < 4; count++) await userEvent.click(more);
		expect(player.getParty()!.getBuffs().manaTideTotems).toBe(4);
		expect((more as HTMLButtonElement).disabled).toBe(true);

		await userEvent.click(screen.getByRole('button', { name: 'settings_tab.rows.less' }));
		expect(player.getParty()!.getBuffs().manaTideTotems).toBe(3);
		await userEvent.click(screen.getByText('3'));
		expect(player.getParty()!.getBuffs().manaTideTotems).toBe(3);
	});

	// A Shadow Priest's DPS goes up to 9999.
	it('takes a count too high to step to as a typed number, up to its cap, and 0 turns it off', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		player.setBuffs(IndividualBuffs.create());
		fillNames();
		renderWithHost(<ToggleRow player={player} config={ShadowPriestDPS} />, host);
		expect(screen.queryByRole('textbox')).toBeNull();
		await userEvent.click(await screen.findByRole('switch', { name: 'Vampiric Touch' }));
		// The help mark alone, without the − and + of a low count.
		expect(screen.getAllByRole('button')).toHaveLength(1);
		const type = async (text: string) => {
			const box = screen.getByRole('textbox', { name: 'Vampiric Touch' });
			await userEvent.clear(box);
			await userEvent.type(box, text);
			await userEvent.tab();
			return player.getBuffs().shadowPriestDps;
		};

		expect(await type('800')).toBe(800);
		expect(await type('2000')).toBe(2000);
		expect(await type('20000')).toBe(9999);
		expect(await type('0')).toBe(0);
		expect(screen.queryByRole('textbox')).toBeNull();
	});

	// Grace of Air Totem's second level adds Enhancing Totems (spell 16295).
	it('offers a buff that a talent improves as a list of its levels beside None', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const party = player.getParty()!;
		party.setBuffs(PartyBuffs.create());
		fillNames();
		renderWithHost(<StatOptionRows options={optionOf(GraceOfAirTotem)} />, host);

		const list = await screen.findByRole('combobox', { name: 'Grace of Air Totem' });
		expect(await screen.findByLabelText('Spell 25359')).toBeDefined();
		await userEvent.click(list);
		await waitFor(async () => expect((await optionNames()).slice(1)).toEqual(['Grace of Air Totem', 'Grace of Air Totem+Spell 16295']));
		await userEvent.click(screen.getByRole('option', { name: /Spell 16295/ }));
		expect(party.getBuffs().graceOfAirTotem).toBe(TristateEffectImproved);
		await waitFor(() => expect(within(list).getAllByTestId('unit-picker-item-icon')).toHaveLength(1));

		act(() => party.setBuffs(PartyBuffs.create({ graceOfAirTotem: TristateEffectRegular })));
		expect(within(list).queryAllByTestId('unit-picker-item-icon')).toHaveLength(0);
		await userEvent.click(list);
		await userEvent.click(await screen.findByRole('option', { name: 'settings_tab.rows.none' }));
		expect(party.getBuffs().graceOfAirTotem).toBe(TristateEffectMissing);
	});

	// Leader of the Pack's second level adds the Idol of the Raven Goddess (item 32387).
	it('offers a buff that an item improves as a list, with the item named after the buff', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const party = player.getParty()!;
		party.setBuffs(PartyBuffs.create());
		fillNames();
		renderWithHost(<StatOptionRows options={optionOf(LeaderOfThePack)} />, host);

		await userEvent.click(await screen.findByRole('combobox', { name: 'Leader of the Pack' }));
		await userEvent.click(await screen.findByRole('option', { name: /Item 32387/ }));
		expect(party.getBuffs().leaderOfThePack).toBe(TristateEffectImproved);
	});

	it('gives a buff with levels its level back when it shows again', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		const party = player.getParty()!;
		raid.setDebuffs(Debuffs.create());
		party.setBuffs(PartyBuffs.create({ graceOfAirTotem: TristateEffectImproved }));
		// Misery stands in for a condition that hides the input.
		const input = { ...GraceOfAirTotem, storeField: ['raid:partyBuffs', 'raid:debuffs'] as const, showWhen: () => !raid.getDebuffs().misery };
		renderWithHost(<StatOptionRows options={[{ stats: [], config: input }]} />, host);

		act(() => raid.setDebuffs(Debuffs.create({ misery: true })));
		expect(party.getBuffs().graceOfAirTotem).toBe(TristateEffectMissing);
		expect(screen.queryByRole('combobox')).toBeNull();
		act(() => raid.setDebuffs(Debuffs.create()));
		expect(party.getBuffs().graceOfAirTotem).toBe(TristateEffectImproved);
		expect(screen.getByRole('combobox')).toBeDefined();
	});

	it('hides or disables a buff with levels that is off as its condition says', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		player.getParty()!.setBuffs(PartyBuffs.create());
		raid.setDebuffs(Debuffs.create());
		// Misery stands in for the condition.
		const allowed = () => !raid.getDebuffs().misery;
		const input = { ...GraceOfAirTotem, storeField: ['raid:partyBuffs', 'raid:debuffs'] as const };
		const options = [
			{ stats: [], config: { ...input, label: 'Hidden', showWhen: allowed } },
			{ stats: [], config: { ...input, label: 'Disabled', enableWhen: allowed } },
		];
		renderWithHost(<StatOptionRows options={options} />, host);
		await screen.findByRole('combobox', { name: 'Hidden' });

		act(() => raid.setDebuffs(Debuffs.create({ misery: true })));
		expect(screen.queryByRole('combobox', { name: 'Hidden' })).toBeNull();
		expect((screen.getByRole('combobox', { name: 'Disabled' }) as HTMLButtonElement).disabled).toBe(true);
	});

	it('shows no icon for a group left with one on/off buff while none is picked', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		player.getParty()!.setBuffs(PartyBuffs.create());
		fillNames();
		const left = relevantStatOptions(
			groupWith(FireResistanceTotem),
			{ includeBuffDebuffInputs: [], excludeBuffDebuffInputs: [FireResistanceAura] },
			new Set([Stat.StatFireResistance]),
		);
		renderWithHost(<StatOptionRows options={left} />, host);

		await screen.findByRole('combobox', { name: 'settings_tab.raid_buffs.fire_resistance' });
		await act(async () => new Promise(resolve => setTimeout(resolve, 50)));
		expect(screen.queryByLabelText(/^Spell /)).toBeNull();
	});

	it("leaves a row on when its icon's badge is pressed, which says why the buff is kept, and turns it off on a press on the icon", async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		player.getParty()!.setBuffs(PartyBuffs.create({ manaTideTotems: 1 }));
		fillNames();
		renderWithHost(<ToggleRow player={player} config={{ ...ManaTideTotem, keptBy: () => true }} />, host);

		await userEvent.click(await screen.findByTestId('icon-swatch-kept'));
		expect(player.getParty()!.getBuffs().manaTideTotems).toBe(1);
		await userEvent.click(await screen.findByLabelText('Spell 16190'));
		expect(player.getParty()!.getBuffs().manaTideTotems).toBe(0);
	});

	it('keeps a pick made in the list as the stat filter hides the rest of its group', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		raid.setDebuffs(Debuffs.create());
		const group = groupWith(DemoralizingShout);
		const lists = { includeBuffDebuffInputs: [], excludeBuffDebuffInputs: [] };
		const { rerender } = renderWithHost(<StatOptionRows options={group} />, host);

		await userEvent.click(screen.getByRole('combobox'));
		await userEvent.click(await screen.findByRole('option', { name: 'Demoralizing Roar' }));
		rerender(<StatOptionRows options={relevantStatOptions(group, lists, new Set())} />);
		await act(async () => new Promise(resolve => setTimeout(resolve, 50)));
		expect(raid.getDebuffs().demoralizingRoar).toBe(TristateEffectRegular);
		expect(screen.getByRole('combobox').textContent).toBe('Demoralizing Roar');
	});

	it('keeps a pick made in the list as another buff of its group hides', async () => {
		const { player, host } = await makeIndividualSim({ config: SPEC });
		const raid = player.getRaid()!;
		raid.setBuffs(RaidBuffs.create());
		raid.setDebuffs(Debuffs.create());
		const storeField = ['raid:buffs', 'raid:debuffs'] as const;
		// Arcane Brilliance stands in for the condition.
		const inputs = [
			{ ...FaerieFire, storeField, showWhen: () => !raid.getBuffs().arcaneBrilliance },
			{ ...SunderArmor, storeField },
		];
		renderWithHost(<StatOptionRows options={[{ stats: [], config: { label: 'Group', inputs } }]} />, host);

		await userEvent.click(screen.getByRole('combobox'));
		await userEvent.click(await screen.findByRole('option', { name: 'Sunder Armor' }));
		act(() => raid.setBuffs(RaidBuffs.create({ arcaneBrilliance: true })));
		await act(async () => new Promise(resolve => setTimeout(resolve, 50)));
		expect(raid.getDebuffs().sunderArmor).toBe(true);
	});
});
