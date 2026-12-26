import { Encounter, HealingModel, Target } from '@generated/proto/common';
import { BulkEncounterRef, SavedEncounter } from '@generated/proto/ui';
import { PlayerSpecs } from '@sim/player/specs';
import { bulkState, loadStoredBulkEncounters } from '@sim/settings/bulk_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { makeBulkPlayer } from '@testing/sim/bulk_player';
import { describe, expect, it, vi } from 'vitest';

import {
	bulkEncounterList,
	bulkEncounterRuns,
	CURRENT_ENCOUNTER_REF,
	currentEncounterChecked,
	pickableBulkEncounters,
	setBulkEncounterChecked,
} from './encounters';

vi.mock('@i18n/config', () => ({
	default: { t: (key: string, options?: { count?: number }) => (options?.count === undefined ? key : `${key}:${options.count}`) },
}));

const SAVED_KEY = 'saved-encounters';

const encounter = (duration: number, durationVariation = 5, targets = 1) =>
	Encounter.create({ duration, durationVariation, targets: Array.from({ length: targets }, () => Target.create()) });

const hostWith = (
	presets: Array<{ name: string; encounter?: Encounter; healingModel?: HealingModel }>,
	saved: Record<string, Encounter | SavedEncounter>,
	tank = false,
) => {
	const player = makeBulkPlayer(tank ? { getPlayerSpec: () => PlayerSpecs.ProtectionWarrior } : {});
	const record = Object.fromEntries(
		Object.entries(saved).map(([name, proto]) => [
			name,
			SavedEncounter.toJson(SavedEncounter.is(proto) ? proto : SavedEncounter.create({ encounter: proto })),
		]),
	);
	player.sim.env.storage.setItem(SAVED_KEY, JSON.stringify(record));
	return {
		player,
		sim: player.sim,
		individualConfig: { presets: { encounters: presets } },
		getSavedEncounterStorageKey: () => SAVED_KEY,
	} as unknown as IndividualSimHost<any>;
};

describe('pickableBulkEncounters', () => {
	it('leaves out a preset or a saved encounter with no target', () => {
		const host = hostWith(
			[
				{ name: 'No preset target', encounter: encounter(300, 5, 0) },
				{ name: 'Patchwerk', encounter: encounter(300) },
			],
			{ 'No saved target': encounter(90, 5, 0), Council: encounter(90) },
		);

		expect(pickableBulkEncounters(host).map(entry => entry.name)).toEqual(['Patchwerk', 'Council']);
	});

	it('lists the presets, then the saved encounters, and leaves out a preset with no encounter', () => {
		const host = hostWith(
			[
				{ name: 'Patchwerk', encounter: encounter(300) },
				{ name: 'Empty', encounter: undefined },
			],
			{ Council: encounter(90), Patchwerk: encounter(120) },
		);

		expect(pickableBulkEncounters(host).map(entry => [entry.name, entry.preset, entry.encounter.duration])).toEqual([
			['Patchwerk', true, 300],
			['Council', false, 90],
			['Patchwerk', false, 120],
		]);
	});
});

const CURRENT = encounter(180);
const LIVE_HEALING = HealingModel.create({ hps: 550, cadenceSeconds: 1 });

const ref = (name: string, preset = false) => BulkEncounterRef.create({ name, preset });

const entryOf = (name: string, proto: Encounter, preset = false) => ({ name, preset, encounter: proto });

