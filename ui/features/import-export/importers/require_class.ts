import type { Class } from '@generated/proto/common';
import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { classNames } from '@sim/proto/names';
import type { IndividualSimHost } from '@sim/sim_host';

/**
 * Refuses an import made for another class. Loading one would equip gear the page's class cannot wear, such as its relics.
 * One whose `categories` hold only the encounter loads on any class.
 */
export const requireClass = (host: IndividualSimHost<any>, charClass: Class, categories: Array<SimSettingCategories> = []) => {
	if (charClass === host.player.getClass()) return;
	if (categories.length && categories.every(category => category === SimSettingCategories.Encounter)) return;
	throw new Error(i18n.t('import.errors.wrong_class', { expected: classNames.get(host.player.getClass()), found: classNames.get(charClass) }));
};
