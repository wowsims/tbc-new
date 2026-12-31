import {
	Class,
	Encounter as EncounterProto,
	MobType,
	PresetEncounter,
	PresetTarget,
	SpellSchool,
	Stat,
	Target as TargetProto,
	TargetInput,
} from '@generated/proto/common';

import { ENCOUNTER_DEFAULTS } from '../constants/encounter';
import * as Mechanics from '../constants/mechanics';
import { CURRENT_API_VERSION } from '../constants/other';
import { UnitMetadataList } from '../player/player';
import type { Database } from '../proto/database';
import { Stats } from '../proto/stats';
import { Sim } from '../sim';
import { batch } from '../state/batch';
import { EncounterSlice, patchSlice, SimStore } from '../state/sim_store';
import { arrayEquals } from '../utils/collections';

const ARCHIMONDE_ID = 17968;

// A boss's target inputs are read by position, so one saved when its preset had other inputs (one added, dropped or
// moved since) would read the wrong ones. When the primary target's input labels do not match its preset's, this gives
// a copy of the preset's inputs, at their defaults, and null when they match or the database is not in yet.
const presetTargetInputs = (target: TargetProto | undefined, db: Database | null): Array<TargetInput> | null => {
	if (!target || !db) return null;
	const preset = db.getAllPresetTargets().find(entry => target.id === entry.target?.id);
	const presetInputs = preset?.target?.targetInputs || [];
	if (arrayEquals(target.targetInputs, presetInputs, (a, b) => a.label === b.label)) return null;
	return presetInputs.map(input => TargetInput.clone(input));
};

// Repairs the primary target of targets the caller owns.
const repairTargetInputs = (targets: Array<TargetProto>, db: Database | null) => {
	const inputs = presetTargetInputs(targets[0], db);
	if (inputs) targets[0].targetInputs = inputs;
};

export const presetTargets = (preset: PresetEncounter): TargetProto[] =>
	preset.targets.map(presetTarget => (presetTarget.target ? TargetProto.clone(presetTarget.target) : TargetProto.create()));

/** Each mob type among the targets once, in enum order. */
export const encounterMobTypes = ({ targets }: Pick<EncounterSlice, 'targets'>): Array<MobType> =>
	[...new Set(targets.map(target => target.mobType))].filter(mobType => mobType !== MobType.MobTypeUnknown).sort((a, b) => a - b);

// Manages all the settings for an Encounter. State lives in the Zustand
// store's `encounter` slice.
export class Encounter {
	readonly sim: Sim;
	private readonly store: SimStore;

	targetsMetadata: UnitMetadataList;

	constructor(sim: Sim) {
		this.sim = sim;
		this.store = sim.store;
		// Seed the default target (initialization, not a change).
		this.store.setState(s => ({ encounter: { ...s.encounter, targets: [Encounter.defaultTargetProto()] } }));
		this.targetsMetadata = new UnitMetadataList();
	}

	private get enc(): EncounterSlice {
		return this.store.getState().encounter;
	}

	private set(patch: Partial<EncounterSlice>) {
		patchSlice(this.store, 'encounter', patch);
	}

	// Read-only access. The returned protos are live objects — do NOT mutate
	// them; route all writes through setTargets/modifyTarget so change events fire.
	get primaryTarget(): TargetProto {
		return this.enc.targets[0];
	}

	getTargets(): Array<TargetProto> {
		return this.enc.targets;
	}

	getTarget(index: number): TargetProto | undefined {
		return this.enc.targets[index];
	}

	setTargets(newTargets: Array<TargetProto>) {
		// The old setter notified unconditionally; a same-reference write is
		// stored as a fresh array so subscribers still see a change.
		this.set({ targets: newTargets === this.enc.targets ? newTargets.slice() : newTargets });
	}

	// Target mutation with a single change event — the write path for the
	// encounter picker's per-field edits. Replace-on-write: the callback gets a
	// clone, which then replaces the original in a new targets array.
	modifyTarget(index: number, modify: (target: TargetProto) => void) {
		const targets = this.enc.targets.slice();
		if (!targets[index]) {
			// Old behavior for a missing target: the write went to a throwaway
			// object and the change event still fired.
			this.set({ targets });
			return;
		}
		const clone = TargetProto.clone(targets[index]);
		// A saved target can hold fewer stats than there are, and a write past its end leaves a hole no JSON can hold.
		clone.stats = new Stats(clone.stats).asProtoArray();
		modify(clone);
		targets[index] = clone;
		this.set({ targets });
	}

	getDurationVariation(): number {
		return this.enc.durationVariation;
	}
	setDurationVariation(newDuration: number) {
		if (newDuration == this.enc.durationVariation) return;
		this.set({ durationVariation: newDuration });
	}

	getDuration(): number {
		return this.enc.duration;
	}
	setDuration(newDuration: number) {
		if (newDuration == this.enc.duration) return;
		this.set({ duration: newDuration });
	}