describe('bulkEncounterList', () => {
	it('lists every preset and saved encounter, each checked by its stored ref, and the current encounter checked on fresh storage', () => {
		const host = hostWith([{ name: 'Patchwerk', encounter: encounter(300) }], { Council: encounter(90), Patchwerk: encounter(120) });
		const stored = bulkState(host.player).encounters;

		const rows = bulkEncounterList(CURRENT, pickableBulkEncounters(host), [...stored, ref('Patchwerk')], LIVE_HEALING);

		expect(currentEncounterChecked(stored)).toBe(true);
		expect(rows.map(row => [row.name, row.preset, row.checked, row.duplicateOf])).toEqual([
			['Patchwerk', true, false, null],
			['Council', false, false, null],
			['Patchwerk', false, true, null],
		]);
	});

	it('names an earlier checked encounter for a later duplicate, keeping the stored state', () => {
		const entries = [
			entryOf('Raid', encounter(300), true),
			entryOf('Raid copy', encounter(300)),
			entryOf('Raid again', encounter(300)),
			entryOf('Council', encounter(90)),
			entryOf('Council copy', encounter(90)),
		];
		const checked = [CURRENT_ENCOUNTER_REF, ref('Raid', true), ref('Raid copy'), ref('Council copy')];

		expect(bulkEncounterList(CURRENT, entries, checked, LIVE_HEALING).map(row => [row.name, row.checked, row.duplicateOf])).toEqual([
			['Raid', true, null],
			['Raid copy', true, 'Raid'],
			['Raid again', false, 'Raid'],
			['Council', false, null],
			['Council copy', true, null],
		]);
		expect(bulkEncounterRuns(CURRENT, entries, checked, LIVE_HEALING).map(run => run.name)).toEqual(['', 'Raid', 'Council copy']);
	});

	it('disables an encounter that sims like the current one while that is ticked, and runs it under its own name while it is not', () => {
		const entries = [entryOf('Three minutes', encounter(180)), entryOf('Three minutes copy', encounter(180))];
		const ticked = [CURRENT_ENCOUNTER_REF, ref('Three minutes'), ref('Three minutes copy')];
		const unticked = [ref('Three minutes'), ref('Three minutes copy')];

		expect(bulkEncounterList(CURRENT, entries, ticked, LIVE_HEALING).map(row => [row.name, row.checked, row.duplicateOf])).toEqual([
			['Three minutes', true, 'bulk_tab.settings.encounters.current'],
			['Three minutes copy', true, 'bulk_tab.settings.encounters.current'],
		]);
		expect(bulkEncounterRuns(CURRENT, entries, ticked, LIVE_HEALING).map(run => run.name)).toEqual(['']);
		expect(bulkEncounterList(CURRENT, entries, unticked, LIVE_HEALING).map(row => [row.name, row.checked, row.duplicateOf])).toEqual([
			['Three minutes', true, null],
			['Three minutes copy', true, 'Three minutes'],
		]);
		expect(bulkEncounterRuns(CURRENT, entries, unticked, LIVE_HEALING)).toEqual([
			{ name: 'Three minutes', isCurrent: false, encounter: entries[0].encounter },
		]);
	});

	it('compares encounters without their proto version and target names, and tells two target levels apart', () => {
		const entries = [
			entryOf('Raid', Encounter.create({ duration: 300, targets: [Target.create()] })),
			entryOf('Raid renamed', Encounter.create({ duration: 300, apiVersion: 7, targets: [Target.create({ name: 'Boss' })] })),
			entryOf('Raid in a zone', Encounter.create({ duration: 300, targets: [Target.create({ level: 72 })] })),
			entryOf('Longer raid', Encounter.create({ duration: 301, targets: [Target.create()] })),
		];

		expect(
			bulkEncounterList(
				CURRENT,
				entries,
				entries.map(entry => ref(entry.name)),
				LIVE_HEALING,
			).map(row => row.duplicateOf),
		).toEqual([null, 'Raid', null, null]);
	});
});

describe('bulkEncounterRuns', () => {
	it('runs the current encounter first while ticked, then each checked encounter that duplicates none', () => {
		const entries = [entryOf('Raid', encounter(300), true), entryOf('Council', encounter(90)), entryOf('Raid copy', encounter(300))];

		expect(bulkEncounterRuns(CURRENT, entries, [CURRENT_ENCOUNTER_REF, ref('Raid copy'), ref('Raid', true)], LIVE_HEALING)).toEqual([
			{ name: '', isCurrent: true, encounter: CURRENT },
			{ name: 'Raid', isCurrent: false, encounter: entries[0].encounter },
		]);
		expect(bulkEncounterRuns(CURRENT, entries, [ref('Council')], LIVE_HEALING)).toEqual([
			{ name: 'Council', isCurrent: false, encounter: entries[1].encounter },
		]);
	});
});

