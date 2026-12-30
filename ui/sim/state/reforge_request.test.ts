// The gem cache key covers every batch stat constraint. One the gems cannot move still decides
// whether a gear set's solve is infeasible, and an infeasible gear set keeps its own gems instead of
// the optimizer's; the cache keys a gear set without its gems, so only the key can tell the two apart.
import { BulkStatConstraint, BulkStatConstraintOp, ReforgeGemOption, ReforgeOptimizeRequest, ReforgeSettings } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { Debuffs, EquipmentSpec, GemColor, PartyBuffs, Profession, Race, Spec, Stat } from '@generated/proto/common';
import { SavedSettings, UIDatabase } from '@generated/proto/ui';
import { DpsWarrior, DpsWarrior_Options } from '@generated/proto/warrior';
import { memoryEnv } from '@testing/sim/memory_env';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { Player, registerSpecConfig } from '../player/player';
import { PlayerSpecs } from '../player/specs';
import { Stats } from '../proto/stats';
import { Sim } from '../sim';
import { cacheRelevantReforgeRequest, getReforgeConfigHash, type ReforgeKeyBuild } from './reforge_request';

vi.mock('@sim/workers/worker_pool', () => ({
	generateRequestId: () => 'test-request',
	WorkerPool: class {
		setNumWorkers() {}
		getNumWorkers = () => 1;
		isWasm = () => Promise.resolve(true);
		computeStats = () => new Promise(() => {});
		abortOnServer() {}
	},
}));

const STATS_LEN = Stat.StatShadowResistance + 1;
const gem = (id: number, statValues: Partial<Record<Stat, number>>) => {
	const values = new Array(STATS_LEN).fill(0);
	for (const [stat, value] of Object.entries(statValues)) values[Number(stat)] = value;
	return ReforgeGemOption.create({ id, color: GemColor.GemColorPrismatic, stats: values });
};
const VOID_SPHERE = gem(22459, {
	[Stat.StatArcaneResistance]: 4,
	[Stat.StatFireResistance]: 4,
	[Stat.StatFrostResistance]: 4,
	[Stat.StatNatureResistance]: 4,
	[Stat.StatShadowResistance]: 4,
});
const SOLID_STAR = gem(24033, { [Stat.StatStamina]: 12 });

const atLeast = (stat: Stat, value: number) =>
	BulkStatConstraint.create({ unitStat: { oneofKind: 'stat', stat }, op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual, value });

const key = (constraint: BulkStatConstraint, { epStats = [Stat.StatStamina], gemOptions = [VOID_SPHERE, SOLID_STAR] } = {}) =>
	ReforgeOptimizeRequest.toJsonString(
		cacheRelevantReforgeRequest(
			ReforgeOptimizeRequest.create({ settings: ReforgeSettings.create({ epStats }), gemOptions, statConstraints: [constraint] }),
		),
	);

describe('cacheRelevantReforgeRequest', () => {
	it('keys a request with no constraints as it always was, so an update loses no cached solve', () => {
		const request = { settings: ReforgeSettings.create(), gemOptions: [SOLID_STAR] };
		const keyOf = (fields: object) =>
			ReforgeOptimizeRequest.toJsonString(cacheRelevantReforgeRequest(ReforgeOptimizeRequest.create({ ...request, ...fields })));
		expect(keyOf({ statConstraints: [] })).toBe(keyOf({}));
		expect(keyOf({})).not.toContain('statConstraints');
	});

	it('keeps a resistance constraint the spec does not gem for', () => {
		expect(key(atLeast(Stat.StatFireResistance, 175))).not.toBe(key(atLeast(Stat.StatFireResistance, 180)));
	});

	it('keeps a resistance constraint no gem in the pool carries', () => {
		const options = { epStats: [Stat.StatStamina, Stat.StatFireResistance], gemOptions: [SOLID_STAR] };
		expect(key(atLeast(Stat.StatFireResistance, 175), options)).not.toBe(key(atLeast(Stat.StatFireResistance, 180), options));
	});

	it('tells a batch with a resistance constraint from the same batch without one', () => {
		const constrained = key(atLeast(Stat.StatShadowResistance, 200));
		const unconstrained = ReforgeOptimizeRequest.toJsonString(
			cacheRelevantReforgeRequest(
				ReforgeOptimizeRequest.create({ settings: ReforgeSettings.create({ epStats: [Stat.StatStamina] }), gemOptions: [VOID_SPHERE, SOLID_STAR] }),
			),
		);
		expect(constrained).not.toBe(unconstrained);
	});

	it('keeps a resistance constraint a gem can meet', () => {
		const options = { epStats: [Stat.StatStamina, Stat.StatFireResistance] };
		expect(key(atLeast(Stat.StatFireResistance, 175), options)).not.toBe(key(atLeast(Stat.StatFireResistance, 180), options));
	});

	it('keeps every other constraint', () => {
		expect(key(atLeast(Stat.StatStamina, 500))).not.toBe(key(atLeast(Stat.StatStamina, 600)));
	});
});

