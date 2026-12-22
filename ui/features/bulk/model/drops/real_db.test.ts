import { Faction } from '@generated/proto/common';
import { RepFaction, type UIItem } from '@generated/proto/ui';
import type { Database } from '@sim/proto/database';
import { isRaidZone } from '@sim/proto/raids';
import { loadRealDatabase } from '@testing/sim/real_database';
import { describe, expect, it } from 'vitest';

import { dropsDungeonIlvls, dropsFactionItems, dropsLevelItems, dropsPhaseItems } from './items';
import { dropsItemSourceKeys, dropsNamesOf, dropsSourceTree, dropsZoneId } from './sources';

const LAST_PHASE = 5;

const db: Database = await loadRealDatabase();
const names = dropsNamesOf(db);
const all = db.getAllItems();
const leveled = dropsLevelItems(all, dropsDungeonIlvls(all, db));
const listed = (faction: Faction, phase = LAST_PHASE) => dropsFactionItems(dropsPhaseItems(leveled, phase), faction);
const zones = (category: string, items: UIItem[] = listed(Faction.Alliance)) =>
	(dropsSourceTree(items, names).find(node => node.key === category)?.children ?? []).map(node => names.zone(dropsZoneId(node.key)));

describe('Drops on the committed database', () => {
	it('lists the nine raids, and in phase 1 the three of it', () => {
		expect(zones('drop_raid')).toHaveLength(9);
		expect(zones('drop_raid', listed(Faction.Alliance, 1))).toEqual(["Gruul's Lair", 'Karazhan', "Magtheridon's Lair"]);
	});

	it('leaves out the five normal dungeons with no drop of level 100 and keeps their Heroics', () => {
		const LOW = ['Hellfire Ramparts', 'Mana-Tombs', 'The Blood Furnace', 'The Slave Pens', 'The Underbog'];
		const heroic = zones('drop_heroic');
		expect(heroic).toHaveLength(16);
		expect(heroic).toEqual(expect.arrayContaining(LOW));
		expect(zones('drop_dungeon').sort()).toEqual(heroic.filter(zone => !LOW.includes(zone!)).sort());
	});

	it('holds no raid drop on Heroic, so a raid boss has one key', () => {
		const heroicRaidKeys = all.flatMap(item => dropsItemSourceKeys(item, names)).filter(key => key.startsWith('heroic:') && isRaidZone(dropsZoneId(key)));
		expect(heroicRaidKeys).toEqual([]);
	});

	it('lists none of Kael’thas’s temporary weapons', () => {
		expect(leveled.filter(item => item.id >= 30311 && item.id <= 30318)).toEqual([]);
	});

	it('lists the arena seasons by their phase, and the honor gear', () => {
		const pvpKeys = (phase: number) => dropsSourceTree(listed(Faction.Horde, phase), names).find(node => node.key === 'pvp')!.leafKeys;
		expect(pvpKeys(1)).toEqual(['pvp:1', 'pvp:honor']);
		expect(pvpKeys(LAST_PHASE)).toEqual(['pvp:1', 'pvp:2', 'pvp:3', 'pvp:4', 'pvp:honor']);
	});

	it('lists the world bosses out in their zones', () => {
		const keys = new Set(listed(Faction.Alliance).flatMap(item => dropsItemSourceKeys(item, names)));
		// Doomwalker and Doom Lord Kazzak.
		expect(['world:3520:17711', 'world:3483:18728'].filter(key => !keys.has(key))).toEqual([]);
	});

	it('names every source it lists', () => {
		const unnamed = dropsSourceTree(listed(Faction.Unknown), names)
			.flatMap(category => [...category.children, ...category.children.flatMap(node => node.children)])
			.filter(node => /^[#\d]/.test(node.label));
		expect(unnamed).toEqual([]);
	});
});

describe('Drops on the quest, vendor and reputation sources', () => {
	const withKey = (faction: Faction, matches: (key: string) => boolean) => listed(faction).filter(item => dropsItemSourceKeys(item, names).some(matches));

	it('shows both sides the neutral reputations', () => {
		// Sporeggar is neutral too, but sells nothing of level 100.
		const NEUTRAL = [
			RepFaction.RepFactionCenarionExpedition,
			RepFaction.RepFactionTheConsortium,
			RepFaction.RepFactionAshtongueDeathsworn,
			RepFaction.RepFactionNetherwing,
			RepFaction.RepFactionOgriLa,
		];
		for (const faction of NEUTRAL) {
			const ids = (side: Faction) => withKey(side, key => key === `rep:${faction}`).map(item => item.id);
			expect(ids(Faction.Horde).length).toBeGreaterThan(0);
			expect(ids(Faction.Horde)).toEqual(ids(Faction.Alliance));
		}
	});

	it('shows each side its own reputation alone', () => {
		const has = (side: Faction, faction: RepFaction) => withKey(side, key => key === `rep:${faction}`).length > 0;
		expect([has(Faction.Alliance, RepFaction.RepFactionHonorHold), has(Faction.Horde, RepFaction.RepFactionHonorHold)]).toEqual([true, false]);
		expect([has(Faction.Alliance, RepFaction.RepFactionThrallmar), has(Faction.Horde, RepFaction.RepFactionThrallmar)]).toEqual([false, true]);
	});

	it('lists the Badge of Justice, the Sunmote and the quest items', () => {
		const counts = ['soldBy:badge', 'soldBy:sunmote', 'quest:'].map(prefix => withKey(Faction.Unknown, key => key.startsWith(prefix)).length);
		// The counts of section 3.1 of the port plan, whose items are all rare or better.
		expect(counts[0]).toBeGreaterThanOrEqual(191);
		expect(counts[1]).toBeGreaterThanOrEqual(28);
		expect(counts[2]).toBeGreaterThanOrEqual(237);
	});
});
