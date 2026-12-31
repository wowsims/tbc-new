import { ActionCategory } from '@generated/proto/api';
import type { UnitMetadata } from '@sim/player/player';
import { ActionId } from '@sim/proto/action_id';
import { describe, expect, it, vi } from 'vitest';

import { actionIdSets } from './action_id_sets';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

const named = (spellId: number, name: string, rank = 0) =>
	Object.assign(Object.create(ActionId.prototype), ActionId.fromSpellId(spellId, rank), { name, baseName: name.replace(/ \(Rank \d+\)/, '') }) as ActionId;

const aura = (id: ActionId, category = ActionCategory.ActionCategoryUnknown, extra: object = {}) => ({
	id,
	data: { maxStacks: 0, hasIcd: false, hasExclusiveEffect: false, category, menuGroup: '', ...extra },
});

const spell = (id: ActionId, category = ActionCategory.ActionCategoryUnknown, extra: object = {}) => ({
	id,
	data: { isCastable: true, prepullOnly: false, encounterOnly: false, category, menuGroup: '', ...extra },
});

const metadata = (auras: Array<ReturnType<typeof aura>>, spells: Array<ReturnType<typeof spell>> = []) =>
	({ getAuras: () => auras, getSpells: () => spells, getName: () => '' }) as unknown as UnitMetadata;

const menu = (options: Array<{ value: ActionId; submenu?: Array<unknown> }>) =>
	options.map(option => [option.value.name, ...(option.submenu ?? []).map(segment => (segment instanceof ActionId ? segment.name : segment))].join(' > '));

describe('aura sets', () => {
	// Sorted by name, as the metadata arrives.
	const auras = [
		aura(named(1, 'Battle Shout')),
		aura(named(2, 'Battle Shout (External)'), ActionCategory.ActionCategoryExternalBuff),
		aura(named(3, 'Flurry'), ActionCategory.ActionCategoryTalent, { maxStacks: 3 }),
		aura(named(4, 'Mighty Rage Potion'), ActionCategory.ActionCategoryConsumable),
		aura(named(5, 'Recklessness'), ActionCategory.ActionCategoryCooldown),
		aura(named(6, 'Unbridled Wrath (Rank 1)', 1), ActionCategory.ActionCategoryTalent),
		aura(named(7, 'Unbridled Wrath (Rank 2)', 2), ActionCategory.ActionCategoryTalent),
	];

	it('lists the categories in a fixed order ahead of the class auras', async () => {
		expect(menu(await actionIdSets.auras.getActionIDs(metadata(auras)))).toEqual([
			'Recklessness > cooldowns',
			'Mighty Rage Potion > consumables',
			'Flurry > talents',
			'Unbridled Wrath (Rank 1) > talents > Unbridled Wrath (Rank 2)',
			'Unbridled Wrath (Rank 2) > talents',
			'Battle Shout (External) > external_buffs',
			'Battle Shout',
		]);
	});

	it('categorises the filtered sets the same way', async () => {
		expect(menu(await actionIdSets.stackable_auras.getActionIDs(metadata(auras)))).toEqual(['Flurry > talents']);
	});

	it("lists an ICD trigger that shares its aura's id once", async () => {
		const clearcasting = aura(named(8, 'Clearcasting'), ActionCategory.ActionCategoryUnknown, { hasIcd: true });
		const trigger = aura(named(8, 'Clearcasting'), ActionCategory.ActionCategoryUnknown, { hasIcd: true });
		const omen = aura(named(9, 'Omen of Clarity'), ActionCategory.ActionCategoryUnknown, { hasIcd: true });
		const withTriggers = { ...metadata([clearcasting]), getIcdAuras: () => [trigger, omen] } as unknown as UnitMetadata;
		expect(menu(await actionIdSets.icd_auras.getActionIDs(withTriggers))).toEqual(['Clearcasting', 'Omen of Clarity']);
	});
});

