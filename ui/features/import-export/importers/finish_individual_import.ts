import type { APLRotation } from '@generated/proto/apl';
import type { Class, EquipmentSpec, Profession, Race } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { CHARACTER_LEVEL } from '@sim/constants/mechanics';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { Database } from '@sim/proto/database';
import { classNames } from '@sim/proto/names';
import type { IndividualSimHost } from '@sim/sim_host';
import { batch } from '@sim/state/batch';
import { toastManager } from '@ui-kit/Toast';

// Only the class is required. Anything left out stays as it is in the sim.
export interface IndividualImport {
	charClass: Class;
	race?: Race;
	equipmentSpec?: EquipmentSpec;
	talentsStr?: string;
	professions?: Profession[];
	rotation?: APLRotation;
	// The character's level, when the export carries one.
	level?: number;
	missingEnchants?: number[];
	missingItems?: number[];
}

export const finishIndividualImport = async (
	host: IndividualSimHost<any>,
	{ charClass, race, equipmentSpec, talentsStr = '', professions = [], rotation, level, missingEnchants = [], missingItems = [] }: IndividualImport,
): Promise<void> => {
	if (charClass != host.player.getClass()) {
		throw new Error(i18n.t('import.errors.wrong_class', { expected: host.player.getPlayerClass().friendlyName, found: classNames.get(charClass) }));
	}

	// The sim only models max level, so anything below it is missing gear it cannot show.
	if (level !== undefined && level < CHARACTER_LEVEL) {
		toastManager.add({ variant: 'warning', body: i18n.t('import.below_max_level', { level }), delay: 5000 });
	}

	if (equipmentSpec) {
		await Database.loadLeftoversIfNecessary(equipmentSpec);
	}
	const gear = equipmentSpec && host.sim.db.lookupEquipmentSpec(equipmentSpec);

	batch(() => {
		if (race !== undefined) {
			host.player.setRace(race);
		}
		if (gear) {
			host.player.setGear(gear);
		}
		if (talentsStr && talentsStr != '--') {
			host.player.setTalentsString(talentsStr);
		}
		if (professions.length > 0) {
			host.player.setProfessions(professions);
		}
	});

	if (rotation) {
		host.fromProto(IndividualSimSettings.create({ player: { rotation } }), [SimSettingCategories.Rotation]);
	}

	if (missingItems.length == 0 && missingEnchants.length == 0) {
		toastManager.add({ variant: 'success', body: i18n.t('import.success') });
	} else {
		toastManager.add({
			variant: 'info',
			body:
				i18n.t('import.missing_ids.title') +
				(missingItems.length == 0 ? '' : `\n\n${i18n.t('import.missing_ids.items')} ` + missingItems.join(', ')) +
				(missingEnchants.length == 0 ? '' : `\n\n${i18n.t('import.missing_ids.enchants')} ` + missingEnchants.join(', ')),
		});
	}
};