	getExecuteProportion20(): number {
		return this.enc.executeProportion20;
	}
	setExecuteProportion20(newExecuteProportion20: number) {
		if (newExecuteProportion20 == this.enc.executeProportion20) return;
		this.set({ executeProportion20: newExecuteProportion20 });
	}
	getExecuteProportion35(): number {
		return this.enc.executeProportion35;
	}
	setExecuteProportion35(newExecuteProportion35: number) {
		if (newExecuteProportion35 == this.enc.executeProportion35) return;
		this.set({ executeProportion35: newExecuteProportion35 });
	}

	matchesPreset(preset: PresetEncounter): boolean {
		const targets = this.enc.targets;
		return preset.targets.length == targets.length && targets.every((t, i) => TargetProto.equals(t, preset.targets[i].target));
	}

	// A preset's target proto is owned by `sim.db` and shared by every encounter naming that preset,
	// so the store gets a clone: what it holds, it owns.
	applyPreset(preset: PresetEncounter) {
		this.set({ targets: presetTargets(preset) });
	}

	applyPresetTarget(preset: PresetTarget, index: number) {
		const targets = this.enc.targets.slice();
		targets[index] = preset.target ? TargetProto.clone(preset.target) : TargetProto.create();
		this.set({ targets });
	}

	toProto(): EncounterProto {
		const enc = this.enc;
		return EncounterProto.create({
			duration: enc.duration,
			durationVariation: enc.durationVariation,
			executeProportion20: enc.executeProportion20,
			executeProportion35: enc.executeProportion35,
			targets: enc.targets,
			apiVersion: CURRENT_API_VERSION,
		});
	}

	// What toProto gives once `proto` is loaded, without loading it.
	static asLoaded(proto: EncounterProto, db: Database | null): EncounterProto {
		const copy = EncounterProto.clone(proto);
		Encounter.updateProtoVersion(copy);
		repairTargetInputs(copy.targets, db);
		return EncounterProto.create({
			duration: copy.duration,
			durationVariation: copy.durationVariation,
			executeProportion20: copy.executeProportion20,
			executeProportion35: copy.executeProportion35,
			targets: copy.targets,
			apiVersion: CURRENT_API_VERSION,
		});
	}

	fromProto(proto: EncounterProto) {
		// Fix out-of-date protos before importing
		Encounter.updateProtoVersion(proto);

		batch(() => {
			this.setDuration(proto.duration);
			this.setDurationVariation(proto.durationVariation);
			this.setExecuteProportion20(proto.executeProportion20);
			this.setExecuteProportion35(proto.executeProportion35);
			// Clone so edits on the Settings tab cannot mutate the
			// saved entry's (or the config default's) own target protos.
			const targets = proto.targets.map(t => TargetProto.clone(t));
			repairTargetInputs(targets, this.sim.db);
			this.setTargets(targets);
		});
	}

	// For a load before the database is in, which fromProto leaves unrepaired.
	repairTargetInputs() {
		const inputs = presetTargetInputs(this.primaryTarget, this.sim.db);
		if (inputs) {
			this.modifyTarget(0, target => {
				target.targetInputs = inputs;
			});
		}
	}

	applyDefaults() {
		this.fromProto(Encounter.defaultEncounterProto());
	}

	static defaultEncounterProto(numTargets = 1): EncounterProto {
		return EncounterProto.create({
			...ENCOUNTER_DEFAULTS,
			targets: Array.from({ length: numTargets }, () => Encounter.defaultTargetProto()),
			apiVersion: CURRENT_API_VERSION,
		});
	}

	static defaultTargetProto(): TargetProto {
		// Copy default raid target used as fallback for missing DB.
		// https://github.com/wowsims/tbc-new/blob/3570c4fcf1a4e2cd81926019d4a1b3182f613de1/sim/encounters/register_all.go#L24
		return TargetProto.create({
			id: 31146,
			name: 'Raid Target',
			level: Mechanics.BOSS_LEVEL,
			mobType: MobType.MobTypeMechanical,
			stats: Stats.fromMap({
				[Stat.StatArmor]: 7685,
				[Stat.StatAttackPower]: 320,
				[Stat.StatBlockValue]: 54,
				[Stat.StatHealth]: 6070400,
			}).asProtoArray(),
			minBaseDamage: 15113,
			damageSpread: 0.5,
			tankIndex: 0,
			swingSpeed: 2,
			suppressDodge: false,
			parryHaste: true,
			canCrush: true,
			dualWield: false,
			dualWieldPenalty: false,
			spellSchool: SpellSchool.SpellSchoolPhysical,
			targetInputs: new Array<TargetInput>(0),
		});
	}

	static updateProtoVersion(proto: EncounterProto) {
		if (!(proto.apiVersion < CURRENT_API_VERSION)) {
			return;
		}

		// Targets had no class before version 16. Archimonde alone has mana among the database's bosses, and without his
		// class he matches no preset and Mana Tap cannot be cast on him.
		if (proto.apiVersion < 16) {
			for (const target of proto.targets) {
				if (target.id === ARCHIMONDE_ID && !target.unitClass) target.unitClass = Class.ClassPaladin;
			}
		}
	}
}
