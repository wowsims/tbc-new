// The tail three importers share. Two things here are behaviour rather than plumbing: the class
// guard, which now reaches the caller instead of becoming an unhandled rejection, and which of the
// two closing toasts is shown.
import { Class, EquipmentSpec, Profession, Race } from '@generated/proto/common';
import i18n from '@i18n/config';
import { classNames } from '@sim/proto/names';
import { fakeHost } from '@testing/sim/fake_host';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { finishIndividualImport } from './finish_individual_import';

const loadLeftovers = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@sim/proto/database', () => ({ Database: { loadLeftoversIfNecessary: loadLeftovers } }));

// The real one gates store notifications; here it only has to run the body.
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

const player = {
	getClass: () => Class.ClassWarrior,
	getPlayerClass: () => ({ friendlyName: 'Warrior' }),
	setRace: vi.fn(),
	setGear: vi.fn(),
	setTalentsString: vi.fn(),
	setProfessions: vi.fn(),
};
const host = fakeHost({ player, sim: { db: { lookupEquipmentSpec: vi.fn(() => 'the gear') } } });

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
		for (const setter of [player.setRace, player.setGear, player.setTalentsString, player.setProfessions]) setter.mockClear();
	});

	it('rejects when the export is for another class, before touching the player', async () => {
		await expect(finishIndividualImport(host, parsed({ charClass: Class.ClassMage }))).rejects.toThrow(
			i18n.t('import.errors.wrong_class', { expected: 'Warrior', found: classNames.get(Class.ClassMage) }),
		);
		expect(player.setRace).not.toHaveBeenCalled();
		expect(loadLeftovers).not.toHaveBeenCalled();
	});

	it('applies race, gear, talents and professions, and reports success', async () => {
		await finishIndividualImport(host, parsed({ professions: [Profession.Engineering] }));

		expect(player.setRace).toHaveBeenCalledWith(Race.RaceHuman);
		expect(player.setGear).toHaveBeenCalledWith('the gear');
		expect(player.setTalentsString).toHaveBeenCalledWith('05002001-0550000502-05032');
		expect(player.setProfessions).toHaveBeenCalledWith([Profession.Engineering]);
		expect(toasts).toEqual([{ variant: 'success', body: i18n.t('import.success') }]);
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
				body: `${i18n.t('import.missing_ids.title')}\n\n${i18n.t('import.missing_ids.items')} 1, 2\n\n${i18n.t('import.missing_ids.enchants')} 3`,
			},
		]);
	});
});
