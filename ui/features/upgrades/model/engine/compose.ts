import type { RaidSimRequest } from './seams/sim-runner';
import type { SimItemSpec } from './slots';
import type { Race } from './types';

export type ComposePlayer = {
	name: string;
	race: Race;
	equipment: readonly SimItemSpec[];
	database?: Readonly<Record<string, unknown>>;
};

export function compose(skeleton: RaidSimRequest, player: ComposePlayer): RaidSimRequest {
	const req = structuredClone(skeleton) as Record<string, unknown>;
	delete req.simOptions;
	delete req.requestId;

	const raid = req.raid as {
		parties: Array<{ players: Array<Record<string, unknown>> }>;
	};
	const firstPlayer = raid.parties[0]?.players[0];
	if (!firstPlayer) {
		throw new Error('skeleton missing raid.parties[0].players[0]');
	}

	firstPlayer.name = player.name;
	firstPlayer.race = player.race;
	firstPlayer.equipment = { items: player.equipment.map(toProtoItem) };
	if (player.database) firstPlayer.database = player.database;

	return req;
}

function toProtoItem(spec: SimItemSpec): Record<string, unknown> {
	if (!spec.id) return {};
	const out: Record<string, unknown> = { id: spec.id };
	if (spec.randomSuffix) out.randomSuffix = spec.randomSuffix;
	if (spec.enchant) out.enchant = spec.enchant;
	if (spec.gems.length > 0) out.gems = [...spec.gems];
	return out;
}
