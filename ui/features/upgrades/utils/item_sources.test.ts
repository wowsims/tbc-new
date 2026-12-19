import { describe, expect, it } from 'vitest';

import type { ItemSource } from '../model/engine/pool';
import { testItem, testSourcesOf } from '../testing/db_pool';
import { loadEnglishBundles } from '../testing/locales';
import { rowSourceDetail } from './format';

const sourcesOfId = (id: number) => {
	const item = testItem(id);
	if (!item) throw new Error(`db.json has no item ${id}`);
	return testSourcesOf(item);
};

describe('itemSourcesFromDb over db.json and tier-exchange.json', () => {
	it.each<[string, number, ItemSource[]]>([
		[
			'gives a tier piece its token from the exchange file, with the token id',
			29073,
			[{ kind: 'token', zone: 'Karazhan', boss: 'Prince Malchezaar', token: 'Helm of the Fallen Champion', tokenId: 29760 }],
		],
		[
			'gives a tank or healer tier piece its token too',
			29066,
			[{ kind: 'token', zone: "Magtheridon's Lair", boss: 'Magtheridon', token: 'Chestguard of the Fallen Champion', tokenId: 29754 }],
		],
		[
			'gives a Sunmote upgrade its base item as the token, at the base item’s drop',
			34386,
			[{ kind: 'token', zone: 'Sunwell Plateau', boss: 'Kalecgos', token: 'Sunmote + Pantaloons of Calming Strife' }],
		],
		[
			'gives a Sunmote helm its Kil’jaeden base even though the trade lowers the item level',
			34401,
			[{ kind: 'token', zone: 'Sunwell Plateau', boss: "Kil'jaeden", token: 'Sunmote + Helm of Burning Righteousness' }],
		],
		['gives a Gladiator piece one arena source with no season', 33688, [{ kind: 'pvp', via: 'arena' }]],
		['gives an epic wowsims states no source for one unknown source', 28645, [{ kind: 'unknown' }]],
		[
			'files a Magisters’ Terrace heroic drop under the zone, marked heroic, and never under the heroic bucket',
			34472,
			[{ kind: 'raid', zone: "Magisters' Terrace", boss: 'Priestess Delrissa', heroic: true }],
		],
		['gives a heroic drop elsewhere one heroic source naming its dungeon', 29240, [{ kind: 'heroic', dungeon: 'Mana-Tombs' }]],
		['names a craft’s profession once', 34370, [{ kind: 'crafted', profession: 'Leatherworking' }]],
		['names a reputation vendor’s faction and standing', 29119, [{ kind: 'rep', faction: 'The Consortium', standing: 'Exalted' }]],
	])('%s', (_title, id, expected) => {
		expect(sourcesOfId(id)).toEqual(expected);
	});
});

describe('the Source cell text from wowsims facts', () => {
	loadEnglishBundles();

	it('equals the bundled universes’ text for a db raid row and a token row', () => {
		const row = (id: number) => {
			const sources = sourcesOfId(id);
			return { source: sources[0]!, sources };
		};
		expect(rowSourceDetail(row(32332))).toBe('Black Temple · Reliquary of the Lost');
		expect(rowSourceDetail(row(30993))).toBe('Black Temple (N) · The Illidari Council');
	});
});
