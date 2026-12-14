import { Player as PlayerProto, Raid as RaidProto } from '@generated/proto/api';
import { Encounter as EncounterProto, EquipmentSpec, ItemSpec, PseudoStat, Stat } from '@generated/proto/common';
import { SimDatabase, SimItem } from '@generated/proto/db';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import { inputsSignature, type LiveInputsSource, pageInputsSignature, type WeightsSource } from './run_inputs';
import type { RunSettings } from './run_state';

const page = (itemIds: number[], phase = 3): LiveInputsSource => ({
	raid: {
		toProto: forExport =>
			RaidProto.create({
				parties: [
					{
						players: [
							PlayerProto.create({
								equipment: EquipmentSpec.create({ items: itemIds.map(id => ItemSpec.create({ id })) }),
								database: forExport ? undefined : SimDatabase.create({ items: itemIds.map(id => SimItem.create({ id })) }),
							}),
						],
					},
				],
			}),
	},
	encounter: { toProto: () => EncounterProto.create({ duration: 180 }) },
	getPhase: () => phase,
});

const weighted = (epWeights = Stats.fromMap({ [Stat.StatAgility]: 2.4, [Stat.StatStrength]: 1.2 })): WeightsSource => ({ getEpWeights: () => epWeights });

describe('pageInputsSignature', () => {
	it('is the same for the same page', () => {
		expect(pageInputsSignature(page([30129, 32461]), weighted())).toBe(pageInputsSignature(page([30129, 32461]), weighted()));
	});

	it('changes when a gear slot changes', () => {
		expect(pageInputsSignature(page([30129, 32461]), weighted())).not.toBe(pageInputsSignature(page([30129, 30022]), weighted()));
	});

	it('changes when the phase changes', () => {
		expect(pageInputsSignature(page([30129], 3), weighted())).not.toBe(pageInputsSignature(page([30129], 4), weighted()));
	});

	it('changes when a stat weight changes', () => {
		const strengthier = weighted(Stats.fromMap({ [Stat.StatAgility]: 2.4, [Stat.StatStrength]: 1.5 }));
		expect(pageInputsSignature(page([30129]), strengthier)).not.toBe(pageInputsSignature(page([30129]), weighted()));
	});

	it('changes when a weapon DPS weight changes', () => {
		const withDps = weighted(Stats.fromMap({ [Stat.StatAgility]: 2.4, [Stat.StatStrength]: 1.2 }, { [PseudoStat.PseudoStatMainHandDps]: 3 }));
		expect(pageInputsSignature(page([30129]), withDps)).not.toBe(pageInputsSignature(page([30129]), weighted()));
	});

	it('uses the export form, which leaves out the item database', () => {
		expect(pageInputsSignature(page([30129]), weighted())).not.toContain('database');
	});
});

describe('inputsSignature', () => {
	const settings: RunSettings = {
		iterations: 3000,
		excludedSources: ['Crafted', 'Black Temple'],
		selectedGearSetKeys: ['preset:3:P3'],
		selectedGearSetItemIds: [30129, 1],
		prune: false,
	};
	const signature = (overrides: Partial<RunSettings> = {}, liveKey = 'page') => inputsSignature({ liveKey, settings: { ...settings, ...overrides } });

	it('is equal for equal parts, whatever order the lists were built in', () => {
		expect(signature()).toBe(signature({ excludedSources: ['Black Temple', 'Crafted'], selectedGearSetItemIds: [1, 30129] }));
	});

	it('changes when the page changes', () => {
		expect(signature({}, 'other page')).not.toBe(signature());
	});

	it.each<[string, Partial<RunSettings>]>([
		['iterations', { iterations: 500 }],
		['an excluded source', { excludedSources: ['Crafted'] }],
		['a selected set', { selectedGearSetKeys: [] }],
		['prune', { prune: true }],
	])('changes when %s changes', (_name, overrides) => {
		expect(signature(overrides)).not.toBe(signature());
	});
});
