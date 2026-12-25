import { DungeonDifficulty, type UIItem } from '@generated/proto/ui';
import { isPVPItem } from '@sim/proto/items';
import { professionNames, REP_FACTION_NAMES, REP_LEVEL_NAMES } from '@sim/proto/names';

import type { ItemSource } from '../model/engine/pool';
import { nameBeforeOverrunKey } from './gear_selector_source';

export type SourceDb = {
	getZone(zoneId: number): { name: string } | null;
	getNpc(npcId: number): { name: string } | null;
	getItemById(id: number): UIItem | undefined;
};

export type TierExchange = {
	tokens: readonly { tokenId: number; tokenName: string; zone: string; boss: string; pieceIds: readonly number[] }[];
	sunmote: readonly { baseId: number; upgradeId: number }[];
};

export type ExchangeIndex = {
	tokenByPiece: ReadonlyMap<number, TierExchange['tokens'][number]>;
	baseByUpgrade: ReadonlyMap<number, number>;
};

export const indexExchange = (exchange: TierExchange): ExchangeIndex => ({
	tokenByPiece: new Map(exchange.tokens.flatMap(token => token.pieceIds.map(pieceId => [pieceId, token] as const))),
	baseByUpgrade: new Map(exchange.sunmote.map(row => [row.upgradeId, row.baseId])),
});

export const MAGISTERS_TERRACE_ZONE_ID = 4131;

export const isHeroicFiveManDrop = (drop: { zoneId: number; difficulty: DungeonDifficulty }): boolean =>
	drop.difficulty === DungeonDifficulty.DifficultyHeroic && drop.zoneId !== MAGISTERS_TERRACE_ZONE_ID;

const bossOf = (db: SourceDb, npcId: number): string | undefined => {
	const name = db.getNpc(npcId)?.name;
	return name === undefined ? undefined : (nameBeforeOverrunKey(name) ?? name);
};

const withBoss = <S extends object>(source: S, boss: string | undefined): S & { boss?: string } => (boss === undefined ? source : { ...source, boss });

function sourceFromDbEntry(entry: UIItem['sources'][number], db: SourceDb): ItemSource | undefined {
	const { source } = entry;
	switch (source.oneofKind) {
		case 'drop': {
			const { zoneId, npcId, difficulty } = source.drop;
			const zone = db.getZone(zoneId)?.name;
			if (zone === undefined) return undefined;
			if (isHeroicFiveManDrop(source.drop)) return { kind: 'heroic', dungeon: zone };
			const heroic = difficulty === DungeonDifficulty.DifficultyHeroic;
			return withBoss({ kind: 'raid' as const, zone, ...(heroic ? { heroic: true } : {}) }, bossOf(db, npcId));
		}
		case 'crafted': {
			const profession = professionNames.get(source.crafted.profession);
			return profession === undefined ? undefined : { kind: 'crafted', profession };
		}
		case 'rep':
			return { kind: 'rep', faction: REP_FACTION_NAMES[source.rep.repFactionId], standing: REP_LEVEL_NAMES[source.rep.repLevel] };
		default:
			return undefined;
	}
}

function sunmoteSource(baseId: number, db: SourceDb): ItemSource | undefined {
	const base = db.getItemById(baseId);
	if (!base) return undefined;
	const drop = base.sources.map(entry => sourceFromDbEntry(entry, db)).find(s => s?.kind === 'raid');
	if (drop?.kind !== 'raid') return undefined;
	return withBoss({ kind: 'token' as const, zone: drop.zone, token: `Sunmote + ${base.name}` }, drop.boss);
}

export function itemSourcesFromDb(item: UIItem, db: SourceDb, exchange: ExchangeIndex): ItemSource[] {
	const found: ItemSource[] = [];
	for (const entry of item.sources) {
		const source = sourceFromDbEntry(entry, db);
		if (source) found.push(source);
	}
	const token = exchange.tokenByPiece.get(item.id);
	if (token) found.push({ kind: 'token', zone: token.zone, boss: token.boss, token: token.tokenName, tokenId: token.tokenId });
	const baseId = exchange.baseByUpgrade.get(item.id);
	const sunmote = baseId === undefined ? undefined : sunmoteSource(baseId, db);
	if (sunmote) found.push(sunmote);
	if (isPVPItem(item)) found.push({ kind: 'pvp', via: 'arena' });
	const seen = new Set<string>();
	const unique = found.filter(source => {
		const key = JSON.stringify(source);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	return unique.length > 0 ? unique : [{ kind: 'unknown' }];
}
