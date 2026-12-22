import { applyBuild } from '@features/settings/model/apply_build';
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import { ConsumesSpec, Debuffs, EquipmentSpec, IndividualBuffs, PartyBuffs, Profession, RaidBuffs, type Spec } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import { Player } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { Gear } from '@sim/proto/gear';
import { Stats } from '@sim/proto/stats';
import { Sim } from '@sim/sim';
import { registerSpecConfig, type SpecDefinition } from '@sim/spec_config';
import { omitDeep } from '@sim/utils/collections';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadRealDatabase } from '@testing/sim/real_database';
import { createHash } from 'crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// The addon importer asks GitHub for its version as the module loads.
vi.hoisted(() => {
	(globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new Error('offline'));
});

import { SimHostObject } from './individual_sim_ui';
import { buildCategories, isBuildActive } from './preset_build_state';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../tracking/utils', () => ({ trackPageView: () => {}, trackEvent: () => {} }));
vi.mock('@features/bulk/model/init', () => ({ initBulk: () => {} }));

// Records the settings every preset build of every spec ends in, loaded over the spec's defaults and over settings
// that differ from them everywhere, so a field a build stops or starts to set shows.

const specs = import.meta.glob<{ default: SpecDefinition<any> }>('../specs/*/*/spec.ts');
const PATHS = Object.keys(specs).sort();
const nameOfSpec = (path: string) => path.split('/').slice(2, 4).join('-');

const buildHost = async (path: string) => {
	const def = (await specs[path]()).default;
	registerSpecConfig(def.spec, def);
	const sim = new Sim({ env: memoryEnv(), storedItems: EquipmentSpec.create() });
	vi.spyOn(sim, 'updateCharacterStats').mockResolvedValue(undefined);
	const player = new Player(PlayerSpecs.fromProto(def.spec as Spec), sim);
	if (def.enableHealing) player.enableHealing();
	sim.raid.setPlayer(0, player);
	const host = new SimHostObject({ root: document.body }, player, { ...def, otherInputs: { ...def.otherInputs } } as SpecDefinition<any>);
	await sim.waitForInit();
	await Promise.resolve();
	return host;
};

type Host = Awaited<ReturnType<typeof buildHost>>;

/** Settings no build starts from: every field a build can set holds something else than the spec's default. */
const applyOtherSettings = (host: Host) => {
	const { player, sim } = host;
	host.applyDefaults();
	const races = player.getPlayerClass().races;
	player.setRace(races.find(race => race !== player.getRace()) ?? player.getRace());
	player.setProfession1(Profession.Herbalism);
	player.setProfession2(Profession.Skinning);
	player.setDistanceFromTarget(17);
	player.setReactionTime(321);
	player.setReactionTimeMax(432);
	player.setChannelClipDelay(123);
	player.setChannelClipDelayMax(234);
	player.setInFrontOfTarget(!player.getInFrontOfTarget());
	player.setGear(new Gear({}));
	player.setTalentsString('1');
	player.setConsumes(ConsumesSpec.create({ potId: 1, flaskId: 2 }));
	player.setBuffs(IndividualBuffs.create({ innervates: 3 }));
	player.getParty()!.setBuffs(PartyBuffs.create({ manaTideTotems: 2 }));
	player.setEpWeights(new Stats([1, 2, 3]));
	player.setAplRotation(APLRotation.create({ type: APLRotationType.TypeAPL, priorityList: [{ notes: 'mine' }] }));
	player.itemSwapSettings.setEnableItemSwap(true);
	player.setHealingModel({ ...player.getHealingModel(), hps: 77, cadenceSeconds: 3 });
	sim.raid.setBuffs(RaidBuffs.create({}));
	sim.raid.setDebuffs(Debuffs.create({}));
	sim.raid.setTargetDummies(2);
	sim.raid.setTanks([]);
	sim.encounter.setDuration(77);
	sim.encounter.setExecuteProportion20(0.33);
};

const hash = (value: unknown) =>
	createHash('sha256')
		.update(JSON.stringify(value) ?? 'unset')
		.digest('hex')
		.slice(0, 16);

const LONG = 160;

// Long messages (gear, rotations, encounters) go in as a hash, so the record stays readable.
const lines = (value: any, path: string): string[] => {
	const text = JSON.stringify(value) ?? 'unset';
	if (text.length <= LONG || typeof value !== 'object') return [`  ${path}: ${text}`];
	if (Array.isArray(value) || path.split('.').length > 2) return [`  ${path}: #${hash(value)}`];
	return Object.entries(value).flatMap(([key, child]) => lines(child, path ? `${path}.${key}` : key));
};

const settingsOf = (host: Host) => {
	const proto = omitDeep(host.toProto(), ['uuid']) as IndividualSimSettings;
	return lines(IndividualSimSettings.toJson(proto), '');
};

beforeAll(async () => {
	await loadRealDatabase();
}, 60_000);

afterEach(() => vi.restoreAllMocks());

describe('the settings a preset build ends in', () => {
	it.each(PATHS)('%s', { timeout: 120_000 }, async path => {
		const host = await buildHost(path);
		const builds = host.individualConfig.presets.builds ?? [];
		const record: string[] = [`${builds.length} builds`];
		for (const [start, prepare] of [
			['the defaults', () => host.applyDefaults()],
			['other settings', () => applyOtherSettings(host)],
		] as const) {
			prepare();
			const before = settingsOf(host);
			record.push(`${start}:`, ...before);
			for (const build of builds) {
				prepare();
				const wasActive = isBuildActive(build, host);
				applyBuild(build, host);
				const label = [build.phase, build.group, build.name].filter(part => part !== undefined).join(' / ');
				record.push(`${label} over ${start}, active ${wasActive} -> ${isBuildActive(build, host)} [${buildCategories(build).join(', ')}]:`);
				const after = settingsOf(host);
				record.push(
					...after.filter(line => !before.includes(line)),
					...before.filter(line => !after.includes(line)).map(line => line.replace('  ', '- ')),
				);
			}
		}
		await expect(record.join('\n') + '\n').toMatchFileSnapshot(`./__snapshots__/preset_builds_apply/${nameOfSpec(path)}.txt`);
	});
});
