import { ResourceType } from '@generated/proto/spell';
import i18n from '@i18n/config';
import type { Restore } from '@sim/settings/consumable_restores';

const RESOURCE_KEYS: Partial<Record<ResourceType, string>> = {
	[ResourceType.ResourceTypeHealth]: 'health',
	[ResourceType.ResourceTypeMana]: 'mana',
	[ResourceType.ResourceTypeRage]: 'rage',
	[ResourceType.ResourceTypeEnergy]: 'energy',
};

/** A restore as a list reads it: "+1800 Health", "+1350–2250 Mana" or "+3200 Mana over 24 sec". */
export const restoreText = ({ resource, min, max, seconds }: Restore): string =>
	i18n.t(seconds ? 'settings_tab.rows.restore_over_time' : 'settings_tab.rows.restore', {
		amount: min === max ? min : `${min}–${max}`,
		resource: i18n.t(`settings_tab.rows.resources.${RESOURCE_KEYS[resource]}`),
		seconds,
	});
