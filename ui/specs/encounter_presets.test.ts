import { isBuildActive } from '@app/preset_build_state';
import { applyBuild } from '@features/settings/model/apply_build';
import { applyIndividualDefaults } from '@features/settings/model/apply_defaults';
import { Class, Encounter, MobType, Spec, Stat } from '@generated/proto/common';
import { CREATURE_ARMOR_BY_CLASS } from '@sim/constants/creature_armor';
import { CURRENT_API_VERSION } from '@sim/constants/other';
import type { PresetBuild } from '@sim/presets/types';
import { StatSweepSettings } from '@sim/settings/stat_sweep_settings';
import { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import { makeIndividualSim } from '@testing/sim/individual_sim';
import { loadRealDatabase } from '@testing/sim/real_database';
import { loadSettings } from '@testing/sim/stat_filters';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import bear from './druid/feralbear/spec';
import paladin from './paladin/protection/spec';
import warrior from './warrior/protection/spec';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(async () => {
	await loadRealDatabase();
});

const TANKS = [
	{ name: 'bear', spec: Spec.SpecFeralBearDruid, config: bear },
	{ name: 'paladin', spec: Spec.SpecProtectionPaladin, config: paladin },
	{ name: 'warrior', spec: Spec.SpecProtectionWarrior, config: warrior },
];

const encounterBuilds = (config: { presets: { builds?: PresetBuild[] } }) => config.presets.builds!.filter(build => build.encounter);

describe.each(TANKS)('the encounter builds of the $name', ({ spec, config }) => {
	it('load the boss the sim defines, which lands crushing blows where the sim lets it', async () => {
		const { sim, player, host } = await makeIndividualSim({ spec, config });
		expect(encounterBuilds(config)).toHaveLength(7);

		for (const build of encounterBuilds(config)) {
			const boss = sim.db.getPresetEncounter(build.encounter!.presetPath!)?.targets[0].target;
			applyBuild(build, host);

			expect(sim.encounter.getTargets(), build.name).toHaveLength(1);
			const { id, canCrush, parryHaste, swingSpeed } = sim.encounter.primaryTarget;
			expect({ id, canCrush, parryHaste, swingSpeed }, build.name).toEqual({
				id: boss?.id,
				canCrush: boss?.canCrush,
				parryHaste: boss?.parryHaste,
				swingSpeed: boss?.swingSpeed,
			});
			expect(player.getHealingModel(), build.name).toEqual(build.encounter!.healingModel);
			expect(
				encounterBuilds(config).filter(other => isBuildActive(other, host)),
				build.name,
			).toEqual([build]);
		}
	});

	it('load Magtheridon on a fresh session and on Restore Defaults', async () => {
		const { sim, player, host } = await makeIndividualSim({ spec, config });
		const defaultsHost = Object.assign(host, {
			statWeightActionSettings: new StatWeightActionSettings(player, 'weights'),
			statSweepSettings: new StatSweepSettings(player, 'sweep'),
		});
		host.applyDefaults = () => applyIndividualDefaults(defaultsHost as never);

		loadSettings({ host, player });
		await sim.waitForInit();

		const preset = sim.db.getPresetEncounter("Magtheridon's Lair/Magtheridon 25")!;
		expect(sim.encounter.matchesPreset(preset)).toBe(true);
		expect(isBuildActive(config.defaultBuild!, host)).toBe(true);

		sim.encounter.applyDefaults();
		expect(isBuildActive(config.defaultBuild!, host)).toBe(false);

		host.applyDefaults();
		expect(sim.encounter.matchesPreset(preset)).toBe(true);
		expect(isBuildActive(config.defaultBuild!, host)).toBe(true);
	});
});

it("keeps a raid boss's armor when its own class is picked again, and gives Archimonde mana alone", async () => {
	const { sim } = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior, config: warrior });
	const armorOf = (path: string) => sim.db.getPresetEncounter(path)!.targets[0].target!.stats[Stat.StatArmor];
	const paladins = sim.db.getAllPresetTargets().filter(({ target }) => target!.unitClass === Class.ClassPaladin);

	expect(paladins.map(({ path }) => path)).toEqual(['Battle for Mount Hyjal/Archimonde 25']);
	expect(armorOf('Battle for Mount Hyjal/Archimonde 25')).toBe(CREATURE_ARMOR_BY_CLASS[Class.ClassPaladin]![73]);
	expect(armorOf('Default/Raid Target')).toBe(CREATURE_ARMOR_BY_CLASS[Class.ClassWarrior]![73]);
});

// The target editor stores a picked Warrior as no class.
it('gives an Archimonde saved before targets had a class his own, and leaves one saved without a class since alone', async () => {
	const { sim } = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior, config: warrior });
	const preset = sim.db.getPresetEncounter('Battle for Mount Hyjal/Archimonde 25')!;
	const load = (apiVersion: number) =>
		sim.encounter.fromProto(Encounter.create({ targets: [{ ...preset.targets[0].target!, unitClass: Class.ClassUnknown }], apiVersion }));

	load(15);
	expect(sim.encounter.matchesPreset(preset)).toBe(true);

	load(CURRENT_API_VERSION);
	expect(sim.encounter.primaryTarget.unitClass).toBe(Class.ClassUnknown);
});

// The sim has neither boss: each edits a copy of its custom boss.
it('edits the custom boss for Karazhan and Teron Gorefiend, and leaves the database its own', async () => {
	const { sim, host } = await makeIndividualSim({ spec: Spec.SpecProtectionWarrior, config: warrior });
	const load = (name: string) => {
		applyBuild(
			encounterBuilds(warrior).find(build => build.name === name)!,
			host,
		);
		return sim.encounter.primaryTarget;
	};
	const input = (label: string) => sim.encounter.primaryTarget.targetInputs.find(entry => entry.label === label);

	expect(load('Karazhan (Boss Average)').minBaseDamage).toBe(11850);
	expect(input('Has Magic spell')?.boolValue).toBe(true);
	expect(input('Magic spell cooldown')?.numberValue).toBe(15);
	expect(input('Magic spell min damage')?.numberValue).toBe(4000);
	expect(input('Magic spell max damage')?.numberValue).toBe(6000);
	expect(input('Magic Spell School')?.enumValue).toBe(1);

	const gorefiend = load('Teron Gorefiend');
	expect([gorefiend.mobType, gorefiend.unitClass]).toEqual([MobType.MobTypeUndead, Class.ClassPaladin]);
	expect([gorefiend.minBaseDamage, gorefiend.stats[Stat.StatArmor], gorefiend.stats[Stat.StatHealth]]).toEqual([19688, 6193, 5007750]);
	expect(input('Has Magic spell')?.boolValue).toBe(false);

	const boss = sim.db.getPresetEncounter('Default/Custom Boss')!.targets[0].target!;
	expect([boss.minBaseDamage, boss.mobType]).toEqual([15113, MobType.MobTypeMechanical]);
});