describe('castable_spells', () => {
	const spells = [
		spell(named(10, 'Bloodthirst')),
		spell(named(11, 'Heroic Strike')),
		spell(named(12, 'Mighty Rage Potion'), ActionCategory.ActionCategoryConsumable),
		spell(named(13, 'Recklessness'), ActionCategory.ActionCategoryCooldown),
	];

	it('keeps the class spells under Spell, then the categories, then the placeholders', async () => {
		const options = await actionIdSets.castable_spells.getActionIDs(metadata([], spells));
		expect(menu(options).slice(0, 4)).toEqual([
			'Bloodthirst > spell',
			'Heroic Strike > spell',
			'Recklessness > cooldowns',
			'Mighty Rage Potion > consumables',
		]);
		expect(options.at(-1)?.submenu).toEqual(['placeholders']);
	});

	it('files the lower ranks of a spell under its highest rank, so the submenu row picks the highest', async () => {
		const ranked = [spell(named(20, 'Fireball (Rank 1)', 1)), spell(named(21, 'Fireball (Rank 3)', 3)), spell(named(22, 'Fireball (Rank 2)', 2))];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], ranked))).slice(0, 3)).toEqual([
			'Fireball (Rank 1) > spell > Fireball (Rank 3)',
			'Fireball (Rank 3) > spell',
			'Fireball (Rank 2) > spell > Fireball (Rank 3)',
		]);
	});

	it('leaves a rank that is a cooldown under Cooldowns when its higher rank is filed elsewhere', async () => {
		const split = [
			spell(named(23, 'Holy Shield (Rank 1)', 1), ActionCategory.ActionCategoryCooldown),
			spell(named(24, 'Holy Shield (Rank 2)', 2)),
			spell(named(25, 'Holy Shield (Rank 3)', 3), ActionCategory.ActionCategoryCooldown),
		];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], split))).slice(0, 3)).toEqual([
			'Holy Shield (Rank 2) > spell',
			'Holy Shield (Rank 1) > cooldowns > Holy Shield (Rank 3)',
			'Holy Shield (Rank 3) > cooldowns',
		]);
	});
});

describe('menu groups', () => {
	it('lists the groups, then Spell and the categories', async () => {
		const warrior = [
			spell(named(2457, 'Battle Stance'), ActionCategory.ActionCategoryUnknown, { menuGroup: 'stances' }),
			spell(named(30, 'Bloodthirst')),
			spell(named(2458, 'Berserker Stance'), ActionCategory.ActionCategoryUnknown, { menuGroup: 'stances' }),
			spell(named(34, 'Recklessness'), ActionCategory.ActionCategoryCooldown),
		];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], warrior))).slice(0, 4)).toEqual([
			'Battle Stance > stances',
			'Berserker Stance > stances',
			'Bloodthirst > spell',
			'Recklessness > cooldowns',
		]);
	});

	it('lists the groups, then the categories and the rest of the auras', async () => {
		const auras = [
			aura(named(60, 'Battle Shout')),
			aura(named(2457, 'Battle Stance'), ActionCategory.ActionCategoryUnknown, { menuGroup: 'stances' }),
			aura(named(63, 'Flurry'), ActionCategory.ActionCategoryTalent),
			aura(named(64, 'Recklessness'), ActionCategory.ActionCategoryCooldown),
		];
		expect(menu(await actionIdSets.auras.getActionIDs(metadata(auras)))).toEqual([
			'Battle Stance > stances',
			'Recklessness > cooldowns',
			'Flurry > talents',
			'Battle Shout',
		]);
	});

	it('files a cooldown with a group under the group, not cooldowns', async () => {
		const grouped = [spell(named(72, 'Recklessness'), ActionCategory.ActionCategoryCooldown, { menuGroup: 'my_group' })];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], grouped)))[0]).toBe('Recklessness > my_group');
	});

	it('files every rank of a grouped spell in the group, behind its highest rank', async () => {
		const ranked = [
			spell(named(74, 'Cat Form (Rank 1)', 1), ActionCategory.ActionCategoryUnknown, { menuGroup: 'forms' }),
			spell(named(75, 'Cat Form (Rank 2)', 2), ActionCategory.ActionCategoryUnknown, { menuGroup: 'forms' }),
			spell(named(76, 'Claw')),
		];
		expect(menu(await actionIdSets.castable_spells.getActionIDs(metadata([], ranked))).slice(0, 3)).toEqual([
			'Cat Form (Rank 1) > forms > Cat Form (Rank 2)',
			'Cat Form (Rank 2) > forms',
			'Claw > spell',
		]);
	});
});
