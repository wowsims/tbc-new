import { BulkSimItemSlot } from '@sim/bulk/utils';
import {
	BOTANICA,
	dropsItemListFixture,
	dropsNamesFixture,
	dropsTreeFixture,
	FELSTRIKER,
	FREYWINN,
	IRON_HAND,
	MECHANAR,
	PATHALEON,
	SARANNIS,
	WARP_SPLINTER,
} from '@testing/storybook/fixtures/bulk-drops';
import { describe, expect, it, vi } from 'vitest';

import { DROPS_RAIL_ALL, dropsOtherSources, dropsRailGroups, dropsRailKeys, dropsRailParents, type DropsRailState } from './rail';

vi.mock('@i18n/config', () => ({
	default: { t: (key: string) => key },
}));

const BOTANICA_PARENT = `parent:drop:${BOTANICA}`;
const MECHANAR_PARENT = `parent:drop:${MECHANAR}`;
const leaf = (zoneId: number, npcId: number) => `drop:${zoneId}:${npcId}`;

const list = dropsItemListFixture();
const names = dropsNamesFixture();
const parents = dropsRailParents(list, dropsTreeFixture(), names);
const bySource = dropsRailGroups(list, 'source', parents);
const keys = (view: Partial<DropsRailState>) =>
	dropsRailKeys(bySource, { grouping: 'source', openKey: DROPS_RAIL_ALL, medium: true, expanded: new Set(), ...view });

describe('dropsRailGroups', () => {
	it('lists All, then each parent before its sources in tree order, each source under its parent', () => {
		expect(bySource.map(group => group.key)).toEqual([
			DROPS_RAIL_ALL,
			BOTANICA_PARENT,
			leaf(BOTANICA, SARANNIS),
			leaf(BOTANICA, FREYWINN),
			leaf(BOTANICA, WARP_SPLINTER),
			MECHANAR_PARENT,
			leaf(MECHANAR, IRON_HAND),
			leaf(MECHANAR, PATHALEON),
		]);
		expect(bySource.slice(-2).map(({ title, source, parent }) => [title, source, parent])).toEqual([
			['Gatewatcher Iron-Hand', leaf(MECHANAR, IRON_HAND), MECHANAR_PARENT],
			['Pathaleon the Calculator', leaf(MECHANAR, PATHALEON), MECHANAR_PARENT],
		]);
	});

	it('lists All as the list itself, then one group per slot', () => {
		const bySlot = dropsRailGroups(list, 'slot', []);
		expect(bySlot[0].items).toBe(list.items);
		expect(bySlot.map(group => group.key)).toEqual([
			DROPS_RAIL_ALL,
			...[BulkSimItemSlot.ItemSlotHands, BulkSimItemSlot.ItemSlotFinger, BulkSimItemSlot.ItemSlotHandWeapon].map(slot => `slot:${slot}`),
		]);
	});
});

describe('dropsOtherSources', () => {
	it('names every selected source of the item but the one its row sits under', () => {
		const felstriker = list.items.find(entry => entry.item.id === FELSTRIKER)!;
		expect(dropsOtherSources(felstriker, leaf(BOTANICA, WARP_SPLINTER), names)).toEqual(['Gatewatcher Iron-Hand']);
		expect(dropsOtherSources(felstriker, undefined, names)).toEqual(['Warp Splinter', 'Gatewatcher Iron-Hand']);
	});
});

describe('dropsRailKeys', () => {
	it('reaches every entry by slot', () => {
		const bySlot = dropsRailGroups(list, 'slot', []);
		expect(dropsRailKeys(bySlot, { grouping: 'slot', openKey: DROPS_RAIL_ALL, medium: true, expanded: new Set() })).toEqual(bySlot.map(group => group.key));
	});

	it('reaches the sources of the expanded parents from md up, and an open source under a collapsed one', () => {
		expect(keys({})).toEqual([DROPS_RAIL_ALL]);
		expect(keys({ expanded: new Set([MECHANAR_PARENT]) })).toEqual([DROPS_RAIL_ALL, leaf(MECHANAR, IRON_HAND), leaf(MECHANAR, PATHALEON)]);
		expect(keys({ openKey: leaf(MECHANAR, PATHALEON) })).toEqual([DROPS_RAIL_ALL, leaf(MECHANAR, PATHALEON)]);
	});

	it('reaches the parents below md, and the open source in its place among them', () => {
		expect(keys({ medium: false, expanded: new Set([MECHANAR_PARENT]) })).toEqual([DROPS_RAIL_ALL, BOTANICA_PARENT, MECHANAR_PARENT]);
		expect(keys({ medium: false, openKey: leaf(BOTANICA, WARP_SPLINTER) })).toEqual([
			DROPS_RAIL_ALL,
			BOTANICA_PARENT,
			leaf(BOTANICA, WARP_SPLINTER),
			MECHANAR_PARENT,
		]);
	});
});
