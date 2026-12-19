import type { UnitMetadata } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { describe, expect, it, vi } from 'vitest';

import { actionIdSets } from './action_id_sets';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const named = (spellId: number, name: string, rank = 0) =>
	Object.assign(Object.create(ActionId.prototype), ActionId.fromSpellId(spellId, rank), { name, baseName: name.replace(/ \(Rank \d+\)/, '') }) as ActionId;

const aura = (id: ActionId, extra: object = {}) => ({
	id,
	data: { maxStacks: 0, hasIcd: false, hasExclusiveEffect: false, menuGroup: '', ...extra },
});

const spell = (id: ActionId, extra: object = {}) => ({
	id,
	data: { isCastable: true, prepullOnly: false, encounterOnly: false, isMajorCooldown: false, isPotion: false, isConjured: false, menuGroup: '', ...extra },
});

const metadata = (auras: Array<ReturnType<typeof aura>>, spells: Array<ReturnType<typeof spell>> = []) =>
	({ getAuras: () => auras, getSpells: () => spells, getName: () => '' }) as unknown as UnitMetadata;

const menu = (options: Array<{ value: ActionId; submenu?: Array<unknown>; headerText?: string }>) =>
	options
		.filter(option => !option.headerText)
		.map(option => [option.value.name, ...(option.submenu ?? []).map(segment => (segment instanceof ActionId ? segment.name : segment))].join(' > '));

describe('menu groups', () => {
	it('lists the groups first, then Spell and Cooldowns', async () => {
		const warrior = [
			spell(named(2457, 'Battle Stance'), { menuGroup: 'stances' }),
			spell(named(30, 'Bloodthirst')),
			spell(named(2458, 'Berserker Stance'), { menuGroup: 'stances' }),
			spell(named(34, 'Recklessness'), { isMajorCooldown: true }),
		];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], warrior))).slice(0, 4)).toEqual([
			'Battle Stance > stances',
			'Berserker Stance > stances',
			'Bloodthirst > spell',
			'Recklessness > cooldowns',
		]);
	});

	it('files a cooldown with a group under the group, not cooldowns', async () => {
		const grouped = [spell(named(72, 'Recklessness'), { isMajorCooldown: true, menuGroup: 'my_group' })];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], grouped)))[0]).toBe('Recklessness > my_group');
	});

	it('files every rank of a grouped spell in the group, behind its highest rank', async () => {
		const ranked = [
			spell(named(74, 'Cat Form (Rank 1)', 1), { menuGroup: 'forms' }),
			spell(named(75, 'Cat Form (Rank 2)', 2), { menuGroup: 'forms' }),
			spell(named(76, 'Claw')),
		];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], ranked))).slice(0, 3)).toEqual([
			'Cat Form (Rank 1) > forms > Cat Form',
			'Cat Form (Rank 2) > forms > Cat Form',
			'Claw > spell',
		]);
	});

	it('lists the grouped auras first, then the rest, in every aura set', async () => {
		const auras = [
			aura(named(60, 'Battle Shout')),
			aura(named(2457, 'Battle Stance'), { menuGroup: 'stances' }),
			aura(named(63, 'Flurry'), { maxStacks: 3 }),
			aura(named(2458, 'Berserker Stance'), { menuGroup: 'stances', maxStacks: 1 }),
		];
		expect(menu(await actionIdSets.auras.getActionIDs(metadata(auras)))).toEqual([
			'Battle Stance > stances',
			'Berserker Stance > stances',
			'Battle Shout',
			'Flurry',
		]);
		expect(menu(await actionIdSets.stackable_auras.getActionIDs(metadata(auras)))).toEqual(['Berserker Stance > stances', 'Flurry']);
	});
});
