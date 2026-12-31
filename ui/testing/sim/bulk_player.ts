import { Race } from '@generated/proto/common';
import type { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { raceToFaction } from '@sim/proto/utils';
import { seedBulkSettings } from '@sim/settings/bulk_settings';
import { createSimStore, patchSlice, PLAYER_FIELDS, seedKeyed, type SimStore, zeroVersions } from '@sim/state/sim_store';

import { memoryEnv } from './memory_env';

// A warrior over a real store with the batch settings seeded, which is all the batch and enchant preset models read.
// Its storage is a map of its own, so what it stores loads back.
export const makeBulkPlayer = ({ sim, ...parts }: { sim?: object } & Record<string, unknown> = {}): Player<any> => {
	const player = {
		storeKey: 0,
		sim: { store: createSimStore(), env: { storage: memoryEnv().storage }, ...sim },
		getPlayerSpec: () => PlayerSpecs.DpsWarrior,
		getPlayerClass: () => PlayerSpecs.getPlayerClass(PlayerSpecs.DpsWarrior),
		...parts,
	} as unknown as Player<any>;
	seedBulkSettings(player);
	return player;
};

// A human warrior on phase 1 whose Drops setup reads `db`. Its faction follows the race in its slice, which `slice` adds to.
export const makeDropsPlayer = ({ db, slice = {}, sim, ...parts }: { db: object; slice?: object; sim?: object } & Record<string, unknown>): Player<any> => {
	const player: Player<any> = makeBulkPlayer({
		getFaction: () => raceToFaction[player.sim.store.getState().players[player.storeKey].race as Race],
		getSpec: () => PlayerSpecs.DpsWarrior.specID,
		getClass: () => PlayerSpecs.DpsWarrior.classID,
		...parts,
		sim: {
			getPhase(this: { store: SimStore }) {
				return this.store.getState().sim.phase;
			},
			db,
			...sim,
		},
	});
	patchSlice(player.sim.store, 'sim', { phase: 1 });
	seedKeyed(player.sim.store, 'players', player.storeKey, { race: Race.RaceHuman, v: zeroVersions(PLAYER_FIELDS), ...slice } as never);
	return player;
};