describe('an encounter’s healing model', () => {
	const MODEL = HealingModel.create({ hps: 900, cadenceSeconds: 1 });
	const OTHER_MODEL = HealingModel.create({ hps: 1200, cadenceSeconds: 1 });
	// Every entry has the current encounter's targets and length.
	const hostFor = (tank: boolean) =>
		hostWith(
			[
				{ name: 'Onyxia', encounter: encounter(180), healingModel: MODEL },
				{ name: 'Onyxia healed', encounter: encounter(180), healingModel: OTHER_MODEL },
				{ name: 'Onyxia again', encounter: encounter(180), healingModel: MODEL },
			],
			{ 'Onyxia saved': encounter(180) },
			tank,
		);
	const ALL = [ref('Onyxia', true), ref('Onyxia healed', true), ref('Onyxia again', true), ref('Onyxia saved')];
	const listed = (host: IndividualSimHost<any>, checked: BulkEncounterRef[]) =>
		bulkEncounterList(CURRENT, pickableBulkEncounters(host), checked, LIVE_HEALING).map(row => [row.name, row.duplicateOf]);
	const runs = (host: IndividualSimHost<any>, checked: BulkEncounterRef[]) =>
		bulkEncounterRuns(CURRENT, pickableBulkEncounters(host), checked, LIVE_HEALING).map(run => [run.name, run.healingModel]);

	it('runs a tank’s preset with its model apart from the current encounter and from a preset with another model', () => {
		const host = hostFor(true);
		const checked = [CURRENT_ENCOUNTER_REF, ...ALL];

		expect(listed(host, checked)).toEqual([
			['Onyxia', null],
			['Onyxia healed', null],
			['Onyxia again', 'Onyxia'],
			['Onyxia saved', 'bulk_tab.settings.encounters.current'],
		]);
		expect(runs(host, checked)).toEqual([
			['', undefined],
			['Onyxia', MODEL],
			['Onyxia healed', OTHER_MODEL],
		]);
	});

	it('reads a non-tank’s presets with the same targets as one encounter, and runs them with no model', () => {
		const host = hostFor(false);

		const current = 'bulk_tab.settings.encounters.current';
		expect(listed(host, [CURRENT_ENCOUNTER_REF, ...ALL]).map(([, duplicateOf]) => duplicateOf)).toEqual([current, current, current, current]);
		expect(listed(host, ALL)).toEqual([
			['Onyxia', null],
			['Onyxia healed', 'Onyxia'],
			['Onyxia again', 'Onyxia'],
			['Onyxia saved', 'Onyxia'],
		]);
		expect(runs(host, ALL)).toEqual([['Onyxia', undefined]]);
	});

	it("names Current as the duplicate of a tank's saved copy of the live encounter", () => {
		const host = hostWith([], { Copy: SavedEncounter.create({ encounter: encounter(180), healingModel: LIVE_HEALING }) }, true);
		const checked = [CURRENT_ENCOUNTER_REF, ref('Copy')];

		expect(listed(host, checked)).toEqual([['Copy', 'bulk_tab.settings.encounters.current']]);
		expect(runs(host, checked)).toEqual([['', undefined]]);
	});

	it('runs a saved copy whose healing model differs from the live one', () => {
		const host = hostWith([], { Copy: SavedEncounter.create({ encounter: encounter(180), healingModel: MODEL }) }, true);
		const checked = [CURRENT_ENCOUNTER_REF, ref('Copy')];

		expect(listed(host, checked)).toEqual([['Copy', null]]);
		expect(runs(host, checked)).toEqual([
			['', undefined],
			['Copy', MODEL],
		]);
	});
});

describe('setBulkEncounterChecked', () => {
	it('stores the checked refs in list order so they load back, the current one included, dropping refs that are not pickable', () => {
		const player = makeBulkPlayer();
		const pickable = [entryOf('Raid', encounter(300), true), entryOf('Council', encounter(90))];
		const { settings } = bulkState(player).v;

		setBulkEncounterChecked(player, ref('Council'), true, pickable);
		setBulkEncounterChecked(player, ref('Raid', true), true, pickable);

		expect(loadStoredBulkEncounters(player)?.encounters).toEqual([CURRENT_ENCOUNTER_REF, ref('Raid', true), ref('Council')]);
		expect(bulkState(player).encounters).toEqual([CURRENT_ENCOUNTER_REF, ref('Raid', true), ref('Council')]);
		expect(bulkState(player).v.settings).toBe(settings);

		setBulkEncounterChecked(player, CURRENT_ENCOUNTER_REF, false, [entryOf('Raid', encounter(300), true), entryOf('Other', encounter(90))]);

		expect(bulkState(player).encounters).toEqual([ref('Raid', true)]);
		expect(currentEncounterChecked(loadStoredBulkEncounters(player)!.encounters)).toBe(false);
	});
});
