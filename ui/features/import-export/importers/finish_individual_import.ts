import type { Class, EquipmentSpec, Profession, Race } from '@generated/proto/common';
import i18n from '@i18n/config';
import { Database } from '@sim/proto/database';
import { classNames } from '@sim/proto/names';
import type { IndividualSimHost } from '@sim/sim_host';
import { batch } from '@sim/state/batch';
import { toastManager } from '@ui-kit/Toast';

export interface IndividualImport {
	charClass: Class;
	race: Race;
	equipmentSpec: EquipmentSpec;
	talentsStr: string;
	professions: Profession[];
	missingEnchants?: number[];
	missingItems?: number[];
}

export const finishIndividualImport = async (
	host: IndividualSimHost<any>,
	{ charClass, race, equipmentSpec, talentsStr, professions, missingEnchants = [], missingItems = [] }: IndividualImport,
): Promise<void> => {
	if (charClass != host.player.getClass()) {
		throw new Error(i18n.t('import.errors.wrong_class', { expected: host.player.getPlayerClass().friendlyName, found: classNames.get(charClass) }));
	}

	await Database.loadLeftoversIfNecessary(equipmentSpec);

	const gear = host.sim.db.lookupEquipmentSpec(equipmentSpec);

	batch(() => {
		host.player.setRace(race);
		host.player.setGear(gear);
		if (talentsStr && talentsStr != '--') {
			host.player.setTalentsString(talentsStr);
		}
		if (professions.length > 0) {
			host.player.setProfessions(professions);
		}
	});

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
