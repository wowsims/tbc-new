import type { SettingsCardId, SettingsCardView } from '@features/settings/model/card_summaries';
import type { ResolvedIcon } from '@ui-kit/Field/types';

import { wowheadIconUrl } from './gear';

const icons = (files: ReadonlyArray<string>): ResolvedIcon[] => files.map(file => ({ iconUrl: wowheadIconUrl(file), name: file }));

const CARDS: ReadonlyArray<SettingsCardView> = [
	{ id: 'character', title: 'Character', lines: ['Orc · Engineering, Blacksmithing'], icons: icons(['inv_misc_quiver_08', 'inv_ammo_arrow_02']) },
	{ id: 'encounter', title: 'Encounter', lines: ['3:00 ±5s · 1 target', 'Hyjal Summit · Undead · level 73'], icons: [] },
	{
		id: 'consumables',
		title: 'Consumables',
		lines: ['5 selected'],
		icons: icons(['inv_potion_41', 'inv_potion_76', 'inv_potion_61', 'inv_misc_food_64', 'inv_stone_sharpeningstone_05']),
	},
	{
		id: 'buffs',
		title: 'Buffs & Debuffs',
		lines: ['3 buffs · 2 debuffs'],
		icons: icons([
			'spell_holy_magicalsentry',
			'spell_nature_regeneration',
			'spell_holy_fistofjustice',
			'ability_hunter_snipershot',
			'ability_warrior_sunder',
		]),
	},
];

/** The page's four cards, each with the given parts of it replaced. */
export const settingsCardViews = (parts: Partial<Record<SettingsCardId, Partial<SettingsCardView>>> = {}): SettingsCardView[] =>
	CARDS.map(card => ({ ...card, ...parts[card.id] }));