describe('getReforgeConfigHash for a Batch Builds request', () => {
	beforeAll(() => {
		vi.stubGlobal('fetch', () => Promise.resolve({ json: () => Promise.resolve(UIDatabase.toJson(UIDatabase.create())) }));
		registerSpecConfig(Spec.SpecDpsWarrior, { autoRotation: () => APLRotation.create(), epStats: [], presets: { epWeights: [] } } as never);
	});

	const makePlayer = async () => {
		const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
		await sim.waitForInit();
		const player = new Player(PlayerSpecs.fromProto(Spec.SpecDpsWarrior), sim);
		sim.raid.setPlayer(0, player);
		player.setTalentsString('3500501130201-05050005505012050115');
		return { sim, player };
	};

	// The live settings, as the Settings tab saves them.
	const liveSettings = (sim: Sim, player: Player<any>) =>
		SavedSettings.create({
			raidBuffs: sim.raid.getBuffs(),
			partyBuffs: player.getParty()?.getBuffs() || PartyBuffs.create(),
			playerBuffs: player.getBuffs(),
			debuffs: sim.raid.getDebuffs(),
			consumables: player.getConsumes(),
			race: player.getRace(),
			professions: player.getProfessions(),
			enableItemSwap: player.itemSwapSettings.getEnableItemSwap(),
			itemSwap: player.itemSwapSettings.toProto(),
			reactionTimeMs: player.getReactionTime(),
			reactionTimeMaxMs: player.getReactionTimeMax(),
		});

	const hashOf = (sim: Sim, player: Player<any>, build?: ReforgeKeyBuild) =>
		getReforgeConfigHash({
			player,
			build,
			reforgeRequest: ReforgeOptimizeRequest.create(),
			raidBuffs: sim.raid.getBuffs(),
			partyBuffs: player.getParty()?.getBuffs(),
			debuffs: sim.raid.getDebuffs(),
		});

	it('keys a build the live character holds as the live character, so it shares Suggest Gems’ entries', async () => {
		const { sim, player } = await makePlayer();
		const live = await hashOf(sim, player);
		const build = { talentsString: player.getTalentsString(), bonusStats: player.getBonusStats().toProto() };

		expect(await hashOf(sim, player, build)).toBe(live);
		expect(await hashOf(sim, player, { ...build, settings: liveSettings(sim, player) })).toBe(live);
	});

	it('keys a build by the spec options its settings hold, and by the live ones when they hold none', async () => {
		const { sim, player } = await makePlayer();
		const options = (startingRage: number) => DpsWarrior_Options.create({ classOptions: { startingRage } });
		const keyWith = (spec: SavedSettings['spec']) =>
			hashOf(sim, player, {
				talentsString: player.getTalentsString(),
				bonusStats: player.getBonusStats().toProto(),
				settings: SavedSettings.create({ ...liveSettings(sim, player), spec }),
			});
		player.setSpecOptions(options(50));
		const live = await hashOf(sim, player);

		expect(await keyWith({ oneofKind: undefined })).toBe(live);
		expect(await keyWith({ oneofKind: 'dpsWarrior', dpsWarrior: DpsWarrior.create({ options: options(50) }) })).toBe(live);
		expect(await keyWith({ oneofKind: 'dpsWarrior', dpsWarrior: DpsWarrior.create({ options: options(0) }) })).not.toBe(live);
	});

	it('keys a build with the live professions as the live character when only its second slot is filled', async () => {
		const { sim, player } = await makePlayer();
		player.setProfession1(Profession.ProfessionUnknown);
		player.setProfession2(Profession.Jewelcrafting);
		const build = { talentsString: player.getTalentsString(), bonusStats: player.getBonusStats().toProto(), settings: liveSettings(sim, player) };

		expect(await hashOf(sim, player, build)).toBe(await hashOf(sim, player));
	});

	it('keys a build whose settings hold a number that is no race here by the live race, which its request sends', async () => {
		const { sim, player } = await makePlayer();
		const settings = SavedSettings.create({ ...liveSettings(sim, player), race: 77 as Race });

		expect(await hashOf(sim, player, { talentsString: player.getTalentsString(), bonusStats: player.getBonusStats().toProto(), settings })).toBe(
			await hashOf(sim, player),
		);
	});

	it('keys a build by its own talents, bonus stats and settings', async () => {
		const { sim, player } = await makePlayer();
		const build = { talentsString: player.getTalentsString(), bonusStats: player.getBonusStats().toProto(), settings: liveSettings(sim, player) };
		const live = await hashOf(sim, player, build);

		const keys = await Promise.all([
			hashOf(sim, player, { ...build, talentsString: '3500501130201-05050005505012053115' }),
			hashOf(sim, player, { ...build, bonusStats: new Stats().withStat(Stat.StatMeleeHitRating, 10).toProto() }),
			hashOf(sim, player, { ...build, settings: SavedSettings.create({ ...build.settings, race: Race.RaceDraenei }) }),
			hashOf(sim, player, { ...build, settings: SavedSettings.create({ ...build.settings, debuffs: Debuffs.create({ misery: true }) }) }),
		]);
		expect(new Set([live, ...keys]).size).toBe(5);
	});
});
