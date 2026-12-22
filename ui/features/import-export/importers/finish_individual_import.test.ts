// The tail three importers share.
import { APLRotation, APLRotation_Type } from '@generated/proto/apl';
import { Class, EquipmentSpec, Profession, Race } from '@generated/proto/common';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { fakeHost } from '@testing/sim/fake_host';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { finishIndividualImport } from './finish_individual_import';

const loadLeftovers = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@sim/proto/database', () => ({ Database: { loadLeftoversIfNecessary: loadLeftovers } }));

// The real one gates store notifications. Here it only has to run the body.
vi.mock('@sim/state/batch', () => ({ batch: (body: () => void) => body() }));

const toasts = vi.hoisted(() => [] as Array<{ variant: string; body: unknown }>);
vi.mock('@ui-kit/Toast', async importOriginal => ({
	...(await importOriginal<typeof import('@ui-kit/Toast')>()),
	toastManager: {
		add: (options: { variant: string; body: unknown }) => {
			toasts.push(options);
			return '';
		},
		close: () => {},
	},
}));

const fromProto = vi.fn();

const player = {
	getClass: () => Class.ClassWarrior,
	getPlayerClass: () => ({ friendlyName: 'Warrior' }),
	setRace: vi.fn(),
	setGear: vi.fn(),
	setTalentsString: vi.fn(),
	setProfessions: vi.fn(),
};
const host = fakeHost({ player, sim: { db: { lookupEquipmentSpec: vi.fn(() => 'the gear') } }, fromProto });

const parsed = (overrides: Partial<Parameters<typeof finishIndividualImport>[1]> = {}) => ({
	charClass: Class.ClassWarrior,
	race: Race.RaceHuman,
	equipmentSpec: EquipmentSpec.create(),
	talentsStr: '05002001-0550000502-05032',
	professions: [],
	...overrides,
});

describe('finishIndividualImport', () => {
	beforeEach(() => {
		toasts.length = 0;
		for (const setter of [player.setRace, player.setGear, player.setTalentsString, player.setProfessions, fromProto, loadLeftovers]) setter.mockClear();
	});

	it('rejects when the export is for another class, before touching the player', async () => {
		await expect(finishIndividualImport(host, parsed({ charClass: Class.ClassMage }))).rejects.toThrow('import.errors.wrong_class');
		expect(player.setRace).not.toHaveBeenCalled();
		expect(loadLeftovers).not.toHaveBeenCalled();
	});

	it('applies race, gear, talents and professions, and reports success', async () => {
		await finishIndividualImport(host, parsed({ professions: [Profession.Engineering] }));

		expect(player.setRace).toHaveBeenCalledWith(Race.RaceHuman);
		expect(player.setGear).toHaveBeenCalledWith('the gear');
		expect(player.setTalentsString).toHaveBeenCalledWith('05002001-0550000502-05032');
		expect(player.setProfessions).toHaveBeenCalledWith([Profession.Engineering]);
		expect(toasts).toEqual([{ variant: 'success', body: 'import.success' }]);
	});

	// `--` is what an empty three-tree talent string looks like, and writing it would wipe the
	// talents the import did not carry.
	it('leaves the talents alone for an empty talent string', async () => {
		await finishIndividualImport(host, parsed({ talentsStr: '--' }));
		expect(player.setTalentsString).not.toHaveBeenCalled();
	});

	it('lists what the database did not have', async () => {
		await finishIndividualImport(host, parsed({ missingItems: [1, 2], missingEnchants: [3] }));
		expect(toasts).toEqual([
			{
				variant: 'info',
				body: 'import.missing_ids.title\n\nimport.missing_ids.items 1, 2\n\nimport.missing_ids.enchants 3',
			},
		]);
	});

	it('applies only the sections it is given', async () => {
		await finishIndividualImport(host, { charClass: Class.ClassWarrior, race: Race.RaceHuman });

		expect(player.setRace).toHaveBeenCalledWith(Race.RaceHuman);
		expect(player.setGear).not.toHaveBeenCalled();
		expect(player.setProfessions).not.toHaveBeenCalled();
		expect(fromProto).not.toHaveBeenCalled();
		expect(loadLeftovers).not.toHaveBeenCalled();
		expect(toasts).toEqual([{ variant: 'success', body: 'import.success' }]);
	});

	it('hands a rotation to the host as the rotation category only', async () => {
		const rotation = APLRotation.create({ type: APLRotation_Type.TypeAPL });
		await finishIndividualImport(host, { charClass: Class.ClassWarrior, rotation });

		expect(fromProto).toHaveBeenCalledTimes(1);
		expect(fromProto.mock.calls[0][0].player.rotation).toEqual(rotation);
		expect(fromProto.mock.calls[0][1]).toEqual([SimSettingCategories.Rotation]);
	});

	it('warns about a character below max level', async () => {
		await finishIndividualImport(host, parsed({ level: 42 }));
		expect(toasts[0]).toMatchObject({ variant: 'warning', body: 'import.below_max_level' });
	});
});
