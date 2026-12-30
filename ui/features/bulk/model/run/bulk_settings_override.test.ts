import { applySavedSettings } from '@features/settings/model/saved_settings';
import { BulkSimRequest, RaidSimRequest } from '@generated/proto/api';
import { APLRotation, APLRotation_Type as APLRotationType } from '@generated/proto/apl';
import {
	ActionID,
	ConsumesSpec,
	Debuffs,
	Encounter as EncounterProto,
	EquipmentSpec,
	HandType,
	HealingModel,
	IndividualBuffs,
	ItemSlot,
	ItemSpec,
	ItemSwap,
	ItemType,
	PartyBuffs,
	Profession,
	Race,
	RaidBuffs,
	ShattrathFaction,
	Spec,
	Stat,
	Target,
	TristateEffect,
	WeaponType,
} from '@generated/proto/common';
import { Mage } from '@generated/proto/mage';
import { SavedSettings, UIDatabase, UIItem } from '@generated/proto/ui';
import { DpsWarrior, DpsWarrior_Options } from '@generated/proto/warrior';
import { Player, registerSpecConfig } from '@sim/player/player';
import { PlayerSpecs } from '@sim/player/specs';
import { Stats } from '@sim/proto/stats';
import { ADAMANTITE_SHARPENING_STONE_ID } from '@sim/proto/utils';
import { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import type { Env } from '@sim/state/env';
import { runConcurrentBulkSim } from '@sim/wasm';
import { makeEquipmentSpec } from '@testing/storybook/fixtures/protos';
import { beforeAll, describe, expect, it, vi } from 'vitest';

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

vi.mock('@sim/wasm', () => ({ runConcurrentBulkSim: vi.fn(async () => ({})) }));

const HELM = UIItem.create({ id: 101, name: 'Helm', type: ItemType.ItemTypeHead, ilvl: 100, scalingOptions: { 0: { ilvl: 100 } } });
const RING = UIItem.create({ id: 102, name: 'Ring', type: ItemType.ItemTypeFinger, ilvl: 100, scalingOptions: { 0: { ilvl: 100 } } });
const SWAP_HELM = UIItem.create({ id: 103, name: 'Swap helm', type: ItemType.ItemTypeHead, ilvl: 100, scalingOptions: { 0: { ilvl: 100 } } });
const SWAP_MACE = UIItem.create({
	id: 104,
	name: 'Swap mace',
	type: ItemType.ItemTypeWeapon,
	handType: HandType.HandTypeOneHand,
	weaponType: WeaponType.WeaponTypeMace,
	ilvl: 100,
	scalingOptions: { 0: { ilvl: 100 } },
});

// A generator that reads the talents and the gear it resolves for, as the specs' own do.
const generated = (player: Player<any>) =>
	APLRotation.create({
		type: APLRotationType.TypeAPL,
		priorityList: [
			{
				action: {
					action: {
						oneofKind: 'castSpell',
						castSpell: {
							spellId: ActionID.create({
								rawId: {
									oneofKind: 'spellId',
									spellId: player.getTalentsString().length * 1000 + player.getGear().asArray().filter(Boolean).length,
								},
							}),
						},
					},
				},
			},
		],
	});

beforeAll(() => {
	vi.stubGlobal('fetch', () =>
		Promise.resolve({ json: () => Promise.resolve(UIDatabase.toJson(UIDatabase.create({ items: [HELM, RING, SWAP_HELM, SWAP_MACE] }))) }),
	);
	registerSpecConfig(Spec.SpecDpsWarrior, { autoRotation: generated, epStats: [], presets: { epWeights: [] } } as never);
});

const env = (): Env => ({
	storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
	location: { hash: '', search: '', href: 'http://localhost/', hostname: 'localhost', setHash: () => {} },
	hardwareConcurrency: 1,
	onPageHide: () => () => {},
});

const makeHost = async () => {
	const sim = new Sim({ env: env(), storedItems: EquipmentSpec.create() });
	await sim.waitForInit();
	const player = new Player(PlayerSpecs.fromProto(Spec.SpecDpsWarrior), sim);
	sim.raid.setPlayer(0, player);
	sim.encounter.fromProto(EncounterProto.create({ duration: 180, targets: [Target.create({ level: 73 })] }));
	return { sim, player, host: { sim, player } as unknown as IndividualSimHost<any> };
};

// The base request a batch sends, without the parts that differ from run to run.
const sentBase = async (sim: Sim, overrides?: Parameters<Sim['runBulkSim']>[6]) => {
	const run = vi.mocked(runConcurrentBulkSim);
	run.mockClear();
	await sim.runBulkSim([], () => {}, undefined, undefined, undefined, undefined, overrides);
	const request = BulkSimRequest.clone(run.mock.calls[0][0] as BulkSimRequest);
	const base = request.baseRequest!;
	// The sim looks the database's entries up by id, so their order is not compared.
	for (const player of base.raid!.parties[0].players) player.database?.items.sort((a, b) => a.id - b.id);
	return RaidSimRequest.toJson({ ...base, requestId: '', simOptions: { ...base.simOptions!, randomSeed: 0n } });
};

const ENTRY = SavedSettings.create({
	raidBuffs: RaidBuffs.create({ arcaneBrilliance: true, bloodlust: true }),
	partyBuffs: PartyBuffs.create({ bloodPact: TristateEffect.TristateEffectImproved }),
	playerBuffs: IndividualBuffs.create({ blessingOfKings: true }),
	debuffs: Debuffs.create({ huntersMark: TristateEffect.TristateEffectImproved, misery: true }),
	// The Sharpening Stone does not fit the swap mace.
	consumables: ConsumesSpec.create({ flaskId: 22854, swapMhImbueId: ADAMANTITE_SHARPENING_STONE_ID }),
	race: Race.RaceOrc,
	professions: [Profession.Enchanting, Profession.Engineering],
	shattFaction: ShattrathFaction.ShattrathFactionScryer,
	enableItemSwap: true,
	itemSwap: ItemSwap.create({
		items: makeEquipmentSpec({ [ItemSlot.ItemSlotHead]: { id: SWAP_HELM.id }, [ItemSlot.ItemSlotMainHand]: { id: SWAP_MACE.id } }).items,
		prepullBonusStats: new Stats().withStat(Stat.StatStrength, 10).toProto(),
	}),
	reactionTimeMs: 250,
	reactionTimeMaxMs: 350,
	channelClipDelayMs: 50,
	channelClipDelayMaxMs: 200,
	inFrontOfTarget: true,
	distanceFromTarget: 20,
	healingModel: HealingModel.create({ hps: 500 }),
	spec: { oneofKind: 'dpsWarrior', dpsWarrior: DpsWarrior.create({ options: { classOptions: { startingRage: 40 } } }) },
});

const ROTATION = APLRotation.create({
	type: APLRotationType.TypeAPL,
	priorityList: [{ action: { action: { oneofKind: 'autocastOtherCooldowns', autocastOtherCooldowns: {} } } }],
});
const TALENTS = '-05050005505012050115';
const BONUS = new Stats().withStat(Stat.StatAttackPower, 50);
const GEAR = EquipmentSpec.create({ items: [ItemSpec.create({ id: HELM.id })] });
const ENCOUNTER = EncounterProto.create({ duration: 300, durationVariation: 10, targets: [Target.create({ level: 73 }), Target.create({ level: 72 })] });

const AUTO = APLRotation.create({ type: APLRotationType.TypeAuto, simple: { cooldowns: { hpPercentForDefensives: 0.35 } } });

describe('Sim.runBulkSim overrides', () => {
	// The oracle: a bundle's request is the request the live player sends once the same parts are loaded by hand.
	it.each([
		['an APL rotation', ROTATION],
		['an Auto rotation whose generator reads the talents and gear, with a defensive cooldown', AUTO],
	])('send what loading the bundle by hand sends, with %s', async (_, rotation) => {
		const bundle = await makeHost();
		const gear = bundle.sim.db.lookupEquipmentSpec(GEAR);
		const withOverrides = await sentBase(bundle.sim, {
			encounter: ENCOUNTER,
			settings: ENTRY,
			build: {
				talentsString: TALENTS,
				rotation: bundle.player.getResolvedAplRotationForBuild({ talentsString: TALENTS, gear, rotation }),
				bonusStats: BONUS.toProto(),
				hpPercentForDefensives: rotation.simple?.cooldowns?.hpPercentForDefensives ?? 0,
			},
			baselineGear: gear,
		});

		const loaded = await makeHost();
		applySavedSettings(loaded.host, ENTRY);
		loaded.player.setTalentsString(TALENTS);
		loaded.player.setAplRotation(rotation);
		loaded.player.setBonusStats(BONUS);
		loaded.player.setGear(loaded.sim.db.lookupEquipmentSpec(GEAR));
		loaded.sim.encounter.fromProto(ENCOUNTER);

		expect(withOverrides).toEqual(await sentBase(loaded.sim));
	});

	it('send the live spec options for an entry saved without them, or with another spec’s', async () => {
		const { sim, player } = await makeHost();
		player.setSpecOptions(DpsWarrior_Options.create({ classOptions: { startingRage: 20 } }));
		const live = player.toProto().spec;
		const mageEntry = SavedSettings.create({ spec: { oneofKind: 'mage', mage: Mage.create({ options: {} }) } });
		const sentSpec = async (settings: SavedSettings) => RaidSimRequest.fromJson(await sentBase(sim, { settings })).raid!.parties[0].players[0].spec;

		expect(await sentSpec(SavedSettings.create())).toEqual(live);
		expect(await sentSpec(mageEntry)).toEqual(live);
	});

	it('keep the live race for an entry that holds a number that is no race here', async () => {
		const { sim } = await makeHost();

		const base = await sentBase(sim, { settings: SavedSettings.create({ race: 77 as Race }) });

		expect(RaidSimRequest.fromJson(base).raid!.parties[0].players[0].race).toBe(Race.RaceHuman);
	});

	it('keep the live profession slots for an entry with the same professions', async () => {
		const { sim, player } = await makeHost();
		player.setProfession1(Profession.ProfessionUnknown);
		player.setProfession2(Profession.Engineering);

		const base = await sentBase(sim, { settings: SavedSettings.create({ professions: [Profession.Engineering] }) });
		const sentPlayer = RaidSimRequest.fromJson(base).raid!.parties[0].players[0];

		expect([sentPlayer.profession1, sentPlayer.profession2]).toEqual([Profession.ProfessionUnknown, Profession.Engineering]);
	});

	it('leave the live player alone', async () => {
		const { sim, player } = await makeHost();
		const before = player.toProto();
		const gear = sim.db.lookupEquipmentSpec(GEAR);
		const resolved = player.getResolvedAplRotationForBuild({ talentsString: TALENTS, gear, rotation: AUTO });
		await sentBase(sim, {
			settings: ENTRY,
			build: { talentsString: TALENTS, rotation: resolved, bonusStats: BONUS.toProto(), hpPercentForDefensives: 0.35 },
			encounter: ENCOUNTER,
			baselineGear: gear,
		});
		// Resolved on a view: the live player's empty talents and gear would generate spell 0.
		expect(resolved.priorityList[0].action?.action).toMatchObject({ castSpell: { spellId: { rawId: { spellId: TALENTS.length * 1000 + 1 } } } });
		expect(player.toProto()).toEqual(before);
		expect(sim.encounter.toProto().duration).toBe(180);
	});

	it('fill a healing model of zeros from the encounter’s own boss, as setHealingModel does', async () => {
		const boss = Target.create({ level: 73, swingSpeed: 2, minBaseDamage: 6000 });
		const encounter = EncounterProto.create({ duration: 300, targets: [boss] });
		const { sim, player } = await makeHost();
		player.enableHealing();
		const zero = HealingModel.create();
		const sentModel = async (overrides: Parameters<Sim['runBulkSim']>[6]) =>
			RaidSimRequest.fromJson(await sentBase(sim, overrides)).raid!.parties[0].players[0].healingModel;
		const filled = player.getHealingModelFor(zero, boss);

		expect(filled.hps).toBe(750);
		expect(await sentModel({ encounter, settings: ENTRY, healingModel: zero })).toEqual(filled);
		expect(await sentModel({ encounter, settings: SavedSettings.create({ healingModel: zero }) })).toEqual(filled);
		expect((await sentModel({ encounter, settings: ENTRY }))!.hps).toBe(500);
	});
});
